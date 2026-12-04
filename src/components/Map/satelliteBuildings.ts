import type { Map as MapLibre, MapGeoJSONFeature } from 'maplibre-gl';
import { getCachedSatTile } from './satProtocol';

export interface SatelliteBuildingsOptions {
    /** Vector source ID containing extruded buildings (must have numeric or promoted feature IDs). */
    source: string;
    /** Rendered fill-extrusion layer IDs to sample (e.g. ['building-3d'] or ['building-3d', 'building-part-3d']). */
    layerIds: readonly string[];
    /** CORS-enabled XYZ/WMTS imagery template with {z}, {y}, {x} placeholders (reuses satProtocol cache). */
    imageryTileUrl: string;
    /** Minimum map zoom at which roof sampling runs (default 13). */
    minZoom?: number;
}

interface SampleTarget {
    id: string | number;
    sourceLayer: string;
    px: number;
    py: number;
}

const MAX_SAMPLED_CACHE = 25_000;
const MAX_TILE_CACHE = 32;
const MAX_TILES_PER_PASS = 12;
// 1 pixel at z15 is ~3.5m (3x3 roof average = ~10m) and matches pitched 3D LOD tiles already loaded by MapLibre
const MAX_SAMPLE_ZOOM = 16;
const FEATURES_PER_SLICE = 80;

const lngLatToTilePixel = (lng: number, lat: number, z: number): { tx: number; ty: number; px: number; py: number } => {
    const n = 2 ** z;
    const x = ((lng + 180) / 360) * n;
    const rad = (lat * Math.PI) / 180;
    const y = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    return {
        tx: ((tx % n) + n) % n,
        ty: Math.max(0, Math.min(n - 1, ty)),
        px: Math.max(0, Math.min(255, Math.floor((x - tx) * 256))),
        py: Math.max(0, Math.min(255, Math.floor((y - ty) * 256)))
    };
};

const geometryCenter = (feature: MapGeoJSONFeature): [number, number] | null => {
    const geom = feature.geometry;
    const ring =
        geom.type === 'Polygon'
            ? geom.coordinates[0]
            : geom.type === 'MultiPolygon'
                ? geom.coordinates[0]?.[0]
                : null;
    if (!ring || ring.length === 0) return null;
    let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity;
    for (let i = 0; i < ring.length; i++) {
        const [lng, lat] = ring[i];
        if (lng < minLng) minLng = lng;
        if (lng > maxLng) maxLng = lng;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
    }
    return [(minLng + maxLng) / 2, (minLat + maxLat) / 2];
};

const toHex = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');

/** Averages a 3x3 patch around (px, py) and gently lifts deep shadows so roofs stay legible under 3D lighting. */
const sampleRoofHex = (pixels: Uint8ClampedArray, px: number, py: number): string => {
    let r = 0, g = 0, b = 0, count = 0;
    for (let dy = -1; dy <= 1; dy++) {
        const y = py + dy;
        if (y < 0 || y >= 256) continue;
        for (let dx = -1; dx <= 1; dx++) {
            const x = px + dx;
            if (x < 0 || x >= 256) continue;
            const i = (y * 256 + x) * 4;
            r += pixels[i];
            g += pixels[i + 1];
            b += pixels[i + 2];
            count++;
        }
    }
    if (!count) return '#d6d2ca';
    r /= count;
    g /= count;
    b /= count;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (lum < 78) {
        const boost = (78 - lum) * 0.65;
        r += boost;
        g += boost;
        b += boost;
    }
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
};

const yieldFrame = () => new Promise<void>(resolve => {
    setTimeout(resolve, 0);
});

/**
 * Self-contained satellite-matched roof colorer for extruded 3D buildings.
 * On `idle` (zero per-frame work), samples the live satellite imagery tile from satProtocol's in-memory
 * cache (or HTTP cache fallback) at each visible building's footprint centroid and writes `feature-state.satColor`
 * in short non-blocking slices so MapLibre's native `fill-extrusion` keeps full 3D terrain draping, depth
 * occlusion, and directional shading without causing main-thread long tasks.
 */
export function createSatelliteBuildings(map: MapLibre, options: SatelliteBuildingsOptions) {
    const { source, layerIds, imageryTileUrl, minZoom = 13 } = options;
    const sampled = new Set<string>();
    const tilePixels = new Map<string, Uint8ClampedArray | null>();
    const pendingTiles = new Map<string, Promise<Uint8ClampedArray | null>>();
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let active = false;
    let epoch = 0;

    const loadTilePixels = (z: number, tx: number, ty: number): Promise<Uint8ClampedArray | null> => {
        const key = `${z}/${ty}/${tx}`;
        if (tilePixels.has(key)) return Promise.resolve(tilePixels.get(key) ?? null);
        const existing = pendingTiles.get(key);
        if (existing) return existing;

        const url = imageryTileUrl
            .replace('{z}', String(z))
            .replace('{y}', String(ty))
            .replace('{x}', String(tx));

        const cachedBuf = getCachedSatTile(url);
        const blobPromise = cachedBuf
            ? Promise.resolve(new Blob([cachedBuf]))
            : fetch(url, { mode: 'cors', cache: 'force-cache' }).then(res => (res.ok ? res.blob() : null));

        const promise = blobPromise
            .then(blob => (blob ? createImageBitmap(blob) : null))
            .then(bitmap => {
                if (!bitmap || !ctx) return null;
                ctx.clearRect(0, 0, 256, 256);
                ctx.drawImage(bitmap, 0, 0, 256, 256);
                bitmap.close();
                const data = ctx.getImageData(0, 0, 256, 256).data;
                if (tilePixels.size >= MAX_TILE_CACHE) {
                    const oldest = tilePixels.keys().next().value;
                    if (oldest !== undefined) tilePixels.delete(oldest);
                }
                tilePixels.set(key, data);
                return data;
            })
            .catch(() => null)
            .finally(() => pendingTiles.delete(key));

        pendingTiles.set(key, promise);
        return promise;
    };

    const sampleVisible = async () => {
        if (!active || !ctx || map.isMoving() || map.getZoom() < minZoom) return;
        const myEpoch = ++epoch;
        const visibleLayers = layerIds.filter(
            id => map.getLayer(id) && map.getLayoutProperty(id, 'visibility') !== 'none'
        );
        if (!visibleLayers.length) return;

        const features = map.queryRenderedFeatures({ layers: visibleLayers });
        if (!features.length) return;

        if (sampled.size > MAX_SAMPLED_CACHE) sampled.clear();
        // On pitched 3D views MapLibre's LOD loads ~0.5-1 zoom coarser than flat zoom+1: matching the
        // loaded tile zoom hits satProtocol's in-memory cache instead of downloading dozens of z16+ tiles.
        const pitchOffset = map.getPitch() > 25 ? 0.5 : 0;
        const sampleZoom = Math.min(MAX_SAMPLE_ZOOM, Math.max(minZoom, Math.round(map.getZoom() + 1 - pitchOffset)));
        const byTile = new Map<string, { z: number; tx: number; ty: number; targets: SampleTarget[] }>();
        let deferred = false;

        for (const feature of features) {
            const id = feature.id;
            const sourceLayer = feature.sourceLayer;
            if (id === undefined || !sourceLayer) continue;
            const cacheKey = `${sourceLayer}:${String(id)}`;
            if (sampled.has(cacheKey)) continue;
            const center = geometryCenter(feature);
            if (!center) continue;

            const { tx, ty, px, py } = lngLatToTilePixel(center[0], center[1], sampleZoom);
            const tileKey = `${sampleZoom}/${ty}/${tx}`;
            let bucket = byTile.get(tileKey);
            if (!bucket) {
                if (byTile.size >= MAX_TILES_PER_PASS) { deferred = true; continue; }
                bucket = { z: sampleZoom, tx, ty, targets: [] };
                byTile.set(tileKey, bucket);
            }
            bucket.targets.push({ id, sourceLayer, px, py });
        }

        if (!byTile.size) return;

        await Promise.all(
            Array.from(byTile.values()).map(async ({ z, tx, ty, targets }) => {
                const pixels = await loadTilePixels(z, tx, ty);
                if (!pixels || !active || myEpoch !== epoch) return;
                for (let i = 0; i < targets.length; i++) {
                    if (i > 0 && i % FEATURES_PER_SLICE === 0) {
                        await yieldFrame();
                        if (!active || myEpoch !== epoch) return;
                    }
                    const t = targets[i];
                    const hex = sampleRoofHex(pixels, t.px, t.py);
                    map.setFeatureState(
                        { source, sourceLayer: t.sourceLayer, id: t.id },
                        { satColor: hex }
                    );
                    sampled.add(`${t.sourceLayer}:${String(t.id)}`);
                }
            })
        );
        if (deferred && active && myEpoch === epoch) {
            await yieldFrame();
            if (active && myEpoch === epoch) void sampleVisible();
        }
    };

    const onIdle = () => {
        void sampleVisible();
    };
    const onMoveStart = () => {
        epoch++;
    };
    map.on('idle', onIdle);
    map.on('movestart', onMoveStart);

    return {
        setEnabled(on: boolean) {
            if (on === active) return;
            active = on;
            if (on) void sampleVisible();
            else epoch++;
        },
        destroy() {
            active = false;
            epoch++;
            map.off('idle', onIdle);
            map.off('movestart', onMoveStart);
            tilePixels.clear();
            sampled.clear();
        }
    };
}
