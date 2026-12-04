import { addProtocol, type AddProtocolAction } from 'maplibre-gl';
import { createTileCache, type TilePayload } from './tileCache';

// Routes satellite imagery tiles (EOX Sentinel-2 overview + Esri World Imagery detail) through an
// in-memory LRU cache with ref-counted in-flight dedupe and fast zoom-burst coalescing.
// Preserves HTTP 404 semantics for Esri (?blankTile=false) so MapLibre keeps drawing coarser fallback tiles.

export const SAT_PROTOCOL = 'sat';

class HttpStatusError extends Error {
    status: number;
    constructor(status: number, statusText: string) {
        super(`${status} ${statusText}`);
        this.status = status;
    }
}

const cache = createTileCache<ArrayBuffer>({
    maxTiles: 64,
    maxBytes: 4 * 1024 * 1024,
    byteLength: buf => buf.byteLength,
    clone: buf => buf.slice(0),
});

async function fetchRaster(url: string, signal: AbortSignal): Promise<TilePayload<ArrayBuffer>> {
    const response = await fetch(url, { mode: 'cors', signal });
    if (!response.ok) throw new HttpStatusError(response.status, response.statusText);
    return {
        data: await response.arrayBuffer(),
        cacheControl: response.headers.get('Cache-Control'),
        expires: response.headers.get('Expires'),
    };
}

/** Returns already-cached tile bytes if present (reused by satelliteBuildings without re-fetching). */
export function getCachedSatTile(httpsUrl: string): ArrayBuffer | null {
    return cache.getClone(httpsUrl);
}

/** Prefetches a satellite tile URL into the in-memory LRU cache (used on flyTo and +/- zoom steps). */
export function prefetchSatTile(httpsUrl: string, signal?: AbortSignal): void {
    if (cache.has(httpsUrl)) return;
    void cache.load(httpsUrl, s => fetchRaster(httpsUrl, s), { signal }).catch(() => {});
}

const load: AddProtocolAction = (params, abortController) => {
    const httpsUrl = `https://${params.url.slice(SAT_PROTOCOL.length + 3)}`;
    return cache.load(httpsUrl, s => fetchRaster(httpsUrl, s), { signal: abortController.signal });
};

let registered = false;

export function registerSatProtocol(): void {
    if (registered) return;
    addProtocol(SAT_PROTOCOL, load);
    registered = true;
}
