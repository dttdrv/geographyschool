import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { classify, toMask } from '../src/components/Map/topoClip.ts';
import { TOPO_MASKS, TOPO_MASK_GRID_ZOOM } from '../src/components/Map/topoMasks.ts';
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
        const polygons = JSON.parse(readFileSync(new URL(`../public/data/topo-masks/${code}.json`, import.meta.url), 'utf8')) as number[][][];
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
