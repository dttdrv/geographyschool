import { addProtocol, type AddProtocolAction } from 'maplibre-gl';
import { Protocol } from 'pmtiles';
import { createTileCache } from './tileCache';

const cache = createTileCache<Uint8Array>({
    maxTiles: 48,
    maxBytes: 12 * 1024 * 1024,
    byteLength: data => data.byteLength,
    clone: data => data.slice(),
});

let registered = false;

/** Registers pmtiles:// with LRU caching and in-flight dedupe so overscaled 3D zooms never re-fetch S3 ranges. */
export function ensurePmtilesProtocol(): void {
    if (registered) return;
    const protocol = new Protocol();
    const load: AddProtocolAction = (params, abortController) => {
        const key = params.url;
        // TileJSON metadata requests (no /{z}/{x}/{y} suffix) pass straight through
        if (!/\/\d+\/\d+\/\d+$/.test(key)) {
            return protocol.tile(params, abortController);
        }
        return cache.load(
            key,
            async signal => {
                const controller = new AbortController();
                const onAbort = () => controller.abort();
                if (signal.aborted) controller.abort();
                else signal.addEventListener('abort', onAbort, { once: true });
                try {
                    const res = await protocol.tile(params, controller);
                    const raw = res.data;
                    const bytes = raw instanceof Uint8Array
                        ? raw
                        : raw instanceof ArrayBuffer
                            ? new Uint8Array(raw)
                            : new Uint8Array(0);
                    return { data: bytes, cacheControl: res.cacheControl, expires: res.expires };
                } finally {
                    signal.removeEventListener('abort', onAbort);
                }
            },
            { signal: abortController.signal },
        );
    };

    addProtocol('pmtiles', load);
    registered = true;
}
