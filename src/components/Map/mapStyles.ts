import type { ExpressionSpecification, LayerSpecification, SourceSpecification, StyleSpecification } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import { TOPO_MASKS } from './topoMasks.ts';

export type MapStyleId = 'political' | 'satellite' | 'topographic';
export type MapLanguage = 'en' | 'bg' | 'it';

// order is the order of the segmented control
export const MAP_STYLES: Record<MapStyleId, { isDark: boolean }> = {
    political: { isDark: false },
    satellite: { isDark: true },
    topographic: { isDark: false }
};

/** credit lines; a part with a link is shown as one (EOX and OGD providers ask for links) */
export type Credit = { text: string; href?: string };

export const ATTRIBUTION: Record<MapStyleId, Credit[]> = {
    political: [{ text: '© OpenStreetMap · OpenMapTiles · OpenFreeMap · 3D buildings ' }, { text: 'Overture Maps', href: 'https://overturemaps.org' }],
    satellite: [
        { text: 'EOxCloudless 2024', href: 'https://cloudless.eox.at' },
        { text: ' by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2024) · Esri, Maxar, Earthstar Geographics · © OpenStreetMap · 3D buildings ' },
        { text: 'Overture Maps', href: 'https://overturemaps.org' }
    ],
    // the official maps' credits join this while they are in view (TOPO_MAPS)
    topographic: [
        { text: '© OpenTopoMap', href: 'https://opentopomap.org' },
        { text: ' (CC-BY-SA) · ' },
        { text: '© Mapterhorn', href: 'https://mapterhorn.com/attribution' },
        { text: ' · © OpenStreetMap · 3D buildings ' },
        { text: 'Overture Maps', href: 'https://overturemaps.org' }
    ]
};

// keyless sources: OpenFreeMap (vector tiles), EOX and Esri imagery, Mapterhorn DEM, and open topographic services
const TILES = 'https://tiles.openfreemap.org/planet';
// label glyphs are served by this site (public/fonts/glyphs, OpenFreeMap's Noto Sans)
const GLYPHS = '/fonts/glyphs/{fontstack}/{range}.pbf';
// a cloud-free 2024 Sentinel-2 mosaic: even colour from space down to towns (10 m pixels, so it ends at zoom 13);
// CC BY-NC-SA 4.0, which allows a non-commercial educational site with the credit above
const IMAGERY_OVERVIEW = 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg';
// aerial photos for streets and buildings
// blankTile=false: where Esri has no photo at a zoom it answers 404 instead of a grey "Map data not yet available"
// tile, so the map keeps drawing the coarser photo above it
export const IMAGERY_DETAIL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?blankTile=false';
// keyless Terrarium DEM tiles (global coverage up to z12)
export const DEM_TILES = 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp';
export const DEM_MAXZOOM = 12;
const DEM_SOURCE = { type: 'raster-dem' as const, tiles: [DEM_TILES], tileSize: 512, maxzoom: DEM_MAXZOOM, encoding: 'terrarium' as const };

// keyless worldwide + national topographic raster tile services
const OTM_TILES = [
    'https://a.tile.opentopomap.org/{z}/{x}/{y}.png',
    'https://b.tile.opentopomap.org/{z}/{x}/{y}.png',
    'https://c.tile.opentopomap.org/{z}/{x}/{y}.png'
];
/** the protocol that cuts a topographic map at its area's land borders (topoClip.ts) */
export const TOPO_CLIP_PROTOCOL = 'topoclip';
/**
 * Official topographic maps above OpenTopoMap, bottom to top, by the code of the area each is cut to (ISO 3166 country
 * or region; masks from scripts/buildTopoMasks.mjs): many paint beyond their area (blank land, grey fill, their own
 * sheets of the neighbours), so every one ends at its area's land borders, and a region lies over its country.
 * maxzoom is each service's deepest level; credit is shown while the map is in view.
 */
export const TOPO_MAPS: Record<string, { tiles: string; maxzoom: number; credit: Credit[] }> = {
    USA: { tiles: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}', maxzoom: 16, credit: [{ text: 'USGS', href: 'https://www.usgs.gov/programs/national-geospatial-program/national-map' }] },
    BGR: { tiles: 'https://bgmtile.kade.si/{z}/{x}/{y}.png', maxzoom: 18, credit: [{ text: 'BGMountains', href: 'https://kade.si' }, { text: ' (CC BY-SA 4.0)' }] },
    FRA: { tiles: 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&FORMAT=image/png&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}', maxzoom: 18, credit: [{ text: '© IGN', href: 'https://www.ign.fr' }] },
    CHE: { tiles: 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/{z}/{x}/{y}.jpeg', maxzoom: 18, credit: [{ text: '© swisstopo', href: 'https://www.swisstopo.admin.ch' }] },
    AUT: { tiles: 'https://mapsneu.wien.gv.at/basemap/geolandbasemap/normal/google3857/{z}/{y}/{x}.png', maxzoom: 18, credit: [{ text: 'basemap.at', href: 'https://www.basemap.at' }, { text: ' (CC BY 4.0)' }] },
    NOR: { tiles: 'https://cache.kartverket.no/v1/wmts/1.0.0/topo/default/webmercator/{z}/{y}/{x}.png', maxzoom: 18, credit: [{ text: '© Kartverket', href: 'https://www.kartverket.no' }, { text: ' (CC BY 4.0)' }] },
    ESP: { tiles: 'https://www.ign.es/wmts/mapa-raster?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=MTN&STYLE=default&FORMAT=image/jpeg&TILEMATRIXSET=GoogleMapsCompatible&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}', maxzoom: 18, credit: [{ text: '© IGN España', href: 'https://www.ign.es' }, { text: ' (CC BY 4.0)' }] },
    JPN: { tiles: 'https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png', maxzoom: 18, credit: [{ text: '国土地理院', href: 'https://maps.gsi.go.jp/development/ichiran.html' }] },
    DEU: { tiles: 'https://sgx.geodatenzentrum.de/wmts_topplus_open/tile/1.0.0/web/default/WEBMERCATOR/{z}/{y}/{x}.png', maxzoom: 18, credit: [{ text: '© ' }, { text: 'BKG', href: 'https://www.bkg.bund.de' }, { text: ' (2026) ' }, { text: 'dl-de/by-2-0', href: 'https://www.govdata.de/dl-de/by-2-0' }] },
    // free for non-commercial use; TomTom's data at the largest scales
    BEL: { tiles: 'https://cartoweb.wmts.ngi.be/1.0.0/topo/default/3857/{z}/{y}/{x}.png', maxzoom: 18, credit: [{ text: '© NGI', href: 'https://www.ngi.be' }, { text: ' · TomTom' }] },
    // open data (Open Government Data License) only at 1:18000 and smaller, which is level 15
    TWN: { tiles: 'https://wmts.nlsc.gov.tw/wmts/EMAP5_OPENDATA/default/GoogleMapsCompatible/{z}/{y}/{x}', maxzoom: 15, credit: [{ text: 'NLSC', href: 'https://maps.nlsc.gov.tw' }, { text: ' (OGDL)' }] },
    CZE: { tiles: 'https://ags.cuzk.gov.cz/arcgis1/rest/services/ZTM_WM/MapServer/tile/{z}/{y}/{x}', maxzoom: 19, credit: [{ text: '© ČÚZK', href: 'https://cuzk.gov.cz' }, { text: ' (CC BY 4.0)' }] },
    SVK: { tiles: 'https://zbgis.skgeodesy.sk/zbgis/rest/services/ZBGIS/MapServer/tile/{z}/{y}/{x}', maxzoom: 18, credit: [{ text: '© GKÚ Bratislava, ÚGKK SR', href: 'https://www.geoportal.sk' }, { text: ' (CC BY 4.0)' }] },
    LUX: { tiles: 'https://wmts1.geoportail.lu/opendata/wmts/topomap/GLOBAL_WEBMERCATOR/{z}/{x}/{y}.png', maxzoom: 19, credit: [{ text: 'ACT geoportail.lu', href: 'https://data.public.lu/fr/datasets/cartes-topographiques-services-wms-et-wmts/' }, { text: ' (CC0)' }] },
    // 1:250 000 national map, to level 12; the states' maps lie over it
    AUS: { tiles: 'https://services.ga.gov.au/gis/rest/services/Topographic_Base_Map/MapServer/tile/{z}/{y}/{x}', maxzoom: 12, credit: [{ text: '© Geoscience Australia', href: 'https://www.ga.gov.au/copyright' }, { text: ' (CC BY 4.0)' }] },
    // the 1:50 000 sheets (Argenmap's "topographic" base is a street map at these zooms)
    ARG: { tiles: 'https://imagenes.ign.gob.ar/geoserver/gwc/service/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=cartas_mosaicos:cartas_50k&STYLE=&FORMAT=image/png&TILEMATRIXSET=EPSG:3857&TILEMATRIX=EPSG:3857:{z}&TILEROW={y}&TILECOL={x}', maxzoom: 15, credit: [{ text: 'Instituto Geográfico Nacional de la República Argentina', href: 'https://www.ign.gob.ar' }] },
    BRA: { tiles: 'https://bdgex.eb.mil.br/mapcache/wmts/1.0.0/ctmmultiescalas_mercator/default/GoogleMapsCompatible/{z}/{y}/{x}.png', maxzoom: 18, credit: [{ text: 'DSG / Exército Brasileiro', href: 'https://geoportal.eb.mil.br' }, { text: ' (CC BY-SA)' }] },
    'NO-21': { tiles: 'https://geodata.npolar.no/arcgis/rest/services/Basisdata/NP_Basiskart_Svalbard_WMTS_3857/MapServer/tile/{z}/{y}/{x}', maxzoom: 15, credit: [{ text: '© Norsk Polarinstitutt', href: 'https://www.npolar.no' }, { text: ' (CC BY 4.0)' }] },
    'NO-22': { tiles: 'https://geodata.npolar.no/arcgis/rest/services/Basisdata/NP_Basiskart_JanMayen_WMTS_3857/MapServer/tile/{z}/{y}/{x}', maxzoom: 16, credit: [{ text: '© Norsk Polarinstitutt', href: 'https://www.npolar.no' }, { text: ' (CC BY 4.0)' }] },
    // shortcut: ICGC's older map service, a tenth of the bytes of its Mapa Base (512 px PNG, ~400 KB a tile); if it is
    // retired its tiles fail and IGN España's map below shows, then move to mapa-base/wmts/topografic/MON3857NW
    'ES-CT': { tiles: 'https://geoserveis.icgc.cat/icc_mapesmultibase/noutm/wmts/topo/GRID3857/{z}/{x}/{y}.jpeg', maxzoom: 19, credit: [{ text: '© ICGC', href: 'https://www.icgc.cat' }, { text: ' (CC BY 4.0)' }] },
    'ES-VC': { tiles: 'https://terramapas.icv.gva.es/mapabase_topografico/wmts/1.0.0/topografico_continuo_epsg3857/default/GMEPSG3857/{z}/{y}/{x}.png', maxzoom: 20, credit: [{ text: '© Institut Cartogràfic Valencià', href: 'https://icv.gva.es' }, { text: ' (CC BY 4.0)' }] },
    'DE-BY': { tiles: 'https://wmtsod1.bayernwolke.de/wmts/by_amtl_karte/smerc/{z}/{x}/{y}', maxzoom: 19, credit: [{ text: '© Bayerische Vermessungsverwaltung', href: 'https://geodaten.bayern.de' }, { text: ' (CC BY 4.0)' }] },
    'IT-BZ': { tiles: 'https://geoservices.buergernetz.bz.it/mapproxy/p_bz-BaseMap/wmts/Basemap-Standard/EPSG_3857/{z}/{x}/{y}.jpeg', maxzoom: 20, credit: [{ text: 'Provincia autonoma di Bolzano', href: 'https://geokatalog.buergernetz.bz.it' }, { text: ' (CC0)' }] },
    'AU-NSW': { tiles: 'https://maps.six.nsw.gov.au/arcgis/rest/services/public/NSW_Topo_Map/MapServer/tile/{z}/{y}/{x}', maxzoom: 16, credit: [{ text: '© Spatial Services NSW', href: 'https://www.spatial.nsw.gov.au' }, { text: ' (CC BY 4.0)' }] },
    'AU-QLD': { tiles: 'https://spatial-gis.information.qld.gov.au/arcgis/rest/services/Basemaps/QldMap_Topo/MapServer/tile/{z}/{y}/{x}', maxzoom: 18, credit: [{ text: '© State of Queensland', href: 'https://www.data.qld.gov.au' }, { text: ' (CC BY 4.0)' }] },
    'AU-TAS': { tiles: 'https://services.thelist.tas.gov.au/arcgis/rest/services/Basemaps/Topographic/MapServer/tile/{z}/{y}/{x}', maxzoom: 18, credit: [{ text: '© State of Tasmania', href: 'https://www.thelist.tas.gov.au' }, { text: ' (CC BY 3.0 AU)' }] },
    'CA-ON': { tiles: 'https://ws.lioservices.lrc.gov.on.ca/arcgis1061a/rest/services/LIO_Cartographic/LIO_Topographic/MapServer/tile/{z}/{y}/{x}', maxzoom: 17, credit: [{ text: 'Contains information licensed under the ' }, { text: 'Open Government Licence – Ontario', href: 'https://www.ontario.ca/page/open-government-licence-ontario' }] }
};
const topoMapId = (code: string) => `topo-${code.toLowerCase()}`;

/** the detail photos take over from the mosaic between these zooms */
const DETAIL_FROM = 11.5;
const DETAIL_FULL = 13;

/** zooms where worldwide OpenTopoMap and national topographic sheets fade in */
const OTM_FROM = 5;
const OTM_MAXZOOM = 17;
const OTM_FULL = 6.5;
export const NATIONAL_TOPO_FROM = 9;
const NATIONAL_TOPO_FULL = 10;

// light grey land (90% lightness: pure white glared) for political outline/contour exercises; sea stays blue
const LAND = '#e6e6e6';
const WATER = '#a8d4ee';

/** label and line colours that depend on the basemap underneath */
export const INK: Record<MapStyleId, { text: string; halo: string; water: string; border: string; background: string; grid: string }> = {
    political: { text: '#2a2733', halo: 'rgba(255,255,255,0.94)', water: '#2f6f9f', border: '#6d5f78', background: LAND, grid: '#3a3550' },
    satellite: { text: '#ffffff', halo: 'rgba(0,0,0,0.75)', water: '#cfe8ff', border: '#ffffff', background: '#0a1420', grid: '#ffffff' },
    topographic: { text: '#24211d', halo: 'rgba(255,252,246,0.92)', water: '#235f8e', border: '#5c4b5e', background: '#e7ecdf', grid: '#3a3550' }
};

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

const topoRasterLayer = (id: string, minzoom: number, maxzoom?: number): LayerSpecification => ({
    id,
    type: 'raster',
    source: id,
    minzoom,
    ...(maxzoom !== undefined && { maxzoom }),
    layout: { visibility: 'none' },
    paint: {
        'raster-opacity': 0,
        'raster-opacity-transition': { duration: 600, delay: 0 },
        'raster-fade-duration': 200
    }
});

/** atlas hypsometric relief + shaded slopes for low-zoom world view (z0-z7.5); stay hidden outside topographic */
export const TOPO_RELIEF_OPACITY = 0.9;
export const TOPO_HILLSHADE_EXAGGERATION = 0.45;
export const TERRAIN_SOURCE_ID = 'terrain';
export const TERRAIN_EXAGGERATION = 1.5;

export const BUILDING_3D_LAYER_ID = 'building-3d';
export const RELIEF_SHADE_LAYER_ID = 'relief-shade';
export const BUILDING_3D_STYLE: Record<MapStyleId, { color: string; opacity: number }> = {
    political: { color: '#e5e8ee', opacity: 0.92 },
    satellite: { color: '#e4e7ec', opacity: 0.82 },
    topographic: { color: '#d8d4cc', opacity: 0.85 }
};

const topographicOverviewLayers: LayerSpecification[] = [
    {
        id: 'topo-relief', type: 'color-relief', source: 'dem', maxzoom: 7.5,
        layout: { visibility: 'none' },
        paint: {
            'color-relief-color': [
                'interpolate', ['linear'], ['elevation'],
                -100, '#a3c49b',
                0, '#bdd8ab',
                150, '#d0e2b7',
                350, '#e1e8c3',
                650, '#eee9c9',
                1050, '#efddb5',
                1550, '#e7c698',
                2200, '#d8aa7d',
                2950, '#c6916b',
                3800, '#b68065',
                4600, '#b59283',
                5200, '#d6cbc4',
                5800, '#f0eeeb',
                6800, '#ffffff'
            ],
            'color-relief-opacity': 0,
            'color-relief-opacity-transition': { duration: 600, delay: 0 }
        }
    },
    {
        id: 'topo-hillshade', type: 'hillshade', source: 'dem', maxzoom: 7.5,
        layout: { visibility: 'none' },
        paint: {
            // igor leaves flat plains untouched and fades cleanly to transparent at exaggeration 0
            'hillshade-method': 'igor',
            'hillshade-illumination-direction': 315,
            'hillshade-illumination-anchor': 'map',
            'hillshade-shadow-color': 'rgba(42, 52, 74, 0.54)',
            'hillshade-highlight-color': 'rgba(255, 250, 234, 0.42)',
            'hillshade-exaggeration': 0,
            'hillshade-exaggeration-transition': { duration: 600, delay: 0 }
        }
    }
];

/** worldwide OpenTopoMap under the official maps, each ending at its area's land borders */
const NATIONAL_TOPO_IDS = Object.keys(TOPO_MAPS).map(topoMapId);
const topographicRasterLayers: LayerSpecification[] = [
    topoRasterLayer('topo-otm', OTM_FROM),
    // a map shallower than OpenTopoMap gives way to it one level past its deepest tiles (256 px tiles are a level
    // deeper than the map's zoom), not stretched ever blurrier
    ...Object.entries(TOPO_MAPS).map(([code, { maxzoom }]) =>
        topoRasterLayer(topoMapId(code), NATIONAL_TOPO_FROM, maxzoom < OTM_MAXZOOM ? maxzoom : undefined))
];

/** vector features shared by the political map and the low-zoom topographic overview; covered by satellite and detailed topo rasters */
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
    land('building', 'building', null, '#eceef2', 14, 1),
    {
        id: 'rail', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 10,
        filter: is('class', 'rail'),
        paint: { 'line-color': '#c2c6d0', 'line-width': 1, 'line-dasharray': [4, 3] }
    },
    road('road-minor', ['minor', 'service'], 12, '#e6e8ec', [12, 0.6, 16, 5]),
    road('road-secondary', ['secondary', 'tertiary'], 9, '#dcdfe6', [9, 0.6, 12, 2, 16, 8]),
    road('road-major', ['motorway', 'trunk', 'primary'], 6, '#f2c98a', [6, 0.5, 10, 1.8, 16, 10])
];

/** extruded 3D buildings drawn above all three basemaps (including satellite and topo rasters) only while 3D mode is on */
// 3D buildings come from Overture Maps (OpenStreetMap plus Microsoft, Google and Esri footprints: far more buildings
// than OSM alone, measured at 1.9x the map bytes over Sofia), streamed from its PMTiles archive. The source and
// layer are added the first time 3D is turned on (mapController), so the 2D maps never ask for them.
export const BUILDINGS_SOURCE_ID = 'buildings';
export const BUILDINGS_SOURCE: SourceSpecification = {
    type: 'vector',
    url: 'pmtiles://https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/2026-11-18.0/buildings.pmtiles'
};
/** the layer the 3D buildings are inserted under: above satellite and topographic rasters, below regions and borders */
export const BUILDING_3D_BEFORE = 'admin-fill';
const FLOOR_METRES = 3.2;
export const BUILDING_3D_LAYER: LayerSpecification = {
    id: BUILDING_3D_LAYER_ID,
    type: 'fill-extrusion',
    source: BUILDINGS_SOURCE_ID,
    'source-layer': 'building',
    minzoom: 13,
    filter: ['!=', ['get', 'is_underground'], true],
    layout: { visibility: 'none' },
    paint: {
        'fill-extrusion-color': BUILDING_3D_STYLE.political.color,
        // measured height, else floors, else a two-storey house; it grows from 0 so buildings rise instead of popping in
        'fill-extrusion-height': [
            'interpolate', ['linear'], ['zoom'],
            13, 0,
            13.6, ['coalesce', ['get', 'height'], ['case', ['has', 'num_floors'], ['*', ['to-number', ['get', 'num_floors']], FLOOR_METRES], 6]]
        ],
        'fill-extrusion-base': [
            'interpolate', ['linear'], ['zoom'],
            13, 0,
            13.6, ['coalesce', ['get', 'min_height'], 0]
        ],
        'fill-extrusion-opacity': BUILDING_3D_STYLE.political.opacity,
        'fill-extrusion-vertical-gradient': true
    }
};

export const TOPO_OVERVIEW_LAYER_IDS = topographicOverviewLayers.map(layer => layer.id);
/** each topographic raster layer with the opacity it uses while topographic is active */
export const TOPO_RASTER_LAYERS: [string, number | ExpressionSpecification][] = [
    ['topo-otm', zoomed(OTM_FROM, 0, OTM_FULL, 1)],
    ...NATIONAL_TOPO_IDS.map((id): [string, ExpressionSpecification] => [id, zoomed(NATIONAL_TOPO_FROM, 0, NATIONAL_TOPO_FULL, 1)])
];
export const TOPO_RASTER_LAYER_IDS = TOPO_RASTER_LAYERS.map(([id]) => id);
export const TOPO_LAYER_IDS = [...TOPO_OVERVIEW_LAYER_IDS, ...TOPO_RASTER_LAYER_IDS];
export const FEATURE_LAYER_IDS = featureLayers.map(layer => layer.id);
export const POLITICAL_LAYER_IDS = [...FEATURE_LAYER_IDS];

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

/** region names for the selected geoBoundaries ADM1 country; hidden when labels are hidden */
export const ADMIN_LABEL_LAYER_ID = 'admin-label';
const ADMIN_RED = '#e11d48';
export const ADMIN_TEXT = '#be123c';
export const ADMIN_HALO = 'rgba(255,255,255,0.94)';
const adminLabelLayer: LayerSpecification = {
    id: ADMIN_LABEL_LAYER_ID,
    type: 'symbol',
    source: 'admin',
    // one name per region, at the point scripts/buildAdmin1.mjs puts inside it (not one per island)
    filter: ['==', ['geometry-type'], 'Point'],
    layout: {
        'text-field': ['get', 'shapeName'],
        'text-font': ['Noto Sans Bold'],
        'text-size': zoomed(4, 9.5, 7, 11.5, 10, 13),
        'text-max-width': 8,
        'text-letter-spacing': 0.04,
        'text-padding': 4
    },
    // red like the region outlines, on a white halo on every basemap, so region names stand apart from place names
    paint: {
        'text-color': ADMIN_TEXT,
        'text-halo-color': ADMIN_HALO,
        'text-halo-width': 1.8
    }
};

export const BORDER_LAYER_IDS = ['border-state', 'border-country', 'border-disputed'];
/** each with the opacity it has while the satellite basemap is on */
export const SATELLITE_LAYERS: [string, number | ExpressionSpecification][] = [
    ['satellite-overview', 1],
    ['satellite', zoomed(DETAIL_FROM, 0, DETAIL_FULL, 1)]
];
export const LABEL_LAYER_IDS = labelLayers.map(layer => layer.id);
/** vector place/peak labels suppressed on topographic because the raster topo maps already render native labels */
export const TOPO_SUPPRESSED_LABEL_IDS = new Set([
    'label-village', 'label-peak', 'label-town', 'label-city', 'label-city-major', 'label-capital'
]);
export const WATER_LABEL_IDS = ['label-sea', 'label-ocean'];
/** layers a searched place can be snapped to */
export const SETTLEMENT_LABEL_IDS = ['label-capital', 'label-city', 'label-city-major', 'label-town', 'label-village'];

export const mapStyle: StyleSpecification = {
    version: 8,
    glyphs: GLYPHS,
    // light from the side and a little lower than the default, so the walls of extruded buildings
    // differ from their roofs on the white map
    light: { anchor: 'viewport', color: '#ffffff', intensity: 0.6, position: [1.5, 200, 45] },
    // starts as flat Mercator: the globe (see setGlobe) measured about 3x the GPU work per frame while panning
    sources: {
        omt: { type: 'vector', url: TILES },
        'satellite-overview': { type: 'raster', tiles: [IMAGERY_OVERVIEW], tileSize: 256, maxzoom: 13 },
        satellite: { type: 'raster', tiles: [IMAGERY_DETAIL], tileSize: 256, maxzoom: 19 },
        // separate DEM sources for 2D low-zoom relief/hillshade and 3D terrain mesh, as MapLibre recommends
        dem: { ...DEM_SOURCE },
        [TERRAIN_SOURCE_ID]: { ...DEM_SOURCE },
        // worldwide + national topographic raster sources; layers start hidden so political/satellite never request them
        'topo-otm': { type: 'raster', tiles: OTM_TILES, tileSize: 256, maxzoom: OTM_MAXZOOM },
        ...Object.fromEntries(Object.entries(TOPO_MAPS).map(([code, { maxzoom }]) => [topoMapId(code), {
            type: 'raster', tiles: [`${TOPO_CLIP_PROTOCOL}://${code}/{z}/{x}/{y}`], tileSize: 256, maxzoom, bounds: TOPO_MASKS[code].bounds
        } satisfies SourceSpecification])),
        graticule: { type: 'geojson', data: graticule() },
        admin: { type: 'geojson', data: EMPTY },
        ruler: { type: 'geojson', data: EMPTY }
    },
    layers: [
        { id: 'background', type: 'background', paint: { 'background-color': LAND } },
        // shading of the relief on the white political map while it is in 3D, so the mountains read;
        // under the water, which covers it, and neutral grey so it adds shape and no colour
        {
            id: RELIEF_SHADE_LAYER_ID, type: 'hillshade', source: 'dem',
            layout: { visibility: 'none' },
            paint: {
                'hillshade-method': 'multidirectional',
                'hillshade-shadow-color': 'rgba(44, 52, 72, 0.5)',
                'hillshade-highlight-color': 'rgba(255, 255, 255, 0.6)',
                'hillshade-exaggeration': 0.55
            }
        },
        ...topographicOverviewLayers,
        ...featureLayers,
        ...topographicRasterLayers,
        // each drawn only over the zooms where it shows
        // the overview stays under the aerial photos at every zoom (enlarged from its zoom 13): it shows while they load,
        // and wherever Esri has no photo at that zoom
        { id: 'satellite-overview', type: 'raster', source: 'satellite-overview', layout: { visibility: 'none' }, paint: { 'raster-opacity': 0, 'raster-opacity-transition': { duration: 600, delay: 0 }, 'raster-fade-duration': 200 } },
        { id: 'satellite', type: 'raster', source: 'satellite', minzoom: DETAIL_FROM, layout: { visibility: 'none' }, paint: { 'raster-opacity': 0, 'raster-opacity-transition': { duration: 600, delay: 0 }, 'raster-fade-duration': 200 } },
        { id: 'admin-fill', type: 'fill', source: 'admin', paint: { 'fill-color': ADMIN_RED, 'fill-opacity': 0.06 } },
        { id: 'admin-line', type: 'line', source: 'admin', paint: { 'line-color': ADMIN_RED, 'line-width': 1.6, 'line-dasharray': [2, 2] } },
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
        adminLabelLayer,
        // a white casing keeps the line readable on both basemaps; the distance is a marker, see mapController
        { id: 'ruler-casing', type: 'line', source: 'ruler', filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 6.5, 'line-opacity': 0.9 } },
        { id: 'ruler-line', type: 'line', source: 'ruler', filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#2563eb', 'line-width': 3 } },
        { id: 'ruler-point', type: 'circle', source: 'ruler', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 5, 'circle-color': '#ffffff', 'circle-stroke-width': 3.5, 'circle-stroke-color': '#2563eb' } }
    ]
};
