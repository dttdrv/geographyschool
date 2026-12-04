// Detects rapid continuous zoom bursts (mouse wheel / pinch) so optional background work can wait for them to end.

const MIN_BURST_DELTA_Z = 1.15;
const MIN_WHEEL_BURST_DELTA_Z = 0.45;
const WHEEL_WINDOW_MS = 180;
const MIN_BURST_VELOCITY = 2.4; // zoom levels per second
const EXIT_BURST_VELOCITY = 1.6; // end on the deceleration tail, before zoomend
const SAMPLE_WINDOW_MS = 85;
const IDLE_FLUSH_MS = 100;

let active = false;
let zoomStartZ = 0;
let lastWheelAt = -Infinity;
let samples: { t: number; z: number }[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;

export function isZoomBurstActive(): boolean {
    return active;
}

export function onWheelZoom(): void {
    lastWheelAt = performance.now();
}

export function flushZoomBurst(): void {
    active = false;
    if (flushTimer !== null) {
        clearTimeout(flushTimer);
        flushTimer = null;
    }
}

export function onZoomStart(z: number): void {
    zoomStartZ = z;
    samples = [{ t: performance.now(), z }];
}

export function onZoomTick(z: number): void {
    const now = performance.now();
    samples.push({ t: now, z });
    while (samples.length > 2 && now - samples[0].t > SAMPLE_WINDOW_MS) samples.shift();
    const dt = (now - samples[0].t) / 1000;
    const dz = z - samples[0].z;
    const velocity = dt > 0.015 ? Math.abs(dz) / dt : 0;
    const minDelta = now - lastWheelAt <= WHEEL_WINDOW_MS ? MIN_WHEEL_BURST_DELTA_Z : MIN_BURST_DELTA_Z;
    if (Math.abs(z - zoomStartZ) > minDelta && velocity > MIN_BURST_VELOCITY) {
        active = true;
        if (flushTimer !== null) clearTimeout(flushTimer);
        flushTimer = setTimeout(flushZoomBurst, IDLE_FLUSH_MS);
    } else if (active && velocity < EXIT_BURST_VELOCITY) {
        flushZoomBurst();
    }
}

export function onZoomEnd(): void {
    samples = [];
    flushZoomBurst();
}
