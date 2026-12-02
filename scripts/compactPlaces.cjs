/**
 * Last step of the place data pipeline: rewrites what processGeoNames.cjs and
 * processAllCountries.cjs produced into the compact form the search worker reads,
 * and folds in the Bulgarian and Italian names from buildPlaceNames.sh.
 *
 *   { "<ISO2>": [ [name, lat * 1e4, lng * 1e4, population, extras?], ... ] }
 *   extras: { a: ASCII name, bg, it, alt: [other Cyrillic names], cap: 1 for a capital }
 *
 * Files already in this form are left alone, so it can be run again.
 * Run with: node scripts/compactPlaces.cjs
 */
const fs = require('fs');
const path = require('path');

const DATA = path.join(__dirname, '..', 'public', 'data');
const CYRILLIC = /[Ѐ-ӿ]/;
const MAX_ALT = 3;

const namesPath = path.join(DATA, 'placeNames.json');
const placeNames = fs.existsSync(namesPath) ? JSON.parse(fs.readFileSync(namesPath, 'utf8')) : {};
// what the search index does to a name anyway; an ASCII name equal to this adds nothing
const folded = name => name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function compact(file, countryOf) {
    const full = path.join(DATA, file);
    const before = fs.statSync(full).size;
    const places = JSON.parse(fs.readFileSync(full, 'utf8'));
    if (!Array.isArray(places)) return console.log(`${file}: already compact`);

    const byCountry = {};
    for (const place of places) {
        const country = countryOf(place);
        const [bgName = '', itName = ''] = placeNames[place.id] ?? [];
        const cyrillic = (place.alt ?? []).filter(name => CYRILLIC.test(name) && name !== place.n);
        // a Bulgarian place without a tagged Bulgarian name: its first Cyrillic name is taken to be it
        const bg = bgName || (country === 'BG' ? cyrillic[0] : '');
        const alt = cyrillic.filter(name => name !== bg).slice(0, MAX_ALT);

        const extras = {};
        if (place.a && folded(place.a) !== folded(place.n)) extras.a = place.a;
        if (bg) extras.bg = bg;
        if (itName) extras.it = itName;
        if (alt.length) extras.alt = alt;
        if (place.fc === 'PPLC') extras.cap = 1;

        const row = [place.n, Math.round(place.lat * 1e4), Math.round(place.lng * 1e4), place.p || 0];
        if (Object.keys(extras).length) row.push(extras);
        (byCountry[country] ??= []).push(row);
    }
    fs.writeFileSync(full, JSON.stringify(byCountry));
    console.log(`${file}: ${places.length} places, ${(before / 1e6).toFixed(1)} MB -> ${(fs.statSync(full).size / 1e6).toFixed(1)} MB`);
}

compact('cities/major.json', place => place.c);
for (const name of fs.readdirSync(path.join(DATA, 'villages')).sort()) {
    // "cn-3.json" is the third part of China
    const country = /^([a-z]{2})(-\d+)?\.json$/.exec(name)?.[1].toUpperCase();
    if (country) compact(`villages/${name}`, () => country);
}
// folded into the files above
fs.rmSync(namesPath, { force: true });
