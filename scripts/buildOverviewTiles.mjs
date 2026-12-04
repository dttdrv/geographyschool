// Builds compact same-origin overview vector tiles (z0-z4) from OpenFreeMap's OpenMapTiles planet:
//   public/data/omt/{z}/{x}/{y}.pbf
//
// OpenFreeMap's low-zoom planet tiles are 500-750 KB gzipped each because every place feature carries
// ~200 translated name:* tags and >1,000 state/province labels that this style never renders at z0-z4.
// Filtering to only the layers, feature classes, and properties (name, name:en, name:bg, name:it) used
// by src/components/Map/mapStyles.ts shrinks z2-z3 tiles by ~20-33x with identical rendering.
// Higher zooms (z5-z14) stream live from OpenFreeMap through src/components/Map/omtProtocol.ts.
//
// Usage: node scripts/buildOverviewTiles.mjs [maxZoom=4]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { brotliCompressSync, constants as zlibConstants } from 'node:zlib';

const require = createRequire(import.meta.url);
const pbfMod = await import('pbf');
const Pbf = pbfMod.default ?? pbfMod.Pbf ?? Object.values(pbfMod)[0];
const { VectorTile } = require('@mapbox/vector-tile');
const vtPbf = require('@maplibre/vt-pbf');

const MAX_ZOOM = Number(process.argv[2] ?? 4);
const PLANET_URL = 'https://tiles.openfreemap.org/planet';
const OUT_DIR = join(new URL('..', import.meta.url).pathname, 'public/data/omt');

// Every source-layer and property referenced by src/components/Map/mapStyles.ts and mapController.ts
const KEEP_KEYS = {
    water: new Set(['brunnel']),
    waterway: new Set(['class', 'brunnel']),
    boundary: new Set(['admin_level', 'maritime', 'disputed']),
    place: new Set(['class', 'rank', 'capital', 'iso_a2', 'name', 'name:en', 'name:bg', 'name:it']),
    water_name: new Set(['class', 'name', 'name:en', 'name:bg', 'name:it']),
};

const CONTINENTS = new Set([
    'Africa', 'Antarctica', 'Asia', 'Europe', 'North America', 'Oceania', 'South America',
]);

function keepFeature(layer, p, z) {
    if (layer === 'water') return p.brunnel !== 'tunnel';
    if (layer === 'waterway') {
        return z >= 4 && (p.class === 'river' || p.class === 'canal') && p.brunnel !== 'tunnel';
    }
    if (layer === 'boundary') {
        if (p.maritime !== 0) return false;
        if (p.admin_level === 2) return true;
        // border-state starts at minzoom 4; keep from z3 so tilted 3D horizons at z4.5 have them too
        if (p.admin_level === 4 && z >= 3) return true;
        return false;
    }
    if (layer === 'water_name') {
        if (p.class === 'ocean') return true;
        if ((p.class === 'sea' || p.class === 'lake') && z >= 2) return true;
        return false;
    }
    if (layer === 'place') {
        if (p.class === 'continent') return z <= 3 && CONTINENTS.has(p['name:en']);
        if (p.class === 'country') return true;
        // label-state starts at minzoom 4.5
        if (p.class === 'state') return z >= 4;
        // label-capital starts at minzoom 3.6; label-city-major (rank <= 4) starts at minzoom 4
        if (p.class === 'city') return z >= 2 && (p.capital === 2 || (p.rank ?? 99) <= 4);
        return false;
    }
    return false;
}

function filterTile(buf, z) {
    const vt = new VectorTile(new Pbf(buf));
    const layers = {};
    for (const [name, layer] of Object.entries(vt.layers)) {
        const keepKeys = KEEP_KEYS[name];
        if (!keepKeys) continue;
        const features = [];
        for (let i = 0; i < layer.length; i++) {
            const f = layer.feature(i);
            if (!keepFeature(name, f.properties, z)) continue;
            const props = {};
            for (const k of keepKeys) {
                if (k in f.properties) props[k] = f.properties[k];
            }
            features.push({
                id: f.id,
                type: f.type,
                properties: props,
                loadGeometry: () => f.loadGeometry(),
            });
        }
        if (!features.length) continue;
        layers[name] = {
            version: layer.version,
            name: layer.name,
            extent: layer.extent,
            length: features.length,
            feature: i => features[i],
        };
    }
    return Buffer.from(vtPbf.fromVectorTileJs({ layers }));
}

const tileJsonRes = await fetch(PLANET_URL);
if (!tileJsonRes.ok) throw new Error(`${PLANET_URL}: HTTP ${tileJsonRes.status}`);
const tileJson = await tileJsonRes.json();
const template = tileJson.tiles[0];

const coords = [];
for (let z = 0; z <= MAX_ZOOM; z++) {
    const n = 1 << z;
    for (let x = 0; x < n; x++) {
        for (let y = 0; y < n; y++) coords.push([z, x, y]);
    }
}

let origTotal = 0;
let rawTotal = 0;
let brTotal = 0;
let doneCount = 0;

async function fetchWithRetry(url) {
    for (let attempt = 1; ; attempt++) {
        try {
            const res = await fetch(url);
            if (res.status === 404 || res.status === 204) return null;
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return Buffer.from(await res.arrayBuffer());
        } catch (err) {
            if (attempt >= 3) throw new Error(`${url}: ${err.message}`);
            await new Promise(r => setTimeout(r, 300 * attempt));
        }
    }
}

const queue = [...coords];
await Promise.all(Array.from({ length: 8 }, async () => {
    while (queue.length) {
        const [z, x, y] = queue.shift();
        const url = template.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
        const raw = await fetchWithRetry(url);
        const slim = raw && raw.length ? filterTile(raw, z) : Buffer.alloc(0);
        const dir = join(OUT_DIR, String(z), String(x));
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, `${y}.pbf`), slim);
        origTotal += raw ? raw.length : 0;
        rawTotal += slim.length;
        brTotal += slim.length ? brotliCompressSync(slim, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 4 } }).length : 0;
        doneCount++;
    }
}));

console.log(
    `Built ${doneCount} overview tiles (z0-z${MAX_ZOOM}) from ${template}: ` +
    `orig raw ${(origTotal / 1e6).toFixed(2)} MB -> slim raw ${(rawTotal / 1e6).toFixed(2)} MB ` +
    `(br4 ${(brTotal / 1e6).toFixed(2)} MB)`
);
