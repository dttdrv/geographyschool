// Outlines for glass shapes that flow into each other. The shapes are pills on one row; as two of them
// come close a neck grows between their facing ends, like two drops of liquid pulling together, and
// once they touch they are one shape. Every part is drawn clockwise, so a "nonzero" fill (what CSS
// clip-path: path() uses) is their union.

export const ROW = 48;
const R = ROW / 2;
/** gap at which the neck starts to form: less than any gap shapes keep at rest, so it only shows while they move */
export const NECK_REACH = 10;

export interface Pill {
    x0: number;
    x1: number;
    /** y of the pill's top edge */
    top: number;
    /** taller than ROW when the pill has grown into a panel below its row */
    height: number;
    /** pressed: the outline grows by this on every side */
    grow: number;
}

type Point = [number, number];
const fmt = (n: number) => Math.round(n * 100) / 100;
const pt = ([x, y]: Point) => `${fmt(x)},${fmt(y)}`;

/** a pill, or a rounded panel when taller than its row */
export function pillPath({ x0, x1, top: y0, height, grow }: Pill): string {
    const left = x0 - grow, right = x1 + grow;
    if (right - left < 1) return '';
    return roundRectPath(left, y0 - grow, right - left, height + 2 * grow, R + grow);
}

/** the point where a line from `from` touches the circle (centre, radius r), on the side nearer the top */
export function tangentPoint(centre: Point, from: Point, r = R): Point {
    const dx = from[0] - centre[0], dy = from[1] - centre[1];
    const distance = Math.hypot(dx, dy);
    if (distance <= r) return from;
    const base = Math.atan2(dy, dx);
    const spread = Math.acos(r / distance);
    const p1: Point = [centre[0] + r * Math.cos(base + spread), centre[1] + r * Math.sin(base + spread)];
    const p2: Point = [centre[0] + r * Math.cos(base - spread), centre[1] + r * Math.sin(base - spread)];
    return p1[1] < p2[1] ? p1 : p2;
}

/**
 * The bridge between a left pill's right end (circle centred at x = ca) and a right pill's left end
 * (x = cb). Its waist is full height while the ends touch or overlap, thins as they part, and is gone
 * at NECK_REACH apart. The curves meet the circles at tangent points, so the outline has no corners.
 * `inset` moves the neck in, to join pills shrunk by as much.
 */
export function neckPath(ca: number, cb: number, top = 0, reach = NECK_REACH, inset = 0): string {
    const between = cb - ca;
    if (between <= 1 || between >= ROW + reach) return '';
    // how far the waist reaches from the middle line towards the top (R = flush with the pills' tops)
    const waist = (between <= ROW ? R : R * (1 - (between - ROW) / reach) ** 1.5) - inset;
    if (waist <= 0) return '';
    const mid: Point = [(ca + cb) / 2, top + R - waist];
    const a = tangentPoint([ca, top + R], mid, R - inset);
    const b = tangentPoint([cb, top + R], mid, R - inset);
    const below = ([x, y]: Point): Point => [x, 2 * (top + R) - y];
    return `M${pt(a)}Q${pt(mid)} ${pt(b)}L${pt(below(b))}Q${pt(below(mid))} ${pt(below(a))}Z`;
}

/** the outline of one pill, or of two that may be flowing into each other (a left of b), moved in by `inset` */
export function liquidPath(a: Pill, b: Pill | null, inset = 0): string {
    const shrunk = (p: Pill) => pillPath({ ...p, grow: p.grow - inset });
    if (!b) return shrunk(a);
    // the neck only joins the row; a pill grown into a panel has absorbed the other
    const neck = a.height <= ROW + 0.5 && b.height <= ROW + 0.5 && a.x1 - a.x0 >= ROW && b.x1 - b.x0 >= ROW
        ? neckPath(a.x1 - R, b.x0 + R, a.top, NECK_REACH, inset)
        : '';
    return shrunk(a) + shrunk(b) + neck;
}

/**
 * The neck between two capsules stacked in a column (ROW wide, left edge at x0): an upper one whose
 * bottom end circle is centred at y = ca and a lower one whose top end circle is centred at y = cb.
 * It is neckPath turned a quarter clockwise, which keeps its winding, so it still joins the union.
 */
export function columnNeckPath(ca: number, cb: number, x0: number, reach = NECK_REACH, inset = 0): string {
    return neckPath(ca, cb, 0, reach, inset).replace(/(-?[\d.]+),(-?[\d.]+)/g, (_, x: string, y: string) => `${fmt(x0 + ROW - Number(y))},${x}`);
}

/** a circle, clockwise; a pressed button's swell on its capsule */
export function circlePath(cx: number, cy: number, r: number): string {
    if (r < 0.5) return '';
    return `M${fmt(cx)},${fmt(cy - r)}A${fmt(r)},${fmt(r)} 0 0 1 ${fmt(cx)},${fmt(cy + r)}A${fmt(r)},${fmt(r)} 0 0 1 ${fmt(cx)},${fmt(cy - r)}Z`;
}

/** a rectangle with corner radius r (clipped to half the shorter side), clockwise */
export function roundRectPath(left: number, top: number, width: number, height: number, r: number): string {
    const right = left + width, bottom = top + height;
    r = Math.max(0, Math.min(r, width / 2, height / 2));
    const arc = (to: Point) => `A${fmt(r)},${fmt(r)} 0 0 1 ${pt(to)}`;
    return `M${pt([left + r, top])}H${fmt(right - r)}${arc([right, top + r])}V${fmt(bottom - r)}${arc([right - r, bottom])}`
        + `H${fmt(left + r)}${arc([left, bottom - r])}V${fmt(top + r)}${arc([left + r, top])}Z`;
}

const smoothstep = (edge0: number, edge1: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
};

/** how far past a press's reach the swell fades out */
const SWELL_FADE = 22;
/** spacing of the outline's points, in px: under 2 the polyline reads as a curve */
const SWELL_STEP = 2;

/**
 * Outline of a width × height rounded rectangle (corner radius r, at x, y), swollen by `grow` around a
 * press at (px, py): the boundary within `reach` of the press moves out along its normal by `grow`, and
 * further out by less, fading smoothly to nothing, so the pressed part bulges without a seam.
 */
export function swellPath(x: number, y: number, width: number, height: number, r: number, px: number, py: number, grow: number, reach: number): string {
    r = Math.max(0, Math.min(r, width / 2, height / 2));
    if (grow < 0.05) return roundRectPath(x, y, width, height, r);
    const points: string[] = [];
    const push = (bx: number, by: number, nx: number, ny: number) => {
        const out = grow * (1 - smoothstep(reach, reach + SWELL_FADE, Math.hypot(bx - px, by - py)));
        points.push(pt([bx + nx * out, by + ny * out]));
    };
    const line = (x0: number, y0: number, x1: number, y1: number, nx: number, ny: number) => {
        const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / SWELL_STEP));
        for (let i = 0; i < n; i++) push(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, nx, ny);
    };
    const arc = (cx: number, cy: number, from: number) => {
        const n = Math.max(1, Math.ceil(r * Math.PI / 2 / SWELL_STEP));
        for (let i = 0; i < n; i++) {
            const a = from + Math.PI / 2 * i / n;
            push(cx + Math.cos(a) * r, cy + Math.sin(a) * r, Math.cos(a), Math.sin(a));
        }
    };
    const [left, top, right, bottom] = [x, y, x + width, y + height];
    // clockwise from the top-left corner's end
    line(left + r, top, right - r, top, 0, -1);
    arc(right - r, top + r, -Math.PI / 2);
    line(right, top + r, right, bottom - r, 1, 0);
    arc(right - r, bottom - r, 0);
    line(right - r, bottom, left + r, bottom, 0, 1);
    arc(left + r, bottom - r, Math.PI / 2);
    line(left, bottom - r, left, top + r, -1, 0);
    arc(left + r, top + r, Math.PI);
    return `M${points.join('L')}Z`;
}
