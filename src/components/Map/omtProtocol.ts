import { addProtocol, type AddProtocolAction } from 'maplibre-gl';
import { OMT_PLANET_URL, OMT_PROTOCOL, OMT_OVERVIEW_MAX_ZOOM } from './mapMeta';
import { takePrefetchedTile } from './prewarm';

// Serves compact same-origin overview tiles (/data/omt/{z}/{x}/{y}.pbf) for z0-z4 and streams
// live OpenFreeMap tiles for z5-z14. Low-zoom OpenFreeMap tiles carry ~200 unused name:* tags
// and >1,000 hidden state labels (500-750 KB gzipped each); the filtered overview tiles are
// ~20-33x smaller and remove the cold-load TileJSON round-trip and external TLS handshake.

const EMPTY = new ArrayBuffer(0);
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

/** Pre-resolves the live OpenFreeMap TileJSON once the user starts zooming toward z5+. */
export function warmOmtRemote(): void {
    void resolveTileTemplate().catch(() => {});
}

async function fetchRemote(z: string, x: string, y: string, signal: AbortSignal) {
    const template = await resolveTileTemplate();
    const url = template.replace('{z}', z).replace('{x}', x).replace('{y}', y);
    const response = await fetch(url, { signal });
    if (response.status === 204 || response.status === 404) return { data: EMPTY };
    if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
    return {
        data: await response.arrayBuffer(),
        cacheControl: response.headers.get('Cache-Control'),
        expires: response.headers.get('Expires'),
    };
}

const load: AddProtocolAction = async (params, abortController) => {
    const [z, x, y] = params.url.slice(OMT_PROTOCOL.length + 3).split('/');
    if (Number(z) <= OMT_OVERVIEW_MAX_ZOOM) {
        const path = `/data/omt/${z}/${x}/${y}.pbf`;
        const prefetched = takePrefetchedTile(path);
        if (prefetched) {
            const tile = await prefetched;
            if (tile) return tile;
        }
        const response = await fetch(path, { signal: abortController.signal });
        if (response.ok) {
            return {
                data: await response.arrayBuffer(),
                cacheControl: response.headers.get('Cache-Control'),
                expires: response.headers.get('Expires'),
            };
        }
    }
    return fetchRemote(z, x, y, abortController.signal);
};

let registered = false;

/** Registers omt:// before the map style loads. */
export function registerOmtProtocol(): void {
    if (registered) return;
    addProtocol(OMT_PROTOCOL, load);
    registered = true;
}
