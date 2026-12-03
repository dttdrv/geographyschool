import { COUNTRIES } from './countries';

export interface CountryOption { code: string; name: string }

const cache = new Map<string, CountryOption[]>();

/**
 * The "Administrative Regions" countries named in a language, Bulgaria (the school's own country) first and the rest
 * by name. Built once per language: the browser's first region-name table costs ~40 ms on a slow phone (measured at
 * 6x CPU slowdown), so warmCountryOptions builds it while the page is idle rather than on the first menu tap.
 */
export function countryOptions(language: string): CountryOption[] {
    let options = cache.get(language);
    if (!options) {
        const names = new Intl.DisplayNames(language, { type: 'region' });
        const collator = new Intl.Collator(language);
        options = COUNTRIES.map(({ code, iso2 }) => ({ code, name: names.of(iso2) ?? iso2 }))
            .sort((a, b) => Number(b.code === 'BGR') - Number(a.code === 'BGR') || collator.compare(a.name, b.name));
        cache.set(language, options);
    }
    return options;
}

/** builds the list when the browser is idle (Safari has no requestIdleCallback: there, a moment after load) */
export function warmCountryOptions(language: string): () => void {
    if ('requestIdleCallback' in window) {
        const handle = requestIdleCallback(() => countryOptions(language), { timeout: 4000 });
        return () => cancelIdleCallback(handle);
    }
    const handle = setTimeout(() => countryOptions(language), 1500);
    return () => clearTimeout(handle);
}
