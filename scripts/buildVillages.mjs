// Adds public/data/villages/<cc>.json for every GeoNames country that has none yet, in the compact form the search
// worker reads ({ "<ISO2>": [[name, lat*1e4, lng*1e4, population, extras?]] }, see compactPlaces.cjs), and their
// boxes to _bboxes.json, so a village anywhere can be found without the online geocoder. Populated places and
// administrative areas (GeoNames classes P and A, CC BY 4.0), largest first; extras keep the ASCII name and up to
// three Cyrillic names. Countries already in _bboxes.json are left alone, so it can be run again after a failure.
// usage: node scripts/buildVillages.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = join(new URL('..', import.meta.url).pathname, 'public/data/villages');
const MAX_FILE = 15 * 1024 * 1024; // the existing files' chunk size; Pages allows 25 MiB
const CYRILLIC = /[Ѐ-ӿ]/;
const folded = name => name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const tmp = mkdtempSync(join(tmpdir(), 'villages-'));
const bboxesPath = join(dir, '_bboxes.json');
const bboxes = JSON.parse(readFileSync(bboxesPath, 'utf8'));

const info = await (await fetch('https://download.geonames.org/export/dump/countryInfo.txt')).text();
const codes = info.split('\n').filter(l => l && !l.startsWith('#')).map(l => l.split('\t')[0])
    .filter(cc => !bboxes[cc]);
// GeoNames drops a connection now and then: three tries, then the country is reported and skipped
const download = async url => {
    for (let attempt = 1; ; attempt++) {
        try { return await fetch(url); } catch (error) { if (attempt === 3) throw error; }
    }
};

const build = async cc => {
    const response = await download(`https://download.geonames.org/export/dump/${cc}.zip`);
    if (!response.ok) return `${cc}: ${response.status}, skipped`;
    const zip = join(tmp, `${cc}.zip`);
    writeFileSync(zip, Buffer.from(await response.arrayBuffer()));
    const text = execFileSync('unzip', ['-p', zip, `${cc}.txt`], { maxBuffer: 1 << 30 }).toString('utf8');
    rmSync(zip);
    const rows = [];
    for (const line of text.split('\n')) {
        const f = line.split('\t');
        if (f.length < 15 || (f[6] !== 'P' && f[6] !== 'A')) continue;
        const [name, ascii, lat, lng] = [f[1], f[2], Number(f[4]), Number(f[5])];
        if (!name || name.startsWith('(') || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        const extras = {};
        if (ascii && folded(ascii) !== folded(name)) extras.a = ascii;
        const alt = [...new Set(f[3].split(',').filter(n => n && n !== name && CYRILLIC.test(n)))].slice(0, 3);
        if (alt.length) extras.alt = alt;
        const row = [name, Math.round(lat * 1e4), Math.round(lng * 1e4), Number(f[14]) || 0];
        if (Object.keys(extras).length) row.push(extras);
        rows.push(row);
    }
    if (!rows.length) return `${cc}: no places`;
    rows.sort((a, b) => b[3] - a[3]);
    const whole = JSON.stringify({ [cc]: rows });
    const chunks = Math.ceil(whole.length / MAX_FILE);
    const size = Math.ceil(rows.length / chunks);
    for (let i = 0; i < chunks; i++) {
        const name = chunks > 1 ? `${cc.toLowerCase()}-${i + 1}.json` : `${cc.toLowerCase()}.json`;
        writeFileSync(join(dir, name), JSON.stringify({ [cc]: rows.slice(i * size, (i + 1) * size) }));
    }
    // the box that loads this country when the map looks at it: the 0.1st to 99.9th percentile of its places, so a
    // misplaced GeoNames row (an Angolan village at 16.7 N) doesn't make West Africa download Angola
    const edge = (values, q) => values[Math.min(values.length - 1, Math.floor(values.length * q))] / 1e4;
    const lats = rows.map(r => r[1]).sort((p, q) => p - q), lngs = rows.map(r => r[2]).sort((p, q) => p - q);
    const box = [edge(lats, 0.001), edge(lngs, 0.001), edge(lats, 0.999), edge(lngs, 0.999)].map(v => Math.round(v * 1000) / 1000);
    bboxes[cc] = chunks > 1 ? [...box, chunks] : box;
    writeFileSync(bboxesPath, JSON.stringify(bboxes));
    return `${cc}: ${rows.length} places, ${(whole.length / 1e6).toFixed(2)} MB${chunks > 1 ? `, ${chunks} files` : ''}`;
};

const queue = [...codes];
await Promise.all(Array.from({ length: 3 }, async () => {
    for (let cc; (cc = queue.shift());) console.log(await build(cc).catch(error => `${cc}: ${error.message}, skipped`));
}));
writeFileSync(bboxesPath, JSON.stringify(bboxes));
rmSync(tmp, { recursive: true });
console.log(`${codes.length} countries added; ${Object.keys(bboxes).length} in _bboxes.json`);
