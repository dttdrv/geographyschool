// Builds the masks that cut each national or regional topographic map at its area's land borders, so it never paints
// over a neighbour (IGN Spain draws Portugal as blank land, GSI draws Korea flat, ICGC draws France from OSM):
//   public/data/topo-masks/<code>.json        the area as [[[lng, lat, lng, lat, ...] ring, ...] polygon, ...]
//   src/components/Map/topoMasks.ts           each mask's box (the bounds of its tile source) and the zoom-7 tiles its
//                                             parts' boxes touch, so a tile far from the country (France's box spans the
//                                             globe) is known empty without downloading the mask
// The area is the country or region widened 1 km into the sea (so its own coast, drawn slightly differently by each map,
// is never cut) minus every other country's land and, for a region, its country's other regions, so land borders are
// the border itself. Countries come from geoBoundaries CGAZ, whose countries share edges without gaps or overlaps;
// regions from geoBoundaries gbOpen, downloaded into the cache folder once (Canada's provinces are 734 MB).
// usage: node scripts/buildTopoMasks.mjs <geoBoundariesCGAZ_ADM0.geojson> <cache folder> [code ...]
//   (only those areas' masks are rebuilt; the index is always rebuilt from every mask file there is)
//   (https://github.com/wmgeolab/geoBoundaries/raw/main/releaseData/CGAZ/geoBoundariesCGAZ_ADM0.geojson, 400 MB)
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { brotliCompressSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [cgaz, cache, ...only] = process.argv.slice(2);
if (!cgaz || !cache) throw new Error('usage: node scripts/buildTopoMasks.mjs <geoBoundariesCGAZ_ADM0.geojson> <cache folder>');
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
await mapshaper(cgaz, '-simplify', `interval=${INTERVAL_METRES}`, 'keep-shapes', '-o', world);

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
const tileX = lng => Math.floor((lng + 180) / 360 * 2 ** GRID_ZOOM);
const tileY = lat => Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** GRID_ZOOM);

// the land to cut out of an area: mapshaper writes no file when nothing is near (Svalbard has no neighbours)
const cut = file => existsSync(file) && JSON.parse(readFileSync(file, 'utf8')).features?.some(f => f.geometry) ? ['-erase', file] : [];

const index = {};
try {
    for (const [code, { country = code, clip, region }] of Object.entries(MASKS).filter(([code]) => !only.length || only.includes(code))) {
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
        const text = JSON.stringify(polygons);
        writeFileSync(join(out, `${code}.json`), text);
        const vertices = polygons.reduce((sum, p) => sum + p.reduce((t, r) => t + r.length / 2, 0), 0);
        console.log(code, `${vertices} vertices`, `${(text.length / 1024).toFixed(0)} KB`, `${(brotliCompressSync(text).length / 1024).toFixed(0)} KB brotli`);
    }
    // every area with a mask file: its box and the zoom-7 tiles its parts' boxes touch
    for (const code of Object.keys(MASKS)) {
        const file = join(out, `${code}.json`);
        if (!existsSync(file)) { console.log(code, 'no mask yet'); continue; }
        const polygons = JSON.parse(readFileSync(file, 'utf8'));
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
        index[code] = { bounds, grid: [...grid].sort() };
    }
    writeFileSync(join(root, 'src/components/Map/topoMasks.ts'), `// generated by scripts/buildTopoMasks.mjs
export const TOPO_MASK_GRID_ZOOM = ${GRID_ZOOM};
export const TOPO_MASKS: Record<string, { bounds: [number, number, number, number]; grid: string[] }> = ${JSON.stringify(index)};
`);
    const boundsOnly = Object.fromEntries(Object.entries(index).map(([code, { bounds }]) => [code, bounds]));
    writeFileSync(join(root, 'src/components/Map/topoBounds.ts'), `// generated by scripts/buildTopoMasks.mjs
export const TOPO_BOUNDS: Record<string, [number, number, number, number]> = ${JSON.stringify(boundsOnly)};
`);
} finally {
    rmSync(tmp, { recursive: true, force: true });
}
