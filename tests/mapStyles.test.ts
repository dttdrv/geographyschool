// run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import {
    ATTRIBUTION,
    FEATURE_LAYER_IDS,
    INK,
    MAP_STYLES,
    POLITICAL_BASE_LAYER_IDS,
    TERRAIN_EXAGGERATION,
    TERRAIN_SOURCE_ID,
    TOPO_HILLSHADE_EXAGGERATION,
    TOPO_LAYER_IDS,
    mapStyle,
    type MapStyleId
} from '../src/components/Map/mapStyles.ts';
import { translations, type SupportedLanguage } from '../src/utils/translations.ts';

test('mapStyle passes the MapLibre style specification validator', () => {
    const errors = validateStyleMin(mapStyle);
    assert.deepEqual(errors, []);
});

test('basemap registry order, attribution, ink, and translations are complete', () => {
    const ids = Object.keys(MAP_STYLES) as MapStyleId[];
    assert.deepEqual(ids, ['political', 'satellite', 'topographic']);
    assert.equal(MAP_STYLES.topographic.isDark, false);

    for (const id of ids) {
        assert.ok(ATTRIBUTION[id].length > 0, `missing attribution for ${id}`);
        assert.ok(INK[id].text && INK[id].halo && INK[id].border, `missing ink for ${id}`);
    }

    const mapterhorn = ATTRIBUTION.topographic.find(part => part.href === 'https://mapterhorn.com/attribution');
    assert.equal(mapterhorn?.text, '© Mapterhorn');

    for (const lang of ['en', 'bg', 'it'] as SupportedLanguage[]) {
        for (const id of ids) assert.ok(translations[lang].layers[id].length > 0, `missing ${lang}.layers.${id}`);
        assert.ok(translations[lang].overlays.terrain3d.length > 0, `missing ${lang}.overlays.terrain3d`);
    }
});

test('DEM sources are distinct for 2D relief/hillshade vs 3D terrain and start hidden', () => {
    const dem = mapStyle.sources.dem;
    const terrain = mapStyle.sources[TERRAIN_SOURCE_ID];
    assert.equal(dem.type, 'raster-dem');
    assert.equal(terrain.type, 'raster-dem');
    assert.notEqual(TERRAIN_SOURCE_ID, 'dem');
    assert.equal(dem.tileSize, 512);
    assert.equal(dem.encoding, 'terrarium');
    assert.deepEqual(dem.tiles, ['https://tiles.mapterhorn.com/{z}/{x}/{y}.webp']);
    assert.equal(terrain.tileSize, 512);
    assert.equal(terrain.encoding, 'terrarium');
    assert.deepEqual(terrain.tiles, dem.tiles);
    assert.ok(TERRAIN_EXAGGERATION > 0);
    assert.ok(TOPO_HILLSHADE_EXAGGERATION > 0 && TOPO_HILLSHADE_EXAGGERATION <= 1);

    const byId = new Map(mapStyle.layers.map(layer => [layer.id, layer]));
    const relief = byId.get('topo-relief');
    const hillshade = byId.get('topo-hillshade');
    assert.equal(relief?.type, 'color-relief');
    assert.equal(hillshade?.type, 'hillshade');
    assert.equal(relief.source, 'dem');
    assert.equal(hillshade.source, 'dem');
    assert.equal(relief.layout?.visibility, 'none');
    assert.equal(hillshade.layout?.visibility, 'none');
    assert.equal(relief.paint?.['color-relief-opacity'], 0);
    assert.equal(hillshade.paint?.['hillshade-exaggeration'], 0);
});

test('topographic layers sit above political base fills and below shared water, roads, borders and labels', () => {
    const indexOf = (id: string) => mapStyle.layers.findIndex(layer => layer.id === id);
    const maxPoliticalBase = Math.max(...POLITICAL_BASE_LAYER_IDS.map(indexOf));
    const minTopo = Math.min(...TOPO_LAYER_IDS.map(indexOf));
    const maxTopo = Math.max(...TOPO_LAYER_IDS.map(indexOf));
    const minFeature = Math.min(...FEATURE_LAYER_IDS.map(indexOf));

    assert.ok(maxPoliticalBase < minTopo, 'topo layers must render above political base fills');
    assert.ok(maxTopo < minFeature, 'topo layers must render below water, rivers, roads and buildings');
    assert.ok(indexOf('topo-relief') < indexOf('topo-hillshade'), 'hillshade must shade on top of color-relief');
    assert.ok(indexOf('water') < indexOf('satellite-overview'), 'satellite must cover water and features');
    assert.ok(indexOf('satellite') < indexOf('border-country'), 'borders must stay above all basemaps');
    assert.ok(indexOf('border-country') < indexOf('label-country'), 'labels must stay above borders');
});
