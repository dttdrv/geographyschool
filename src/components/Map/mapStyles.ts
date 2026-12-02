import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';

export type MapStyleId = 'political' | 'satellite' | 'topographic';
export type MapLanguage = 'en' | 'bg' | 'it';

// order is the order of the segmented control
export const MAP_STYLES: Record<MapStyleId, { isDark: boolean }> = {
    political: { isDark: false },
    satellite: { isDark: true },
    topographic: { isDark: false }
};

/** credit lines; a part with a link is shown as one (EOX asks for theirs to link) */
export const ATTRIBUTION: Record<MapStyleId, { text: string; href?: string }[]> = {
    political: [{ text: '© OpenStreetMap · OpenMapTiles · OpenFreeMap · Natural Earth' }],
    satellite: [
        { text: 'EOxCloudless 2024', href: 'https://cloudless.eox.at' },
        { text: ' by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2024) · Esri, Maxar, Earthstar Geographics · © OpenStreetMap' }
    ],
    topographic: [
        { text: '© Mapterhorn', href: 'https://mapterhorn.com/attribution' },
        { text: ' · © OpenStreetMap · OpenMapTiles · OpenFreeMap' }
    ]
};

// keyless sources: OpenFreeMap (vector tiles + glyphs), EOX and Esri imagery, bundled Natural Earth polygons
const TILES = 'https://tiles.openfreemap.org/planet';
const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
// a cloud-free 2024 Sentinel-2 mosaic: even colour from space down to towns (10 m pixels, so it ends at zoom 13);
// CC BY-NC-SA 4.0, which allows a non-commercial educational site with the credit above
const IMAGERY_OVERVIEW = 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg';
// aerial photos for streets and buildings
const IMAGERY_DETAIL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
// keyless Terrarium DEM tiles (global coverage up to z12)
const DEM_TILES = 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp';
const DEM_SOURCE = { type: 'raster-dem' as const, tiles: [DEM_TILES], tileSize: 512, maxzoom: 12, encoding: 'terrarium' as const };
/** the detail photos take over from the mosaic between these zooms */
const DETAIL_FROM = 11.5;
const DETAIL_FULL = 13;

const LAND = '#f5f1e8';
const WATER = '#a8d4ee';
// one tint per Natural Earth MAPCOLOR7 class, so neighbours never share a colour
const TINTS = ['#fad4b0', '#d3e5a4', '#f9e59c', '#d8c8ea', '#f5b8c3', '#a6d9b4', '#eebba2'];
// the same tints mixed 40% towards white
const TINTS_HOVER = ['#fce5d0', '#e5efc8', '#fbefc4', '#e8def2', '#f9d4db', '#cae8d2', '#f5d6c7'];

/** label and line colours that depend on the basemap underneath */
export const INK: Record<MapStyleId, { text: string; halo: string; water: string; border: string; background: string; grid: string }> = {
    political: { text: '#2a2733', halo: 'rgba(255,255,255,0.9)', water: '#2f6f9f', border: '#6d5f78', background: LAND, grid: '#3a3550' },
    satellite: { text: '#ffffff', halo: 'rgba(0,0,0,0.75)', water: '#cfe8ff', border: '#ffffff', background: '#0a1420', grid: '#ffffff' },
    topographic: { text: '#23202a', halo: 'rgba(255,255,255,0.92)', water: '#235f8e', border: '#5c4b5e', background: '#c8dca8', grid: '#3a3550' }
};

const tint = (set: string[]): ExpressionSpecification =>
    ['match', ['get', 'color'], 1, set[0], 2, set[1], 3, set[2], 4, set[3], 5, set[4], 6, set[5], 7, set[6], LAND];

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

const graticule = (): FeatureCollection => {
    const features: FeatureCollection['features'] = [];
    const line = (value: number, coordinates: number[][]) =>
        features.push({ type: 'Feature', properties: { value: `${value}°` }, geometry: { type: 'LineString', coordinates } });
    for (let lng = -180; lng <= 180; lng += 10) line(lng, [[lng, -85], [lng, 0], [lng, 85]]);
    for (let lat = -80; lat <= 80; lat += 10) line(lat, Array.from({ length: 37 }, (_, i) => [-180 + i * 10, lat]));
    return { type: 'FeatureCollection', features };
};

export const textField = (lang: MapLanguage): ExpressionSpecification =>
    ['coalesce', ['get', `name:${lang}`], ['get', 'name:en'], ['get', 'name']];

const zoomed = (...stops: number[]): ExpressionSpecification =>
    ['interpolate', ['linear'], ['zoom'], ...stops] as ExpressionSpecification;
const is = (key: string, value: string | number): ExpressionSpecification => ['==', ['get', key], value];
const oneOf = (key: string, ...values: string[]): ExpressionSpecification => ['match', ['get', key], values, true, false];
const all = (...filters: ExpressionSpecification[]): ExpressionSpecification => ['all', ...filters];

const land = (id: string, layer: string, filter: ExpressionSpecification | null, color: string, minzoom: number, opacity: number): LayerSpecification => ({
    id, type: 'fill', source: 'omt', 'source-layer': layer, minzoom,
    ...(filter && { filter }),
    // no antialiasing: it is a second draw pass per tile for an edge nobody can see at these opacities
    paint: { 'fill-color': color, 'fill-opacity': zoomed(minzoom, 0, minzoom + 1.5, opacity), 'fill-antialias': false }
});

const road = (id: string, classes: string[], minzoom: number, color: string, widths: number[]): LayerSpecification => ({
    id, type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom,
    filter: oneOf('class', ...classes),
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': zoomed(...widths) }
});

/** political-only fills; covered by topographic elevation tints and satellite imagery */
const politicalBaseLayers: LayerSpecification[] = [
    {
        id: 'country-fill', type: 'fill', source: 'countries',
        paint: {
            // the country under the cursor is drawn in the lighter set
            'fill-color': ['case', ['boolean', ['feature-state', 'hover'], false], tint(TINTS_HOVER), tint(TINTS)],
            // the tint is drawn from simplified outlines, so it leaves before they would show
            'fill-opacity': zoomed(6, 1, 8.5, 0),
            // its edges are covered by the border lines and the water
            'fill-antialias': false
        }
    },
    land('land-ice', 'landcover', is('class', 'ice'), '#ffffff', 0, 0.85),
    land('land-wood', 'landcover', oneOf('class', 'wood', 'grass'), '#d3e6c2', 7, 0.6),
    land('land-park', 'park', null, '#c9e3b8', 8, 0.5),
    land('land-residential', 'landuse', is('class', 'residential'), '#e9e2d6', 9, 0.8)
];

/** atlas hypsometric relief + shaded slopes; stay hidden outside topographic so no DEM tiles load */
export const TOPO_HILLSHADE_EXAGGERATION = 0.45;
export const TERRAIN_SOURCE_ID = 'terrain';
export const TERRAIN_EXAGGERATION = 1.5;

const topographicLayers: LayerSpecification[] = [
    {
        id: 'topo-relief', type: 'color-relief', source: 'dem',
        layout: { visibility: 'none' },
        paint: {
            'color-relief-color': [
                'interpolate', ['linear'], ['elevation'],
                -100, '#8fb889',
                0, '#a8cd96',
                120, '#c0dba2',
                280, '#d7e5af',
                550, '#eae7b8',
                900, '#edd6a1',
                1350, '#e5bc85',
                2000, '#d79e6c',
                2800, '#c2815a',
                3700, '#aa6d50',
                4600, '#9e6854',
                5150, '#c7b4a8',
                5700, '#ede9e5',
                6800, '#ffffff'
            ],
            'color-relief-opacity': 0,
            'color-relief-opacity-transition': { duration: 600, delay: 0 }
        }
    },
    {
        id: 'topo-hillshade', type: 'hillshade', source: 'dem',
        layout: { visibility: 'none' },
        paint: {
            // igor leaves flat plains untouched and fades cleanly to transparent at exaggeration 0
            'hillshade-method': 'igor',
            'hillshade-illumination-direction': 315,
            'hillshade-illumination-anchor': 'map',
            'hillshade-shadow-color': 'rgba(42, 52, 74, 0.58)',
            'hillshade-highlight-color': 'rgba(255, 250, 234, 0.45)',
            'hillshade-exaggeration': 0,
            'hillshade-exaggeration-transition': { duration: 600, delay: 0 }
        }
    }
];

/** vector features shared by the political and topographic basemaps; covered by satellite imagery */
const featureLayers: LayerSpecification[] = [
    {
        id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water',
        filter: ['!=', ['get', 'brunnel'], 'tunnel'],
        paint: { 'fill-color': WATER }
    },
    {
        id: 'river', type: 'line', source: 'omt', 'source-layer': 'waterway', minzoom: 5,
        filter: all(oneOf('class', 'river', 'canal'), ['!=', ['get', 'brunnel'], 'tunnel']),
        layout: { 'line-cap': 'round' },
        paint: { 'line-color': WATER, 'line-width': zoomed(5, 0.6, 9, 1.6, 14, 4) }
    },
    {
        id: 'stream', type: 'line', source: 'omt', 'source-layer': 'waterway', minzoom: 12,
        filter: oneOf('class', 'stream', 'ditch', 'drain'),
        paint: { 'line-color': WATER, 'line-width': 1 }
    },
    land('building', 'building', null, '#ddd5c8', 14, 1),
    {
        id: 'rail', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 10,
        filter: is('class', 'rail'),
        paint: { 'line-color': '#b5adba', 'line-width': 1, 'line-dasharray': [4, 3] }
    },
    road('road-minor', ['minor', 'service'], 12, '#ffffff', [12, 0.6, 16, 5]),
    road('road-secondary', ['secondary', 'tertiary'], 9, '#ffffff', [9, 0.6, 12, 2, 16, 8]),
    road('road-major', ['motorway', 'trunk', 'primary'], 6, '#f2c078', [6, 0.5, 10, 1.8, 16, 10])
];

export const POLITICAL_BASE_LAYER_IDS = politicalBaseLayers.map(layer => layer.id);
export const TOPO_LAYER_IDS = topographicLayers.map(layer => layer.id);
export const FEATURE_LAYER_IDS = featureLayers.map(layer => layer.id);
export const POLITICAL_LAYER_IDS = [...POLITICAL_BASE_LAYER_IDS, ...FEATURE_LAYER_IDS];

const BORDER_WIDTH = zoomed(1, 0.7, 6, 1.5, 10, 2.2);

const boundary = (id: string, filter: ExpressionSpecification, extra: Partial<LayerSpecification> = {}): LayerSpecification => ({
    id, type: 'line', source: 'omt', 'source-layer': 'boundary',
    filter: all(filter, is('maritime', 0)),
    layout: { 'line-join': 'round' },
    paint: { 'line-color': INK.political.border, 'line-width': BORDER_WIDTH, 'line-opacity': 0.75 },
    ...extra
} as LayerSpecification);

const label = (
    id: string, layer: string, filter: ExpressionSpecification,
    opts: { min?: number; max?: number; sortKey?: ExpressionSpecification; size: number | ExpressionSpecification; font?: string; upper?: boolean; spacing?: number; halo?: number; opacity?: number | ExpressionSpecification; icon?: string; water?: boolean; width?: number }
): LayerSpecification => ({
    id, type: 'symbol', source: 'omt', 'source-layer': layer, filter,
    ...(opts.min !== undefined && { minzoom: opts.min }),
    ...(opts.max !== undefined && { maxzoom: opts.max }),
    metadata: { water: Boolean(opts.water) },
    layout: {
        'text-field': textField('en'),
        'text-font': [opts.font ?? 'Noto Sans Regular'],
        'text-size': opts.size,
        'text-max-width': opts.width ?? 8,
        'text-letter-spacing': opts.spacing ?? 0,
        'text-transform': opts.upper ? 'uppercase' : 'none',
        ...(opts.sortKey && { 'symbol-sort-key': opts.sortKey }),
        ...(opts.icon && {
            'icon-image': opts.icon,
            'text-variable-anchor': ['left', 'right', 'top', 'bottom'],
            'text-radial-offset': 0.55,
            'text-justify': 'auto'
        })
    },
    paint: {
        'text-color': opts.water ? INK.political.water : INK.political.text,
        'text-halo-color': INK.political.halo,
        'text-halo-width': opts.halo ?? 1.5,
        ...(opts.opacity !== undefined && { 'text-opacity': opts.opacity })
    }
});

const place = (cls: string) => is('class', cls);
const rank: ExpressionSpecification = ['coalesce', ['get', 'rank'], 99];
const rankUpTo = (max: number): ExpressionSpecification => ['<=', rank, max];
// the tiles rank these like their neighbours, which lets "MONACO" crowd out "FRANCE" on a world view
const isMicrostate: ExpressionSpecification = ['match', ['get', 'iso_a2'], ['AD', 'GI', 'LI', 'MC', 'SM', 'VA'], true, false];
const countryLabel = { font: 'Noto Sans Bold', upper: true, spacing: 0.08, halo: 2, width: 7, sortKey: rank };

// ordered least to most important: later layers win label collisions
const labelLayers: LayerSpecification[] = [
    label('label-village', 'place', oneOf('class', 'village', 'hamlet', 'suburb'), { min: 11, size: 11, halo: 1, opacity: 0.9 }),
    label('label-peak', 'mountain_peak', rankUpTo(2), { min: 8, size: 10.5, font: 'Noto Sans Italic', halo: 1, opacity: 0.85 }),
    label('label-town', 'place', place('town'), { min: 8, size: zoomed(8, 10.5, 13, 14), halo: 1.2, icon: 'dot' }),
    label('label-city', 'place', all(place('city'), ['!=', ['get', 'capital'], 2]), { min: 6, size: zoomed(6, 11, 12, 17), icon: 'dot' }),
    label('label-city-major', 'place', all(place('city'), ['!=', ['get', 'capital'], 2], rankUpTo(4)), { min: 4, max: 6, size: 11, icon: 'dot' }),
    label('label-capital', 'place', all(place('city'), is('capital', 2)), { min: 3.6, size: zoomed(4, 11, 12, 18), font: 'Noto Sans Bold', icon: 'capital' }),
    label('label-state', 'place', place('state'), { min: 4.5, max: 9, size: zoomed(4.5, 10, 8, 13), upper: true, spacing: 0.12, opacity: 0.65 }),
    label('label-sea', 'water_name', oneOf('class', 'sea', 'lake'), { min: 3, size: zoomed(3, 11, 6, 15), font: 'Noto Sans Italic', spacing: 0.12, water: true, width: 6 }),
    label('label-ocean', 'water_name', place('ocean'), { max: 6, size: zoomed(1, 13, 4, 19), font: 'Noto Sans Italic', upper: true, spacing: 0.3, water: true, width: 6 }),
    label('label-microstate', 'place', all(place('country'), isMicrostate), { ...countryLabel, min: 5.5, max: 11, size: zoomed(5.5, 10, 9, 14) }),
    label('label-country', 'place', all(place('country'), ['!', isMicrostate]), {
        ...countryLabel, min: 1.5, max: 9,
        size: ['interpolate', ['linear'], ['zoom'], 2, ['step', ['coalesce', ['get', 'rank'], 6], 12, 2, 10.5, 4, 9.5], 6, ['step', ['coalesce', ['get', 'rank'], 6], 20, 2, 17, 4, 14]]
    }),
    // OSM also tags supercontinents ("Afro-Eurasia") as continents
    label('label-continent', 'place', all(place('continent'), oneOf('name:en', 'Africa', 'Antarctica', 'Asia', 'Europe', 'North America', 'Oceania', 'South America')), { max: 2.5, size: 15, font: 'Noto Sans Bold', upper: true, spacing: 0.25, halo: 2, opacity: zoomed(1.5, 1, 2.5, 0) })
];

export const BORDER_LAYER_IDS = ['border-state', 'border-country', 'border-disputed'];
/** each with the opacity it has while the satellite basemap is on */
export const SATELLITE_LAYERS: [string, number | ExpressionSpecification][] = [
    ['satellite-overview', 1],
    ['satellite', zoomed(DETAIL_FROM, 0, DETAIL_FULL, 1)]
];
export const LABEL_LAYER_IDS = labelLayers.map(layer => layer.id);
export const WATER_LABEL_IDS = ['label-sea', 'label-ocean'];
/** layers a searched place can be snapped to */
export const SETTLEMENT_LABEL_IDS = ['label-capital', 'label-city', 'label-city-major', 'label-town', 'label-village'];

export const mapStyle: StyleSpecification = {
    version: 8,
    glyphs: GLYPHS,
    // starts as flat Mercator: the globe (see setGlobe) measured about 3x the GPU work per frame while panning
    sources: {
        omt: { type: 'vector', url: TILES },
        countries: { type: 'geojson', data: '/data/countries.json', promoteId: 'iso' },
        'satellite-overview': { type: 'raster', tiles: [IMAGERY_OVERVIEW], tileSize: 256, maxzoom: 13 },
        satellite: { type: 'raster', tiles: [IMAGERY_DETAIL], tileSize: 256, maxzoom: 19 },
        // separate DEM sources for 2D relief/hillshade and 3D terrain mesh, as MapLibre recommends
        dem: { ...DEM_SOURCE },
        [TERRAIN_SOURCE_ID]: { ...DEM_SOURCE },
        graticule: { type: 'geojson', data: graticule() },
        admin: { type: 'geojson', data: EMPTY },
        ruler: { type: 'geojson', data: EMPTY }
    },
    layers: [
        { id: 'background', type: 'background', paint: { 'background-color': LAND } },
        ...politicalBaseLayers,
        ...topographicLayers,
        ...featureLayers,
        // each drawn only over the zooms where it shows
        { id: 'satellite-overview', type: 'raster', source: 'satellite-overview', maxzoom: DETAIL_FULL, layout: { visibility: 'none' }, paint: { 'raster-opacity': 0, 'raster-opacity-transition': { duration: 600, delay: 0 }, 'raster-fade-duration': 200 } },
        { id: 'satellite', type: 'raster', source: 'satellite', minzoom: DETAIL_FROM, layout: { visibility: 'none' }, paint: { 'raster-opacity': 0, 'raster-opacity-transition': { duration: 600, delay: 0 }, 'raster-fade-duration': 200 } },
        { id: 'admin-fill', type: 'fill', source: 'admin', paint: { 'fill-color': '#e11d48', 'fill-opacity': 0.06 } },
        { id: 'admin-line', type: 'line', source: 'admin', paint: { 'line-color': '#e11d48', 'line-width': 1.6, 'line-dasharray': [2, 2] } },
        boundary('border-state', is('admin_level', 4), {
            minzoom: 4,
            paint: { 'line-color': INK.political.border, 'line-width': zoomed(4, 0.6, 8, 1.2, 12, 1.8), 'line-opacity': 0.55, 'line-dasharray': [4, 2] }
        }),
        boundary('border-country', all(is('admin_level', 2), ['!=', ['get', 'disputed'], 1])),
        boundary('border-disputed', all(is('admin_level', 2), is('disputed', 1)), {
            paint: { 'line-color': INK.political.border, 'line-width': BORDER_WIDTH, 'line-opacity': 0.75, 'line-dasharray': [3, 2] }
        }),
        { id: 'graticule-line', type: 'line', source: 'graticule', layout: { visibility: 'none' }, paint: { 'line-color': INK.political.grid, 'line-opacity': 0, 'line-width': 0.8 } },
        {
            id: 'graticule-label', type: 'symbol', source: 'graticule',
            layout: { visibility: 'none', 'symbol-placement': 'line', 'symbol-spacing': 420, 'text-field': ['get', 'value'], 'text-size': 10.5, 'text-offset': [0, 0.9], 'text-font': ['Noto Sans Regular'] },
            paint: { 'text-color': INK.political.grid, 'text-halo-color': INK.political.halo, 'text-halo-width': 1.5 }
        },
        ...labelLayers,
        // a white casing keeps the line readable on both basemaps; the distance is a marker, see mapController
        { id: 'ruler-casing', type: 'line', source: 'ruler', filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 6.5, 'line-opacity': 0.9 } },
        { id: 'ruler-line', type: 'line', source: 'ruler', filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#2563eb', 'line-width': 3 } },
        { id: 'ruler-point', type: 'circle', source: 'ruler', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 5, 'circle-color': '#ffffff', 'circle-stroke-width': 3.5, 'circle-stroke-color': '#2563eb' } }
    ]
};
