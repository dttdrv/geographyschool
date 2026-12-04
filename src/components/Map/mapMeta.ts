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

// keyless sources: OpenFreeMap (vector tiles; z0-z4 served compactly from /data/omt via omtProtocol.ts, z5-z14 live)
export const OMT_PROTOCOL = 'omt';
export const OMT_PLANET_URL = 'https://tiles.openfreemap.org/planet';
export const OMT_OVERVIEW_MAX_ZOOM = 4;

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
    AUT: { tiles: 'https://mapsneu.wien.gv.at/basemap/geolandbasemap/normal/google3857/{z}/{x}/{y}.png', maxzoom: 18, credit: [{ text: 'basemap.at', href: 'https://www.basemap.at' }, { text: ' (CC BY 4.0)' }] },
    NOR: { tiles: 'https://cache.kartverket.no/v1/wmts/1.0.0/topo/default/webmercator/{z}/{x}/{y}.png', maxzoom: 18, credit: [{ text: '© Kartverket', href: 'https://www.kartverket.no' }, { text: ' (CC BY 4.0)' }] },
    ESP: { tiles: 'https://www.ign.es/wmts/mapa-raster?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=MTN&STYLE=default&FORMAT=image/jpeg&TILEMATRIXSET=GoogleMapsCompatible&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}', maxzoom: 18, credit: [{ text: '© IGN España', href: 'https://www.ign.es' }, { text: ' (CC BY 4.0)' }] },
    JPN: { tiles: 'https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png', maxzoom: 18, credit: [{ text: '国土地理院', href: 'https://maps.gsi.go.jp/development/ichiran.html' }] },
    DEU: { tiles: 'https://sgx.geodatenzentrum.de/wmts_topplus_open/tile/1.0.0/web/default/WEBMERCATOR/{z}/{x}/{y}.png', maxzoom: 18, credit: [{ text: '© ' }, { text: 'BKG', href: 'https://www.bkg.bund.de' }, { text: ' (2026) ' }, { text: 'dl-de/by-2-0', href: 'https://www.govdata.de/dl-de/by-2-0' }] },
    // free for non-commercial use; TomTom's data at the largest scales
    BEL: { tiles: 'https://cartoweb.wmts.ngi.be/1.0.0/topo/default/3857/{z}/{x}/{y}.png', maxzoom: 18, credit: [{ text: '© NGI', href: 'https://www.ngi.be' }, { text: ' · TomTom' }] },
    // open data (Open Government Data License) only at 1:18000 and smaller, which is level 15
    TWN: { tiles: 'https://wmts.nlsc.gov.tw/wmts/EMAP5_OPENDATA/default/GoogleMapsCompatible/{z}/{y}/{x}', maxzoom: 15, credit: [{ text: 'NLSC', href: 'https://maps.nlsc.gov.tw' }, { text: ' (OGDL)' }] },
    CZE: { tiles: 'https://ags.cuzk.gov.cz/arcgis1/rest/services/ZTM_WM/MapServer/tile/{z}/{y}/{x}', maxzoom: 19, credit: [{ text: '© ČÚZK', href: 'https://cuzk.gov.cz' }, { text: ' (CC BY 4.0)' }] },
    SVK: { tiles: 'https://zbgis.skgeodesy.sk/zbgis/rest/services/ZBGIS/MapServer/tile/{z}/{y}/{x}', maxzoom: 18, credit: [{ text: '© GKÚ Bratislava, ÚGKK SR', href: 'https://www.geoportal.sk' }, { text: ' (CC BY 4.0)' }] },
    LUX: { tiles: 'https://wmts1.geoportail.lu/opendata/wmts/topomap/GLOBAL_WEBMERCATOR/{z}/{x}/{y}.png', maxzoom: 19, credit: [{ text: 'ACT geoportail.lu', href: 'https://data.public.lu/fr/datasets/cartes-topographiques-services-wms-et-wmts/' }, { text: ' (CC0)' }] },
    // 1:250 000 national map, to level 12; the states' maps lie over it
    AUS: { tiles: 'https://services.ga.gov.au/gis/rest/services/Topographic_Base_Map/MapServer/tile/{z}/{y}/{x}', maxzoom: 12, credit: [{ text: '© Geoscience Australia', href: 'https://www.ga.gov.au/copyright' }, { text: ' (CC BY 4.0)' }] },
    // the 1:50 000 sheets (Argenmap's "topographic" base is a street map at these zooms)
    ARG: { tiles: 'https://imagenes.ign.gob.ar/geoserver/gwc/service/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=cartas_mosaicos:cartas_50k&STYLE=&FORMAT=image/png&TILEMATRIXSET=EPSG:3857&TILEMATRIX=EPSG:3857:{z}&TILEROW={y}&TILECOL={x}', maxzoom: 15, credit: [{ text: 'Instituto Geográfico Nacional de la República Argentina', href: 'https://www.ign.gob.ar' }] },
    BRA: { tiles: 'https://bdgex.eb.mil.br/mapcache/wmts/1.0.0/ctmmultiescalas_mercator/default/GoogleMapsCompatible/{z}/{x}/{y}.png', maxzoom: 18, credit: [{ text: 'DSG / Exército Brasileiro', href: 'https://geoportal.eb.mil.br' }, { text: ' (CC BY-SA)' }] },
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
