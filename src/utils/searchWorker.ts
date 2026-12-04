/// <reference lib="webworker" />
// FlexSearch index over the bundled GeoNames extracts. Runs in a worker, see searchEngine.ts.
import FlexSearch from 'flexsearch';
import type { GeoLocation, SearchRequest, SearchResponse, SearchResult } from './searchEngine';
import { editDistanceWithin, looseMatch } from './searchMath';

/** a place as scripts/compactPlaces.cjs writes it: name, lat * 1e4, lng * 1e4, population, the rest */
type PlaceRow = [string, number, number, number, { a?: string; bg?: string; it?: string; alt?: string[]; cap?: 1 }?];
type PlaceFile = Record<string, PlaceRow[]>; // by ISO 3166-1 alpha-2 country code
interface CountryRow { code: string; lat: number; lng: number; km: number; pop: number }
interface CapitalRow { code: string; name: string; it: string; lat: number; lng: number; pop: number }

const post = (message: SearchResponse) => self.postMessage(message);

const index = new FlexSearch.Index({ tokenize: 'forward', resolution: 7, cache: 100 });
const geoData: GeoLocation[] = [];
// pre-lowercased names parallel to geoData so typo scans allocate zero arrays or strings
const geoLowerNames: string[][] = [];
// several index entries (one per name) point at one place
const entryToPlace: number[] = [];
const loadedCountries = new Set<string>();
let countryBboxes: Record<string, number[]> = {}; // [minLat, minLng, maxLat, maxLng, chunkCount?]
let view: { lat: number; lng: number; zoom: number } | null = null;
let lastSearch: { id: number; query: string; limit: number; lang: string } | null = null;

// called again whenever the index grows or online results arrive, so an early search fills in
const answer = () => {
    if (!lastSearch) return;
    const { id, query, limit } = lastSearch;
    const local = search(query, limit);
    const found = onlineCache.get(onlineUrl(lastSearch)) ?? [];
    // countries and cities lead; the streets, quarters and sights found online come before the
    // villages that only share their name
    const major = local.filter(loc => !SMALL.has(loc.type));
    const minor = local.filter(loc => SMALL.has(loc.type));
    post({ type: 'results', id, results: distinct([...major, ...found, ...minor], limit) });
};

// ---------- streets, quarters and sights: Photon (komoot's free OpenStreetMap search) ----------
// Nominatim, OpenStreetMap's own server, forbids search-as-you-type; Photon is built for it and asks
// for reasonable use, so a request waits for a pause in typing and answers are kept.
const PHOTON = 'https://photon.komoot.io/api/';
const ONLINE_MIN_LENGTH = 3;
const ONLINE_PAUSE_MS = 250;
const ONLINE_CACHE_SIZE = 200;
const onlineCache = new Map<string, SearchResult[]>();
let onlineTimer = 0;
let onlineRequest: AbortController | null = null;

// the same name on a stop, a station or a post office is noise next to the place itself
const NOISE = new Set(['bus_stop', 'stop', 'stop_position', 'platform', 'station', 'halt', 'tram_stop', 'subway_entrance', 'post_office', 'bus_station']);
const ZOOM_BY_TYPE: Partial<Record<GeoLocation['type'], number>> = { street: 16, district: 14, landmark: 15, village: 13, town: 12, city: 11, country: 5 };
// quarters and sights before streets: a street is usually named after them
const ONLINE_ORDER: Partial<Record<GeoLocation['type'], number>> = { district: 0, landmark: 1, street: 2 };

interface PhotonFeature {
    geometry: { coordinates: [number, number] };
    properties: {
        name?: string; type?: string; osm_type?: string; osm_id?: number; osm_value?: string; countrycode?: string;
        district?: string; locality?: string; city?: string; county?: string; state?: string;
    };
}

function onlineUrl({ query, lang }: { query: string; lang: string }): string {
    const params = new URLSearchParams({ q: query.trim(), limit: '15', lang: lang === 'en' ? 'en' : 'default' });
    // nearer places first: the map's centre, rounded so a small pan reuses the answer
    if (view) {
        params.set('lat', view.lat.toFixed(1));
        params.set('lon', view.lng.toFixed(1));
        params.set('zoom', String(Math.round(Math.min(Math.max(view.zoom, 4), 14))));
    }
    return `${PHOTON}?${params}`;
}

function fromPhoton({ geometry, properties: p }: PhotonFeature): SearchResult | null {
    if (!p.name || (p.osm_value && NOISE.has(p.osm_value))) return null;
    const type: GeoLocation['type'] =
        p.type === 'street' ? 'street'
        : p.type === 'district' || p.type === 'locality' ? 'district'
        : p.type === 'country' ? 'country'
        : p.type === 'city' ? (p.osm_value === 'village' || p.osm_value === 'hamlet' ? 'village' : p.osm_value === 'town' ? 'town' : 'city')
        : 'landmark';
    const context = [...new Set([p.district ?? p.locality, p.city ?? p.county ?? p.state])].filter(part => part && part !== p.name).join(', ');
    // a region (a province, a county) shows best from further out
    const region = p.type === 'state' || p.type === 'county';
    return {
        id: `osm:${p.osm_type}${p.osm_id}`,
        name: p.name,
        type,
        context: context || undefined,
        countryCode: p.countrycode?.toUpperCase(),
        lng: geometry.coordinates[0],
        lat: geometry.coordinates[1],
        zoom: region ? 8 : ZOOM_BY_TYPE[type] ?? 15,
        score: 0
    };
}

/** quarters and sights first, in Photon's order otherwise; one street of each name, the best-ranked
 *  (the nearest to the map), not every town's street of that name */
function sortOnline(found: SearchResult[]): SearchResult[] {
    const streets = new Set<string>();
    return found
        .map((loc, i) => ({ loc, i }))
        .sort((a, b) => (ONLINE_ORDER[a.loc.type] ?? 1) - (ONLINE_ORDER[b.loc.type] ?? 1) || a.i - b.i)
        .map(({ loc }) => loc)
        .filter(loc => {
            if (loc.type !== 'street') return true;
            const key = `${loc.countryCode}:${placeKey(loc.name)}`;
            return !streets.has(key) && Boolean(streets.add(key));
        });
}

function searchOnline() {
    clearTimeout(onlineTimer);
    onlineRequest?.abort();
    if (!lastSearch || lastSearch.query.trim().length < ONLINE_MIN_LENGTH) return;
    const url = onlineUrl(lastSearch);
    if (onlineCache.has(url)) return;
    onlineTimer = self.setTimeout(() => {
        const request = onlineRequest = new AbortController();
        fetch(url, { signal: request.signal })
            .then(response => {
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                return response.json() as Promise<{ features: PhotonFeature[] }>;
            })
            .then(({ features }) => {
                if (onlineCache.size >= ONLINE_CACHE_SIZE) onlineCache.delete(onlineCache.keys().next().value!);
                onlineCache.set(url, sortOnline(features.map(fromPhoton).filter(loc => loc !== null)));
                if (lastSearch && onlineUrl(lastSearch) === url) answer();
            })
            // offline or refused: search still answers from the places it holds
            .catch(error => { if (!request.signal.aborted) console.warn('[search] online:', error); });
    }, ONLINE_PAUSE_MS);
}

const TYPE_SCORES: Record<GeoLocation['type'], number> = {
    continent: 1100,
    ocean: 1050,
    country: 1000,
    capital: 800,
    city: 500,
    town: 400,
    landmark: 350,
    village: 300,
    district: 340,
    street: 320
};

const SMALL = new Set<GeoLocation['type']>(['town', 'village']);

const namesOf = (loc: GeoLocation) => [loc.name, loc.nameAlt, loc.nameBg, loc.nameIt, ...(loc.alternateNames ?? [])].filter(Boolean) as string[];

// the curated capitals, by country: the GeoNames row of the same capital is merged into them
const capitals = new Map<string, { loc: GeoLocation; placeIndex: number }>();

function indexLocations(locations: GeoLocation[]) {
    for (const loc of locations) {
        const place = geoData.push(loc) - 1;
        const names = namesOf(loc);
        geoLowerNames.push(names.map(n => n.toLowerCase()));
        if (loc.type === 'capital' && loc.countryCode && !capitals.has(loc.countryCode)) {
            capitals.set(loc.countryCode, { loc, placeIndex: place });
        }
        for (const name of names) {
            index.add(entryToPlace.length, name);
            entryToPlace.push(place);
        }
    }
}

const INDEX_CHUNK = 2500;
const yieldWorker = () => new Promise<void>(resolve => self.setTimeout(resolve, 0));

async function indexPlaceFile(file: PlaceFile, source: string) {
    let processed = 0;
    for (const [country, rows] of Object.entries(file)) {
        for (let i = 0; i < rows.length; i++) {
            const [name, lat, lng, population, extra = {}] = rows[i];
            // GeoNames keeps places that no longer exist as "(former) ...": nothing to find on today's map
            if (name.startsWith('(')) continue;
            const knownEntry = extra.cap ? capitals.get(country) : undefined;
            if (knownEntry) {
                const { loc: known, placeIndex } = knownEntry;
                // already indexed under its English name: only the names it lacked are added
                capitals.delete(country);
                const existing = namesOf(known);
                const added = [extra.bg, extra.it, name].filter(n => n && !existing.includes(n)) as string[];
                known.nameBg ??= extra.bg;
                known.nameIt ??= extra.it;
                for (const n of added) {
                    index.add(entryToPlace.length, n);
                    entryToPlace.push(placeIndex);
                    geoLowerNames[placeIndex].push(n.toLowerCase());
                }
                continue;
            }
            const loc: GeoLocation = {
                id: `${source}:${country}:${i}`,
                name,
                nameAlt: extra.a,
                nameBg: extra.bg,
                nameIt: extra.it,
                alternateNames: extra.alt,
                type: extra.cap ? 'capital' : population >= 10000 ? 'city' : population >= 1000 ? 'town' : 'village',
                countryCode: country,
                lat: lat / 1e4,
                lng: lng / 1e4,
                population,
                zoom: population > 100000 ? 10 : population > 10000 ? 12 : population > 1000 ? 14 : 15
            };
            const place = geoData.push(loc) - 1;
            const names = namesOf(loc);
            geoLowerNames.push(names.map(n => n.toLowerCase()));
            for (const n of names) {
                index.add(entryToPlace.length, n);
                entryToPlace.push(place);
            }
            // yield periodically so user keystrokes arriving during major.json indexing are answered promptly
            if (++processed % INDEX_CHUNK === 0) await yieldWorker();
        }
    }
}

/** every country, named by the browser in each language; the curated ones keep their aliases ("USA") */
function indexCountries(curated: GeoLocation[], rows: CountryRow[]) {
    const names = { en: new Intl.DisplayNames('en', { type: 'region' }), bg: new Intl.DisplayNames('bg', { type: 'region' }), it: new Intl.DisplayNames('it', { type: 'region' }) };
    const known = new Map(curated.filter(loc => loc.type === 'country').map(loc => [loc.countryCode, loc]));
    for (const loc of known.values()) {
        loc.nameBg ??= names.bg.of(loc.countryCode!);
        loc.nameIt ??= names.it.of(loc.countryCode!);
    }
    // a country can have several rows (France and Clipperton Island): the largest is the country
    const largest = new Map<string, CountryRow>();
    for (const row of rows) if (!known.has(row.code) && row.km >= (largest.get(row.code)?.km ?? 0)) largest.set(row.code, row);
    return [...largest.values()].map((row): GeoLocation => ({
        id: `c-${row.code}`,
        name: names.en.of(row.code) ?? row.code,
        nameBg: names.bg.of(row.code),
        nameIt: names.it.of(row.code),
        type: 'country',
        countryCode: row.code,
        lat: row.lat,
        lng: row.lng,
        population: row.pop,
        // the country spans about 40% of a 1000px-wide map (512px tiles: 78271 m/px at zoom 0)
        zoom: Math.min(9, Math.max(1.5, Math.log2(78271 * Math.cos(row.lat * Math.PI / 180) * 400 / (row.km * 1000 || 1))))
    }));
}

async function fetchJson<T>(url: string): Promise<T> {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    return response.json();
}

/** loads the village files of the country under the map centre; resolves true if the index grew */
async function loadCountryInView(): Promise<boolean> {
    if (!view || view.zoom < 6) return false;
    let grew = false;
    for (const [code, [minLat, minLng, maxLat, maxLng, chunks = 1]] of Object.entries(countryBboxes)) {
        if (loadedCountries.has(code)) continue;
        if (view.lat < minLat || view.lat > maxLat || view.lng < minLng || view.lng > maxLng) continue;
        loadedCountries.add(code);
        const base = `/data/villages/${code.toLowerCase()}`;
        const urls = chunks > 1 ? Array.from({ length: chunks }, (_, i) => `${base}-${i + 1}.json`) : [`${base}.json`];
        try {
            const files = await Promise.all(urls.map(url => fetchJson<PlaceFile>(url)));
            for (let i = 0; i < files.length; i++) await indexPlaceFile(files[i], `${code}${i}`);
            grew = true;
        } catch (error) {
            console.warn(`[search] could not load places for ${code}:`, error);
            loadedCountries.delete(code); // try again on a later search
        }
    }
    return grew;
}

function exactSearch(query: string, limit: number): SearchResult[] {
    // far more hits than shown: one place matches under several names, and importance reorders them
    const entries = index.search(query, { limit: limit * 8 }) as number[];
    const found = new Map<string, SearchResult>();
    entries.forEach((entry, rank) => {
        const loc = geoData[entryToPlace[entry]];
        if (!loc || found.has(loc.id)) return;
        found.set(loc.id, {
            ...loc,
            // text rank first, then how important the place is
            score: (entries.length - rank) * 50
                + TYPE_SCORES[loc.type]
                + (loc.population ? Math.log10(loc.population) * 10 : 0)
                + (namesOf(loc).some(name => name.toLowerCase().startsWith(query)) ? 500 : 0)
                // the city file holds settlements only; the village files also list the districts named after them
                + (loc.id.startsWith('major:') ? 150 : 0)
        });
    });
    return distinct([...found.values()].sort((a, b) => b.score - a.score), limit);
}

/**
 * One city arrives several times: from the curated list, from the city file, and from the village
 * file as the town and as the municipality named after it. The first (best-scored) one stays. Two
 * villages of one name can be real neighbours, so those only merge when they are at the same spot.
 */
function distinct(sorted: SearchResult[], limit: number): SearchResult[] {
    const kept: { loc: SearchResult; keys: string[] }[] = [];
    for (const loc of sorted) {
        const keys = namesOf(loc).map(placeKey);
        const twin = kept.some(other => {
            if (other.loc.countryCode !== loc.countryCode) return false;
            // degrees: villages of one name can be neighbours; a region is far wider than its point
            const reach = SMALL.has(other.loc.type) && SMALL.has(loc.type) ? 0.05 : Math.min(other.loc.zoom, loc.zoom) <= 8 ? 1.5 : 0.5;
            if (Math.abs(other.loc.lat - loc.lat) >= reach || Math.abs(other.loc.lng - loc.lng) >= reach) return false;
            // one name in common, or two spellings of one name for one kind of place ("Sofia", "Sofiya";
            // but the street "Graf Ignatiev" is not the village "Graf Ignatievo")
            return keys.some(key => other.keys.some(k => k === key || (other.loc.type === loc.type && key.length >= 5 && editDistanceWithin(key, k, k.length, 1) <= 1)));
        });
        if (twin) continue;
        kept.push({ loc, keys });
        if (kept.length === limit) break;
    }
    return kept.map(({ loc }) => loc);
}

// words that name what kind of unit a place is rather than which place: "Sofia-Grad" (the city's
// province), "Obshtina Sofia", "Città di Roma" are the place they are named after
const UNIT_WORDS = new Set(['grad', 'oblast', 'obshtina', 'municipality', 'province', 'city', 'citta', 'comune', 'di', 'град', 'област', 'община']);

/** a name reduced to what tells places apart: no accents, case, unit words or punctuation */
function placeKey(name: string): string {
    return name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
        .split(/[^\p{L}\p{N}]+/u).filter(word => word && !UNIT_WORDS.has(word)).join('');
}

function search(rawQuery: string, limit: number): SearchResult[] {
    const query = rawQuery.toLowerCase().trim();
    if (!query) return [];
    const results = exactSearch(query, limit);
    if (results.length >= 3) return results;

    const ids = new Set(results.map(r => r.id));
    const maxDist = query.length < 8 ? 1 : 2;
    const loose: SearchResult[] = [];
    for (let i = 0; i < geoData.length; i++) {
        const loc = geoData[i];
        if (ids.has(loc.id)) continue;
        const lowerNames = geoLowerNames[i];
        let matched = false;
        for (let j = 0; j < lowerNames.length; j++) {
            if (looseMatch(query, lowerNames[j], maxDist)) { matched = true; break; }
        }
        if (matched) {
            loose.push({ ...loc, score: TYPE_SCORES[loc.type] + (loc.population ? Math.log10(loc.population) : 0) });
            // the curated places and the cities come first in geoData, so an early stop keeps the important ones
            if (loose.length >= limit * 6) break;
        }
    }
    return distinct([...results, ...loose.sort((a, b) => b.score - a.score)], limit);
}

self.onmessage = (event: MessageEvent<SearchRequest>) => {
    const message = event.data;
    if (message.type === 'view') {
        view = message;
        return;
    }
    lastSearch = message;
    answer();
    searchOnline();
    void loadCountryInView().then(grew => {
        if (grew) answer();
    });
};

(async () => {
    // fetch all four boot files in one round trip instead of waiting for _bboxes.json first
    const [bboxes, curated, countries, capitalRows] = await Promise.all([
        fetchJson<Record<string, number[]>>('/data/villages/_bboxes.json').catch(() => ({})),
        fetchJson<GeoLocation[]>('/data/geoData.json'),
        fetchJson<CountryRow[]>('/data/countryIndex.json'),
        fetchJson<CapitalRow[]>('/data/capitals.json')
    ]);
    countryBboxes = bboxes;
    // the curated list has the capitals a class asks for first; Natural Earth fills in the rest of the world
    const curatedCapitals = new Set(curated.filter(loc => loc.type === 'capital').map(loc => loc.countryCode));
    const otherCapitals = capitalRows.filter(row => !curatedCapitals.has(row.code)).map((row): GeoLocation => ({
        id: `cap-${row.code}-${row.name}`,
        name: row.name,
        nameIt: row.it && row.it !== row.name ? row.it : undefined,
        type: 'capital',
        countryCode: row.code,
        lat: row.lat,
        lng: row.lng,
        population: row.pop,
        zoom: 11
    }));
    indexLocations([...curated, ...otherCapitals, ...indexCountries(curated, countries)]);
    post({ type: 'ready' });
    // kick off both larger tiers in parallel, indexing each in non-blocking chunks as it arrives
    const tiers = [
        ['/data/cities/major.json', null],
        ['/data/villages/bg.json', 'BG'],
    ] as const;
    const fetched = tiers.map(([url, country]) => ({
        url,
        country,
        promise: fetchJson<PlaceFile>(url),
    }));
    for (const { url, country, promise } of fetched) {
        try {
            await indexPlaceFile(await promise, country ?? 'major');
            if (country) loadedCountries.add(country);
            answer();
        } catch (error) {
            console.warn(`[search] could not load ${url}:`, error);
        }
    }
})().catch(error => post({ type: 'failed', message: String(error) }));
