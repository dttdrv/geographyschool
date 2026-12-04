import { addProtocol, type AddProtocolAction } from 'maplibre-gl';
import { createTileCache, type TilePayload } from './tileCache';

// Deduplicates Terrarium DEM tile fetches shared between the 2D relief/hillshade source ('dem')
// and the 3D terrain mesh source ('terrain'), and caches recent tiles in memory across basemap
// and 3D toggles.

export const DEM_PROTOCOL = 'dem';

const cache = createTileCache<ArrayBuffer>({
    maxTiles: 36,
    maxBytes: 6 * 1024 * 1024,
    byteLength: buf => buf.byteLength,
    clone: buf => (buf.byteLength ? buf.slice(0) : new ArrayBuffer(0)),
});

async function fetchDem(url: string, signal: AbortSignal): Promise<TilePayload<ArrayBuffer>> {
    const response = await fetch(url, { mode: 'cors', signal });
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

const load: AddProtocolAction = (params, abortController) => {
    const url = `https://${params.url.slice(DEM_PROTOCOL.length + 3)}`;
    return cache.load(url, s => fetchDem(url, s), { signal: abortController.signal });
};

let registered = false;

export function registerDemProtocol(): void {
    if (registered) return;
    addProtocol(DEM_PROTOCOL, load);
    registered = true;
}
