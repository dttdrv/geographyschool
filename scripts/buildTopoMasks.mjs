// Builds the masks that cut each national topographic map at its country's land borders, so it never paints over a
// neighbour (IGN Spain draws Portugal as blank land, GSI draws Korea flat):
//   public/data/topo-masks/<ISO3>.json        the country's area as [[[lng, lat, lng, lat, ...] ring, ...] polygon, ...]
//   src/components/Map/topoMasks.ts           each mask's box (the bounds of its tile source) and the zoom-7 tiles its
//                                             parts' boxes touch, so a tile far from the country (France's box spans the
//                                             globe) is known empty without downloading the mask
// The area is the country widened 1 km into the sea (so its own coast, drawn slightly differently by each map, is never
// cut) minus every other country's land, so land borders are the border itself. Borders come from geoBoundaries CGAZ,
// whose countries share edges without gaps or overlaps.
// usage: node scripts/buildTopoMasks.mjs <geoBoundariesCGAZ_ADM0.geojson>
//   (https://github.com/wmgeolab/geoBoundaries/raw/main/releaseData/CGAZ/geoBoundariesCGAZ_ADM0.geojson, 400 MB)
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { brotliCompressSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [cgaz] = process.argv.slice(2);
if (!cgaz) throw new Error('usage: node scripts/buildTopoMasks.mjs <geoBoundariesCGAZ_ADM0.geojson>');
const root = new URL('..', import.meta.url).pathname;
const out = join(root, 'public/data/topo-masks');
const tmp = mkdtempSync(join(tmpdir(), 'topo-masks-'));
mkdirSync(out, { recursive: true });

// the countries with a national topographic map; `clip` keeps only the part its service covers
const COUNTRIES = {
    BEL: {}, BGR: {}, CHE: {}, DEU: {}, ESP: {}, FRA: {}, JPN: {}, TWN: {},
    // Alaska's last Aleutians are past the antimeridian
    USA: { clip: [-180, -90, 0, 90] }
};
const SEA_METRES = 1000;
// 10 m: within a pixel up to zoom 14, a few pixels at the national maps' closest zooms
const INTERVAL_METRES = 10;
// the sea edge only has to stay off the coast: simplified well inside the 1 km margin, it costs a fraction of the coast
const SEA_INTERVAL_METRES = 200;

const run = promisify(execFile);
const mapshaper = (...args) => run('npx', ['-y', 'mapshaper@0.6.102', ...args], { maxBuffer: 1 << 26 });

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

const index = {};
for (const [code, { clip }] of Object.entries(COUNTRIES)) {
    const self = join(tmp, `${code}.json`), others = join(tmp, `${code}-others.json`), mask = join(tmp, `${code}-mask.json`);
    await mapshaper(world, '-filter', `shapeGroup == '${code}'`, ...(clip ? ['-clip', `bbox=${clip}`] : []),
        '-buffer', `${SEA_METRES}`, 'units=meters', '-simplify', `interval=${SEA_INTERVAL_METRES}`, '-o', self);
    const [w, s, e, n] = box(JSON.parse(readFileSync(self, 'utf8')));
    await mapshaper(world, '-filter', `shapeGroup != '${code}'`, '-clip', `bbox=${w},${s},${e},${n}`, '-o', others);
    await mapshaper(self, '-erase', others, '-dissolve', '-o', 'precision=0.00001', 'geojson-type=FeatureCollection', mask);
    const polygons = [];
    for (const { geometry } of JSON.parse(readFileSync(mask, 'utf8')).features) {
        if (!geometry) continue;
        const parts = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
        for (const rings of parts) polygons.push(rings.map(ring => ring.flatMap(([x, y]) => [round(x), round(y)])));
    }
    if (!polygons.length) throw new Error(`${code}: empty mask`);
    const text = JSON.stringify(polygons);
    writeFileSync(join(out, `${code}.json`), text);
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
    const vertices = polygons.reduce((sum, p) => sum + p.reduce((t, r) => t + r.length / 2, 0), 0);
    console.log(code, `${vertices} vertices`, `${(text.length / 1024).toFixed(0)} KB`, `${(brotliCompressSync(text).length / 1024).toFixed(0)} KB brotli`, bounds.join(','), `${grid.size} grid tiles`);
}
writeFileSync(join(root, 'src/components/Map/topoMasks.ts'), `// generated by scripts/buildTopoMasks.mjs
export const TOPO_MASK_GRID_ZOOM = ${GRID_ZOOM};
export const TOPO_MASKS: Record<string, { bounds: [number, number, number, number]; grid: string[] }> = ${JSON.stringify(index)};
`);
rmSync(tmp, { recursive: true, force: true });
