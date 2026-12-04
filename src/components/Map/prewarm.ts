// Starts MapLibre's module worker and fetches the initial Europe z2 tiles + label glyphs
// in parallel with the lazy MapContainer chunk, collapsing 4 serial round trips into 1 wave
// without delaying index.js / FCP.

interface PrefetchedTile {
    data: ArrayBuffer;
    cacheControl: string | null;
    expires: string | null;
}

const prefetchedTiles = new Map<string, Promise<PrefetchedTile | null>>();
let prewarmedWorker: Worker | null = null;
let prewarmedWorkerUrl: string | null = null;
let started = false;

const INITIAL_TILES = ['/data/omt/2/2/1.pbf', '/data/omt/2/1/1.pbf'];

function preloadGlyph(range: string): void {
    const link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'fetch';
    link.crossOrigin = 'anonymous';
    link.href = `/fonts/glyphs/Noto%20Sans%20Bold/${range}.pbf`;
    document.head.appendChild(link);
}

/** Called from main.tsx once index.js executes: overlaps worker boot + tile/glyph fetches with MapContainer.js. */
export function startMapPrewarm(workerUrl: string): void {
    if (started) return;
    started = true;
    try {
        prewarmedWorkerUrl = new URL(workerUrl, location.href).href;
        prewarmedWorker = new Worker(workerUrl, { type: 'module' });
    } catch {
        prewarmedWorker = null;
        prewarmedWorkerUrl = null;
    }
    for (const url of INITIAL_TILES) {
        const promise = fetch(url)
            .then(async res => {
                if (!res.ok) return null;
                return {
                    data: await res.arrayBuffer(),
                    cacheControl: res.headers.get('Cache-Control'),
                    expires: res.headers.get('Expires'),
                };
            })
            .catch(() => null);
        prefetchedTiles.set(url, promise);
    }
    preloadGlyph('0-255');
    try {
        const saved = localStorage.getItem('language');
        const inferred = navigator.languages?.map(tag => tag.slice(0, 2)).find(c => c === 'en' || c === 'bg' || c === 'it');
        if ((saved ?? inferred) === 'bg') preloadGlyph('1024-1279');
    } catch {
        // storage unavailable
    }
}

/** Consumes a prefetched overview tile once (returns null if not prefetched or failed). */
export function takePrefetchedTile(url: string): Promise<PrefetchedTile | null> | null {
    const pending = prefetchedTiles.get(url);
    if (!pending) return null;
    prefetchedTiles.delete(url);
    return pending;
}

/**
 * Hands MapLibre the already-booted module worker on its first matching `new Worker(url, ...)` call
 * and restores the native Worker constructor immediately.
 */
export function installPrewarmedWorkerHandoff(): void {
    if (!prewarmedWorker || !prewarmedWorkerUrl) return;
    const worker = prewarmedWorker;
    const expected = prewarmedWorkerUrl;
    prewarmedWorker = null;
    prewarmedWorkerUrl = null;
    const NativeWorker = globalThis.Worker;
    let used = false;
    const PatchedWorker = function (this: unknown, url: string | URL, options?: WorkerOptions) {
        if (!used && new URL(String(url), location.href).href === expected) {
            used = true;
            globalThis.Worker = NativeWorker;
            return worker;
        }
        return new NativeWorker(url, options);
    } as unknown as typeof Worker;
    PatchedWorker.prototype = NativeWorker.prototype;
    globalThis.Worker = PatchedWorker;
}
