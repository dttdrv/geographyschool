import { addProtocol, type AddProtocolAction } from 'maplibre-gl';
import { TOPO_MAPS, TOPO_CLIP_PROTOCOL } from './mapMeta.ts';
import {
    TOPO_MASKS, TOPO_MASK_GRID_ZOOM, TOPO_MASK_FINE_ZOOM,
    TOPO_OTM_UNION10, TOPO_OTM_UNION_ZOOM
} from './topoMasks.ts';

// The tiles of each TOPO_MAPS map cut at its country's land borders (masks from scripts/buildTopoMasks.mjs), as
// `topoclip://<ISO3>/{z}/{x}/{y}`:
// - tiles in a country's z9 `inside9` index fetch directly without ever downloading the border polygon JSON
// - tiles outside `inside9 ∪ border9` return EMPTY immediately without downloading the mask or the tile
// - only tiles in a z9 `border9` cell load the border polygon JSON, classify, and clip border tiles.

export const TOPO_OTM_PROTOCOL = 'topootm';
// national topo maps reach raster-opacity 1.0 at map zoom 10, which corresponds to 256px raster tile zoom 11
const NATIONAL_OPAQUE_TILE_ZOOM = 11;
const OTM_TIMEOUT_MS = 9000;
const OTM_SUBS = ['a', 'b', 'c'] as const;

/** a mask's rings in world units (0..1 across, as tiles count), each with its box */
export interface Mask { rings: Float64Array[]; boxes: Float64Array }

export type MaskJson = number[][][] | { d: number; p: number[][][] };

/** decodes either legacy float rings or compact delta-encoded integer rings into [[[lng, lat, ...]]] */
export const decodeMaskJson = (raw: MaskJson): number[][][] => {
    if (Array.isArray(raw)) return raw;
    const scale = raw.d;
    return raw.p.map(poly => poly.map(ring => {
        const out = new Array<number>(ring.length);
        let x = 0, y = 0;
        for (let i = 0; i < ring.length; i += 2) {
            x += ring[i];
            y += ring[i + 1];
            out[i] = x / scale;
            out[i + 1] = y / scale;
        }
        return out;
    }));
};

/** a mask from polygons of rings of [lng, lat, lng, lat, ...] (or compact delta JSON) */
export const toMask = (input: MaskJson): Mask => {
    const polygons = decodeMaskJson(input);
    const rings = polygons.flat().map(ring => {
        const world = new Float64Array(ring.length);
        for (let i = 0; i < ring.length; i += 2) {
            world[i] = (ring[i] + 180) / 360;
            world[i + 1] = (1 - Math.asinh(Math.tan(ring[i + 1] * Math.PI / 180)) / Math.PI) / 2;
        }
        return world;
    });
    const boxes = new Float64Array(rings.length * 4);
    rings.forEach((ring, r) => {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (let i = 0; i < ring.length; i += 2) {
            x0 = Math.min(x0, ring[i]); x1 = Math.max(x1, ring[i]);
            y0 = Math.min(y0, ring[i + 1]); y1 = Math.max(y1, ring[i + 1]);
        }
        boxes.set([x0, y0, x1, y1], r * 4);
    });
    return { rings, boxes };
};

const expandRle = (rle: number[], zoom: number): Set<number> => {
    const set = new Set<number>();
    for (let i = 0; i < rle.length; i += 3) {
        const x = rle[i] << zoom;
        for (let y = rle[i + 1], end = rle[i + 2]; y <= end; y++) set.add(x | y);
    }
    return set;
};

// MapLibre draws an empty answer as a transparent tile, not a missing one (so no parent shows through)
const emptyBuffer = () => new ArrayBuffer(0);

const grids = new Map(Object.entries(TOPO_MASKS).map(([code, { grid }]) => [code, new Set(grid)]));
const inside9 = new Map(Object.entries(TOPO_MASKS).map(([code, { inside9: rle }]) => [code, expandRle(rle, TOPO_MASK_FINE_ZOOM)]));
const border9 = new Map(Object.entries(TOPO_MASKS).map(([code, { border9: rle }]) => [code, expandRle(rle, TOPO_MASK_FINE_ZOOM)]));

// Map each z9 cell wholly inside at least one national map to the highest maxzoom covering it
const otmCovered9 = new Map<number, number>();
for (const [code, cells] of inside9) {
    const mz = TOPO_MAPS[code]?.maxzoom ?? 0;
    for (const k of cells) {
        if (mz > (otmCovered9.get(k) ?? 0)) otmCovered9.set(k, mz);
    }
}
const otmUnion10 = expandRle(TOPO_OTM_UNION10, TOPO_OTM_UNION_ZOOM);

/** true when an OpenTopoMap raster tile is 100% occluded by opaque national topographic tiles at this zoom */
export const isOtmTileOccluded = (z: number, x: number, y: number): boolean => {
    if (z < NATIONAL_OPAQUE_TILE_ZOOM) return false;
    const s9 = z - TOPO_MASK_FINE_ZOOM;
    const k9 = ((x >> s9) << TOPO_MASK_FINE_ZOOM) | (y >> s9);
    const maxz = otmCovered9.get(k9);
    if (maxz !== undefined && z <= maxz) return true;
    const s10 = z - TOPO_OTM_UNION_ZOOM;
    const k10 = ((x >> s10) << TOPO_OTM_UNION_ZOOM) | (y >> s10);
    return otmUnion10.has(k10);
};

/** true if any z9 border cell of `code` lies inside the inclusive z9 tile range */
export const hasTopoBorderInRange = (code: string, x0: number, x1: number, y0: number, y1: number): boolean => {
    const cells = border9.get(code);
    if (!cells || !cells.size) return false;
    for (let x = x0; x <= x1; x++) {
        const xb = x << TOPO_MASK_FINE_ZOOM;
        for (let y = y0; y <= y1; y++) {
            if (cells.has(xb | y)) return true;
        }
    }
    return false;
};

const masks = new Map<string, Promise<Mask>>();

const loadMask = (code: string) => {
    let mask = masks.get(code);
    if (!mask) {
        mask = fetch(`/data/topo-masks/${code}.json`).then(async response => {
            if (!response.ok) throw new Error(`topo mask ${code}: ${response.status}`);
            return toMask(await response.json() as MaskJson);
        });
        // a failed download is retried by the next tile, not remembered
        mask.catch(() => masks.delete(code));
        masks.set(code, mask);
    }
    return mask;
};

/** Pre-starts downloading a country's border mask when a border cell enters the viewport. */
export const warmTopoMask = (code: string): void => {
    if (TOPO_MAPS[code]) void loadMask(code).catch(() => {});
};

/** how a tile (x0, y0)-(x1, y1) lies against a mask: the rings it touches, or whether it is wholly in or out */
export const classify = ({ rings, boxes }: Mask, x0: number, y0: number, x1: number, y1: number): 'in' | 'out' | number[] => {
    const touching: number[] = [];
    let crossed = false;
    for (let r = 0; r < rings.length; r++) {
        if (boxes[r * 4] > x1 || boxes[r * 4 + 2] < x0 || boxes[r * 4 + 1] > y1 || boxes[r * 4 + 3] < y0) continue;
        touching.push(r);
        const ring = rings[r];
        // an edge whose box overlaps the tile may cross it (a few that don't are cut needlessly, never wrongly)
        for (let i = 0, j = ring.length - 2; !crossed && i < ring.length; j = i, i += 2) {
            if (Math.max(ring[i], ring[j]) >= x0 && Math.min(ring[i], ring[j]) <= x1
                && Math.max(ring[i + 1], ring[j + 1]) >= y0 && Math.min(ring[i + 1], ring[j + 1]) <= y1) crossed = true;
        }
    }
    if (crossed) return touching;
    // no edge crosses: the whole tile is on one side; even-odd count of the rings around its centre
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    let inside = false;
    for (const r of touching) {
        const ring = rings[r];
        for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
            if ((ring[i + 1] > cy) !== (ring[j + 1] > cy)
                && cx < ring[j] + (cy - ring[j + 1]) * (ring[i] - ring[j]) / (ring[i + 1] - ring[j + 1])) inside = !inside;
        }
    }
    return inside ? 'in' : 'out';
};

/**
 * Clips a closed polygon ring [x0, y0, x1, y1, ...] in world coords against [minX, minY, maxX, maxY]
 * via Sutherland-Hodgman, preserving exact even-odd parity inside the box while shedding thousands of
 * far-away border vertices before Path2D rasterisation.
 */
export const clipRingToBox = (
    ring: ArrayLike<number>,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
): number[] => {
    let pts: number[] = [];
    for (let i = 0; i < ring.length; i++) pts.push(ring[i]);
    if (pts.length < 6) return pts;

    // 4 half-planes: left (x >= minX), right (x <= maxX), top (y >= minY), bottom (y <= maxY)
    for (let edge = 0; edge < 4 && pts.length >= 6; edge++) {
        const out: number[] = [];
        const len = pts.length;
        let ax = pts[len - 2], ay = pts[len - 1];
        let aIn = edge === 0 ? ax >= minX : edge === 1 ? ax <= maxX : edge === 2 ? ay >= minY : ay <= maxY;
        for (let i = 0; i < len; i += 2) {
            const bx = pts[i], by = pts[i + 1];
            const bIn = edge === 0 ? bx >= minX : edge === 1 ? bx <= maxX : edge === 2 ? by >= minY : by <= maxY;
            if (aIn !== bIn) {
                if (edge === 0 || edge === 1) {
                    const cx = edge === 0 ? minX : maxX;
                    const t = (cx - ax) / (bx - ax);
                    out.push(cx, ay + t * (by - ay));
                } else {
                    const cy = edge === 2 ? minY : maxY;
                    const t = (cy - ay) / (by - ay);
                    out.push(ax + t * (bx - ax), cy);
                }
            }
            if (bIn) out.push(bx, by);
            ax = bx; ay = by; aIn = bIn;
        }
        pts = out;
    }
    return pts;
};

let canvas: HTMLCanvasElement | null = null;

const load: AddProtocolAction = async (params, abortController) => {
    const [code, z, x, y] = params.url.slice(TOPO_CLIP_PROTOCOL.length + 3).split('/');
    const template = TOPO_MAPS[code]?.tiles;
    if (!template) throw new Error(`no topographic map for ${code}`);
    const zn = Number(z), n = 2 ** zn, tx = Number(x), ty = Number(y);
    const fineShift = zn - TOPO_MASK_FINE_ZOOM;
    let fastIn = false;
    if (fineShift >= 0) {
        const k9 = ((tx >> fineShift) << TOPO_MASK_FINE_ZOOM) | (ty >> fineShift);
        if (inside9.get(code)?.has(k9)) {
            fastIn = true;
        } else if (!border9.get(code)?.has(k9)) {
            return { data: emptyBuffer() };
        }
    } else {
        const shift = zn - TOPO_MASK_GRID_ZOOM;
        if (shift >= 0 && !grids.get(code)?.has(`${tx >> shift}/${ty >> shift}`)) return { data: emptyBuffer() };
    }

    if (fastIn) {
        const response = await fetch(template.replace('{z}', z).replace('{x}', x).replace('{y}', y), { signal: abortController.signal });
        if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
        return { data: await response.arrayBuffer(), cacheControl: response.headers.get('Cache-Control'), expires: response.headers.get('Expires') };
    }

    const mask = await loadMask(code);
    if (abortController.signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const where = classify(mask, tx / n, ty / n, (tx + 1) / n, (ty + 1) / n);
    if (where === 'out') return { data: emptyBuffer() };
    const response = await fetch(template.replace('{z}', z).replace('{x}', x).replace('{y}', y), { signal: abortController.signal });
    if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
    if (where === 'in') {
        return { data: await response.arrayBuffer(), cacheControl: response.headers.get('Cache-Control'), expires: response.headers.get('Expires') };
    }
    const blob = await response.blob();
    const image = await createImageBitmap(blob);
    canvas ??= document.createElement('canvas');
    const { width, height } = image;
    const ctx = canvas.getContext('2d')!;
    if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
    } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.clearRect(0, 0, width, height);
    }
    ctx.drawImage(image, 0, 0);
    image.close();
    const pad = 2 / (n * width);
    const minX = tx / n - pad, minY = ty / n - pad, maxX = (tx + 1) / n + pad, maxY = (ty + 1) / n + pad;
    const path = new Path2D();
    for (const r of where) {
        const clipped = clipRingToBox(mask.rings[r], minX, minY, maxX, maxY);
        if (clipped.length < 6) continue;
        for (let i = 0; i < clipped.length; i += 2) {
            const px = (clipped[i] * n - tx) * width, py = (clipped[i + 1] * n - ty) * height;
            if (i) path.lineTo(px, py); else path.moveTo(px, py);
        }
        path.closePath();
    }
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fill(path, 'evenodd');
    return { data: await createImageBitmap(canvas) };
};

const fetchWithTimeout = async (url: string, parentSignal: AbortSignal, timeoutMs: number): Promise<Response> => {
    const controller = new AbortController();
    const onParentAbort = () => controller.abort();
    if (parentSignal.aborted) {
        controller.abort();
    } else {
        parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetch(url, { signal: controller.signal });
    } finally {
        clearTimeout(timer);
        parentSignal.removeEventListener('abort', onParentAbort);
    }
};

const loadOtm: AddProtocolAction = async (params, abortController) => {
    const [sub, z, x, y] = params.url.slice(TOPO_OTM_PROTOCOL.length + 3).split('/');
    if (isOtmTileOccluded(Number(z), Number(x), Number(y))) {
        return { data: emptyBuffer() };
    }
    const idx = OTM_SUBS.indexOf(sub as typeof OTM_SUBS[number]);
    const attempts = [sub, OTM_SUBS[(idx >= 0 ? idx + 1 : 0) % OTM_SUBS.length]];
    let lastError: unknown;
    for (let i = 0; i < attempts.length; i++) {
        if (abortController.signal.aborted) throw new DOMException('Aborted', 'AbortError');
        const url = `https://${attempts[i]}.tile.opentopomap.org/${z}/${x}/${y}.png`;
        try {
            const response = await fetchWithTimeout(url, abortController.signal, OTM_TIMEOUT_MS);
            if (response.status === 404 || response.status === 204) return { data: emptyBuffer() };
            if (response.ok) {
                const data = await response.arrayBuffer();
                return {
                    data,
                    cacheControl: response.headers.get('Cache-Control'),
                    expires: response.headers.get('Expires'),
                };
            }
            if (response.status < 500) throw new Error(`${response.status} ${response.statusText}`);
            lastError = new Error(`${response.status} ${response.statusText}`);
        } catch (err) {
            if (abortController.signal.aborted) throw err;
            lastError = err;
        }
    }
    throw lastError instanceof Error ? lastError : new Error(String(lastError));
};

let registered = false;

/** registers topoclip:// and topootm:// before topographic raster layers are made visible */
export function registerTopoClip(): void {
    if (registered) return;
    addProtocol(TOPO_CLIP_PROTOCOL, load);
    addProtocol(TOPO_OTM_PROTOCOL, loadOtm);
    registered = true;
}
