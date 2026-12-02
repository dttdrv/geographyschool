import { memo, useEffect, useId, type RefObject } from 'react';
import { motion, animate, useMotionValue, useTransform, type MotionValue } from 'framer-motion';
import { swellPath } from '../../utils/liquid';

/** room around the shape for the swell and the shadow (the .liquid-surface offset) */
export const PAD = 12;
/** how far a pressed part swells */
export const PRESS_GROW = 3;

interface LiquidSurfaceProps {
    /** the element whose box the glass fills; the surface sits at that box's top left */
    target: RefObject<HTMLElement | null>;
    /** corner radius when the box is large; a small box is a pill */
    maxRadius?: number;
    /** a corner radius that changes as the box morphs; wins over maxRadius */
    radius?: MotionValue<number>;
    /** the buttons whose press swells the glass under them */
    pressable: string;
}

/**
 * The glass of a capsule, drawn as an outline so a press can swell the part under the finger:
 * a clipped glass layer, an SVG shadow below it and a lit rim above, all from one path.
 */
const LiquidSurface = ({ target, maxRadius = Infinity, radius, pressable }: LiquidSurfaceProps) => {
    const width = useMotionValue(0), height = useMotionValue(0);
    const px = useMotionValue(0), py = useMotionValue(0), reach = useMotionValue(0), grow = useMotionValue(0);
    const fixedRadius = useMotionValue(maxRadius);
    const corner = radius ?? fixedRadius;
    const outline = useTransform([width, height, px, py, grow, reach, corner], ([w, h, x, y, g, r, c]: number[]) =>
        swellPath(PAD, PAD, w, h, Math.min(c, w / 2, h / 2), x + PAD, y + PAD, g, r));
    const wide = useTransform(width, w => `${w + 2 * PAD}px`);
    const tall = useTransform(height, h => `${h + 2 * PAD}px`);

    useEffect(() => {
        const box = target.current;
        if (!box) return;
        const observer = new ResizeObserver(() => {
            width.set(box.offsetWidth);
            height.set(box.offsetHeight);
        });
        observer.observe(box);

        let release: (() => void) | null = null;
        const onDown = (event: PointerEvent) => {
            const button = (event.target as Element).closest(pressable);
            if (!button || !box.contains(button)) return;
            const outer = box.getBoundingClientRect(), inner = button.getBoundingClientRect();
            px.set(inner.left + inner.width / 2 - outer.left);
            py.set(inner.top + inner.height / 2 - outer.top);
            reach.set(Math.max(inner.width, inner.height) / 2);
            animate(grow, PRESS_GROW, { duration: 0.12 });
            release = () => {
                animate(grow, 0, { type: 'spring', duration: 0.45, bounce: 0.5 });
                window.removeEventListener('pointerup', release!);
                window.removeEventListener('pointercancel', release!);
                release = null;
            };
            window.addEventListener('pointerup', release);
            window.addEventListener('pointercancel', release);
        };
        box.addEventListener('pointerdown', onDown);
        return () => {
            observer.disconnect();
            box.removeEventListener('pointerdown', onDown);
            release?.();
        };
    }, [target, pressable, width, height, px, py, reach, grow]);

    return <LiquidGlass outline={outline} width={wide} height={tall} />;
};

/** glass clipped to an outline, its shadow below and its lit rim above; sized with room around it */
export const LiquidGlass = ({ outline, width, height }: { outline: MotionValue<string>; width: MotionValue<string> | string; height: MotionValue<string> | string }) => {
    const rim = useId();
    const clip = useTransform(outline, d => `path('${d}')`);
    return (
        <div className="liquid-surface" aria-hidden="true">
            <motion.svg className="liquid-shadow" style={{ width, height }}>
                <motion.path d={outline} />
            </motion.svg>
            <motion.div className="liquid-glass" style={{ width, height, clipPath: clip }} />
            {/* the lit rim: the filled outline minus itself shrunk by a pixel */}
            <motion.svg className="liquid-edge" style={{ width, height }}>
                <defs>
                    <filter id={rim} x="-5%" y="-5%" width="110%" height="110%">
                        <feMorphology in="SourceAlpha" operator="erode" radius="1" result="inside" />
                        <feComposite in="SourceGraphic" in2="inside" operator="out" />
                    </filter>
                </defs>
                <motion.path d={outline} filter={`url(#${rim})`} />
            </motion.svg>
        </div>
    );
};

export default memo(LiquidSurface);
