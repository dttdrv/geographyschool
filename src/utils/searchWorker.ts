/// <reference lib="webworker" />
// FlexSearch index over the bundled GeoNames extracts. Runs in a worker, see searchEngine.ts.
import FlexSearch from 'flexsearch';
import type { GeoLocation, SearchRequest, SearchResponse, SearchResult } from './searchEngine';

/** a place as scripts/compactPlaces.cjs writes it: name, lat * 1e4, lng * 1e4, population, the rest */
type PlaceRow = [string, number, number, number, { a?: string; bg?: string; it?: string; alt?: string[]; cap?: 1 }?];
type PlaceFile = Record<string, PlaceRow[]>; // by ISO 3166-1 alpha-2 country code
interface CountryRow { code: string; lat: number; lng: number; km: number; pop: number }
interface CapitalRow { code: string; name: string; it: string; lat: number; lng: number; pop: number }

const post = (message: SearchResponse) => self.postMessage(message);

const index = new FlexSearch.Index({ tokenize: 'forward', resolution: 7, cache: 100 });
const geoData: GeoLocation[] = [];
// several index entries (one per name) point at one place
const entryToPlace: number[] = [];
const loadedCountries = new Set<string>();
let countryBboxes: Record<string, number[]> = {}; // [minLat, minLng, maxLat, maxLng, chunkCount?]
let view: { lat: number; lng: number; zoom: number } | null = null;
let lastSearch: { id: number; query: string; limit: number } | null = null;

// called again whenever the index grows, so an early search fills in as data arrives
const answer = () => {
    if (lastSearch) post({ type: 'results', id: lastSearch.id, results: search(lastSearch.query, lastSearch.limit) });
};

const TYPE_SCORES: Record<GeoLocation['type'], number> = {
    country: 1000,
    capital: 800,
    city: 500,
    town: 400,
    landmark: 350,
    village: 300
};

const SMALL = new Set<GeoLocation['type']>(['town', 'village']);

const namesOf = (loc: GeoLocation) => [loc.name, loc.nameAlt, loc.nameBg, loc.nameIt, ...(loc.alternateNames ?? [])].filter(Boolean) as string[];

function indexLocations(locations: GeoLocation[]) {
    for (const loc of locations) {
        const place = geoData.push(loc) - 1;
        for (const name of namesOf(loc)) {
            index.add(entryToPlace.length, name);
            entryToPlace.push(place);
        }
    }
}

// the curated capitals, by country: the GeoNames row of the same capital is merged into them
const capitals = new Map<string, GeoLocation>();

function indexPlaceFile(file: PlaceFile, source: string) {
    const fresh: GeoLocation[] = [];
    for (const [country, rows] of Object.entries(file)) {
        rows.forEach(([name, lat, lng, population, extra = {}], i) => {
            // GeoNames keeps places that no longer exist as "(former) ...": nothing to find on today's map
            if (name.startsWith('(')) return;
            const known = extra.cap ? capitals.get(country) : undefined;
            if (known) {
                // already indexed under its English name: only the names it lacked are added
                capitals.delete(country);
                const added = [extra.bg, extra.it, name].filter(n => n && !namesOf(known).includes(n)) as string[];
                known.nameBg ??= extra.bg;
                known.nameIt ??= extra.it;
                for (const n of added) {
                    index.add(entryToPlace.length, n);
                    entryToPlace.push(geoData.indexOf(known));
                }
                return;
            }
            fresh.push({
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
            });
        });
    }
    indexLocations(fresh);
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
            (await Promise.all(urls.map(url => fetchJson<PlaceFile>(url)))).forEach((file, i) => indexPlaceFile(file, `${code}${i}`));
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
    const kept: SearchResult[] = [];
    for (const loc of sorted) {
        const twin = kept.some(other => {
            if (other.name.toLowerCase() !== loc.name.toLowerCase() || other.countryCode !== loc.countryCode) return false;
            const reach = SMALL.has(other.type) && SMALL.has(loc.type) ? 0.05 : 0.5; // degrees
            return Math.abs(other.lat - loc.lat) < reach && Math.abs(other.lng - loc.lng) < reach;
        });
        if (!twin && kept.push(loc) === limit) break;
    }
    return kept;
}

// below this a typo is no likelier than a coincidence ("rim" is inside "Grimsby")
const MIN_LOOSE_LENGTH = 4;

/** edits (a letter wrong, missing, extra, or two swapped) that turn a into b */
function editDistance(a: string, b: string): number {
    let twoBack: number[] = [];
    let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
        const row = [i];
        for (let j = 1; j <= b.length; j++) {
            const same = a[i - 1] === b[j - 1];
            row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (same ? 0 : 1));
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], twoBack[j - 2] + 1);
        }
        twoBack = previous;
        previous = row;
    }
    return previous[b.length];
}

/** the query inside the name, or the start of the name typed with at most maxDist mistakes */
function looseMatch(query: string, target: string, maxDist: number): boolean {
    if (query.length < MIN_LOOSE_LENGTH) return false;
    if (target.includes(query)) return true;
    // a missing or extra letter makes the typed start one shorter or longer than the real one
    return [0, 1, -1].some(extra => editDistance(query, target.slice(0, query.length + extra)) <= maxDist);
}

function search(rawQuery: string, limit: number): SearchResult[] {
    const query = rawQuery.toLowerCase().trim();
    if (!query) return [];
    const results = exactSearch(query, limit);
    if (results.length >= 3) return results;

    const ids = new Set(results.map(r => r.id));
    const maxDist = query.length < 8 ? 1 : 2;
    const loose: SearchResult[] = [];
    for (const loc of geoData) {
        if (ids.has(loc.id)) continue;
        if (namesOf(loc).some(name => looseMatch(query, name.toLowerCase(), maxDist))) {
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
    void loadCountryInView().then(grew => {
        if (grew) answer();
    });
};

(async () => {
    // without the bounding boxes search still works, it just never adds villages on demand
    countryBboxes = await fetchJson<Record<string, number[]>>('/data/villages/_bboxes.json').catch(() => ({}));
    const [curated, countries, capitalRows] = await Promise.all([
        fetchJson<GeoLocation[]>('/data/geoData.json'),
        fetchJson<CountryRow[]>('/data/countryIndex.json'),
        fetchJson<CapitalRow[]>('/data/capitals.json')
    ]);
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
    // first capital of each country: where the GeoNames row of that capital will be merged
    for (const loc of [...curated, ...otherCapitals]) {
        if (loc.type === 'capital' && loc.countryCode && !capitals.has(loc.countryCode)) capitals.set(loc.countryCode, loc);
    }
    indexLocations([...curated, ...otherCapitals, ...indexCountries(curated, countries)]);
    post({ type: 'ready' });
    // the larger tiers arrive after search is already usable
    for (const [url, country] of [['/data/cities/major.json', null], ['/data/villages/bg.json', 'BG']] as const) {
        try {
            indexPlaceFile(await fetchJson<PlaceFile>(url), country ?? 'major');
            if (country) loadedCountries.add(country);
            answer();
        } catch (error) {
            console.warn(`[search] could not load ${url}:`, error);
        }
    }
})().catch(error => post({ type: 'failed', message: String(error) }));
