// run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { greatCircle, pathLengthKm, type LngLat } from '../src/utils/geo.ts';

const near = (actual: number, expected: number, tolerance: number) =>
    assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);

// expected values: @turf/turf 7.3.0 length(), recorded before it was removed from the project
test('path length matches turf', () => {
    near(pathLengthKm([[23.3219, 42.6977], [12.4964, 41.9028]]), 894.0757722461921, 1e-6);
    near(pathLengthKm([[179.5, 10], [-179.5, 10]]), 109.50573519924944, 1e-6);
    near(pathLengthKm([[0, 0], [10, 10], [20, -5]]), 3570.7597556624614, 1e-6);
    near(pathLengthKm([[0, 90], [0, -90]]), 20015.114442035923, 1e-6);
    assert.equal(pathLengthKm([[5, 5], [5, 5]]), 0);
    assert.equal(pathLengthKm([[5, 5]]), 0);
});

test('path length matches the sphere', () => {
    // a quarter of the equator is a quarter of the circumference
    near(pathLengthKm([[0, 0], [90, 0]]), Math.PI * 6371.0088 / 2, 1e-9);
});

test('great circle keeps its ends, its length and the shortest way round', () => {
    const cases: [LngLat, LngLat][] = [
        [[23.3219, 42.6977], [-74.006, 40.7128]],
        [[170, 60], [-170, 55]],
        [[-170, -20], [175, 30]],
        [[10, 0], [10, 80]]
    ];
    for (const [a, b] of cases) {
        const route = greatCircle(a, b);
        assert.equal(route.length, 65);
        near(route[0][0], a[0], 1e-9);
        near(route[0][1], a[1], 1e-9);
        near((route[64][0] - b[0]) % 360, 0, 1e-9);
        near(route[64][1], b[1], 1e-9);
        // splitting a geodesic does not change its length
        near(pathLengthKm(route), pathLengthKm([a, b]), 1e-6);
        for (let i = 1; i < route.length; i++) assert.ok(Math.abs(route[i][0] - route[i - 1][0]) < 180);
    }
});

test('great circle midpoints', () => {
    const equator = greatCircle([0, 0], [90, 0], 2);
    near(equator[1][0], 45, 1e-9);
    near(equator[1][1], 0, 1e-9);
    // Sofia to New York goes north of both cities
    const north = Math.max(...greatCircle([23.3219, 42.6977], [-74.006, 40.7128]).map(p => p[1]));
    assert.ok(north > 50);
});

test('degenerate routes stay a straight segment', () => {
    assert.deepEqual(greatCircle([5, 5], [5, 5]), [[5, 5], [5, 5]]);
    assert.deepEqual(greatCircle([0, 90], [0, -90]), [[0, 90], [0, -90]]);
});
