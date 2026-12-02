// The neck must meet the pill ends without corners (its curve is tangent to the end circles), vanish
// at its reach, and be flush with the pills' tops once they touch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { neckPath, tangentPoint, liquidPath, NECK_REACH, ROW } from '../src/utils/liquid.ts';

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
