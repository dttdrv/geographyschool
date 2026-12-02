// [lng, lat] in degrees throughout, like GeoJSON
export type LngLat = [number, number];

const RAD = Math.PI / 180;
// mean Earth radius (IUGG), km
const EARTH_RADIUS_KM = 6371.0088;

const angle = (a: LngLat, b: LngLat): number => {
    const dLat = (b[1] - a[1]) * RAD;
    const dLng = (b[0] - a[0]) * RAD;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dLng / 2) ** 2;
    return 2 * Math.asin(Math.min(1, Math.sqrt(h)));
};

/** great-circle length of a path, km */
export const pathLengthKm = (path: LngLat[]): number =>
    path.slice(1).reduce((sum, p, i) => sum + angle(path[i], p), 0) * EARTH_RADIUS_KM;

/**
 * The great-circle route from a to b as `segments + 1` points: the path the measured distance follows.
 * Longitudes continue past ±180 instead of jumping, so the line can be drawn across the antimeridian.
 */
export const greatCircle = (a: LngLat, b: LngLat, segments = 64): LngLat[] => {
    const d = angle(a, b);
    // identical or antipodal points have no unique route; a straight segment is the honest answer
    if (d < 1e-9 || Math.PI - d < 1e-9) return [a, b];
    const [lng1, lat1, lng2, lat2] = [a[0] * RAD, a[1] * RAD, b[0] * RAD, b[1] * RAD];
    const points: LngLat[] = [];
    for (let i = 0; i <= segments; i++) {
        const f = i / segments;
        const A = Math.sin((1 - f) * d) / Math.sin(d);
        const B = Math.sin(f * d) / Math.sin(d);
        const x = A * Math.cos(lat1) * Math.cos(lng1) + B * Math.cos(lat2) * Math.cos(lng2);
        const y = A * Math.cos(lat1) * Math.sin(lng1) + B * Math.cos(lat2) * Math.sin(lng2);
        const z = A * Math.sin(lat1) + B * Math.sin(lat2);
        let lng = Math.atan2(y, x) / RAD;
        const previous = points.at(-1)?.[0] ?? a[0];
        lng += Math.round((previous - lng) / 360) * 360;
        points.push([lng, Math.atan2(z, Math.hypot(x, y)) / RAD]);
    }
    return points;
};
