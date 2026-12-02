#!/bin/sh
# Rebuilds public/data/placeNames.json: the Bulgarian and Italian names of the places search knows
# (cities/major.json, villages/bg.json), from the GeoNames alternate names table (CC BY 4.0).
# Downloads about 200 MB into a temporary directory and removes it.
# usage: scripts/buildPlaceNames.sh
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -r "$tmp"' EXIT
curl -fsSL -o "$tmp/alt.zip" https://download.geonames.org/export/dump/alternateNamesV2.zip
# columns: id, geonameid, language, name, preferred, short, colloquial, historic
unzip -p "$tmp/alt.zip" alternateNamesV2.txt \
  | awk -F'\t' '($3 == "bg" || $3 == "it") && $7 != "1" && $8 != "1"' > "$tmp/names.tsv"
node - "$tmp/names.tsv" "$root/public/data" <<'EOF'
const { readFileSync, writeFileSync } = require('node:fs');
const [, , tsv, data] = process.argv;
const places = new Map();
for (const file of ['cities/major.json', 'villages/bg.json']) {
    for (const place of JSON.parse(readFileSync(`${data}/${file}`, 'utf8'))) places.set(place.id, place.n);
}
const LANG = { bg: 0, it: 1 };
const names = {};
const preferred = new Set();
for (const line of readFileSync(tsv, 'utf8').split('\n')) {
    const [, id, lang, name, isPreferred] = line.split('\t');
    if (!places.has(id)) continue;
    const key = `${id}:${lang}`;
    const row = names[id] ??= ['', ''];
    // the preferred name wins, otherwise the first one listed
    if (preferred.has(key) || (row[LANG[lang]] && isPreferred !== '1')) continue;
    row[LANG[lang]] = name;
    if (isPreferred === '1') preferred.add(key);
}
// a name equal to the one the place already has says nothing new
for (const [id, row] of Object.entries(names)) {
    for (const i of [0, 1]) if (row[i] === places.get(id)) row[i] = '';
    if (!row[0] && !row[1]) delete names[id];
}
writeFileSync(`${data}/placeNames.json`, JSON.stringify(names));
console.log(`${Object.keys(names).length} of ${places.size} places have a Bulgarian or Italian name`);
EOF
