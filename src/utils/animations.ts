// Motion presets shared by the UI. Springs because they can be interrupted mid-flight
// (open a panel, change your mind) without restarting from zero.

// duration is roughly when it settles; every shape overshoots a little and settles, like liquid
export const springs = {
    // a surface growing into another shape
    liquid: { type: 'spring', duration: 0.5, bounce: 0.2 },
    // collapsing and entrances
    snappy: { type: 'spring', duration: 0.4, bounce: 0.18 },
    // small parts: highlights, handles
    soft: { type: 'spring', duration: 0.32, bounce: 0.2 }
} as const;

/** a glass shape pressed on its own swells as a whole */
export const press = { scale: 1.07, transition: { type: 'spring', duration: 0.3, bounce: 0.4 } } as const;

export const transitions = {
    morph: (isExpanding: boolean) => (isExpanding ? springs.liquid : springs.snappy)
};

/** blur hides the moment two icons overlap during a swap */
export const iconSwap = {
    initial: { opacity: 0, rotate: -90, scale: 0.5, filter: 'blur(4px)' },
    animate: { opacity: 1, rotate: 0, scale: 1, filter: 'blur(0px)', transition: { type: 'spring', duration: 0.35, bounce: 0.25 } },
    exit: { opacity: 0, rotate: 90, scale: 0.5, filter: 'blur(4px)', transition: { duration: 0.1 } }
} as const;

/** children rise in one after another */
export const stagger = {
    parent: { animate: { transition: { staggerChildren: 0.035, delayChildren: 0.05 } } },
    child: {
        initial: { opacity: 0, y: 12 },
        animate: { opacity: 1, y: 0, transition: springs.snappy }
    }
} as const;
