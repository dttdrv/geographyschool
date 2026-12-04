import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { classify, clipRingToBox, decodeMaskJson, isOtmTileOccluded, toMask, type MaskJson } from '../src/components/Map/topoClip.ts';
import { TOPO_MASKS, TOPO_MASK_FINE_ZOOM, TOPO_MASK_GRID_ZOOM } from '../src/components/Map/topoMasks.ts';
import { TOPO_MAPS } from '../src/components/Map/mapStyles.ts';

const tile = (lng: number, lat: number, z: number) => {
    const n = 2 ** z;
    const x = Math.floor((lng + 180) / 360 * n);
    const y = Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n);
    return [x / n, y / n, (x + 1) / n, (y + 1) / n] as const;
};

test('a tile is in, out, or on the border of a square with a square hole', () => {
    // a 10° square at 0..10, with a 4° hole at 3..7
    const mask = toMask([[[0, 0, 10, 0, 10, 10, 0, 10], [3, 3, 7, 3, 7, 7, 3, 7]]]);
    assert.equal(classify(mask, ...tile(1.5, 1.5, 8)), 'in');
    assert.equal(classify(mask, ...tile(5, 5, 8)), 'out', 'inside the hole');
    assert.equal(classify(mask, ...tile(20, 20, 8)), 'out');
    assert.equal(classify(mask, ...tile(12, 5, 8)), 'out', 'within the box\'s row, beside it');
    const border = classify(mask, ...tile(10, 5, 8));
    assert.ok(Array.isArray(border) && border.includes(0), 'the east edge crosses this tile');
    // the hole's edge: both rings, so the even-odd cut keeps the hole
    const hole = classify(mask, ...tile(3, 5, 8));
    assert.ok(Array.isArray(hole) && hole.includes(1));
});

test('every clipped map has a mask file whose parts lie in its grid and its bounds', () => {
    for (const code of Object.keys(TOPO_MAPS)) {
        const raw = JSON.parse(readFileSync(new URL(`../public/data/topo-masks/${code}.json`, import.meta.url), 'utf8')) as MaskJson;
        const polygons = decodeMaskJson(raw);
        assert.ok(!Array.isArray(raw) && raw.d === 1e5, `${code} mask should use compact delta integer format`);
        const { bounds: [w, s, e, n], grid } = TOPO_MASKS[code];
        const cells = new Set(grid);
        for (const ring of polygons.flat()) {
            for (let i = 0; i < ring.length; i += 2) {
                const [lng, lat] = [ring[i], ring[i + 1]];
                assert.ok(lng >= w && lng <= e && lat >= s && lat <= n, `${code} vertex ${lng},${lat} outside its bounds`);
                const [x, y] = tile(lng, lat, TOPO_MASK_GRID_ZOOM).map(v => Math.round(v * 2 ** TOPO_MASK_GRID_ZOOM));
                assert.ok(cells.has(`${x}/${y}`), `${code} vertex ${lng},${lat} outside its grid`);
            }
        }
    }
});

test('the masks cut where the countries meet', () => {
    const load = (code: string) => toMask(JSON.parse(readFileSync(new URL(`../public/data/topo-masks/${code}.json`, import.meta.url), 'utf8')));
    const esp = load('ESP'), jpn = load('JPN'), fra = load('FRA'), che = load('CHE');
    assert.equal(classify(esp, ...tile(-3.70, 40.42, 12)), 'in', 'Madrid');
    assert.equal(classify(esp, ...tile(-9.14, 38.72, 12)), 'out', 'Lisbon');
    assert.equal(classify(jpn, ...tile(139.69, 35.69, 12)), 'in', 'Tokyo');
    assert.equal(classify(jpn, ...tile(129.08, 35.18, 12)), 'out', 'Busan');
    assert.equal(classify(fra, ...tile(2.35, 48.86, 12)), 'in', 'Paris');
    assert.equal(classify(fra, ...tile(6.14, 46.20, 14)), 'out', 'Geneva');
    assert.equal(classify(che, ...tile(6.14, 46.20, 14)), 'in', 'Geneva');
    assert.ok(Array.isArray(classify(esp, ...tile(-7.0, 38.9, 9))), 'Badajoz–Elvas: the border crosses this tile');
    // a region ends at its country's other regions as well as at other countries
    const cat = load('ES-CT'), bay = load('DE-BY'), sval = load('NO-21');
    assert.equal(classify(cat, ...tile(2.17, 41.39, 12)), 'in', 'Barcelona');
    assert.equal(classify(cat, ...tile(-0.88, 41.65, 12)), 'out', 'Zaragoza, Aragon');
    assert.equal(classify(cat, ...tile(2.90, 42.70, 12)), 'out', 'Perpignan, France');
    assert.equal(classify(bay, ...tile(11.58, 48.14, 12)), 'in', 'Munich');
    assert.equal(classify(bay, ...tile(9.18, 48.78, 12)), 'out', 'Stuttgart, Baden-Württemberg');
    assert.equal(classify(bay, ...tile(13.04, 47.80, 13)), 'out', 'Salzburg, Austria');
    assert.equal(classify(sval, ...tile(15.63, 78.22, 12)), 'in', 'Longyearbyen');
    const on = load('CA-ON');
    assert.equal(classify(on, ...tile(-79.38, 43.65, 12)), 'in', 'Toronto');
    assert.equal(classify(on, ...tile(-83.05, 42.34, 16)), 'out', 'Detroit, USA');
    assert.equal(classify(on, ...tile(-73.57, 45.50, 12)), 'out', 'Montreal, Quebec');
    assert.equal(classify(on, ...tile(-75.70, 45.42, 16)), 'in', 'Ottawa');
    assert.equal(classify(on, ...tile(-75.73, 45.48, 16)), 'out', 'Gatineau, Quebec');
});

test('z9 inside9 fast-path agrees with exact polygon classify and skips occluded OpenTopoMap tiles', () => {
    const n9 = 1 << TOPO_MASK_FINE_ZOOM;
    // Spot-check every inside9 cell of representative countries (including island/enclave/complex borders)
    for (const code of ['BGR', 'CHE', 'FRA', 'DEU', 'JPN']) {
        const mask = toMask(JSON.parse(readFileSync(new URL(`../public/data/topo-masks/${code}.json`, import.meta.url), 'utf8')));
        const rle = TOPO_MASKS[code].inside9;
        for (let i = 0; i < rle.length; i += 3) {
            const x = rle[i];
            for (let y = rle[i + 1]; y <= rle[i + 2]; y++) {
                assert.equal(classify(mask, x / n9, y / n9, (x + 1) / n9, (y + 1) / n9), 'in', `${code} z9 ${x}/${y} must be strictly inside`);
            }
        }
    }
    const tileXY = (lng: number, lat: number, z: number): [number, number] => {
        const n = 2 ** z;
        return [Math.floor((lng + 180) / 360 * n), Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n)];
    };
    // Sofia is wholly inside BGR: occluded from z11..z17, NOT occluded at z10 (during z9->z10 crossfade)
    assert.equal(isOtmTileOccluded(10, ...tileXY(23.3219, 42.6977, 10)), false);
    assert.equal(isOtmTileOccluded(13, ...tileXY(23.3219, 42.6977, 13)), true);
    // Geneva sits on FRA/CHE shared border: occluded via z10 union coverage at z11+
    assert.equal(isOtmTileOccluded(13, ...tileXY(6.1432, 46.2044, 13)), true);
    // London & Lisbon have no national topo map: OpenTopoMap must NEVER be occluded there
    assert.equal(isOtmTileOccluded(13, ...tileXY(-0.1276, 51.5072, 13)), false);
    assert.equal(isOtmTileOccluded(13, ...tileXY(-9.1393, 38.7223, 13)), false);
    // USA maxzoom is 16: occluded at z13..z16, NOT occluded at z17 (where OpenTopoMap resumes)
    assert.equal(isOtmTileOccluded(15, ...tileXY(-105.0, 39.7, 15)), true);
    assert.equal(isOtmTileOccluded(17, ...tileXY(-105.0, 39.7, 17)), false);
});

test('clipRingToBox preserves exact even-odd inclusion inside the tile box', () => {
    // Non-convex L-shaped polygon extending far outside [10, 10]-[20, 20]
    const ring = [0, 0, 30, 0, 30, 14, 15, 14, 15, 30, 0, 30];
    const clipped = clipRingToBox(ring, 9, 9, 21, 21);
    assert.ok(clipped.length >= 6);
    const ptIn = (r: number[], px: number, py: number) => {
        let inside = false;
        for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
            if ((r[i + 1] > py) !== (r[j + 1] > py)
                && px < r[j] + (py - r[j + 1]) * (r[i] - r[j]) / (r[i + 1] - r[j + 1])) inside = !inside;
        }
        return inside;
    };
    for (let x = 10.5; x < 20; x += 1) {
        for (let y = 10.5; y < 20; y += 1) {
            assert.equal(ptIn(clipped, x, y), ptIn(ring, x, y), `mismatch at (${x},${y})`);
        }
    }
});

test('decodeMaskJson round-trips delta-encoded integer masks losslessly at 1e-5 degree precision', () => {
    const sample = [[[6.14321, 46.20441, 6.15000, 46.20999, 6.14000, 46.21000]]];
    const encoded: MaskJson = {
        d: 1e5,
        p: sample.map(poly => poly.map(ring => {
            const out: number[] = [];
            let lx = 0, ly = 0;
            for (let i = 0; i < ring.length; i += 2) {
                const ix = Math.round(ring[i] * 1e5), iy = Math.round(ring[i + 1] * 1e5);
                out.push(ix - lx, iy - ly);
                lx = ix; ly = iy;
            }
            return out;
        })),
    };
    const decoded = decodeMaskJson(encoded);
    assert.deepEqual(decoded, sample);
});
