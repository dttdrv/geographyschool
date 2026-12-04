export interface TilePayload<T> {
    data: T;
    cacheControl?: string | null;
    expires?: string | null;
}

interface InFlight<T> {
    promise: Promise<TilePayload<T>>;
    controller: AbortController;
    waiters: number;
    abortTimer: ReturnType<typeof setTimeout> | null;
}

export interface TileCacheOptions<T> {
    maxTiles: number;
    maxBytes: number;
    abortGraceMs?: number;
    byteLength: (data: T) => number;
    clone: (data: T) => T;
}

/**
 * Bounded LRU cache + ref-counted in-flight deduplication with a short abort grace window.
 * Prevents duplicate fetches across overscaled zoom levels (z14->z18), shared sources (dem/terrain),
 * and rapid abort-then-re-request frames, while cloning payloads before MapLibre transfers them.
 */
export function createTileCache<T>(options: TileCacheOptions<T>) {
    const { maxTiles, maxBytes, abortGraceMs = 80, byteLength, clone } = options;
    const cache = new Map<string, TilePayload<T>>();
    const inFlight = new Map<string, InFlight<T>>();
    let cacheBytes = 0;

    const get = (key: string): TilePayload<T> | null => {
        const entry = cache.get(key);
        if (!entry) return null;
        cache.delete(key);
        cache.set(key, entry);
        return entry;
    };

    const set = (key: string, entry: TilePayload<T>): void => {
        const bytes = byteLength(entry.data);
        if (bytes > maxBytes / 2) return;
        const prev = cache.get(key);
        if (prev) {
            cacheBytes -= byteLength(prev.data);
            cache.delete(key);
        }
        cache.set(key, entry);
        cacheBytes += bytes;
        while (cache.size > maxTiles || cacheBytes > maxBytes) {
            const oldestKey = cache.keys().next().value;
            if (oldestKey === undefined) break;
            const oldest = cache.get(oldestKey)!;
            cacheBytes -= byteLength(oldest.data);
            cache.delete(oldestKey);
        }
    };

    const copy = (entry: TilePayload<T>): TilePayload<T> => ({
        data: clone(entry.data),
        cacheControl: entry.cacheControl ?? null,
        expires: entry.expires ?? null,
    });

    const isAbortError = (err: unknown): boolean =>
        err instanceof Error && err.name === 'AbortError';

    const attachFlight = (
        key: string,
        fetcher: (signal: AbortSignal) => Promise<TilePayload<T>>,
        signal: AbortSignal | undefined,
    ): Promise<TilePayload<T>> => {
        let flight = inFlight.get(key);
        if (flight && flight.controller.signal.aborted) {
            inFlight.delete(key);
            flight = undefined;
        }
        if (!flight) {
            const controller = new AbortController();
            const created: InFlight<T> = {
                promise: null as unknown as Promise<TilePayload<T>>,
                controller,
                waiters: 0,
                abortTimer: null,
            };
            created.promise = fetcher(controller.signal)
                .then(tile => {
                    set(key, tile);
                    return tile;
                })
                .finally(() => {
                    if (created.abortTimer !== null) {
                        clearTimeout(created.abortTimer);
                        created.abortTimer = null;
                    }
                    if (inFlight.get(key) === created) inFlight.delete(key);
                });
            flight = created;
            inFlight.set(key, flight);
        }

        const activeFlight = flight;
        if (activeFlight.abortTimer !== null) {
            clearTimeout(activeFlight.abortTimer);
            activeFlight.abortTimer = null;
        }
        activeFlight.waiters++;

        return new Promise<TilePayload<T>>((resolve, reject) => {
            let settled = false;
            const onAbort = () => {
                if (settled) return;
                settled = true;
                activeFlight.waiters--;
                if (activeFlight.waiters <= 0 && activeFlight.abortTimer === null) {
                    activeFlight.abortTimer = setTimeout(() => {
                        activeFlight.abortTimer = null;
                        if (activeFlight.waiters <= 0) {
                            if (inFlight.get(key) === activeFlight) inFlight.delete(key);
                            activeFlight.controller.abort();
                        }
                    }, abortGraceMs);
                }
                reject(new DOMException('Aborted', 'AbortError'));
            };
            signal?.addEventListener('abort', onAbort, { once: true });

            activeFlight.promise.then(
                tile => {
                    if (settled) return;
                    settled = true;
                    signal?.removeEventListener('abort', onAbort);
                    activeFlight.waiters--;
                    resolve(copy(tile));
                },
                err => {
                    if (settled) return;
                    settled = true;
                    signal?.removeEventListener('abort', onAbort);
                    activeFlight.waiters--;
                    reject(err);
                },
            );
        });
    };

    const load = async (
        key: string,
        fetcher: (signal: AbortSignal) => Promise<TilePayload<T>>,
        opts?: { signal?: AbortSignal }
    ): Promise<TilePayload<T>> => {
        const signal = opts?.signal;

        const cached = get(key);
        if (cached) return copy(cached);
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

        try {
            return await attachFlight(key, fetcher, signal);
        } catch (err) {
            // MapLibre treats AbortError on a live tile as "silently ignore" and leaves the tile stuck loading forever.
            // Never deliver an upstream AbortError while this caller's signal is not aborted.
            if (!isAbortError(err) || signal?.aborted) throw err;
            try {
                return await attachFlight(key, fetcher, signal);
            } catch (retryErr) {
                if (isAbortError(retryErr) && !signal?.aborted) {
                    throw new Error(`Tile fetch aborted upstream: ${key}`);
                }
                throw retryErr;
            }
        }
    };

    return {
        has: (key: string) => {
            if (cache.has(key)) return true;
            const flight = inFlight.get(key);
            return flight !== undefined && !flight.controller.signal.aborted;
        },
        getClone: (key: string): T | null => {
            const entry = get(key);
            return entry ? clone(entry.data) : null;
        },
        load,
    };
}
