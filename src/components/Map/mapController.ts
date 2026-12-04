import { Map as MapLibre, Marker, Popup, setMaxParallelImageRequests, setWorkerUrl, type GeoJSONSource, type Source, type StyleSpecification, type LngLat as MapLngLat, type Point } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import './maplibre-core.css';
import type { Feature, FeatureCollection } from 'geojson';
import { OMT_OVERVIEW_MAX_ZOOM, TOPO_MAPS, type MapLanguage, type MapStyleId } from './mapMeta';
import {
    mapStyle, buildGraticule, textField, INK, FEATURE_LAYER_IDS,
    TOPO_OVERVIEW_LAYER_IDS, TOPO_RASTER_LAYERS, TOPO_RASTER_LAYER_IDS, TOPO_RELIEF_OPACITY, TOPO_HILLSHADE_EXAGGERATION,
    TERRAIN_SOURCE_ID, TERRAIN_EXAGGERATION, BUILDING_3D_LAYER_ID, BUILDING_3D_LAYER, BUILDING_3D_BEFORE, BUILDING_3D_STYLE,
    BUILDINGS_SOURCE_ID, BUILDINGS_SOURCE, RELIEF_SHADE_LAYER_ID, IMAGERY_DETAIL, IMAGERY_OVERVIEW,
    LABEL_LAYER_IDS, TOPO_SUPPRESSED_LABEL_IDS, ADMIN_LABEL_LAYER_ID, WATER_LABEL_IDS, BORDER_LAYER_IDS, SETTLEMENT_LABEL_IDS, SATELLITE_LAYERS,
    NATIONAL_TOPO_FROM
} from './mapStyleDef';
import { greatCircle, pathLengthKm, type LngLat } from '../../utils/geo';
import { hasCoordsSubscriber, publishCoords } from '../../utils/coords';
import { prefetchOmtTile, registerOmtProtocol, warmOmtRemote } from './omtProtocol';
import { prefetchSatTile, registerSatProtocol, SAT_PROTOCOL } from './satProtocol';
import { DEM_PROTOCOL, registerDemProtocol } from './demProtocol';
import { flushZoomBurst, isZoomBurstActive, onWheelZoom, onZoomEnd, onZoomStart, onZoomTick } from './zoomBurst';
import { installPrewarmedWorkerHandoff } from './prewarm';
import type { createSatelliteBuildings } from './satelliteBuildings';
import { setSearchView } from '../../utils/searchEngine';
import type { Translation } from '../../utils/translations';

setWorkerUrl(workerUrl);
// 24 allows a full 24-tile desktop raster grid (satellite/topo) to fetch in one HTTP/2 wave instead of two
setMaxParallelImageRequests(24);

export type MapTool = 'marker' | 'measure-distance' | null;

export interface MapCallbacks {
    initialLang?: MapLanguage;
    onLoad: () => void;
    onMeasure: (measurement: string) => void;
    /** a tool finished on its own: the marker was placed, the second ruler point was set */
    onToolDone: () => void;
    /** the clear button on the finished ruler was pressed */
    onMeasureClear: () => void;
    /** the official topographic maps in view changed (codes of TOPO_MAPS, bottom to top), for their credits */
    onTopoMaps: (codes: string[]) => void;
    text: () => Translation;
}

const ISO_ALPHA3 = /^[A-Z]{3}$/;
const OTM_TILE_URL = /^https:\/\/([abc])\.tile\.opentopomap\.org\/(\d+\/\d+\/\d+)\.png$/;
const SAT_TILE_URL = /^https:\/\/((?:tiles\.maps\.eox\.at\/|server\.arcgisonline\.com\/ArcGIS\/rest\/services\/World_Imagery\/MapServer\/tile\/).+)$/;
const DEM_TILE_URL = /^https:\/\/(tiles\.mapterhorn\.com\/.+)$/;
const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };
const FADE_MS = 350;
const POPUP_EXIT_MS = 180;
const TERRAIN_MAX_PITCH = 70;
const TERRAIN_DEFAULT_PITCH = 55;
const TERRAIN_EASE_MS = 800;

const formatKm = (km: number, lang: MapLanguage) =>
    new Intl.NumberFormat(lang, { style: 'unit', unit: 'kilometer', maximumFractionDigits: km < 100 ? 2 : km < 1000 ? 1 : 0 }).format(km);

/** city markers drawn here instead of shipped as a sprite sheet; sizes are for pixelRatio 2 */
function placeIcon(id: string): ImageData | null {
    if (id !== 'dot' && id !== 'capital') return null;
    const size = id === 'capital' ? 24 : 16;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const c = size / 2;
    ctx.beginPath();
    ctx.arc(c, c, c - 2.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#2a2733';
    ctx.stroke();
    if (id === 'capital') {
        ctx.beginPath();
        ctx.arc(c, c, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = '#2a2733';
        ctx.fill();
    }
    return ctx.getImageData(0, 0, size, size);
}

// a round head on a short tapered point: lit from above (gradient and a soft gloss), a white rim, a white core
const PIN_SVG = `<svg viewBox="0 0 32 42" width="32" height="42" aria-hidden="true">
<defs>
<linearGradient id="pin-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff6b7a"/><stop offset="1" stop-color="#d91a3c"/></linearGradient>
<radialGradient id="pin-gloss" cx="0.38" cy="0.28" r="0.5"><stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
</defs>
<path d="M16 40.5C14.6 36.4 12.2 33.4 9.4 30.9A14 14 0 1 1 22.6 30.9C19.8 33.4 17.4 36.4 16 40.5Z" fill="url(#pin-fill)" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>
<circle cx="16" cy="18.5" r="12.5" fill="url(#pin-gloss)"/>
<circle cx="16" cy="18.5" r="5.2" fill="#fff"/>
<circle cx="16" cy="18.5" r="2.2" fill="#d91a3c" opacity="0.9"/>
</svg>`;

const icon = (paths: string) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const ICON_COPY = icon('<rect x="8" y="8" width="14" height="14" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>');
const ICON_CHECK = icon('<path d="M20 6 9 17l-5-5"/>');
const ICON_OPEN = icon('<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>');
const ICON_CLOSE = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
const ICON_TRASH = icon('<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>');

// photo on top with the place name over it, then the coordinates (click to copy) and the two actions
const POPUP_HTML = `
    <div class="popup-preview"><div class="popup-photo"></div><div class="popup-spot"></div><span class="popup-title"></span></div>
    <button type="button" class="popup-coords"><span class="popup-coords-text"></span><span class="popup-coords-icon">${ICON_COPY}</span></button>
    <div class="popup-actions">
        <a class="popup-btn-primary" target="_blank" rel="noopener noreferrer"><span></span>${ICON_OPEN}</a>
        <button type="button" class="popup-btn-danger">${ICON_TRASH}</button>
    </div>`;

const part = <T extends HTMLElement = HTMLElement>(selector: string, root: HTMLElement) => root.querySelector<T>(selector)!;

/** the photo window of the marker card, in CSS pixels */
const PHOTO = { width: 252, height: 140 };
const PHOTO_ZOOM = 16;

/**
 * Aerial photo tiles that fill the card's photo window centred on the point. Tiles one zoom
 * deeper are drawn at half size, which keeps them sharp on high-density screens.
 */
function photoTiles({ lng, lat }: { lng: number; lat: number }): HTMLImageElement[] {
    const tile = 128; // CSS px per tile of zoom PHOTO_ZOOM + 1
    const world = 2 ** PHOTO_ZOOM * 256;
    const sin = Math.sin(lat * Math.PI / 180);
    const x = (lng + 180) / 360 * world - PHOTO.width / 2;
    const y = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * world - PHOTO.height / 2;
    const images: HTMLImageElement[] = [];
    for (let ty = Math.floor(y / tile); ty * tile < y + PHOTO.height; ty++) {
        for (let tx = Math.floor(x / tile); tx * tile < x + PHOTO.width; tx++) {
            const img = document.createElement('img');
            img.alt = '';
            img.style.left = `${tx * tile - x}px`;
            img.style.top = `${ty * tile - y}px`;
            img.onload = () => img.classList.add('is-loaded');
            img.src = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${PHOTO_ZOOM + 1}/${ty}/${tx}`;
            images.push(img);
        }
    }
    return images;
}

const div = (className: string, html = '') => {
    const el = document.createElement('div');
    el.className = className;
    el.innerHTML = html;
    return el;
};

function styleForLanguage(lang: MapLanguage): StyleSpecification {
    if (lang === 'en') return mapStyle;
    const labelSet = new Set(LABEL_LAYER_IDS);
    const field = textField(lang);
    return {
        ...mapStyle,
        layers: mapStyle.layers.map(layer => (
            layer.type === 'symbol' && labelSet.has(layer.id)
                ? { ...layer, layout: { ...layer.layout, 'text-field': field } }
                : layer
        )),
    };
}

/** Owns the map and everything drawn on it. React only tells it what state to show. */
export function createMapController(container: HTMLElement, callbacks: MapCallbacks) {
    installPrewarmedWorkerHandoff();
    registerOmtProtocol();
    registerSatProtocol();
    registerDemProtocol();
    let destroyed = false;
    const initialLang: MapLanguage = callbacks.initialLang ?? 'en';
    let topoOtmReady = false;
    const map = new MapLibre({
        container,
        style: styleForLanguage(initialLang),
        center: [20, 50], // Europe
        zoom: 2.6,
        minZoom: 1.2,
        maxZoom: 18,
        attributionControl: false, // credited in the UI, see ATTRIBUTION
        // style is validated by tests/mapStyles.test.ts; skipping runtime schema checks speeds up boot
        validateStyle: import.meta.env.DEV,
        refreshExpiredTiles: false,
        // overscale cleanly above each source's maxzoom so satellite/topographic can cap OMT vector zooms
        zoomLevelsToOverscale: 18,
        transformRequest: (url, resourceType) => {
            if (resourceType === 'Tile') {
                if (topoOtmReady) {
                    const otm = OTM_TILE_URL.exec(url);
                    if (otm) return { url: `topootm://${otm[1]}/${otm[2]}` };
                }
                const sat = SAT_TILE_URL.exec(url);
                if (sat) return { url: `${SAT_PROTOCOL}://${sat[1]}` };
                const dem = DEM_TILE_URL.exec(url);
                if (dem) return { url: `${DEM_PROTOCOL}://${dem[1]}` };
            }
            return { url };
        },
        // the 2D maps stay north-up and flat: turning and tilting are for the 3D terrain view only
        // (pitchWithRotate stays enabled in the handler so dragRotate.enable() also enables pitch in 3D)
        dragRotate: false,
        touchPitch: false,
        maxPitch: 0
    });
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();

    map.setMissingStyleImageResolver(id => {
        const image = placeIcon(id);
        if (image) map.addImage(id, image, { pixelRatio: 2 });
    });
    map.on('error', event => console.error('[map]', event.error));

    let basemap: MapStyleId = 'political';
    let labelsVisible = true;
    let bordersVisible = true;
    let graticuleVisible = false;
    let adminCountry: string | null = null;
    let terrain3dRequested = false;
    let terrain3dActive = false;
    let terrainEpoch = 0;
    let globe = false;
    let graticulePopulated = false;
    let stars: Promise<void> | null = null;
    // the stars drift against the turning globe, a little, for depth
    const driftStars = () => {
        if (!globe) return;
        const { lng, lat } = map.getCenter();
        container.style.setProperty('--sky-x', `${(-lng * 3).toFixed(1)}px`);
        container.style.setProperty('--sky-y', `${(lat * 3).toFixed(1)}px`);
    };
    map.on('move', driftStars);
    let lang: MapLanguage = initialLang;
    let tool: MapTool = null;
    const timers = new Map<string, number>();

    const later = (key: string, ms: number, fn: () => void) => {
        window.clearTimeout(timers.get(key));
        timers.set(key, window.setTimeout(fn, ms));
    };
    const setVisible = (id: string, visible: boolean) => map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
    /** fades a line layer in or out, and stops drawing it once it is invisible */
    const fadeLine = (id: string, opacity: number, on: boolean) => {
        if (on) {
            window.clearTimeout(timers.get(id));
            setVisible(id, true);
        } else {
            later(id, FADE_MS, () => setVisible(id, false));
        }
        map.setPaintProperty(id, 'line-opacity', on ? opacity : 0);
    };

    const syncLabels = () => {
        const topographic = basemap === 'topographic';
        for (const layer of LABEL_LAYER_IDS) {
            // raster topographic maps already draw native town, city, and peak labels
            setVisible(layer, labelsVisible && !(topographic && TOPO_SUPPRESSED_LABEL_IDS.has(layer)));
        }
        setVisible(ADMIN_LABEL_LAYER_ID, labelsVisible && adminCountry !== null);
    };

    let flyState: { dest: [number, number]; targetZoom: number; abort: AbortController; capped: boolean } | null = null;
    let flyEpoch = 0;
    let globeZoomCap: number | null = null;
    let stepAbort: AbortController | null = null;

    const omtCapForBasemap = () => (basemap === 'political' ? 14 : basemap === 'satellite' ? 12 : 10);

    const syncOmtLod = () => {
        const omt = map.getSource('omt') as (Source & { maxzoom?: number }) | undefined;
        if (!omt) return;
        const setMax = (z: number) => {
            if (omt.maxzoom !== z) omt.maxzoom = z;
        };
        if (flyState?.capped) {
            setMax(OMT_OVERVIEW_MAX_ZOOM);
            return;
        }
        if (globeZoomCap !== null) {
            setMax(globeZoomCap);
            return;
        }
        const cap = omtCapForBasemap();
        const currentZ = Math.round(map.getZoom());
        // keep already-loaded higher-zoom tiles when switching away from political so basemap switches fetch 0 extra vector tiles
        const nextMax = basemap === 'political'
            ? 14
            : Math.min(14, Math.max(cap, currentZ <= cap ? cap : Math.min(currentZ, omt.maxzoom ?? 14)));
        setMax(nextMax);
    };

    const releaseTempCaps = (abortPrefetch: boolean) => {
        let changed = false;
        if (flyState) {
            if (abortPrefetch) flyState.abort.abort();
            if (flyState.capped) changed = true;
            flyState = null;
        }
        if (globeZoomCap !== null) {
            globeZoomCap = null;
            changed = true;
        }
        if (changed) {
            syncOmtLod();
            map.triggerRepaint();
        }
    };

    const viewportTilesAt = (center: [number, number], zoom: number, tileZ: number, tileSize: number, maxTiles = 16): [number, number][] => {
        const n = 2 ** tileZ;
        const scale = 2 ** (zoom - tileZ);
        const tilePx = tileSize * scale;
        const cx = ((center[0] + 180) / 360) * n;
        const lat = Math.max(-85, Math.min(85, center[1]));
        const cy = ((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2) * n;
        const halfW = (Math.max(container.clientWidth, 320) / 2) / tilePx;
        const halfH = (Math.max(container.clientHeight, 320) / 2) / tilePx;
        const x0 = Math.floor(cx - halfW), x1 = Math.floor(cx + halfW);
        const y0 = Math.max(0, Math.floor(cy - halfH)), y1 = Math.min(n - 1, Math.floor(cy + halfH));
        const coords: { x: number; y: number; d: number }[] = [];
        for (let tx = x0; tx <= x1; tx++) {
            for (let ty = y0; ty <= y1; ty++) {
                coords.push({ x: ((tx % n) + n) % n, y: ty, d: (tx + 0.5 - cx) ** 2 + (ty + 0.5 - cy) ** 2 });
            }
        }
        coords.sort((a, b) => a.d - b.d);
        return coords.slice(0, maxTiles).map(c => [c.x, c.y]);
    };

    const prefetchView = (center: [number, number], targetZoom: number, signal: AbortSignal) => {
        const omtCap = omtCapForBasemap();
        const targetZ = Math.min(omtCap, Math.max(0, Math.round(targetZoom)));
        for (const [tx, ty] of viewportTilesAt(center, targetZoom, targetZ, 512, 16)) {
            prefetchOmtTile(targetZ, tx, ty, signal);
        }
        if (basemap === 'satellite') {
            const eoxZ = Math.min(13, Math.max(0, Math.round(targetZoom + 1)));
            for (const [tx, ty] of viewportTilesAt(center, targetZoom, eoxZ, 256, 12)) {
                prefetchSatTile(IMAGERY_OVERVIEW.replace('{z}', String(eoxZ)).replace('{y}', String(ty)).replace('{x}', String(tx)), signal);
            }
            if (targetZoom >= 11.5) {
                const esriZ = Math.min(19, Math.round(targetZoom + 1));
                for (const [tx, ty] of viewportTilesAt(center, targetZoom, esriZ, 256, 12)) {
                    prefetchSatTile(IMAGERY_DETAIL.replace('{z}', String(esriZ)).replace('{y}', String(ty)).replace('{x}', String(tx)), signal);
                }
            }
        }
    };

    const zoomByStep = (delta: 1 | -1) => {
        const curZ = map.getZoom();
        const nextZ = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), curZ + delta));
        if (Math.round(nextZ) !== Math.round(curZ)) {
            stepAbort?.abort();
            stepAbort = new AbortController();
            const c = map.getCenter();
            // Start next-zoom tile downloads at t=0 of the 300 ms ease instead of waiting until zoom crosses .5
            prefetchView([c.lng, c.lat], nextZ, stepAbort.signal);
        }
        if (delta > 0) map.zoomIn();
        else map.zoomOut();
    };

    map.on('zoomstart', () => {
        if (!flyState?.capped) onZoomStart(map.getZoom());
    });
    map.on('zoom', () => {
        if (!flyState?.capped) onZoomTick(map.getZoom());
    });
    map.on('zoomend', () => onZoomEnd());
    map.on('dragstart', () => releaseTempCaps(true));
    map.on('wheel', () => {
        onWheelZoom();
        releaseTempCaps(true);
    });
    map.on('touchstart', () => releaseTempCaps(true));

    // the Overture buildings and pmtiles protocol join lazily the first time 3D is turned on
    let roofs: ReturnType<typeof createSatelliteBuildings> | null = null;
    let buildingsLoading: Promise<void> | null = null;
    // Default MapLibre LOD is (9.314, 3). In pitched 3D views (60 deg), distant horizon tiles are
    // heavily foreshortened and blended into horizon fog; tightening LOD cuts horizon tile downloads
    // without reducing foreground detail. Restored to defaults when leaving 3D.
    const syncTerrainLod = () => {
        const [maxZL, ratio] = terrain3dActive ? [11.5, 2] : [9.314, 3];
        for (const id of ['omt', 'dem', TERRAIN_SOURCE_ID, 'satellite', BUILDINGS_SOURCE_ID]) {
            if (map.getSource(id)) map.setSourceTileLodParams(maxZL, ratio, id);
        }
    };

    const ensureBuildings = () => {
        if (map.getSource(BUILDINGS_SOURCE_ID)) {
            syncTerrainLod();
            syncBuilding3DStyle();
            setVisible(BUILDING_3D_LAYER_ID, terrain3dActive);
            return;
        }
        buildingsLoading ??= Promise.all([
            import('./pmtilesProtocol'),
            import('./satelliteBuildings')
        ]).then(([{ ensurePmtilesProtocol }, { createSatelliteBuildings }]) => {
            if (destroyed || map.getSource(BUILDINGS_SOURCE_ID)) return;
            ensurePmtilesProtocol();
            map.addSource(BUILDINGS_SOURCE_ID, BUILDINGS_SOURCE);
            map.addLayer(BUILDING_3D_LAYER, BUILDING_3D_BEFORE);
            syncTerrainLod();
            // on satellite each building takes the colour of the photo under it
            roofs = createSatelliteBuildings(map, { source: BUILDINGS_SOURCE_ID, layerIds: [BUILDING_3D_LAYER_ID], imageryTileUrl: IMAGERY_DETAIL, minZoom: 14 });
            syncBuilding3DStyle();
            setVisible(BUILDING_3D_LAYER_ID, terrain3dActive);
        }).catch(error => {
            buildingsLoading = null;
            console.error('[map] buildings:', error);
        });
    };

    const syncBuilding3DStyle = () => {
        if (!map.getLayer(BUILDING_3D_LAYER_ID)) return;
        const style = BUILDING_3D_STYLE[basemap];
        const photo = basemap === 'satellite';
        roofs?.setEnabled(photo && terrain3dActive);
        map.setPaintProperty(BUILDING_3D_LAYER_ID, 'fill-extrusion-color', photo ? ['coalesce', ['feature-state', 'satColor'], style.color] : style.color);
        map.setPaintProperty(BUILDING_3D_LAYER_ID, 'fill-extrusion-opacity', style.opacity);
    };

    // one sky for both: a glow at the globe's rim, fading as the camera nears the ground, and a pale
    // daytime sky over the horizon of tilted 3D relief (otherwise the page's dark background shows there)
    const applySky = () => map.setSky({
        ...(terrain3dActive && { 'sky-color': '#a9cdee', 'horizon-color': '#e9f1f8', 'fog-color': '#e9f1f8', 'sky-horizon-blend': 0.7, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.85 }),
        'atmosphere-blend': globe ? ['interpolate', ['linear'], ['zoom'], 0, 1, 4, 1, 7, 0] : 0
    });

    // the political map is white: in 3D it needs shading for its relief; satellite and topographic have their own
    const syncReliefShade = () => setVisible(RELIEF_SHADE_LAYER_ID, terrain3dActive && basemap === 'political');

    const syncTerrain3D = () => {
        const on = terrain3dRequested;
        if (on === terrain3dActive) return syncReliefShade();
        terrain3dActive = on;
        syncTerrainLod();
        applySky();
        syncReliefShade();
        const epoch = ++terrainEpoch;
        if (on) {
            map.setMaxPitch(TERRAIN_MAX_PITCH);
            map.dragRotate.enable({ around: 'center', movement: 'linear' });
            map.touchPitch.enable();
            map.touchZoomRotate.enableRotation();
            map.keyboard.enableRotation();
            map.setTerrain({ source: TERRAIN_SOURCE_ID, exaggeration: TERRAIN_EXAGGERATION });
            ensureBuildings();
            map.easeTo({ pitch: Math.max(map.getPitch(), TERRAIN_DEFAULT_PITCH), duration: TERRAIN_EASE_MS, easing: t => 1 - (1 - t) ** 3 });
        } else {
            map.dragRotate.disable();
            map.touchPitch.disable();
            map.touchZoomRotate.disableRotation();
            map.keyboard.disableRotation();
            map.setTerrain(null);
            roofs?.setEnabled(false);
            if (map.getLayer(BUILDING_3D_LAYER_ID)) setVisible(BUILDING_3D_LAYER_ID, false);
            if (map.getPitch() > 0 || map.getBearing() !== 0) {
                map.easeTo({ pitch: 0, bearing: 0, duration: TERRAIN_EASE_MS, easing: t => 1 - (1 - t) ** 3 });
                map.once('moveend', () => {
                    if (terrainEpoch === epoch && !terrain3dActive) map.setMaxPitch(0);
                });
            } else {
                map.setMaxPitch(0);
            }
        }
    };

    // ---------- cursor readout ----------
    let cursor: Point | null = null;
    const publish = (force = false) => {
        if (!force && !hasCoordsSubscriber()) return;
        const at = (cursor ? map.unproject(cursor) : map.getCenter()).wrap();
        publishCoords({ lat: at.lat, lng: at.lng, zoom: map.getZoom() });
    };
    map.on('move', () => {
        publish(false);
        if (flyState?.capped) {
            const c = map.getCenter();
            const remKm = pathLengthKm([[c.lng, c.lat], flyState.dest]);
            if (remKm < 25 || (remKm < 120 && map.getZoom() >= flyState.targetZoom - 0.55)) {
                // Entering final approach right at target zoom: lift overview cap while keeping prefetches alive
                flyState.capped = false;
                syncOmtLod();
            }
        }
        if (basemap === 'topographic') syncNationalTopoLayers();
    });
    map.on('moveend', () => {
        releaseTempCaps(false);
        publish(true);
        const center = map.getCenter();
        const zoom = map.getZoom();
        if (zoom >= 3.8) warmOmtRemote();
        syncOmtLod();
        setSearchView(center.lat, center.lng, zoom);
        if (basemap === 'topographic') syncNationalTopoLayers();
        publishTopoMaps();
    });

    // ---------- the official topographic maps in view, for their credits and viewport-scoped mounting ----------
    // topoClip + topoMasks load lazily the first time topographic basemap is selected
    let topoCells: (readonly [string, number[][]])[] | null = null;
    let topoGridZoom = 7;
    let topoFineZoom = 9;
    let topoWarmMask: ((code: string) => void) | null = null;
    let topoHasBorderInRange: ((code: string, x0: number, x1: number, y0: number, y1: number) => boolean) | null = null;
    let topoReady: Promise<void> | null = null;
    const nationalOpacityByCode = new Map(
        TOPO_RASTER_LAYERS.slice(1).map(([layer, opacity]) => [layer.slice(5).toUpperCase(), [layer, opacity] as const])
    );
    const activeNationalCodes = new Set<string>();

    const ensureTopoReady = (): Promise<void> => {
        topoReady ??= Promise.all([
            import('./topoClip'),
            import('./topoMasks')
        ]).then(([{ registerTopoClip, warmTopoMask, hasTopoBorderInRange }, { TOPO_MASKS, TOPO_MASK_GRID_ZOOM, TOPO_MASK_FINE_ZOOM }]) => {
            if (destroyed) return;
            registerTopoClip();
            topoOtmReady = true;
            topoGridZoom = TOPO_MASK_GRID_ZOOM;
            topoFineZoom = TOPO_MASK_FINE_ZOOM;
            topoWarmMask = warmTopoMask;
            topoHasBorderInRange = hasTopoBorderInRange;
            topoCells = Object.keys(TOPO_MAPS).map(code => [code, TOPO_MASKS[code].grid.map(cell => cell.split('/').map(Number))] as const);
        }).catch(error => {
            topoReady = null;
            console.error('[map] topo:', error);
        });
        return topoReady;
    };

    const viewTileRange = (z: number, pad = 0): [number, number, number, number] => {
        const view = map.getBounds(), n = 2 ** z;
        const clamp = (v: number) => Math.max(0, Math.min(n - 1, v));
        const tileX = (lng: number) => Math.floor((lng + 180) / 360 * n);
        const tileY = (lat: number) => Math.floor((1 - Math.asinh(Math.tan(Math.max(-85, Math.min(85, lat)) * Math.PI / 180)) / Math.PI) / 2 * n);
        return [
            clamp(tileX(view.getWest()) - pad),
            clamp(tileX(view.getEast()) + pad),
            clamp(tileY(view.getNorth()) - pad),
            clamp(tileY(view.getSouth()) + pad),
        ];
    };

    // Only mount national topo layers whose z7 grid is near/in the viewport: prevents countries with
    // global overseas bounds (FRA, NOR, USA, AUS) from creating dummy tiles and draw calls everywhere else.
    const syncNationalTopoLayers = () => {
        if (basemap !== 'topographic' || !topoCells) return;
        const zoom = map.getZoom();
        const want = new Set<string>();
        if (zoom >= NATIONAL_TOPO_FROM - 1) {
            const [x0, x1, y0, y1] = viewTileRange(topoGridZoom, 1);
            for (const [code, cells] of topoCells) {
                if (cells.some(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1)) want.add(code);
            }
        }
        const [fx0, fx1, fy0, fy1] = want.size && zoom >= NATIONAL_TOPO_FROM - 0.5
            ? viewTileRange(topoFineZoom, 0)
            : [0, -1, 0, -1];
        for (const code of activeNationalCodes) {
            if (!want.has(code)) {
                const entry = nationalOpacityByCode.get(code);
                if (entry) {
                    setVisible(entry[0], false);
                    map.setPaintProperty(entry[0], 'raster-opacity', 0);
                }
                activeNationalCodes.delete(code);
            }
        }
        for (const code of want) {
            if (!activeNationalCodes.has(code)) {
                const entry = nationalOpacityByCode.get(code);
                if (entry) {
                    setVisible(entry[0], true);
                    map.setPaintProperty(entry[0], 'raster-opacity', entry[1]);
                }
                activeNationalCodes.add(code);
            }
            if (fx0 <= fx1 && !isZoomBurstActive() && topoHasBorderInRange?.(code, fx0, fx1, fy0, fy1)) {
                topoWarmMask?.(code);
            }
        }
    };

    let topoInView = '';
    const publishTopoMaps = () => {
        const codes: string[] = [];
        if (basemap === 'topographic' && topoCells && map.getZoom() >= NATIONAL_TOPO_FROM) {
            const [x0, x1, y0, y1] = viewTileRange(topoGridZoom, 0);
            for (const [code, cells] of topoCells) {
                if (cells.some(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1)) codes.push(code);
            }
        }
        if (codes.join() === topoInView) return;
        topoInView = codes.join();
        callbacks.onTopoMaps(codes);
    };

    // ---------- ruler ----------
    const ruler: { points: LngLat[]; hover: LngLat | null } = { points: [], hover: null };
    // the distance is written on the middle of the line, turned to run along it
    const rulerLabel = div('ruler-label', `<div class="ruler-label-body"><span class="ruler-label-text"></span><button type="button" class="ruler-label-clear">${ICON_CLOSE}</button></div>`);
    const rulerMarker = new Marker({ element: rulerLabel, anchor: 'center' });
    const rulerText = rulerLabel.querySelector('.ruler-label-text')!;
    const rulerClear = rulerLabel.querySelector<HTMLButtonElement>('.ruler-label-clear')!;
    rulerClear.addEventListener('click', event => {
        event.stopPropagation();
        callbacks.onMeasureClear();
    });
    let rulerLine: LngLat[] = [];
    /** turns the label to the line's direction on screen, which the globe changes as it moves */
    const alignRulerLabel = () => {
        if (rulerLine.length < 2) return;
        const mid = rulerLine.length >> 1;
        const from = map.project(rulerLine[Math.max(0, mid - 1)]);
        const to = map.project(rulerLine[Math.min(rulerLine.length - 1, mid + 1)]);
        let degrees = Math.atan2(to.y - from.y, to.x - from.x) * 180 / Math.PI;
        // never upside down
        if (degrees > 90) degrees -= 180;
        else if (degrees < -90) degrees += 180;
        rulerMarker.setRotation(degrees);
    };
    map.on('move', alignRulerLabel);
    const drawRuler = () => {
        const [a, b = ruler.hover] = ruler.points;
        const features: Feature[] = ruler.points.map(coordinates => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates } }));
        if (a && b) {
            // the line is the great circle, because that is the distance being reported
            rulerLine = greatCircle(a, b);
            const distance = formatKm(pathLengthKm([a, b]), lang);
            features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: rulerLine } });
            rulerText.textContent = distance;
            const final = ruler.points.length === 2;
            if (final && !rulerLabel.classList.contains('is-final')) {
                rulerClear.ariaLabel = rulerClear.title = callbacks.text().ui.clearMeasurement;
                rulerLabel.classList.add('is-final');
            }
            rulerMarker.setLngLat(rulerLine[rulerLine.length >> 1]).addTo(map);
            alignRulerLabel();
            callbacks.onMeasure(distance);
        } else {
            rulerLine = [];
            rulerLabel.classList.remove('is-final');
            rulerMarker.remove();
        }
        const visible = features.length > 0;
        setVisible('ruler-casing', visible);
        setVisible('ruler-line', visible);
        setVisible('ruler-point', visible);
        map.getSource<GeoJSONSource>('ruler')?.setData({ type: 'FeatureCollection', features });
    };
    const resetRuler = () => {
        ruler.points = [];
        ruler.hover = null;
        if (map.getSource('ruler')) drawRuler();
    };

    // pointer work happens once per frame, however many mouse events arrive
    let frame = 0;
    map.on('mousemove', event => {
        cursor = event.point;
        const measuring = tool === 'measure-distance' && ruler.points.length === 1;
        if (!measuring && !hasCoordsSubscriber()) return;
        const at: LngLat = [event.lngLat.lng, event.lngLat.lat];
        if (frame) return;
        frame = requestAnimationFrame(() => {
            frame = 0;
            publish(false);
            if (tool === 'measure-distance' && ruler.points.length === 1) {
                ruler.hover = at;
                drawRuler();
            }
        });
    });
    map.on('mouseout', () => {
        cursor = null;
    });

    const setTool = (next: MapTool) => {
        tool = next;
        resetRuler();
        container.classList.toggle('tool-measure', next === 'measure-distance');
        container.classList.toggle('tool-marker', next === 'marker');
    };

    // ---------- markers ----------
    const pins = new Set<{ close: () => void }>();

    const addMarker = (clicked: MapLngLat) => {
        // a click on a repeated world copy reports a longitude past ±180
        const lngLat = clicked.wrap();
        const text = callbacks.text().marker;
        const pin = div('map-pin', `<div class="map-pin-shadow"></div><div class="map-pin-ripple"></div><div class="map-pin-body">${PIN_SVG}</div>`);
        const marker = new Marker({ element: pin, anchor: 'bottom' }).setLngLat(clicked).addTo(map);

        // the card opens once the pin has landed
        const content = div('glass-popup-content is-new', POPUP_HTML);
        content.addEventListener('animationend', () => content.classList.remove('is-new'), { once: true });
        part('.popup-photo', content).append(...photoTiles(lngLat));
        const coordinates = `${lngLat.lat.toFixed(5)}, ${lngLat.lng.toFixed(5)}`;
        // named after the nearest settlement label on screen, when there is one
        const at = map.project(lngLat);
        const near = map
            .queryRenderedFeatures([[at.x - 40, at.y - 40], [at.x + 40, at.y + 40]], { layers: SETTLEMENT_LABEL_IDS.filter(id => map.getLayoutProperty(id, 'visibility') !== 'none') })
            .map(f => f.properties[`name:${lang}`] ?? f.properties['name:en'] ?? f.properties.name)
            .find(Boolean);
        part('.popup-title', content).textContent = near ? String(near) : text.selectedLocation;
        part('.popup-coords-text', content).textContent = coordinates;
        part('.popup-coords', content).title = text.copy;
        part('.popup-btn-primary span', content).textContent = text.openInGoogleMaps;
        part('.popup-btn-danger', content).title = text.removeMarker;
        part('.popup-btn-danger', content).ariaLabel = text.removeMarker;
        part('.popup-coords', content).addEventListener('click', () => {
            void navigator.clipboard.writeText(coordinates).then(() => {
                part('.popup-coords-icon', content).innerHTML = ICON_CHECK;
                part('.popup-coords', content).classList.add('is-copied');
                later(`copied:${coordinates}`, 1400, () => {
                    part('.popup-coords-icon', content).innerHTML = ICON_COPY;
                    part('.popup-coords', content).classList.remove('is-copied');
                });
            }, error => console.error('[map] clipboard:', error));
        });
        part<HTMLAnchorElement>('.popup-btn-primary', content).href = `https://www.google.com/maps?q=${lngLat.lat},${lngLat.lng}`;

        const popup = new Popup({ offset: 48, closeButton: false, closeOnClick: false, maxWidth: 'none' }).setDOMContent(content).setLngLat(clicked);
        let closing = 0;
        const open = () => {
            window.clearTimeout(closing);
            content.classList.remove('popup-closing');
            popup.addTo(map);
        };
        const close = () => {
            if (!popup.isOpen()) return;
            content.classList.add('popup-closing');
            closing = window.setTimeout(() => popup.remove(), POPUP_EXIT_MS);
        };
        const record = { close };
        pins.add(record);
        open();

        pin.addEventListener('click', event => {
            event.stopPropagation();
            if (popup.isOpen() && !content.classList.contains('popup-closing')) close();
            else open();
        });
        content.querySelector('.popup-btn-danger')!.addEventListener('click', () => {
            pins.delete(record);
            close();
            pin.classList.add('map-pin-removing');
            window.setTimeout(() => marker.remove(), POPUP_EXIT_MS);
        });
    };

    map.on('click', event => {
        if (tool === 'measure-distance') {
            ruler.points.push([event.lngLat.lng, event.lngLat.lat]);
            ruler.hover = null;
            drawRuler();
            if (ruler.points.length === 2) {
                // keeps the finished line on the map; only the tool ends
                tool = null;
                container.classList.remove('tool-measure');
                callbacks.onToolDone();
            }
        } else if (tool === 'marker') {
            addMarker(event.lngLat);
            setTool(null);
            callbacks.onToolDone();
        } else {
            pins.forEach(pin => pin.close());
        }
    });

    // ---------- camera ----------
    const pulseAt = (center: [number, number]) => {
        const el = div('map-arrival');
        const marker = new Marker({ element: el }).setLngLat(center).addTo(map);
        el.addEventListener('animationend', () => marker.remove());
    };

    let userDot: Marker | null = null;

    map.once('load', () => {
        // tilted views: MapLibre's default (9.3 zoom levels on screen, 3x tiles) drops to zoom 7 data near the horizon,
        // so villages and roads appear only close by; 6 and 6 keep zoom 9+ data out there (measured at pitch 70 over
        // Rila: +30% map bytes; at pitch 60 over Sofia: the same bytes). Only the vector map: the DEM is the big cost
        map.setSourceTileLodParams(6, 6, 'omt');
        // switch to the next, more detailed tiles half a zoom level sooner (rounded, not floored): asked for, and
        // measured at 1.4-2x the map bytes in the upper half of each zoom level
        const omt: Source | undefined = map.getSource('omt');
        if (omt) omt.roundZoom = true;
        callbacks.onLoad();
        publish(true);
        map.easeTo({ zoom: 3.5, duration: 2400, easing: t => 1 - (1 - t) ** 4 });
        // once the intro settles, pre-resolve OpenFreeMap TileJSON + TLS so the first zoom past z4 has no serial stall
        map.once('idle', () => {
            if (!destroyed) warmOmtRemote();
        });
    });

    return {
        setTool,
        zoomIn: () => zoomByStep(1),
        zoomOut: () => zoomByStep(-1),

        clearMeasurement: () => setTool(null),

        setBasemap(id: MapStyleId) {
            if (id === basemap) return;
            releaseTempCaps(false);
            const prev = basemap;
            basemap = id;
            publishTopoMaps();
            const satellite = id === 'satellite';
            const topographic = id === 'topographic';
            const ink = INK[id];
            syncTerrain3D();
            syncBuilding3DStyle();
            syncLabels();
            syncOmtLod();
            // stop topographic raster requests immediately when leaving topographic
            if (prev === 'topographic' && !topographic) {
                activeNationalCodes.clear();
                TOPO_RASTER_LAYER_IDS.forEach(layer => {
                    setVisible(layer, false);
                    map.setPaintProperty(layer, 'raster-opacity', 0);
                });
            }
            // both basemaps are drawn during the crossfade; the covered ones are dropped when the map settles
            if (satellite) {
                SATELLITE_LAYERS.forEach(([layer]) => setVisible(layer, true));
            } else {
                FEATURE_LAYER_IDS.forEach(layer => setVisible(layer, true));
                if (topographic) {
                    TOPO_OVERVIEW_LAYER_IDS.forEach(layer => setVisible(layer, true));
                    const [otm] = TOPO_RASTER_LAYERS;
                    const showOtm = () => {
                        setVisible(otm[0], true);
                        map.setPaintProperty(otm[0], 'raster-opacity', otm[1]);
                    };
                    // below national topo zoom, OpenTopoMap shows immediately; at z9+, wait for topoClip/topoMasks
                    // (~8 KB brotli) so occluded OpenTopoMap tiles are skipped and only in-view national maps mount
                    if (topoOtmReady || map.getZoom() < NATIONAL_TOPO_FROM) showOtm();
                    if (topoCells) {
                        syncNationalTopoLayers();
                        publishTopoMaps();
                    } else {
                        void ensureTopoReady().then(() => {
                            if (destroyed || basemap !== 'topographic') return;
                            showOtm();
                            syncNationalTopoLayers();
                            publishTopoMaps();
                        });
                    }
                }
            }
            if (satellite || prev === 'satellite') {
                SATELLITE_LAYERS.forEach(([layer, opacity]) => map.setPaintProperty(layer, 'raster-opacity', satellite ? opacity : 0));
            }
            // keep topo overview opaque underneath while satellite fades over it; crossfade between political and topo
            if (!satellite && (topographic || prev === 'topographic')) {
                map.setPaintProperty('topo-relief', 'color-relief-opacity', topographic ? TOPO_RELIEF_OPACITY : 0);
                map.setPaintProperty('topo-hillshade', 'hillshade-exaggeration', topographic ? TOPO_HILLSHADE_EXAGGERATION : 0);
            }
            map.setPaintProperty('background', 'background-color', ink.background);
            for (const layer of [...LABEL_LAYER_IDS, 'graticule-label']) {
                map.setPaintProperty(layer, 'text-color', WATER_LABEL_IDS.includes(layer) ? ink.water : layer === 'graticule-label' ? ink.grid : ink.text);
                map.setPaintProperty(layer, 'text-halo-color', ink.halo);
            }
            BORDER_LAYER_IDS.forEach(layer => map.setPaintProperty(layer, 'line-color', ink.border));
            map.setPaintProperty('graticule-line', 'line-color', ink.grid);
            map.once('idle', () => {
                if (basemap !== id) return;
                if (satellite) {
                    FEATURE_LAYER_IDS.forEach(layer => setVisible(layer, false));
                    TOPO_OVERVIEW_LAYER_IDS.forEach(layer => setVisible(layer, false));
                    if (map.getPaintProperty('topo-relief', 'color-relief-opacity') !== 0) {
                        map.setPaintProperty('topo-relief', 'color-relief-opacity', 0);
                        map.setPaintProperty('topo-hillshade', 'hillshade-exaggeration', 0);
                    }
                } else if (topographic) {
                    SATELLITE_LAYERS.forEach(([layer]) => setVisible(layer, false));
                } else {
                    TOPO_OVERVIEW_LAYER_IDS.forEach(layer => setVisible(layer, false));
                    SATELLITE_LAYERS.forEach(([layer]) => setVisible(layer, false));
                }
            });
        },

        /** 3D terrain relief, extruded buildings, and pitched/rotatable camera on any basemap */
        setTerrain3D(on: boolean) {
            if (on === terrain3dRequested) return;
            terrain3dRequested = on;
            syncTerrain3D();
        },

        setLabels(on: boolean) {
            if (on === labelsVisible) return;
            labelsVisible = on;
            syncLabels();
        },

        setBorders(on: boolean) {
            if (on === bordersVisible) return;
            bordersVisible = on;
            fadeLine('border-state', 0.55, on);
            fadeLine('border-country', 0.75, on);
            fadeLine('border-disputed', 0.75, on);
        },

        setGraticule(on: boolean) {
            if (on === graticuleVisible) return;
            graticuleVisible = on;
            if (on && !graticulePopulated) {
                graticulePopulated = true;
                map.getSource<GeoJSONSource>('graticule')?.setData(buildGraticule());
            }
            fadeLine('graticule-line', 0.35, on);
            setVisible('graticule-label', on);
        },

        /** first-level regions of one country (ISO 3166-1 alpha-3), from geoBoundaries via scripts/buildAdmin1.mjs */
        setAdminCountry(code: string | null) {
            const valid = code && ISO_ALPHA3.test(code) ? code : null;
            if (valid === adminCountry) return;
            adminCountry = valid;
            const visible = valid !== null;
            setVisible('admin-fill', visible);
            setVisible('admin-line', visible);
            setVisible(ADMIN_LABEL_LAYER_ID, visible && labelsVisible);
            map.getSource<GeoJSONSource>('admin')?.setData(valid ? `/data/admin1/${valid}.json` : EMPTY);
        },

        setLanguage(next: MapLanguage) {
            if (next === lang) return;
            lang = next;
            LABEL_LAYER_IDS.forEach(layer => map.setLayoutProperty(layer, 'text-field', textField(next)));
            if (ruler.points.length) drawRuler();
        },

        getCamera: () => ({
            center: map.getCenter(),
            zoom: map.getZoom(),
            bearing: map.getBearing(),
            pitch: map.getPitch()
        }),

        /** the world as a globe in space, or flat (Mercator) */
        setGlobe(on: boolean) {
            if (on === globe) return;
            globe = on;
            const willZoomOut = on && map.getZoom() > 2.4;
            globeZoomCap = willZoomOut ? 2 : null;
            syncOmtLod();
            map.setProjection({ type: on ? 'globe' : 'mercator' });
            applySky();
            container.classList.toggle('is-globe', on);
            if (on && !stars) {
                stars = import('./starfield').then(({ starfieldUrl }) => starfieldUrl()).then(
                    url => { if (!destroyed) container.style.setProperty('--stars', `url(${url})`); },
                    error => { stars = null; console.error('[map] stars:', error); }
                );
            }
            driftStars();
            // step back far enough to see that the shape changed
            if (willZoomOut) map.easeTo({ zoom: 2.4, duration: 1400, easing: t => 1 - (1 - t) ** 4 });
        },

        flyTo(center: [number, number], zoom: number, bbox?: [number, number, number, number], name?: string) {
            releaseTempCaps(true);
            flushZoomBurst();
            if (bbox) {
                const fitted = map.cameraForBounds(bbox, { padding: 50 });
                if (fitted?.center && fitted.zoom !== undefined) {
                    const fc = fitted.center;
                    const c: [number, number] = Array.isArray(fc) ? [fc[0], fc[1]] : ['lng' in fc ? fc.lng : fc.lon, fc.lat];
                    stepAbort?.abort();
                    stepAbort = new AbortController();
                    prefetchView(c, fitted.zoom, stepAbort.signal);
                }
                map.fitBounds(bbox, { padding: 50 });
                return;
            }
            const epoch = ++flyEpoch;
            const cur = map.getCenter();
            const distKm = pathLengthKm([[cur.lng, cur.lat], center]);
            if (distKm > 150) {
                const abort = new AbortController();
                const omtCap = omtCapForBasemap();
                const targetZ = Math.min(omtCap, Math.max(0, Math.round(zoom)));
                // Start downloading the exact destination tiles at t=0 so they are already cached when landing
                prefetchView(center, zoom, abort.signal);
                // Warm destination z2 & z3 local overview tiles so the high-altitude arc never flashes blank
                for (const oz of [2, 3]) {
                    for (const [tx, ty] of viewportTilesAt(center, oz, oz, 512, 4)) {
                        prefetchOmtTile(oz, tx, ty, abort.signal);
                    }
                }
                flyState = { dest: center, targetZoom: zoom, abort, capped: targetZ > OMT_OVERVIEW_MAX_ZOOM };
                syncOmtLod();
            }
            map.flyTo({ center, zoom, speed: 1.4, curve: 1.5 });
            map.once('moveend', () => {
                if (flyEpoch !== epoch || destroyed) return;
                pulseAt(center);
                if (!name) return;
                // the search data and the map label can disagree by a few hundred metres: settle on the label
                const at = map.project(center);
                const layers = SETTLEMENT_LABEL_IDS.filter(id => map.getLayoutProperty(id, 'visibility') !== 'none');
                const target = name.toLowerCase();
                const match = map
                    .queryRenderedFeatures([[at.x - 100, at.y - 100], [at.x + 100, at.y + 100]], { layers })
                    .find(f => ['name', 'name:en', 'name:bg', 'name:it'].some(key => String(f.properties[key] ?? '').toLowerCase() === target));
                if (match?.geometry.type === 'Point') {
                    const [lng, lat] = match.geometry.coordinates;
                    map.easeTo({ center: [lng, lat], duration: 600, easing: t => t * (2 - t) });
                }
            });
        },

        /** resolves when the position was found or refused */
        locateMe: () => new Promise<void>(resolve => {
            if (!('geolocation' in navigator)) {
                alert(callbacks.text().controls.locateUnsupported);
                return resolve();
            }
            navigator.geolocation.getCurrentPosition(
                ({ coords }) => {
                    const at: [number, number] = [coords.longitude, coords.latitude];
                    map.flyTo({ center: at, zoom: 14, essential: true });
                    userDot?.remove();
                    userDot = new Marker({ element: div('map-user-dot') }).setLngLat(at).addTo(map);
                    resolve();
                },
                error => {
                    console.error('[map] geolocation:', error);
                    alert(callbacks.text().controls.locateFailed);
                    resolve();
                }
            );
        }),

        destroy() {
            destroyed = true;
            stepAbort?.abort();
            releaseTempCaps(true);
            flushZoomBurst();
            roofs?.destroy();
            cancelAnimationFrame(frame);
            rulerMarker.remove();
            timers.forEach(id => window.clearTimeout(id));
            map.remove();
        }
    };
}

export type MapController = ReturnType<typeof createMapController>;
