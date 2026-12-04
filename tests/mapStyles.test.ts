// run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import {
    ADMIN_LABEL_LAYER_ID,
    ATTRIBUTION,
    BUILDING_3D_LAYER_ID,
    BUILDING_3D_LAYER,
    BUILDING_3D_BEFORE,
    BUILDINGS_SOURCE_ID,
    BUILDINGS_SOURCE,
    BUILDING_3D_STYLE,
    TOPO_MAPS,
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
    for (const credit of ['OpenTopoMap', 'Mapterhorn', 'OpenStreetMap']) {
        assert.ok(topoText.includes(credit), `missing topographic attribution for ${credit}`);
    }
    // each official map carries its own credit, shown while it is in view
    for (const [code, { credit }] of Object.entries(TOPO_MAPS)) {
        assert.ok(credit.some(part => part.href) && credit.map(part => part.text).join('').trim(), `${code} needs a linked credit`);
    }

    for (const lang of ['en', 'bg', 'it'] as SupportedLanguage[]) {
        for (const id of ids) assert.ok(translations[lang].layers[id].length > 0, `missing ${lang}.layers.${id}`);
        assert.ok(translations[lang].overlays.terrain3d.length > 0, `missing ${lang}.overlays.terrain3d`);
    }
});

test('political basemap has light grey land at 90% lightness, blue water, and no country fill or hover source', () => {
    assert.equal(INK.political.background, '#e6e6e6');
    const bg = mapStyle.layers.find(layer => layer.id === 'background');
    assert.equal(bg?.type, 'background');
    assert.equal(bg.paint?.['background-color'], '#e6e6e6');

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

    const clipped = Object.keys(TOPO_MAPS).map(code => `topo-${code.toLowerCase()}`);
    for (const id of clipped) {
        const src = mapStyle.sources[id];
        assert.ok(src?.type === 'raster' && src.tiles?.[0].startsWith('topoclip://'), `${id} must be cut at its borders`);
    }
    for (const id of clipped) {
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

    assert.equal(BUILDING_3D_LAYER.layout?.visibility, 'none', 'the 3D building layer must be added hidden');
    for (const id of TOPO_LAYER_IDS) {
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
    for (const code of Object.keys(TOPO_MAPS)) {
        assert.ok(indexOf('topo-otm') < indexOf(`topo-${code.toLowerCase()}`), `${code} must sit above worldwide OpenTopoMap`);
    }
    // a region lies over its country's map
    for (const [country, region] of [['ESP', 'ES-CT'], ['ESP', 'ES-VC'], ['DEU', 'DE-BY'], ['AUS', 'AU-NSW'], ['AUS', 'AU-QLD'], ['AUS', 'AU-TAS'], ['NOR', 'NO-21'], ['NOR', 'NO-22']]) {
        assert.ok(indexOf(`topo-${country.toLowerCase()}`) < indexOf(`topo-${region.toLowerCase()}`), `${region} must lie over ${country}`);
    }
    assert.ok(maxTopoRaster < indexOf('satellite-overview'), 'satellite must cover topographic rasters');
    // the 3D buildings are inserted right under BUILDING_3D_BEFORE when 3D is first turned on
    assert.equal(indexOf(BUILDING_3D_BEFORE), indexOf('satellite') + 1, '3D buildings must render right above satellite and topo rasters');
    assert.ok(indexOf(BUILDING_3D_BEFORE) < indexOf('border-country'), 'borders must stay above 3D buildings');
    assert.ok(indexOf(BUILDING_3D_LAYER_ID) === -1 && !(BUILDINGS_SOURCE_ID in mapStyle.sources), '2D must not load the building archive');
    assert.ok(indexOf('border-country') < indexOf('label-country'), 'labels must stay above borders');
    assert.ok(indexOf('label-country') < indexOf(ADMIN_LABEL_LAYER_ID), 'admin region names must stay legible above background labels');
});

test('3D building extrusion layer uses Overture height, floors and min_height from z13', () => {
    const b3d = BUILDING_3D_LAYER;
    assert.ok(b3d.type === 'fill-extrusion');
    assert.equal(b3d.source, BUILDINGS_SOURCE_ID);
    assert.ok(BUILDINGS_SOURCE.type === 'vector' && BUILDINGS_SOURCE.url?.startsWith('pmtiles://https://'));
    assert.equal(b3d['source-layer'], 'building');
    assert.equal(b3d.minzoom, 13);
    // the height grows from 0 at the layer's first zoom, so buildings rise instead of popping in
    const height = b3d.paint?.['fill-extrusion-height'] as unknown[];
    assert.deepEqual(height.slice(0, 4), ['interpolate', ['linear'], ['zoom'], 13]);
    assert.equal(height[4], 0);
    assert.ok(JSON.stringify(b3d.paint?.['fill-extrusion-height']).includes('"height"'));
    assert.ok(JSON.stringify(b3d.paint?.['fill-extrusion-height']).includes('num_floors'));
    assert.ok(JSON.stringify(b3d.paint?.['fill-extrusion-base']).includes('min_height'));
    // the layer must be valid against the source it is added to
    assert.deepEqual(validateStyleMin({ ...mapStyle, sources: { ...mapStyle.sources, [BUILDINGS_SOURCE_ID]: BUILDINGS_SOURCE }, layers: [...mapStyle.layers, b3d] }), []);
});

test('relief shading for the 3D political map is a hidden grey hillshade under the water', () => {
    const ids = mapStyle.layers.map(layer => layer.id);
    const shade = mapStyle.layers.find(layer => layer.id === RELIEF_SHADE_LAYER_ID);
    assert.ok(shade && shade.type === 'hillshade');
    assert.equal(shade.source, 'dem');
    assert.equal(shade.layout?.visibility, 'none');
    assert.ok(ids.indexOf(RELIEF_SHADE_LAYER_ID) < ids.indexOf('water'));
});

test('every fontstack the style names is served by this site', async () => {
    const { existsSync } = await import('node:fs');
    const fonts = new Set<string>();
    const walk = (value: unknown): void => {
        if (Array.isArray(value)) value.forEach(walk);
        else if (value && typeof value === 'object') {
            for (const [key, inner] of Object.entries(value)) {
                if (key === 'text-font' && Array.isArray(inner)) inner.forEach(font => fonts.add(String(font)));
                else walk(inner);
            }
        }
    };
    walk([...mapStyle.layers, BUILDING_3D_LAYER]);
    assert.ok(fonts.size > 0);
    // a missing fontstack is answered with the page's HTML, which MapLibre cannot parse ("Unimplemented type: 4")
    for (const font of fonts) {
        for (const range of ['0-255', '1024-1279']) {
            assert.ok(existsSync(new URL(`../public/fonts/glyphs/${font}/${range}.pbf`, import.meta.url)), `${font} ${range} is not in public/fonts/glyphs`);
        }
    }
});
