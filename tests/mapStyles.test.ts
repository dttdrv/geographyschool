// run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import {
    ADMIN_LABEL_LAYER_ID,
    ATTRIBUTION,
    BUILDING_3D_LAYER_ID,
    BUILDING_3D_STYLE,
    DEM_TILES,
    FEATURE_LAYER_IDS,
    INK,
    MAP_STYLES,
    TERRAIN_EXAGGERATION,
    TERRAIN_SOURCE_ID,
    TOPO_HILLSHADE_EXAGGERATION,
    TOPO_LAYER_IDS,
    TOPO_OVERVIEW_LAYER_IDS,
    TOPO_RASTER_LAYER_IDS,
    TOPO_RELIEF_OPACITY,
    RELIEF_SHADE_LAYER_ID,
    ADMIN_TEXT,
    ADMIN_HALO,
    mapStyle,
    type MapStyleId
} from '../src/components/Map/mapStyles.ts';
import { translations, type SupportedLanguage } from '../src/utils/translations.ts';

test('mapStyle passes the MapLibre style specification validator', () => {
    const errors = validateStyleMin(mapStyle);
    assert.deepEqual(errors, []);
});

test('basemap registry order, attribution, ink, 3D building styles, and translations are complete', () => {
    const ids = Object.keys(MAP_STYLES) as MapStyleId[];
    assert.deepEqual(ids, ['political', 'satellite', 'topographic']);
    assert.equal(MAP_STYLES.topographic.isDark, false);

    for (const id of ids) {
        assert.ok(ATTRIBUTION[id].length > 0, `missing attribution for ${id}`);
        assert.ok(INK[id].text && INK[id].halo && INK[id].border, `missing ink for ${id}`);
        assert.ok(BUILDING_3D_STYLE[id].color.startsWith('#'), `missing 3D building color for ${id}`);
        assert.ok(BUILDING_3D_STYLE[id].opacity > 0 && BUILDING_3D_STYLE[id].opacity <= 1, `invalid 3D building opacity for ${id}`);
    }

    const topoText = ATTRIBUTION.topographic.map(part => part.text).join('');
    for (const credit of ['OpenTopoMap', 'swisstopo', 'IGN', 'basemap.at', 'USGS', 'BGMountains', 'Mapterhorn', 'OpenStreetMap']) {
        assert.ok(topoText.includes(credit), `missing topographic attribution for ${credit}`);
    }

    for (const lang of ['en', 'bg', 'it'] as SupportedLanguage[]) {
        for (const id of ids) assert.ok(translations[lang].layers[id].length > 0, `missing ${lang}.layers.${id}`);
        assert.ok(translations[lang].overlays.terrain3d.length > 0, `missing ${lang}.overlays.terrain3d`);
    }
});

test('political basemap has pure white land, blue water, and no country fill or hover source', () => {
    assert.equal(INK.political.background, '#ffffff');
    const bg = mapStyle.layers.find(layer => layer.id === 'background');
    assert.equal(bg?.type, 'background');
    assert.equal(bg.paint?.['background-color'], '#ffffff');

    const water = mapStyle.layers.find(layer => layer.id === 'water');
    assert.equal(water?.type, 'fill');
    assert.ok(typeof water.paint?.['fill-color'] === 'string' && water.paint['fill-color'] !== '#ffffff');

    assert.equal('countries' in mapStyle.sources, false, 'countries GeoJSON source must be removed');
    for (const removed of ['country-fill', 'land-ice', 'land-wood', 'land-park', 'land-residential']) {
        assert.equal(mapStyle.layers.some(layer => layer.id === removed), false, `${removed} must not exist on white political map`);
    }
});

test('admin-label displays one red geoBoundaries shapeName per region on a white halo', () => {
    const adminLabel = mapStyle.layers.find(layer => layer.id === ADMIN_LABEL_LAYER_ID);
    assert.ok(adminLabel && adminLabel.type === 'symbol');
    assert.equal(adminLabel.source, 'admin');
    assert.deepEqual(adminLabel.layout?.['text-field'], ['get', 'shapeName']);
    assert.deepEqual(adminLabel.filter, ['==', ['geometry-type'], 'Point']);
    assert.equal(adminLabel.paint?.['text-color'], ADMIN_TEXT);
    assert.equal(adminLabel.paint?.['text-halo-color'], ADMIN_HALO);
    assert.ok(Number(adminLabel.paint?.['text-halo-width']) > 0);
});

test('DEM and topographic raster sources start hidden and national sheets are strictly bounded', () => {
    const dem = mapStyle.sources.dem;
    const terrain = mapStyle.sources[TERRAIN_SOURCE_ID];
    assert.equal(dem.type, 'raster-dem');
    assert.equal(terrain.type, 'raster-dem');
    assert.notEqual(TERRAIN_SOURCE_ID, 'dem');
    assert.equal(dem.tileSize, 512);
    assert.equal(dem.encoding, 'terrarium');
    assert.deepEqual(dem.tiles, [DEM_TILES]);
    assert.equal(terrain.tileSize, 512);
    assert.equal(terrain.encoding, 'terrarium');
    assert.deepEqual(terrain.tiles, dem.tiles);
    assert.ok(TERRAIN_EXAGGERATION > 0);
    assert.ok(TOPO_RELIEF_OPACITY > 0 && TOPO_RELIEF_OPACITY <= 1);
    assert.ok(TOPO_HILLSHADE_EXAGGERATION > 0 && TOPO_HILLSHADE_EXAGGERATION <= 1);

    const otm = mapStyle.sources['topo-otm'];
    assert.equal(otm.type, 'raster');
    assert.equal(otm.maxzoom, 17);

    const nationalSources = ['topo-usgs', 'topo-bg', 'topo-ign', 'topo-swisstopo', 'topo-basemap-at'] as const;
    for (const id of nationalSources) {
        const src = mapStyle.sources[id];
        assert.equal(src.type, 'raster', `${id} must be raster`);
        assert.ok(Array.isArray(src.bounds) && src.bounds.length === 4, `${id} must set country bounds`);
        const [w, s, e, n] = src.bounds;
        assert.ok(w < e && s < n, `${id} bounds must be valid [west, south, east, north]`);
    }

    const byId = new Map(mapStyle.layers.map(layer => [layer.id, layer]));
    const relief = byId.get('topo-relief');
    const hillshade = byId.get('topo-hillshade');
    assert.equal(relief?.type, 'color-relief');
    assert.equal(hillshade?.type, 'hillshade');
    assert.equal(relief.paint?.['color-relief-opacity'], 0);
    assert.equal(hillshade.paint?.['hillshade-exaggeration'], 0);

    for (const id of [...TOPO_LAYER_IDS, BUILDING_3D_LAYER_ID]) {
        const layer = byId.get(id);
        assert.ok(layer, `missing layer ${id}`);
        assert.equal(layer.layout?.visibility, 'none', `${id} must start hidden`);
    }
    for (const id of TOPO_RASTER_LAYER_IDS) {
        const layer = byId.get(id);
        assert.equal(layer?.type, 'raster');
        assert.equal(layer.paint?.['raster-opacity'], 0, `${id} must start at opacity 0`);
    }
});

test('topographic, feature, satellite, 3D building, and label layers are ordered correctly', () => {
    const indexOf = (id: string) => mapStyle.layers.findIndex(layer => layer.id === id);
    const maxTopoOverview = Math.max(...TOPO_OVERVIEW_LAYER_IDS.map(indexOf));
    const minFeature = Math.min(...FEATURE_LAYER_IDS.map(indexOf));
    const maxFeature = Math.max(...FEATURE_LAYER_IDS.map(indexOf));
    const minTopoRaster = Math.min(...TOPO_RASTER_LAYER_IDS.map(indexOf));
    const maxTopoRaster = Math.max(...TOPO_RASTER_LAYER_IDS.map(indexOf));

    assert.ok(indexOf('topo-relief') < indexOf('topo-hillshade'), 'hillshade must shade over color-relief');
    assert.ok(maxTopoOverview < minFeature, 'low-zoom topo relief/hillshade must sit below shared water and roads');
    assert.ok(maxFeature < minTopoRaster, 'detailed topo rasters must cover 2D vector features');
    assert.ok(indexOf('topo-otm') < indexOf('topo-ign'), 'national sheets must sit above worldwide OpenTopoMap');
    assert.ok(indexOf('topo-ign') < indexOf('topo-swisstopo'), 'swisstopo must sit above IGN France');
    assert.ok(indexOf('topo-swisstopo') < indexOf('topo-basemap-at'), 'transparent-edge basemap.at must sit above swisstopo');
    assert.ok(maxTopoRaster < indexOf('satellite-overview'), 'satellite must cover topographic rasters');
    assert.ok(indexOf('satellite') < indexOf(BUILDING_3D_LAYER_ID), '3D buildings must render above satellite and topo rasters');
    assert.ok(indexOf(BUILDING_3D_LAYER_ID) < indexOf('border-country'), 'borders must stay above 3D buildings');
    assert.ok(indexOf('border-country') < indexOf('label-country'), 'labels must stay above borders');
    assert.ok(indexOf('label-country') < indexOf(ADMIN_LABEL_LAYER_ID), 'admin region names must stay legible above background labels');
});

test('3D building extrusion layer uses OpenFreeMap render_height and render_min_height from z13', () => {
    const b3d = mapStyle.layers.find(layer => layer.id === BUILDING_3D_LAYER_ID);
    assert.ok(b3d && b3d.type === 'fill-extrusion');
    assert.equal(b3d.source, 'omt');
    assert.equal(b3d['source-layer'], 'building');
    assert.equal(b3d.minzoom, 13);
    // the height grows from 0 at the layer's first zoom, so buildings rise instead of popping in
    const height = b3d.paint?.['fill-extrusion-height'] as unknown[];
    assert.deepEqual(height.slice(0, 4), ['interpolate', ['linear'], ['zoom'], 13]);
    assert.equal(height[4], 0);
    assert.ok(JSON.stringify(b3d.paint?.['fill-extrusion-height']).includes('render_height'));
    assert.ok(JSON.stringify(b3d.paint?.['fill-extrusion-base']).includes('render_min_height'));
});

test('relief shading for the 3D political map is a hidden grey hillshade under the water', () => {
    const ids = mapStyle.layers.map(layer => layer.id);
    const shade = mapStyle.layers.find(layer => layer.id === RELIEF_SHADE_LAYER_ID);
    assert.ok(shade && shade.type === 'hillshade');
    assert.equal(shade.source, 'dem');
    assert.equal(shade.layout?.visibility, 'none');
    assert.ok(ids.indexOf(RELIEF_SHADE_LAYER_ID) < ids.indexOf('water'));
});
