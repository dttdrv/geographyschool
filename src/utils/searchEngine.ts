// Offline place search. The index lives in a worker (searchWorker.ts): building it from
// megabytes of JSON used to freeze the page.

export interface GeoLocation {
    id: string;
    name: string;
    nameAlt?: string;
    nameBg?: string;
    nameIt?: string;
    alternateNames?: string[];
    type: 'continent' | 'ocean' | 'country' | 'capital' | 'city' | 'town' | 'village' | 'landmark' | 'street' | 'district';
    /** where in the country it is (a street's quarter and city), for places found online */
    context?: string;
    countryCode?: string;
    lat: number;
    lng: number;
    population?: number;
    zoom: number;
}

export interface SearchResult extends GeoLocation {
    score: number;
}

export type SearchRequest =
    | { type: 'search'; id: number; query: string; limit: number; lang: string }
    | { type: 'view'; lat: number; lng: number; zoom: number };

export type SearchResponse =
    | { type: 'ready' }
    | { type: 'failed'; message: string }
    | { type: 'results'; id: number; results: SearchResult[] };

let worker: Worker | null = null;
let ready: Promise<void> | null = null;
let latestId = 0;
let onResults: ((results: SearchResult[]) => void) | null = null;
// the map reports where it is before search starts; the worker gets the latest view when it does
let view: SearchRequest | null = null;

/** starts the worker and resolves once the base index (countries, capitals, cities) is searchable */
export function initializeSearchEngine(): Promise<void> {
    ready ??= new Promise<void>((resolve, reject) => {
        worker = new Worker(new URL('./searchWorker.ts', import.meta.url), { type: 'module' });
        if (view) worker.postMessage(view);
        worker.onerror = event => reject(new Error(event.message));
        worker.onmessage = (event: MessageEvent<SearchResponse>) => {
            const message = event.data;
            if (message.type === 'ready') resolve();
            else if (message.type === 'failed') reject(new Error(message.message));
            else if (message.id === latestId) onResults?.(message.results);
        };
    });
    return ready;
}

/**
 * Results arrive through the callback at once from what is indexed, and again each time more
 * data is indexed (the city tiers at startup, the villages of the country in view) and when the
 * streets and quarters found online arrive. A newer search cancels older ones.
 */
export function searchPlaces(query: string, limit: number, lang: string, callback: (results: SearchResult[]) => void) {
    const id = ++latestId;
    onResults = callback;
    void initializeSearchEngine().then(() => worker?.postMessage({ type: 'search', id, query, limit, lang } satisfies SearchRequest));
}

/** tells the worker where the map is, so a search can include the villages of that country */
export function setSearchView(lat: number, lng: number, zoom: number) {
    view = { type: 'view', lat, lng, zoom };
    worker?.postMessage(view);
}
