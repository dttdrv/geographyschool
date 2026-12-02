import { motion, useReducedMotion, type SVGMotionProps, type Transition } from 'framer-motion';
import { MORPH_PAIRS, type MorphPairName, type MorphState, type MorphStroke } from './paths';

const MORPH_SPRING: Transition = { type: 'spring', duration: 0.45, bounce: 0.25 };
const DRAW_SPRING: Transition = { type: 'spring', duration: 0.42, bounce: 0.14 };
const LEAD_SPRING: Transition = { type: 'spring', duration: 0.24, bounce: 0.06 };
const INSTANT: Transition = { duration: 0 };

function strokeTransition(
    stroke: MorphStroke,
    target: MorphState,
    reduced: boolean,
    override?: Transition,
): Transition {
    if (reduced) return INSTANT;

    const toOpacity = (target === 'a' ? stroke.a.opacity : stroke.b.opacity) ?? 1;
    const hiding = toOpacity === 0;
    const scale = typeof override === 'object' && override !== null && 'duration' in override && typeof override.duration === 'number'
        ? override.duration / 0.45
        : 1;

    const baseD = override ?? MORPH_SPRING;
    const baseLength = override ?? DRAW_SPRING;
    // For bar-to-X transforms, closing leads with y-convergence before rotating,
    // and opening leads with un-rotating before spreading vertically, keeping the X centered.
    const toB = target === 'b';
    const hasTransform = stroke.a.y !== undefined || stroke.b.y !== undefined || stroke.a.rotate !== undefined || stroke.b.rotate !== undefined;
    const yTransition: Transition = override
        ? { ...override, duration: (toB ? 0.22 : 0.26) * scale, delay: toB ? 0 : 0.16 * scale }
        : { ...(toB ? LEAD_SPRING : MORPH_SPRING), delay: toB ? 0 : 0.1 };
    const rotateTransition: Transition = override
        ? { ...override, duration: (toB ? 0.28 : 0.22) * scale, delay: toB ? 0.16 * scale : 0 }
        : { ...(toB ? MORPH_SPRING : LEAD_SPRING), delay: toB ? 0.08 : 0 };

    const result: Transition = {
        d: baseD,
        pathLength: baseLength,
        pathOffset: baseLength,
        ...(hasTransform ? { y: yTransition, rotate: rotateTransition } : {}),
    };

    if (!stroke.fadeMode) return result;

    let opacityTransition: Transition;
    if (stroke.fadeMode === 'merge') {
        opacityTransition = { duration: 0.1 * scale, delay: hiding ? 0.34 * scale : 0, ease: 'easeOut' };
    } else if (stroke.fadeMode === 'draw') {
        opacityTransition = { duration: 0.06 * scale, delay: hiding ? 0.28 * scale : 0, ease: 'linear' };
    } else {
        opacityTransition = { duration: 0.16 * scale, delay: hiding ? 0.06 * scale : 0, ease: 'easeOut' };
    }

    return {
        ...result,
        opacity: opacityTransition,
    };
}

export interface BaseMorphIconProps
    extends Omit<SVGMotionProps<SVGSVGElement>, 'children' | 'viewBox' | 'width' | 'height' | 'transition'> {
    /** Rendered width and height in CSS pixels (default 22). */
    size?: number;
    /** Optional Framer Motion transition override (defaults to a bouncy 0.45s spring). */
    transition?: Transition;
}

export interface MorphIconProps extends BaseMorphIconProps {
    pair: MorphPairName;
    state: MorphState;
}

export function MorphIcon({
    pair,
    state,
    size = 22,
    className,
    transition,
    'aria-hidden': ariaHidden,
    'aria-label': ariaLabel,
    ...rest
}: MorphIconProps) {
    const reduced = Boolean(useReducedMotion());
    const strokes = MORPH_PAIRS[pair];
    const hidden = ariaHidden ?? (ariaLabel ? undefined : true);

    return (
        <motion.svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            width={size}
            height={size}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            className={className}
            aria-hidden={hidden}
            aria-label={ariaLabel}
            {...rest}
        >
            {strokes.map((stroke) => {
                const target = state === 'a' ? stroke.a : stroke.b;
                const animateTarget: {
                    d: string;
                    opacity?: number;
                    pathLength?: number;
                    pathOffset?: number;
                    y?: number;
                    rotate?: number;
                } = { d: target.d };

                if (stroke.a.opacity !== undefined || stroke.b.opacity !== undefined) {
                    animateTarget.opacity = target.opacity ?? 1;
                }
                if (stroke.a.pathLength !== undefined || stroke.b.pathLength !== undefined) {
                    animateTarget.pathLength = target.pathLength ?? 1;
                }
                if (stroke.a.pathOffset !== undefined || stroke.b.pathOffset !== undefined) {
                    animateTarget.pathOffset = target.pathOffset ?? 0;
                }
                if (stroke.a.y !== undefined || stroke.b.y !== undefined) {
                    animateTarget.y = target.y ?? 0;
                }
                if (stroke.a.rotate !== undefined || stroke.b.rotate !== undefined) {
                    animateTarget.rotate = target.rotate ?? 0;
                }

                const hasTransform = animateTarget.y !== undefined || animateTarget.rotate !== undefined;

                return (
                    <motion.path
                        key={stroke.id}
                        fill="none"
                        style={hasTransform ? { transformOrigin: '12px 12px' } : undefined}
                        initial={false}
                        animate={animateTarget}
                        transition={strokeTransition(stroke, state, reduced, transition)}
                    />
                );
            })}
        </motion.svg>
    );
}

export interface SearchCloseIconProps extends BaseMorphIconProps {
    /** false = search magnifier, true = close X */
    open: boolean;
}
export function SearchCloseIcon({ open, ...props }: SearchCloseIconProps) {
    return <MorphIcon pair="search-close" state={open ? 'b' : 'a'} {...props} />;
}

export interface MenuCloseIconProps extends BaseMorphIconProps {
    /** false = menu bars, true = close X */
    open: boolean;
}
export function MenuCloseIcon({ open, ...props }: MenuCloseIconProps) {
    return <MorphIcon pair="menu-close" state={open ? 'b' : 'a'} {...props} />;
}

export interface LanguagesCloseIconProps extends BaseMorphIconProps {
    /** false = languages glyphs, true = close X */
    open: boolean;
}
export function LanguagesCloseIcon({ open, ...props }: LanguagesCloseIconProps) {
    return <MorphIcon pair="languages-close" state={open ? 'b' : 'a'} {...props} />;
}

export interface GlobeMapIconProps extends BaseMorphIconProps {
    /** false = globe, true = flat folded map */
    flat: boolean;
}
export function GlobeMapIcon({ flat, ...props }: GlobeMapIconProps) {
    return <MorphIcon pair="globe-map" state={flat ? 'b' : 'a'} {...props} />;
}

export interface EyeToggleIconProps extends BaseMorphIconProps {
    /** false = eye visible, true = eye-off slashed */
    hidden: boolean;
}
export function EyeToggleIcon({ hidden, ...props }: EyeToggleIconProps) {
    return <MorphIcon pair="eye-toggle" state={hidden ? 'b' : 'a'} {...props} />;
}

export interface MaximizeMinimizeIconProps extends BaseMorphIconProps {
    /** false = maximize (outward corners), true = minimize (inward corners) */
    maximized: boolean;
}
export function MaximizeMinimizeIcon({ maximized, ...props }: MaximizeMinimizeIconProps) {
    return <MorphIcon pair="maximize-minimize" state={maximized ? 'b' : 'a'} {...props} />;
}

export interface CopyCheckIconProps extends BaseMorphIconProps {
    /** false = copy sheets, true = checkmark */
    copied: boolean;
}
export function CopyCheckIcon({ copied, ...props }: CopyCheckIconProps) {
    return <MorphIcon pair="copy-check" state={copied ? 'b' : 'a'} {...props} />;
}
