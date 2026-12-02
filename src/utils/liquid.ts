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
    const left = x0 - grow, right = x1 + grow, top = y0 - grow, bottom = y0 + height + grow;
    if (right - left < 1) return '';
    const r = Math.min(R + grow, (right - left) / 2, (bottom - top) / 2);
    const arc = (to: Point) => `A${fmt(r)},${fmt(r)} 0 0 1 ${pt(to)}`;
    return `M${pt([left + r, top])}H${fmt(right - r)}${arc([right, top + r])}V${fmt(bottom - r)}${arc([right - r, bottom])}`
        + `H${fmt(left + r)}${arc([left, bottom - r])}V${fmt(top + r)}${arc([left + r, top])}Z`;
}

/** the point where a line from `from` touches the circle (centre, radius R), on the side nearer the top */
export function tangentPoint(centre: Point, from: Point): Point {
    const dx = from[0] - centre[0], dy = from[1] - centre[1];
    const distance = Math.hypot(dx, dy);
    if (distance <= R) return from;
    const base = Math.atan2(dy, dx);
    const spread = Math.acos(R / distance);
    const p1: Point = [centre[0] + R * Math.cos(base + spread), centre[1] + R * Math.sin(base + spread)];
    const p2: Point = [centre[0] + R * Math.cos(base - spread), centre[1] + R * Math.sin(base - spread)];
    return p1[1] < p2[1] ? p1 : p2;
}

/**
 * The bridge between a left pill's right end (circle centred at x = ca) and a right pill's left end
 * (x = cb). Its waist is full height while the ends touch or overlap, thins as they part, and is gone
 * at NECK_REACH apart. The curves meet the circles at tangent points, so the outline has no corners.
 */
export function neckPath(ca: number, cb: number, top = 0): string {
    const between = cb - ca;
    if (between <= 1 || between >= ROW + NECK_REACH) return '';
    // how far the waist reaches from the middle line towards the top (R = flush with the pills' tops)
    const waist = between <= ROW ? R : R * (1 - (between - ROW) / NECK_REACH) ** 1.5;
    const mid: Point = [(ca + cb) / 2, top + R - waist];
    const a = tangentPoint([ca, top + R], mid);
    const b = tangentPoint([cb, top + R], mid);
    const below = ([x, y]: Point): Point => [x, 2 * (top + R) - y];
    return `M${pt(a)}Q${pt(mid)} ${pt(b)}L${pt(below(b))}Q${pt(below(mid))} ${pt(below(a))}Z`;
}

/** the outline of one pill, or of two that may be flowing into each other (a left of b) */
export function liquidPath(a: Pill, b: Pill | null): string {
    if (!b) return pillPath(a);
    // the neck only joins the row; a pill grown into a panel has absorbed the other
    const neck = a.height <= ROW + 0.5 && b.height <= ROW + 0.5 && a.x1 - a.x0 >= ROW && b.x1 - b.x0 >= ROW
        ? neckPath(a.x1 - R, b.x0 + R, a.top)
        : '';
    return pillPath(a) + pillPath(b) + neck;
}

/** a circle, clockwise; a pressed button's swell on its capsule */
export function circlePath(cx: number, cy: number, r: number): string {
    if (r < 0.5) return '';
    return `M${fmt(cx)},${fmt(cy - r)}A${fmt(r)},${fmt(r)} 0 0 1 ${fmt(cx)},${fmt(cy + r)}A${fmt(r)},${fmt(r)} 0 0 1 ${fmt(cx)},${fmt(cy - r)}Z`;
}

/** a rectangle with corner radius r (clipped to half the shorter side), clockwise */
export function roundRectPath(x: number, y: number, width: number, height: number, r: number): string {
    return pillPath({ x0: x, x1: x + width, top: y, height, grow: 0 }).replace(/A[\d.]+,[\d.]+/g, () => {
        const radius = Math.min(r, width / 2, height / 2);
        return `A${fmt(radius)},${fmt(radius)}`;
    });
}
