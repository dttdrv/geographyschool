// Builds the masks that cut each national or regional topographic map at its area's land borders, so it never paints
// over a neighbour (IGN Spain draws Portugal as blank land, GSI draws Korea flat, ICGC draws France from OSM):
//   public/data/topo-masks/<code>.json        delta-encoded 1e5 integer rings: { d: 100000, p: [[[ix0,iy0,dx,dy,...]]] }
//   src/components/Map/topoMasks.ts           each mask's box (the bounds of its tile source), z7 grid, z9 interior/border
//                                             cells, and z10 multi-country union-covered cells
// The area is the country or region widened 1 km into the sea (so its own coast, drawn slightly differently by each map,
// is never cut) minus every other country's land and, for a region, its country's other regions, so land borders are
// the border itself. Countries come from geoBoundaries CGAZ, whose countries share edges without gaps or overlaps;
// regions from geoBoundaries gbOpen, downloaded into the cache folder once (Canada's provinces are 734 MB).
// usage:
//   node scripts/buildTopoMasks.mjs <geoBoundariesCGAZ_ADM0.geojson> <cache folder> [code ...]
//   node scripts/buildTopoMasks.mjs --index-only   (rebuilds topoMasks.ts & topoBounds.ts from existing mask files)
//   node scripts/buildTopoMasks.mjs --repack       (losslessly delta-encodes existing float mask files + rebuilds index)
//   (only those areas' masks are rebuilt; the index is always rebuilt from every mask file there is)
//   (https://github.com/wmgeolab/geoBoundaries/raw/main/releaseData/CGAZ/geoBoundariesCGAZ_ADM0.geojson, 400 MB)
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { brotliCompressSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TOPO_MAPS } from '../src/components/Map/mapMeta.ts';

const args = process.argv.slice(2);
const indexOnly = args.includes('--index-only');
const repack = args.includes('--repack');
const [cgaz, cache, ...only] = args.filter(a => a !== '--index-only' && a !== '--repack');
if (!indexOnly && !repack && (!cgaz || !cache)) {
    throw new Error('usage: node scripts/buildTopoMasks.mjs <geoBoundariesCGAZ_ADM0.geojson> <cache folder> [code ...] | --index-only | --repack');
}
const root = new URL('..', import.meta.url).pathname;
const out = join(root, 'public/data/topo-masks');
const tmp = mkdtempSync(join(tmpdir(), 'topo-masks-'));
mkdirSync(out, { recursive: true });

// each topographic map's area, by the code mapStyles knows it by: a country (ISO3, or `country`) clipped to `clip` if
// its service covers only part, or a `region`: [ISO3, geoBoundaries level, shapeName]
const MASKS = {
    ARG: {}, AUS: {}, AUT: {}, BEL: {}, BGR: {}, BRA: {}, CHE: {}, CZE: {}, DEU: {}, ESP: {}, FRA: {}, JPN: {}, LUX: {},
    NOR: {}, SVK: {}, TWN: {},
    // Alaska's last Aleutians are past the antimeridian
    USA: { clip: [-180, -90, 0, 90] },
    // Svalbard and Jan Mayen are Norway's in CGAZ
    'NO-21': { country: 'NOR', clip: [0, 73.5, 40, 81.5] },
    'NO-22': { country: 'NOR', clip: [-10, 70.5, -7, 71.5] },
    'ES-CT': { region: ['ESP', 'ADM1', 'Cataluña/Catalunya'] },
    'ES-VC': { region: ['ESP', 'ADM1', 'Comunitat Valenciana'] },
    'DE-BY': { region: ['DEU', 'ADM1', 'Bayern'] },
    // level 2 is Italy's regions; South Tyrol is a province
    'IT-BZ': { region: ['ITA', 'ADM3', 'Bolzano'] },
    'AU-NSW': { region: ['AUS', 'ADM1', 'New South Wales'] },
    'AU-QLD': { region: ['AUS', 'ADM1', 'Queensland'] },
    'AU-TAS': { region: ['AUS', 'ADM1', 'Tasmania'] },
    'CA-ON': { region: ['CAN', 'ADM1', 'Ontario'] }
};
const SEA_METRES = 1000;
// 10 m: within a pixel up to zoom 14, a few pixels at the national maps' closest zooms
const INTERVAL_METRES = 10;
// the sea edge only has to stay off the coast: simplified well inside the 1 km margin, it costs a fraction of the coast
const SEA_INTERVAL_METRES = 200;

const run = promisify(execFile);
// the -xl build: a larger heap, for Canada's provinces
const mapshaper = (...args) => run('npx', ['-y', '-p', 'mapshaper@0.6.102', 'mapshaper-xl', ...args], { maxBuffer: 1 << 26 });

// a country's regions at one level, from the cache, simplified like the world
const regionFiles = new Map();
const regions = async (iso, level) => {
    const key = `${iso}-${level}`;
    if (!regionFiles.has(key)) {
        const raw = join(cache, `${key}.geojson`), simplified = join(tmp, `${key}.json`);
        if (!existsSync(raw)) {
            const meta = await fetch(`https://www.geoboundaries.org/api/current/gbOpen/${iso}/${level}/`);
            if (!meta.ok) throw new Error(`${key}: ${meta.status}`);
            const file = await fetch((await meta.json()).gjDownloadURL);
            if (!file.ok) throw new Error(`${key}: ${file.status}`);
            writeFileSync(raw, Buffer.from(await file.arrayBuffer()));
        }
        await mapshaper(raw, '-simplify', `interval=${INTERVAL_METRES}`, 'keep-shapes', '-o', simplified);
        regionFiles.set(key, simplified);
    }
    return regionFiles.get(key);
};

// the land borders come from the neighbours cut out of it, at 10 m
// one simplified copy of the world, so each country reads 10 m borders
const world = join(tmp, 'world.json');
if (!indexOnly && !repack) await mapshaper(cgaz, '-simplify', `interval=${INTERVAL_METRES}`, 'keep-shapes', '-o', world);

const SCALE = 1e5;
const encodeDeltaPolygons = polygons => ({
    d: SCALE,
    p: polygons.map(poly => poly.map(ring => {
        const out = new Array(ring.length);
        let lx = 0, ly = 0;
        for (let i = 0; i < ring.length; i += 2) {
            const ix = Math.round(ring[i] * SCALE), iy = Math.round(ring[i + 1] * SCALE);
            out[i] = ix - lx;
            out[i + 1] = iy - ly;
            lx = ix; ly = iy;
        }
        return out;
    })),
});
const decodeMaskPolygons = raw => {
    if (Array.isArray(raw)) return raw;
    const scale = raw.d;
    return raw.p.map(poly => poly.map(ring => {
        const out = new Array(ring.length);
        let x = 0, y = 0;
        for (let i = 0; i < ring.length; i += 2) {
            x += ring[i]; y += ring[i + 1];
            out[i] = x / scale; out[i + 1] = y / scale;
        }
        return out;
    }));
};

const box = geojson => {
    let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
    const walk = c => typeof c[0] === 'number'
        ? (w = Math.min(w, c[0]), e = Math.max(e, c[0]), s = Math.min(s, c[1]), n = Math.max(n, c[1]))
        : c.forEach(walk);
    geojson.features.forEach(f => f.geometry && walk(f.geometry.coordinates));
    return [w, s, e, n];
};
const round = v => Math.round(v * 1e5) / 1e5;
const GRID_ZOOM = 7;
const FINE_ZOOM = 9;
const UNION_ZOOM = 10;
const OTM_MAXZOOM = 17;
const tileX = lng => Math.floor((lng + 180) / 360 * 2 ** GRID_ZOOM);
const tileY = lat => Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** GRID_ZOOM);

const toMask = polygons => {
    const rings = polygons.flat().map(ring => {
        const w = new Float64Array(ring.length);
        for (let i = 0; i < ring.length; i += 2) {
            w[i] = (ring[i] + 180) / 360;
            w[i + 1] = (1 - Math.asinh(Math.tan(ring[i + 1] * Math.PI / 180)) / Math.PI) / 2;
        }
        return w;
    });
    const boxes = new Float64Array(rings.length * 4);
    rings.forEach((ring, r) => {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (let i = 0; i < ring.length; i += 2) {
            x0 = Math.min(x0, ring[i]); x1 = Math.max(x1, ring[i]);
            y0 = Math.min(y0, ring[i + 1]); y1 = Math.max(y1, ring[i + 1]);
        }
        boxes.set([x0, y0, x1, y1], r * 4);
    });
    return { rings, boxes };
};

const classifyTile = ({ rings, boxes }, x0, y0, x1, y1) => {
    const touching = [];
    let crossed = false;
    for (let r = 0; r < rings.length; r++) {
        if (boxes[r * 4] > x1 || boxes[r * 4 + 2] < x0 || boxes[r * 4 + 1] > y1 || boxes[r * 4 + 3] < y0) continue;
        touching.push(r);
        const ring = rings[r];
        for (let i = 0, j = ring.length - 2; !crossed && i < ring.length; j = i, i += 2) {
            if (Math.max(ring[i], ring[j]) >= x0 && Math.min(ring[i], ring[j]) <= x1
                && Math.max(ring[i + 1], ring[j + 1]) >= y0 && Math.min(ring[i + 1], ring[j + 1]) <= y1) crossed = true;
        }
    }
    if (crossed) return 'border';
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    let inside = false;
    for (const r of touching) {
        const ring = rings[r];
        for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
            if ((ring[i + 1] > cy) !== (ring[j + 1] > cy)
                && cx < ring[j] + (cy - ring[j + 1]) * (ring[i] - ring[j]) / (ring[i + 1] - ring[j + 1])) inside = !inside;
        }
    }
    return inside ? 'in' : 'out';
};

const ptInMask = ({ rings, boxes }, px, py) => {
    let inside = false;
    for (let r = 0; r < rings.length; r++) {
        if (boxes[r * 4] > px || boxes[r * 4 + 2] < px || boxes[r * 4 + 1] > py || boxes[r * 4 + 3] < py) continue;
        const ring = rings[r];
        for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
            if ((ring[i + 1] > py) !== (ring[j + 1] > py)
                && px < ring[j] + (py - ring[j + 1]) * (ring[i] - ring[j]) / (ring[i + 1] - ring[j + 1])) inside = !inside;
        }
    }
    return inside;
};

// Run-length encode sorted (x, y) cells as flat [x, yStart, yEnd, ...] triples
const rleCells = cells => {
    const byX = new Map();
    for (const [x, y] of cells) {
        let ys = byX.get(x);
        if (!ys) byX.set(x, (ys = []));
        ys.push(y);
    }
    const out = [];
    for (const [x, ys] of [...byX.entries()].sort((a, b) => a[0] - b[0])) {
        ys.sort((a, b) => a - b);
        let s = ys[0], e = ys[0];
        for (let i = 1; i < ys.length; i++) {
            if (ys[i] === e + 1) e = ys[i];
            else { out.push(x, s, e); s = e = ys[i]; }
        }
        out.push(x, s, e);
    }
    return out;
};

// the land to cut out of an area: mapshaper writes no file when nothing is near (Svalbard has no neighbours)
const cut = file => existsSync(file) && JSON.parse(readFileSync(file, 'utf8')).features?.some(f => f.geometry) ? ['-erase', file] : [];

const index = {};
try {
    if (!indexOnly && !repack) for (const [code, { country = code, clip, region }] of Object.entries(MASKS).filter(([code]) => !only.length || only.includes(code))) {
        const self = join(tmp, `${code}.json`), others = join(tmp, `${code}-others.json`), mask = join(tmp, `${code}-mask.json`);
        const iso = region ? region[0] : country;
        const area = region
            ? [await regions(region[0], region[1]), '-filter', `shapeName == ${JSON.stringify(region[2])}`]
            : [world, '-filter', `shapeGroup == '${country}'`];
        await mapshaper(...area, ...(clip ? ['-clip', `bbox=${clip}`] : []),
            '-buffer', `${SEA_METRES}`, 'units=meters', '-simplify', `interval=${SEA_INTERVAL_METRES}`, '-o', self);
        const [w, s, e, n] = box(JSON.parse(readFileSync(self, 'utf8')));
        if (!(w < e && s < n)) throw new Error(`${code}: no area`);
        await mapshaper(world, '-filter', `shapeGroup != '${iso}'`, '-clip', `bbox=${w},${s},${e},${n}`, '-o', others);
        const cuts = [...cut(others)];
        if (region) {
            const siblings = join(tmp, `${code}-siblings.json`);
            await mapshaper(await regions(region[0], region[1]), '-filter', `shapeName != ${JSON.stringify(region[2])}`,
                '-clip', `bbox=${w},${s},${e},${n}`, '-o', siblings);
            cuts.push(...cut(siblings));
        }
        await mapshaper(self, ...cuts, '-dissolve', '-o', 'precision=0.00001', 'geojson-type=FeatureCollection', mask);
        const polygons = [];
        for (const { geometry } of JSON.parse(readFileSync(mask, 'utf8')).features) {
            if (!geometry) continue;
            const parts = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
            for (const rings of parts) polygons.push(rings.map(ring => ring.flatMap(([x, y]) => [round(x), round(y)])));
        }
        if (!polygons.length) throw new Error(`${code}: empty mask`);
        const text = JSON.stringify(encodeDeltaPolygons(polygons));
        writeFileSync(join(out, `${code}.json`), text);
        const vertices = polygons.reduce((sum, p) => sum + p.reduce((t, r) => t + r.length / 2, 0), 0);
        console.log(code, `${vertices} vertices`, `${(text.length / 1024).toFixed(0)} KB`, `${(brotliCompressSync(text).length / 1024).toFixed(0)} KB brotli`);
    }
    if (repack) {
        let before = 0, after = 0;
        for (const code of Object.keys(MASKS)) {
            const file = join(out, `${code}.json`);
            if (!existsSync(file)) continue;
            const oldText = readFileSync(file, 'utf8');
            const polygons = decodeMaskPolygons(JSON.parse(oldText));
            const newText = JSON.stringify(encodeDeltaPolygons(polygons));
            writeFileSync(file, newText);
            before += oldText.length;
            after += newText.length;
        }
        console.log(`Repacked masks: ${(before / 1024).toFixed(0)} KB -> ${(after / 1024).toFixed(0)} KB`);
    }
    // every area with a mask file: its box, z7 grid, and z9 interior/border cell runs so interior tiles skip downloading
    // the full border polygon JSON and border-free areas skip downloading occluded OpenTopoMap tiles
    const parsedMasks = {};
    const bdrCellCountries = new Map();
    const fineN = 1 << FINE_ZOOM;
    for (const code of Object.keys(MASKS)) {
        const file = join(out, `${code}.json`);
        if (!existsSync(file)) { console.log(code, 'no mask yet'); continue; }
        const polygons = decodeMaskPolygons(JSON.parse(readFileSync(file, 'utf8')));
        const bounds = [Infinity, Infinity, -Infinity, -Infinity], grid = new Set();
        for (const polygon of polygons) {
            const b = [Infinity, Infinity, -Infinity, -Infinity];
            for (let i = 0; i < polygon[0].length; i += 2) {
                b[0] = Math.min(b[0], polygon[0][i]); b[1] = Math.min(b[1], polygon[0][i + 1]);
                b[2] = Math.max(b[2], polygon[0][i]); b[3] = Math.max(b[3], polygon[0][i + 1]);
            }
            for (let x = tileX(b[0]); x <= tileX(b[2]); x++) for (let y = tileY(b[3]); y <= tileY(b[1]); y++) grid.add(`${x}/${y}`);
            bounds[0] = Math.min(bounds[0], b[0]); bounds[1] = Math.min(bounds[1], b[1]);
            bounds[2] = Math.max(bounds[2], b[2]); bounds[3] = Math.max(bounds[3], b[3]);
        }
        const m = toMask(polygons);
        parsedMasks[code] = m;
        const seen = new Set(), ins = [], bdrs = [];
        for (let r = 0; r < m.rings.length; r++) {
            const x0 = Math.max(0, Math.floor(m.boxes[r * 4] * fineN));
            const y0 = Math.max(0, Math.floor(m.boxes[r * 4 + 1] * fineN));
            const x1 = Math.min(fineN - 1, Math.floor(m.boxes[r * 4 + 2] * fineN));
            const y1 = Math.min(fineN - 1, Math.floor(m.boxes[r * 4 + 3] * fineN));
            for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
                const k = (x << FINE_ZOOM) | y;
                if (seen.has(k)) continue;
                seen.add(k);
                const where = classifyTile(m, x / fineN, y / fineN, (x + 1) / fineN, (y + 1) / fineN);
                if (where === 'in') ins.push([x, y]);
                else if (where === 'border') {
                    bdrs.push([x, y]);
                    if ((TOPO_MAPS[code]?.maxzoom ?? 0) >= OTM_MAXZOOM) {
                        let list = bdrCellCountries.get(k);
                        if (!list) bdrCellCountries.set(k, (list = []));
                        list.push(code);
                    }
                }
            }
        }
        index[code] = { bounds, grid: [...grid].sort(), inside9: rleCells(ins), border9: rleCells(bdrs) };
    }
    // z10 tiles strictly covered by the union of >=2 adjacent full-depth national maps (e.g. FRA+CHE at Geneva)
    const unionCells = [];
    const unionN = 1 << UNION_ZOOM;
    const unionShift = UNION_ZOOM - FINE_ZOOM;
    const unionSub = 1 << unionShift;
    const eps = 1e-6 / unionN;
    for (const [k9, codes] of bdrCellCountries) {
        if (codes.length < 2) continue;
        const x9 = k9 >> FINE_ZOOM, y9 = k9 & (fineN - 1);
        for (let dx = 0; dx < unionSub; dx++) for (let dy = 0; dy < unionSub; dy++) {
            const x10 = x9 * unionSub + dx, y10 = y9 * unionSub + dy;
            const x0 = x10 / unionN, y0 = y10 / unionN, x1 = (x10 + 1) / unionN, y1 = (y10 + 1) / unionN;
            // Verify 17x17 sample points plus slight inward-offset edges so no gap or third-country sliver exists
            let covered = true;
            for (let gx = 0; gx <= 16 && covered; gx++) {
                const px = x0 + (gx / 16) * (x1 - x0);
                for (let gy = 0; gy <= 16 && covered; gy++) {
                    const py = y0 + (gy / 16) * (y1 - y0);
                    const inAny = codes.some(c => ptInMask(parsedMasks[c], px, py));
                    if (!inAny) {
                        // a point lying exactly on a shared border edge may fall on neither side under even-odd; nudge slightly
                        const nudged = codes.some(c =>
                            ptInMask(parsedMasks[c], px + eps, py + eps) || ptInMask(parsedMasks[c], px - eps, py - eps));
                        if (!nudged) covered = false;
                    }
                }
            }
            if (covered) unionCells.push([x10, y10]);
        }
    }
    const union10 = rleCells(unionCells);
    writeFileSync(join(root, 'src/components/Map/topoMasks.ts'), `// generated by scripts/buildTopoMasks.mjs
export const TOPO_MASK_GRID_ZOOM = ${GRID_ZOOM};
export const TOPO_MASK_FINE_ZOOM = ${FINE_ZOOM};
export const TOPO_OTM_UNION_ZOOM = ${UNION_ZOOM};
export const TOPO_MASKS: Record<string, { bounds: [number, number, number, number]; grid: string[]; inside9: number[]; border9: number[] }> = ${JSON.stringify(index)};
export const TOPO_OTM_UNION10: number[] = ${JSON.stringify(union10)};
`);
    const boundsOnly = Object.fromEntries(Object.entries(index).map(([code, { bounds }]) => [code, bounds]));
    writeFileSync(join(root, 'src/components/Map/topoBounds.ts'), `// generated by scripts/buildTopoMasks.mjs
export const TOPO_BOUNDS: Record<string, [number, number, number, number]> = ${JSON.stringify(boundsOnly)};
`);
    console.log(`Updated topoMasks.ts (${Object.keys(index).length} areas, ${unionCells.length} z10 union cells)`);
} finally {
    rmSync(tmp, { recursive: true, force: true });
}
