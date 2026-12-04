import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon } from './icons';
import { motion, animate, useMotionValue, useTransform, type MotionValue } from 'framer-motion';
import { LiquidGlass, PAD, PRESS_GROW, RIM } from './LiquidSurface';
import { springs } from '../../utils/animations';
import { columnNeckPath, swellPath, ROW } from '../../utils/liquid';
import type { Translation } from '../../utils/translations';

/** a capsule of two buttons */
const CAPSULE = 92;
const GAP = 8;
/** gap below which two capsules start to flow together: under the resting gap, so no neck shows at rest */
const NECK_REACH = 6;

type Span = [top: number, bottom: number];

/**
 * Where the three capsules sit, top to bottom: zoom; locate and globe; fullscreen and "hide UI"
 * (on a phone, "hide UI" alone). Hidden, the first two have run down into "hide UI".
 */
function layout(visible: boolean, phone: boolean): Span[] {
    const last = phone ? ROW : CAPSULE;
    const height = 2 * CAPSULE + 2 * GAP + last;
    const hide: Span = [height - ROW, height];
    if (!visible) return [hide, hide, hide];
    return [[0, CAPSULE], [CAPSULE + GAP, 2 * CAPSULE + GAP], [height - last, height]];
}

interface RightStackProps {
    translations: Translation;
    visible: boolean;
    phone: boolean;
    /** under the open layer panel (a phone's panel is as wide as the screen): fades away and takes no taps */
    covered: boolean;
    onZoomIn: () => void;
    onZoomOut: () => void;
    onLocateMe: () => Promise<void>;
    globeButton: ReactNode;
    fullscreenButton: ReactNode;
    hideButton: ReactNode;
}

/**
 * The map buttons at the bottom right, as one piece of liquid glass: three capsules that, when the
 * UI hides, run down into the "hide UI" button and merge with it through liquid necks, and bud out of
 * it again when it comes back. A pressed button swells its part of the glass.
 */
const RightStack = ({ translations, visible, phone, covered, onZoomIn, onZoomOut, onLocateMe, globeButton, fullscreenButton, hideButton }: RightStackProps) => {
    const [locating, setLocating] = useState(false);
    const t = translations.controls;
    const spans = layout(visible, phone);
    const height = spans[2][1];

    const t0 = useMotionValue(spans[0][0]), b0 = useMotionValue(spans[0][1]);
    const t1 = useMotionValue(spans[1][0]), b1 = useMotionValue(spans[1][1]);
    const t2 = useMotionValue(spans[2][0]), b2 = useMotionValue(spans[2][1]);
    const g0 = useMotionValue(0), g1 = useMotionValue(0), g2 = useMotionValue(0);
    const grows = useMemo(() => [g0, g1, g2], [g0, g1, g2]);
    const px = useMotionValue(0), py = useMotionValue(0), reach = useMotionValue(0);
    const edges: [MotionValue<number>, MotionValue<number>][] = [[t0, b0], [t1, b1], [t2, b2]];

    // hiding, the nearer capsule leaves first and the far one follows it in; showing, the reverse
    const [s0, s1, s2] = spans;
    useEffect(() => {
        const order = visible ? [0.08, 0.04, 0] : [0.07, 0, 0];
        const runs = [[t0, b0, s0], [t1, b1, s1], [t2, b2, s2]].flatMap(([top, bottom, span], i) => [
            animate(top as MotionValue<number>, (span as Span)[0], { ...springs.liquid, delay: order[i] }),
            animate(bottom as MotionValue<number>, (span as Span)[1], { ...springs.liquid, delay: order[i] })
        ]);
        return () => runs.forEach(run => run.stop());
    }, [visible, s0, s1, s2, t0, b0, t1, b1, t2, b2]);

    // the capsules and the necks between them, moved in by `inset`
    const shape = (inset: number) => (v: number[]) => {
        const caps: Span[] = [[v[0], v[1]], [v[2], v[3]], [v[4], v[5]]];
        let d = '';
        caps.forEach(([top, bottom], i) => {
            if (bottom - top - 2 * inset >= 1) {
                d += swellPath(PAD + inset, PAD + top + inset, ROW - 2 * inset, bottom - top - 2 * inset, ROW / 2 - inset, PAD + v[9], PAD + v[10], v[6 + i], v[11]);
            }
        });
        for (let i = 0; i < 2; i++) d += columnNeckPath(PAD + caps[i][1] - ROW / 2, PAD + caps[i + 1][0] + ROW / 2, PAD, NECK_REACH, inset);
        return d;
    };
    const parts = [t0, b0, t1, b1, t2, b2, ...grows, px, py, reach];
    const outline = useTransform(parts, shape(0));
    const inner = useTransform(parts, shape(RIM));

    // a press swells the capsule under the finger
    const box = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const stack = box.current;
        if (!stack) return;
        let release: (() => void) | null = null;
        const onDown = (event: PointerEvent) => {
            const button = (event.target as Element).closest('.zoom-btn');
            const group = button?.closest<HTMLElement>('[data-capsule]');
            if (!button || !group || !stack.contains(group)) return;
            const grow = grows[Number(group.dataset.capsule)];
            const outer = stack.getBoundingClientRect(), inner = button.getBoundingClientRect();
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
        stack.addEventListener('pointerdown', onDown);
        return () => {
            stack.removeEventListener('pointerdown', onDown);
            release?.();
        };
    }, [grows, px, py, reach]);

    const locate = () => {
        if (locating) return;
        setLocating(true);
        void onLocateMe().finally(() => setLocating(false));
    };

    const groups: ReactNode[] = [
        <>
            <button className="zoom-btn" onClick={onZoomIn} title={t.zoomIn} aria-label={t.zoomIn}><Icon name="plus" /></button>
            <button className="zoom-btn" onClick={onZoomOut} title={t.zoomOut} aria-label={t.zoomOut}><Icon name="minus" /></button>
        </>,
        <>
            <button className={`zoom-btn ${locating ? 'locating' : ''}`} onClick={locate} title={t.locateMe} aria-label={t.locateMe} aria-busy={locating}>
                <Icon name="locate" />
            </button>
            {globeButton}
        </>,
        <>
            {fullscreenButton}
            {hideButton}
        </>
    ];

    return (
        <motion.div
            ref={box}
            className="bottom-right-stack fades"
            style={{ height }}
            initial={{ '--fade': 0 }}
            animate={{ '--fade': covered ? 0 : 1 }}
            transition={{ type: 'spring', duration: covered ? 0.35 : 0.7, bounce: covered ? 0 : 0.28, delay: covered ? 0 : 0.2 }}
        >
            <LiquidGlass outline={outline} inner={inner} width={`${ROW + 2 * PAD}px`} height={`${height + 2 * PAD}px`} />
            {groups.map((buttons, i) => (
                <StackGroup key={i} index={i} top={edges[i][0]} bottom={edges[i][1]} shown={i === 2 || visible} touchable={!covered}>
                    {buttons}
                </StackGroup>
            ))}
        </motion.div>
    );
};

/** one capsule's buttons, riding on its part of the outline; they fade as it runs into the next */
const StackGroup = ({ index, top, bottom, shown, touchable, children }: { index: number; top: MotionValue<number>; bottom: MotionValue<number>; shown: boolean; touchable: boolean; children: ReactNode }) => {
    const height = useTransform([top, bottom], ([y0, y1]: number[]) => y1 - y0);
    return (
        <motion.div
            data-capsule={index}
            className="control-group"
            style={{ y: top, height, pointerEvents: shown && touchable ? 'auto' : 'none' }}
            initial={false}
            animate={{ opacity: shown ? 1 : 0, filter: shown ? 'blur(0px)' : 'blur(4px)' }}
            transition={{ duration: shown ? 0.25 : 0.15, delay: shown ? 0.15 : 0 }}
        >
            {children}
        </motion.div>
    );
};

export default memo(RightStack);
