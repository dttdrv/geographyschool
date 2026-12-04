import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { OMT_OVERVIEW_MAX_ZOOM } from '../src/components/Map/mapStyles.ts';

const require = createRequire(import.meta.url);
const pbfMod = await import('pbf');
const Pbf = pbfMod.default ?? pbfMod.Pbf ?? Object.values(pbfMod)[0];
const { VectorTile } = require('@mapbox/vector-tile');

test('every z0-z4 overview tile exists in public/data/omt', () => {
    let total = 0;
    for (let z = 0; z <= OMT_OVERVIEW_MAX_ZOOM; z++) {
        const n = 1 << z;
        for (let x = 0; x < n; x++) {
            for (let y = 0; y < n; y++) {
                const path = new URL(`../public/data/omt/${z}/${x}/${y}.pbf`, import.meta.url);
                assert.ok(existsSync(path), `missing overview tile ${z}/${x}/${y}.pbf`);
                total++;
            }
        }
    }
    assert.equal(total, 341);
});

test('z2 Europe overview tile keeps required layers and en/bg/it names without bloat', () => {
    const buf = readFileSync(new URL('../public/data/omt/2/2/1.pbf', import.meta.url));
    assert.ok(buf.length < 60_000, `z2/2/1.pbf unexpectedly large: ${buf.length} bytes`);
    const vt = new VectorTile(new Pbf(buf));

    for (const needed of ['water', 'boundary', 'place', 'water_name']) {
        assert.ok(vt.layers[needed], `missing layer ${needed}`);
    }
    for (const dropped of ['landcover', 'landuse', 'park', 'poi', 'transportation']) {
        assert.equal(vt.layers[dropped], undefined, `unused layer ${dropped} should be stripped at z2`);
    }

    const place = vt.layers.place;
    let foundBg = false;
    let foundIt = false;
    for (let i = 0; i < place.length; i++) {
        const p = place.feature(i).properties;
        assert.notEqual(p.class, 'state', 'state labels are hidden below z4.5 and should be stripped at z2');
        assert.notEqual(p.class, 'province', 'province labels are never rendered');
        if (p['name:bg']) foundBg = true;
        if (p['name:it']) foundIt = true;
        for (const key of Object.keys(p)) {
            assert.ok(
                ['class', 'rank', 'capital', 'iso_a2', 'name', 'name:en', 'name:bg', 'name:it'].includes(key),
                `unexpected property ${key} in place layer`,
            );
        }
    }
    assert.ok(foundBg, 'Bulgarian place names must be preserved');
    assert.ok(foundIt, 'Italian place names must be preserved');
});
