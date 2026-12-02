// The space around the globe. Drawn once on a canvas instead of shipped as an image.

const TILE = 1024; // CSS px; the tile repeats
const STARS = 1500;
const TINTS = ['#ffffff', '#ffffff', '#dfe8ff', '#cfdcff', '#fff1d6'];

/** a repeating tile of stars as an object URL; seeded, so the sky is the same on every visit */
export function starfieldUrl(): Promise<string> {
    const scale = Math.min(2, window.devicePixelRatio || 1);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = TILE * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return Promise.reject(new Error('no 2d canvas'));
    ctx.scale(scale, scale);

    let seed = 20261203;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

    for (let i = 0; i < STARS; i++) {
        const x = random() * TILE;
        const y = random() * TILE;
        // most stars are faint pinpricks, a few are bright
        const magnitude = random() ** 8;
        const radius = 0.35 + magnitude * 1.4;
        ctx.globalAlpha = 0.35 + 0.65 * Math.max(magnitude, random() ** 3);
        ctx.fillStyle = TINTS[Math.floor(random() * TINTS.length)];
        if (magnitude > 0.35) {
            // the bright ones glow
            const glow = ctx.createRadialGradient(x, y, 0, x, y, radius * 5);
            glow.addColorStop(0, 'rgba(210, 225, 255, 0.35)');
            glow.addColorStop(1, 'rgba(210, 225, 255, 0)');
            ctx.save();
            ctx.fillStyle = glow;
            ctx.fillRect(x - radius * 5, y - radius * 5, radius * 10, radius * 10);
            ctx.restore();
        }
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
    }
    return new Promise((resolve, reject) =>
        canvas.toBlob(blob => (blob ? resolve(URL.createObjectURL(blob)) : reject(new Error('starfield: toBlob failed')))));
}
