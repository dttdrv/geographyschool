import { Map as MapLibre, Marker, Popup, setWorkerUrl, type GeoJSONSource, type LngLat as MapLngLat, type Point } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Feature, FeatureCollection } from 'geojson';
import {
    mapStyle, textField, INK, POLITICAL_BASE_LAYER_IDS, FEATURE_LAYER_IDS, TOPO_LAYER_IDS, TOPO_HILLSHADE_EXAGGERATION,
    TERRAIN_SOURCE_ID, TERRAIN_EXAGGERATION, LABEL_LAYER_IDS, WATER_LABEL_IDS, BORDER_LAYER_IDS, SETTLEMENT_LABEL_IDS, SATELLITE_LAYERS,
    type MapLanguage, type MapStyleId
} from './mapStyles';
import { greatCircle, pathLengthKm, type LngLat } from '../../utils/geo';
import { publishCoords } from '../../utils/coords';
import { starfieldUrl } from './starfield';
import { setSearchView } from '../../utils/searchEngine';
import type { Translation } from '../../utils/translations';

setWorkerUrl(workerUrl);

export type MapTool = 'marker' | 'measure-distance' | null;

export interface MapCallbacks {
    onLoad: () => void;
    onMeasure: (measurement: string) => void;
    /** a tool finished on its own: the marker was placed, the second ruler point was set */
    onToolDone: () => void;
    /** the clear button on the finished ruler was pressed */
    onMeasureClear: () => void;
    text: () => Translation;
}

const ISO_ALPHA3 = /^[A-Z]{3}$/;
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

const PIN_SVG = '<svg viewBox="0 0 28 36" width="28" height="36" aria-hidden="true"><path d="M14 35C14 35 26 22.5 26 13.5a12 12 0 1 0-24 0C2 22.5 14 35 14 35Z" fill="#ef4444" stroke="#fff" stroke-width="2"/><circle cx="14" cy="13.5" r="4.5" fill="#fff"/></svg>';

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

/** Owns the map and everything drawn on it. React only tells it what state to show. */
export function createMapController(container: HTMLElement, callbacks: MapCallbacks) {
    const map = new MapLibre({
        container,
        style: mapStyle,
        center: [20, 50], // Europe
        zoom: 2.6,
        minZoom: 1.2,
        maxZoom: 18,
        attributionControl: false, // credited in the UI, see ATTRIBUTION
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
    let terrain3dRequested = false;
    let terrain3dActive = false;
    let terrainEpoch = 0;
    let globe = false;
    let stars: Promise<void> | null = null;
    // the stars drift against the turning globe, a little, for depth
    const driftStars = () => {
        if (!globe) return;
        const { lng, lat } = map.getCenter();
        container.style.setProperty('--sky-x', `${(-lng * 3).toFixed(1)}px`);
        container.style.setProperty('--sky-y', `${(lat * 3).toFixed(1)}px`);
    };
    map.on('move', driftStars);
    let lang: MapLanguage = 'en';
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

    // one sky for both: a glow at the globe's rim, fading as the camera nears the ground, and a pale
    // daytime sky over the horizon of tilted 3D relief (otherwise the page's dark background shows there)
    const applySky = () => map.setSky({
        ...(terrain3dActive && { 'sky-color': '#a9cdee', 'horizon-color': '#e9f1f8', 'fog-color': '#e9f1f8', 'sky-horizon-blend': 0.7, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.85 }),
        'atmosphere-blend': globe ? ['interpolate', ['linear'], ['zoom'], 0, 1, 4, 1, 7, 0] : 0
    });

    const syncTerrain3D = () => {
        const on = terrain3dRequested && basemap === 'topographic';
        if (on === terrain3dActive) return;
        terrain3dActive = on;
        applySky();
        const epoch = ++terrainEpoch;
        if (on) {
            map.setMaxPitch(TERRAIN_MAX_PITCH);
            map.dragRotate.enable();
            map.touchPitch.enable();
            map.touchZoomRotate.enableRotation();
            map.keyboard.enableRotation();
            map.setTerrain({ source: TERRAIN_SOURCE_ID, exaggeration: TERRAIN_EXAGGERATION });
            map.easeTo({ pitch: Math.max(map.getPitch(), TERRAIN_DEFAULT_PITCH), duration: TERRAIN_EASE_MS, easing: t => 1 - (1 - t) ** 3 });
        } else {
            map.dragRotate.disable();
            map.touchPitch.disable();
            map.touchZoomRotate.disableRotation();
            map.keyboard.disableRotation();
            map.setTerrain(null);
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
    const publish = () => {
        const at = (cursor ? map.unproject(cursor) : map.getCenter()).wrap();
        publishCoords({ lat: at.lat, lng: at.lng, zoom: map.getZoom() });
    };
    map.on('move', publish);
    map.on('moveend', () => {
        const center = map.getCenter();
        setSearchView(center.lat, center.lng, map.getZoom());
    });

    // ---------- country highlight ----------
    let hovered: string | null = null;
    const highlight = (iso: string | null) => {
        if (iso === hovered) return;
        if (hovered) map.setFeatureState({ source: 'countries', id: hovered }, { hover: false });
        if (iso) map.setFeatureState({ source: 'countries', id: iso }, { hover: true });
        hovered = iso;
    };
    const highlightAt = (point: Point) => {
        if (tool || basemap !== 'political' || map.getZoom() >= 7.5 || map.isMoving()) return highlight(null);
        const [feature] = map.queryRenderedFeatures(point, { layers: ['country-fill'] });
        highlight(typeof feature?.id === 'string' ? feature.id : null);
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
        map.getSource<GeoJSONSource>('ruler')?.setData({ type: 'FeatureCollection', features });
    };
    const resetRuler = () => {
        ruler.points = [];
        ruler.hover = null;
        if (map.getSource('ruler')) drawRuler();
    };

    // the hover hit-test decodes country outlines, the costliest pointer work: it runs at most every
    // HOVER_MS while the pointer moves, and once more where it stops
    const HOVER_MS = 60;
    let lastHover = 0;
    const hoverAt = (point: Point) => {
        const now = performance.now();
        if (now - lastHover >= HOVER_MS) {
            lastHover = now;
            highlightAt(point);
        }
        later('hover', HOVER_MS, () => {
            lastHover = performance.now();
            if (cursor) highlightAt(cursor);
        });
    };

    // pointer work happens once per frame, however many mouse events arrive
    let frame = 0;
    map.on('mousemove', event => {
        cursor = event.point;
        const at: LngLat = [event.lngLat.lng, event.lngLat.lat];
        if (frame) return;
        frame = requestAnimationFrame(() => {
            frame = 0;
            publish();
            if (tool === 'measure-distance' && ruler.points.length === 1) {
                ruler.hover = at;
                drawRuler();
            }
            if (cursor) hoverAt(cursor);
        });
    });
    map.on('mouseout', () => {
        cursor = null;
        window.clearTimeout(timers.get('hover'));
        highlight(null);
    });

    const setTool = (next: MapTool) => {
        tool = next;
        resetRuler();
        highlight(null);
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
        callbacks.onLoad();
        publish();
        map.easeTo({ zoom: 3.5, duration: 2400, easing: t => 1 - (1 - t) ** 4 });
    });

    return {
        setTool,
        zoomIn: () => map.zoomIn(),
        zoomOut: () => map.zoomOut(),

        clearMeasurement: () => setTool(null),

        setBasemap(id: MapStyleId) {
            basemap = id;
            const satellite = id === 'satellite';
            const topographic = id === 'topographic';
            const ink = INK[id];
            highlight(null);
            syncTerrain3D();
            // both basemaps are drawn during the crossfade; the covered ones are dropped when the map settles
            if (satellite) {
                SATELLITE_LAYERS.forEach(([layer]) => setVisible(layer, true));
            } else {
                FEATURE_LAYER_IDS.forEach(layer => setVisible(layer, true));
                if (topographic) TOPO_LAYER_IDS.forEach(layer => setVisible(layer, true));
                else POLITICAL_BASE_LAYER_IDS.forEach(layer => setVisible(layer, true));
            }
            SATELLITE_LAYERS.forEach(([layer, opacity]) => map.setPaintProperty(layer, 'raster-opacity', satellite ? opacity : 0));
            // keep topo opaque underneath while satellite fades over it; crossfade when moving between political and topo
            if (!satellite) {
                map.setPaintProperty('topo-relief', 'color-relief-opacity', topographic ? 1 : 0);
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
                    POLITICAL_BASE_LAYER_IDS.forEach(layer => setVisible(layer, false));
                    FEATURE_LAYER_IDS.forEach(layer => setVisible(layer, false));
                    TOPO_LAYER_IDS.forEach(layer => setVisible(layer, false));
                    if (map.getPaintProperty('topo-relief', 'color-relief-opacity') !== 0) {
                        map.setPaintProperty('topo-relief', 'color-relief-opacity', 0);
                        map.setPaintProperty('topo-hillshade', 'hillshade-exaggeration', 0);
                    }
                } else if (topographic) {
                    POLITICAL_BASE_LAYER_IDS.forEach(layer => setVisible(layer, false));
                    SATELLITE_LAYERS.forEach(([layer]) => setVisible(layer, false));
                } else {
                    TOPO_LAYER_IDS.forEach(layer => setVisible(layer, false));
                    SATELLITE_LAYERS.forEach(([layer]) => setVisible(layer, false));
                }
            });
        },

        /** 3D terrain mesh and pitched camera; active only while the topographic basemap is selected */
        setTerrain3D(on: boolean) {
            terrain3dRequested = on;
            syncTerrain3D();
        },

        setLabels(on: boolean) {
            LABEL_LAYER_IDS.forEach(layer => setVisible(layer, on));
        },

        setBorders(on: boolean) {
            fadeLine('border-state', 0.55, on);
            fadeLine('border-country', 0.75, on);
            fadeLine('border-disputed', 0.75, on);
        },

        setGraticule(on: boolean) {
            fadeLine('graticule-line', 0.35, on);
            setVisible('graticule-label', on);
        },

        /** first-level regions of one country (ISO 3166-1 alpha-3), from geoBoundaries */
        setAdminCountry(code: string | null) {
            const valid = code && ISO_ALPHA3.test(code) ? code : null;
            map.getSource<GeoJSONSource>('admin')?.setData(valid
                ? `https://media.githubusercontent.com/media/wmgeolab/geoBoundaries/main/releaseData/gbOpen/${valid}/ADM1/geoBoundaries-${valid}-ADM1_simplified.geojson`
                : EMPTY);
        },

        setLanguage(next: MapLanguage) {
            lang = next;
            LABEL_LAYER_IDS.forEach(layer => map.setLayoutProperty(layer, 'text-field', textField(next)));
            if (ruler.points.length) drawRuler();
        },

        /** the world as a globe in space, or flat (Mercator) */
        setGlobe(on: boolean) {
            globe = on;
            map.setProjection({ type: on ? 'globe' : 'mercator' });
            applySky();
            container.classList.toggle('is-globe', on);
            if (on && !stars) {
                stars = starfieldUrl().then(
                    url => container.style.setProperty('--stars', `url(${url})`),
                    error => console.error('[map] stars:', error)
                );
            }
            driftStars();
            // step back far enough to see that the shape changed
            if (on && map.getZoom() > 2.4) map.easeTo({ zoom: 2.4, duration: 1400, easing: t => 1 - (1 - t) ** 4 });
        },

        flyTo(center: [number, number], zoom: number, bbox?: [number, number, number, number], name?: string) {
            if (bbox) {
                map.fitBounds(bbox, { padding: 50 });
                return;
            }
            map.flyTo({ center, zoom, speed: 1.4, curve: 1.5 });
            map.once('moveend', () => {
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
            cancelAnimationFrame(frame);
            rulerMarker.remove();
            timers.forEach(id => window.clearTimeout(id));
            map.remove();
        }
    };
}

export type MapController = ReturnType<typeof createMapController>;
