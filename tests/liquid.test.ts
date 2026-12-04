// The neck must meet the pill ends without corners (its curve is tangent to the end circles), vanish
// at its reach, and be flush with the pills' tops once they touch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { neckPath, columnNeckPath, tangentPoint, liquidPath, swellPath, roundRectPath, NECK_REACH, ROW } from '../src/utils/liquid.ts';

const R = ROW / 2;
const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('tangent point is on the circle and the line from the outside point is tangent there', () => {
    for (const from of [[60, 0], [40, 24], [100, -30], [30, 10]] as [number, number][]) {
        const [x, y] = tangentPoint([0, R], from);
        near(Math.hypot(x, y - R), R);
        // radius is perpendicular to the tangent
        near((x - 0) * (from[0] - x) + (y - R) * (from[1] - y), 0, 1e-6);
    }
});

test('the neck is gone at its reach and beyond, and exists just inside it', () => {
    assert.equal(neckPath(0, ROW + NECK_REACH), '');
    assert.equal(neckPath(0, ROW + NECK_REACH + 5), '');
    assert.notEqual(neckPath(0, ROW + NECK_REACH - 1), '');
});

test('touching pills are joined flush with their tops', () => {
    // ends touching: centres one row apart; the waist control point is on the top edge
    const path = neckPath(100, 100 + ROW);
    const control = /Q([\d.]+),([\d.-]+)/.exec(path)!;
    near(Number(control[2]), 0);
});

test('the waist thins steadily as the pills part', () => {
    const waistY = (between: number) => Number(/Q[\d.]+,([\d.-]+)/.exec(neckPath(0, between))![1]);
    let previous = -1;
    for (let between = ROW; between < ROW + NECK_REACH; between += 2) {
        const y = waistY(between);
        assert.ok(y >= previous, `waist moved up at ${between}`);
        assert.ok(y <= R + 1e-9);
        previous = y;
    }
});

test('two far pills are two closed shapes; a pill grown into a panel has no neck', () => {
    const a = { x0: 0, x1: 200, top: 0, height: ROW, grow: 0 };
    assert.equal((liquidPath(a, { x0: 300, x1: 348, top: 0, height: ROW, grow: 0 }).match(/Z/g) ?? []).length, 2);
    assert.equal((liquidPath({ ...a, height: 300 }, { x0: 190, x1: 238, top: 0, height: ROW, grow: 0 }).match(/Z/g) ?? []).length, 2);
});

test('pills at the resting gap are apart: no neck before they move', () => {
    const a = { x0: 0, x1: 260, top: 0, height: ROW, grow: 0 };
    const restingGap = 12;
    assert.equal((liquidPath(a, { x0: 260 + restingGap, x1: 260 + restingGap + ROW, top: 0, height: ROW, grow: 0 }).match(/Z/g) ?? []).length, 2);
});

test('a swell bulges only near the press and keeps the rest of the outline', () => {
    const points = (d: string) => d.slice(1, -1).split('L').map(p => p.split(',').map(Number));
    const press = { x: 24, y: 23 };
    const swollen = points(swellPath(0, 0, 48, 92, 24, press.x, press.y, 3, 24));
    const near = swollen.filter(([, y]) => y < 40);
    const far = swollen.filter(([, y]) => y > 80);
    // the pressed end grows by the full amount, the far end stays where it was
    assert.ok(Math.abs(Math.min(...near.map(([, y]) => y)) + 3) < 0.01);
    assert.ok(Math.max(...far.map(([, y]) => y)) <= 92 + 1e-9);
    assert.ok(Math.min(...far.map(([x]) => x)) >= -1e-9);
    // nowhere does the swell reach past the grow amount
    for (const [x, y] of swollen) assert.ok(x >= -3 - 1e-9 && x <= 51 + 1e-9 && y >= -3 - 1e-9 && y <= 95 + 1e-9);
    // no grow: the plain rounded rectangle
    assert.equal(swellPath(0, 0, 48, 92, 24, 24, 23, 0, 24), roundRectPath(0, 0, 48, 92, 24));
});

test('a column neck is the row neck turned a quarter: centred on the column, flush once the ends touch', () => {
    const d = columnNeckPath(100, 140, 12, 6);
    const xs = [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(m => Number(m[1]));
    const ys = [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(m => Number(m[2]));
    // symmetric about the column's middle line x = 12 + 24, and between the two end circles
    assert.ok(Math.abs(Math.min(...xs) + Math.max(...xs) - 2 * 36) < 0.05);
    assert.ok(Math.min(...ys) >= 100 && Math.max(...ys) <= 140);
    // apart by more than the reach: no neck
    assert.equal(columnNeckPath(100, 100 + ROW + 6, 12, 6), '');
});

test('a column neck winds the same way as the row neck, so the union fills it', () => {
    // shoelace over the path's points (curve control points included: fine for the sign)
    const area = (d: string) => {
        const p = [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(m => [Number(m[1]), Number(m[2])]);
        return p.reduce((sum, [x, y], i) => { const [nx, ny] = p[(i + 1) % p.length]; return sum + x * ny - nx * y; }, 0);
    };
    assert.equal(Math.sign(area(columnNeckPath(100, 150, 12, 6))), Math.sign(area(neckPath(100, 150, 0, 6))));
});

test('a rounded rectangle\'s corners are quarter circles of its radius, for any radius', () => {
    for (const r of [8, 24, 44]) {
        const d = roundRectPath(10, 20, 300, 400, r);
        // corner circle centres, clockwise from the top right
        const centres = [[310 - r, 20 + r], [310 - r, 420 - r], [10 + r, 420 - r], [10 + r, 20 + r]];
        const pts = [...d.matchAll(/A([\d.]+),([\d.]+) 0 0 1 ([\d.]+),([\d.]+)/g)];
        assert.equal(pts.length, 4);
        pts.forEach((m, i) => {
            assert.equal(Number(m[1]), r);
            const [cx, cy] = centres[i];
            assert.ok(Math.abs(Math.hypot(Number(m[3]) - cx, Number(m[4]) - cy) - r) < 0.01, `arc ${i} end off its circle at r=${r}`);
        });
        // the path starts at the top edge where the top-left corner circle ends
        assert.ok(d.startsWith(`M${10 + r},20`), `start ${d.slice(0, 12)} at r=${r}`);
    }
});

test('an inset outline is the outline moved in: pills shrink exactly, the neck meets the smaller end circles tangentially', () => {
    const inset = 1;
    const pill = { x0: 10, x1: 300, top: 0, height: 200, grow: 0 };
    assert.equal(liquidPath(pill, null, inset), roundRectPath(10 + inset, inset, 290 - 2 * inset, 200 - 2 * inset, R - inset));
    for (const between of [ROW - 10, ROW, ROW + NECK_REACH / 2]) {
        const [ca, cb] = [100, 100 + between];
        const neck = neckPath(ca, cb, 0, NECK_REACH, inset);
        const [mx, my, ax, ay] = /M([\d.-]+),([\d.-]+)Q([\d.-]+),([\d.-]+)/.exec(neck)!.slice(1).map(Number).map((v, i, all) => i < 2 ? all[i + 2] : all[i - 2]);
        // the curve leaves the left end circle on the smaller radius, along its tangent
        near(Math.hypot(ax - ca, ay - R), R - inset, 0.01);
        near((ax - ca) * (mx - ax) + (ay - R) * (my - ay), 0, 0.05 * R);
        // the waist moves in by the inset
        const [, outerY] = /Q[\d.-]+,([\d.-]+)/.exec(neckPath(ca, cb))!;
        near(my, Number(outerY) + inset, 0.01);
    }
    // the inset joined outline is the inset parts
    const a = { x0: 0, x1: 200, top: 0, height: ROW, grow: 2 }, b = { x0: 230, x1: 278, top: 0, height: ROW, grow: 0 };
    assert.equal(liquidPath(a, b, inset), liquidPath({ ...a, grow: 2 - inset }, null) + liquidPath({ ...b, grow: -inset }, null) + neckPath(200 - R, 230 + R, 0, NECK_REACH, inset));
});

test('a column neck moved in is the row neck moved in, turned', () => {
    const turned = (d: string, x0: number) => d.replace(/(-?[\d.]+),(-?[\d.]+)/g, (_, x: string, y: string) => `${Math.round((x0 + ROW - Number(y)) * 100) / 100},${x}`);
    for (const [ca, cb] of [[100, 150], [100, 140], [100, 152]]) {
        assert.equal(columnNeckPath(ca, cb, 12, 6, 1), turned(neckPath(ca, cb, 0, 6, 1), 12));
        assert.notEqual(columnNeckPath(ca, cb, 12, 6, 1), columnNeckPath(ca, cb, 12, 6));
    }
});
