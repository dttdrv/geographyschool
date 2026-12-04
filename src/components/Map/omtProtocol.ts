import { addProtocol, type AddProtocolAction } from 'maplibre-gl';
import { OMT_PLANET_URL, OMT_PROTOCOL, OMT_OVERVIEW_MAX_ZOOM } from './mapMeta';
import { takePrefetchedTile } from './prewarm';
import { createTileCache, type TilePayload } from './tileCache';

// Serves compact same-origin overview tiles (/data/omt/{z}/{x}/{y}.pbf) for z0-z4 and streams
// live OpenFreeMap tiles for z5-z14. Low-zoom OpenFreeMap tiles carry ~200 unused name:* tags
// and >1,000 hidden state labels (500-750 KB gzipped each); the filtered overview tiles are
// ~20-33x smaller and remove the cold-load TileJSON round-trip and external TLS handshake.

const cache = createTileCache<ArrayBuffer>({
    maxTiles: 96,
    maxBytes: 12 * 1024 * 1024,
    byteLength: buf => buf.byteLength,
    clone: buf => (buf.byteLength ? buf.slice(0) : new ArrayBuffer(0)),
});

let tileTemplate: Promise<string> | null = null;

function resolveTileTemplate(): Promise<string> {
    if (!tileTemplate) {
        tileTemplate = fetch(OMT_PLANET_URL)
            .then(async response => {
                if (!response.ok) throw new Error(`${OMT_PLANET_URL}: HTTP ${response.status}`);
                const json = await response.json() as { tiles?: string[] };
                if (!json.tiles?.[0]) throw new Error(`${OMT_PLANET_URL}: missing tiles template`);
                return json.tiles[0];
            });
        // retry on the next tile if an offline/transient failure occurs
        tileTemplate.catch(() => { tileTemplate = null; });
    }
    return tileTemplate;
}

/** Pre-resolves the live OpenFreeMap TileJSON once initial load settles or the user zooms toward z5+. */
export function warmOmtRemote(): void {
    void resolveTileTemplate().catch(() => {});
}

async function fetchTileRaw(z: string, x: string, y: string, signal: AbortSignal): Promise<TilePayload<ArrayBuffer>> {
    if (Number(z) <= OMT_OVERVIEW_MAX_ZOOM) {
        const path = `/data/omt/${z}/${x}/${y}.pbf`;
        const prefetched = takePrefetchedTile(path);
        if (prefetched) {
            const tile = await prefetched;
            if (tile) return tile;
        }
        const response = await fetch(path, { signal });
        if (response.ok) {
            return {
                data: await response.arrayBuffer(),
                cacheControl: response.headers.get('Cache-Control'),
                expires: response.headers.get('Expires'),
            };
        }
    }
    const template = await resolveTileTemplate();
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const url = template.replace('{z}', z).replace('{x}', x).replace('{y}', y);
    const response = await fetch(url, { signal });
    if (response.status === 204 || response.status === 404) {
        return { data: new ArrayBuffer(0), cacheControl: null, expires: null };
    }
    if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
    return {
        data: await response.arrayBuffer(),
        cacheControl: response.headers.get('Cache-Control'),
        expires: response.headers.get('Expires'),
    };
}

/** Prefetches a tile into the in-memory OMT cache (used on flyTo and +/- zoom steps). */
export function prefetchOmtTile(z: number, x: number, y: number, signal?: AbortSignal): void {
    const key = `${z}/${x}/${y}`;
    if (cache.has(key)) return;
    void cache.load(key, s => fetchTileRaw(String(z), String(x), String(y), s), { signal }).catch(() => {});
}

const load: AddProtocolAction = (params, abortController) => {
    const key = params.url.slice(OMT_PROTOCOL.length + 3);
    const [z, x, y] = key.split('/');
    return cache.load(key, s => fetchTileRaw(z, x, y, s), { signal: abortController.signal });
};

let registered = false;

/** Registers omt:// before the map style loads. */
export function registerOmtProtocol(): void {
    if (registered) return;
    addProtocol(OMT_PROTOCOL, load);
    registered = true;
}
