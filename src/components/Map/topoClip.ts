import { addProtocol, type AddProtocolAction } from 'maplibre-gl';
import { TOPO_MAPS, TOPO_CLIP_PROTOCOL } from './mapMeta.ts';
import { TOPO_MASKS, TOPO_MASK_GRID_ZOOM } from './topoMasks.ts';

// The tiles of each TOPO_MAPS map cut at its country's land borders (masks from scripts/buildTopoMasks.mjs), as
// `topoclip://<ISO3>/{z}/{x}/{y}`: a tile away from the country is empty without a download, a tile inside it is the
// service's own bytes, and only a tile on the border is decoded and cut.

/** a mask's rings in world units (0..1 across, as tiles count), each with its box */
export interface Mask { rings: Float64Array[]; boxes: Float64Array }

/** a mask from polygons of rings of [lng, lat, lng, lat, ...] */
export const toMask = (polygons: number[][][]): Mask => {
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

// MapLibre draws an empty answer as a transparent tile, not a missing one (so no parent shows through)
const EMPTY = new ArrayBuffer(0);

const grids = new Map(Object.entries(TOPO_MASKS).map(([code, { grid }]) => [code, new Set(grid)]));
const masks = new Map<string, Promise<Mask>>();

const loadMask = (code: string) => {
    let mask = masks.get(code);
    if (!mask) {
        mask = fetch(`/data/topo-masks/${code}.json`).then(async response => {
            if (!response.ok) throw new Error(`topo mask ${code}: ${response.status}`);
            return toMask(await response.json() as number[][][]);
        });
        // a failed download is retried by the next tile, not remembered
        mask.catch(() => masks.delete(code));
        masks.set(code, mask);
    }
    return mask;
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

let canvas: HTMLCanvasElement | null = null;

const load: AddProtocolAction = async (params, abortController) => {
    const [code, z, x, y] = params.url.slice(TOPO_CLIP_PROTOCOL.length + 3).split('/');
    const template = TOPO_MAPS[code]?.tiles;
    if (!template) throw new Error(`no topographic map for ${code}`);
    const n = 2 ** Number(z), tx = Number(x), ty = Number(y);
    const shift = Number(z) - TOPO_MASK_GRID_ZOOM;
    if (shift >= 0 && !grids.get(code)?.has(`${tx >> shift}/${ty >> shift}`)) return { data: EMPTY };

    const mask = await loadMask(code);
    const where = classify(mask, tx / n, ty / n, (tx + 1) / n, (ty + 1) / n);
    if (where === 'out') return { data: EMPTY };
    const response = await fetch(template.replace('{z}', z).replace('{x}', x).replace('{y}', y), { signal: abortController.signal });
    if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
    if (where === 'in') return { data: await response.arrayBuffer(), cacheControl: response.headers.get('Cache-Control'), expires: response.headers.get('Expires') };

    const image = await createImageBitmap(await response.blob());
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
    const path = new Path2D();
    for (const r of where) {
        const ring = mask.rings[r];
        for (let i = 0; i < ring.length; i += 2) {
            const px = (ring[i] * n - tx) * width, py = (ring[i + 1] * n - ty) * height;
            if (i) path.lineTo(px, py); else path.moveTo(px, py);
        }
        path.closePath();
    }
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fill(path, 'evenodd');
    return { data: await createImageBitmap(canvas) };
};

let registered = false;

/** registers topoclip://, before the style that uses it */
export function registerTopoClip(): void {
    if (registered) return;
    addProtocol(TOPO_CLIP_PROTOCOL, load);
    registered = true;
}
