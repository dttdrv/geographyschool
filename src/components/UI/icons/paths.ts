// Custom 24x24 stroke-based icon set for Geography School.
// DNA: 24x24 viewBox, 20x20 live area (centreline [3, 21]), 2px uniform stroke,
// round caps & joins, generous r=2.5 container corners matching the frosted-glass UI,
// currentColor only, zero masks/clipPaths/IDs.

export interface StaticPath {
    readonly d: string;
    /** true for a closed outer body silhouette that may inherit CSS fill */
    readonly body?: boolean;
}

export const STATIC_ICON_NAMES = [
    'plus',
    'minus',
    'locate',
    'map-pin',
    'ruler',
    'check',
    'chevron-down',
    'copy',
    'external-link',
    'trash',
    'flag',
    'capital',
    'city',
    'town',
    'village',
    'landmark',
    'street',
    'district',
    'continent',
    'ocean',
    'spinner',
] as const;

export type StaticIconName = (typeof STATIC_ICON_NAMES)[number];

// Shared geometry constants reused verbatim across matching static & morph icons
const MAP_PIN_PATHS: readonly StaticPath[] = [
    {
        d: 'M12 3 C15.59 3 18.5 5.91 18.5 9.5 C18.5 14.2 14.2 18.4 12 21 C9.8 18.4 5.5 14.2 5.5 9.5 C5.5 5.91 8.41 3 12 3 Z',
        body: true,
    },
    {
        d: 'M12 7.25 C13.24 7.25 14.25 8.26 14.25 9.5 C14.25 10.74 13.24 11.75 12 11.75 C10.76 11.75 9.75 10.74 9.75 9.5 C9.75 8.26 10.76 7.25 12 7.25 Z',
    },
];

const CHECK_PATH = 'M5 12.5 L9.5 17 L19 7.5';

const COPY_FRONT_PATH =
    'M11.5 9 L17.5 9 C18.88 9 20 10.12 20 11.5 L20 17.5 C20 18.88 18.88 20 17.5 20 L11.5 20 C10.12 20 9 18.88 9 17.5 L9 11.5 C9 10.12 10.12 9 11.5 9 Z';
const COPY_BACK_PATH = 'M4 15 L4 6.5 C4 5.12 5.12 4 6.5 4 L15 4';

export const STATIC_ICONS: Record<StaticIconName, readonly StaticPath[]> = {
    plus: [
        { d: 'M12 5 L12 19' },
        { d: 'M5 12 L19 12' },
    ],
    minus: [
        { d: 'M5 12 L19 12' },
    ],
    locate: [
        { d: 'M19.5 4.5 L4 10.5 L11.5 12.5 L13.5 20 Z', body: true },
    ],
    'map-pin': MAP_PIN_PATHS,
    ruler: [
        {
            d: 'M4.36 15.25 L15.25 4.36 C15.88 3.74 16.89 3.74 17.52 4.36 L19.64 6.48 C20.26 7.11 20.26 8.12 19.64 8.75 L8.75 19.64 C8.12 20.26 7.11 20.26 6.48 19.64 L4.36 17.52 C3.74 16.89 3.74 15.88 4.36 15.25 Z',
            body: true,
        },
        { d: 'M6.84 12.78 L8.68 14.62' },
        { d: 'M9.81 9.81 L11.65 11.65' },
        { d: 'M12.78 6.84 L14.62 8.68' },
    ],
    check: [
        { d: CHECK_PATH },
    ],
    'chevron-down': [
        { d: 'M6 9 L12 15 L18 9' },
    ],
    copy: [
        { d: COPY_FRONT_PATH, body: true },
        { d: COPY_BACK_PATH },
    ],
    'external-link': [
        { d: 'M11 5 L6.5 5 C5.12 5 4 6.12 4 7.5 L4 17.5 C4 18.88 5.12 20 6.5 20 L16.5 20 C17.88 20 19 18.88 19 17.5 L19 13' },
        { d: 'M15 4 L20 4 L20 9' },
        { d: 'M20 4 L11 13' },
    ],
    trash: [
        { d: 'M4 7 L20 7' },
        { d: 'M9 7 L9 5.5 C9 4.4 9.9 3.5 11 3.5 L13 3.5 C14.1 3.5 15 4.4 15 5.5 L15 7' },
        { d: 'M6 7 L6.9 18.2 C7 19.5 8.1 20.5 9.4 20.5 L14.6 20.5 C15.9 20.5 17 19.5 17.1 18.2 L18 7', body: true },
        { d: 'M10 11 L10.3 16.5' },
        { d: 'M14 11 L13.7 16.5' },
    ],
    flag: [
        { d: 'M5.5 21 L5.5 3.5' },
        { d: 'M5.5 5 C8.5 3.2 11.5 6.8 14.5 5 C16.3 3.9 18 4.1 19.5 5 L19.5 14 C18 13.1 16.3 12.9 14.5 14 C11.5 15.8 8.5 12.2 5.5 14 Z', body: true },
    ],
    capital: [
        { d: 'M3.5 9.5 L12 4 L20.5 9.5 Z', body: true },
        { d: 'M6.5 9.5 L6.5 20.5' },
        { d: 'M12 9.5 L12 20.5' },
        { d: 'M17.5 9.5 L17.5 20.5' },
        { d: 'M3.5 20.5 L20.5 20.5' },
    ],
    // a skyline: two towers and a low block on one ground line
    city: [
        { d: 'M4 20 L4 10.5 C4 9.67 4.67 9 5.5 9 L8.5 9 C9.33 9 10 9.67 10 10.5 L10 20', body: true },
        { d: 'M10 20 L10 5.5 C10 4.67 10.67 4 11.5 4 L14.5 4 C15.33 4 16 4.67 16 5.5 L16 20', body: true },
        { d: 'M16 20 L16 13.5 C16 12.67 16.67 12 17.5 12 L18.5 12 C19.33 12 20 12.67 20 13.5 L20 20' },
        { d: 'M3 20 L21 20' },
    ],
    town: [
        { d: 'M3.5 11 L12 4 L20.5 11' },
        { d: 'M6 9.5 L6 18.5 C6 19.6 6.9 20.5 8 20.5 L16 20.5 C17.1 20.5 18 19.6 18 18.5 L18 9.5', body: true },
        { d: 'M10 20.5 L10 15.5 C10 14.4 10.9 13.5 12 13.5 C13.1 13.5 14 14.4 14 15.5 L14 20.5' },
    ],
    village: [
        { d: 'M12 3.5 L17.5 11 L14.5 11 L19.5 17 L4.5 17 L9.5 11 L6.5 11 Z', body: true },
        { d: 'M12 17 L12 20.5' },
    ],
    // a road running into the distance, its centre line dashed
    street: [
        { d: 'M9.5 3.5 L5 20.5' },
        { d: 'M14.5 3.5 L19 20.5' },
        { d: 'M12 4.5 L12 6.5' },
        { d: 'M12 10 L12 13' },
        { d: 'M12 16.5 L12 20' },
    ],
    // a quarter (kvartal): four blocks between its streets
    district: [
        { d: 'M6.5 4 L9 4 C9.83 4 10.5 4.67 10.5 5.5 L10.5 8.5 C10.5 9.33 9.83 10 9 10 L5.5 10 C4.67 10 4 9.33 4 8.5 L4 6.5 C4 5.12 5.12 4 6.5 4 Z', body: true },
        { d: 'M15 4 L17.5 4 C18.88 4 20 5.12 20 6.5 L20 8.5 C20 9.33 19.33 10 18.5 10 L15 10 C14.17 10 13.5 9.33 13.5 8.5 L13.5 5.5 C13.5 4.67 14.17 4 15 4 Z', body: true },
        { d: 'M5.5 14 L9 14 C9.83 14 10.5 14.67 10.5 15.5 L10.5 18.5 C10.5 19.33 9.83 20 9 20 L6.5 20 C5.12 20 4 18.88 4 17.5 L4 15.5 C4 14.67 4.67 14 5.5 14 Z', body: true },
        { d: 'M15 14 L18.5 14 C19.33 14 20 14.67 20 15.5 L20 17.5 C20 18.88 18.88 20 17.5 20 L15 20 C14.17 20 13.5 19.33 13.5 18.5 L13.5 15.5 C13.5 14.67 14.17 14 15 14 Z', body: true },
    ],
    landmark: [
        { d: 'M3 19.5 L9.5 6.5 L14 14.5 L16.5 10.5 L21 19.5 Z', body: true },
    ],
    // a globe: its outline, the equator and one meridian
    continent: [
        { d: 'M12 3.5 A8.5 8.5 0 1 1 11.99 3.5 Z' },
        { d: 'M3.5 12 L20.5 12' },
        { d: 'M12 3.5 C8.6 7.2 8.6 16.8 12 20.5 C15.4 16.8 15.4 7.2 12 3.5 Z' },
    ],
    // two waves
    ocean: [
        { d: 'M3.5 9.5 C5.5 7.5 7.5 7.5 9.5 9.5 C11.5 11.5 13.5 11.5 15.5 9.5 C17.5 7.5 19.5 7.5 20.5 8.5' },
        { d: 'M3.5 15.5 C5.5 13.5 7.5 13.5 9.5 15.5 C11.5 17.5 13.5 17.5 15.5 15.5 C17.5 13.5 19.5 13.5 20.5 14.5' },
    ],
    spinner: [
        { d: 'M12 3.5 A8.5 8.5 0 1 1 3.5 12' },
    ],
};

// ---------------- Morphing icon pairs ----------------

export const MORPH_PAIR_NAMES = [
    'search-close',
    'menu-close',
    'languages-close',
    'globe-map',
    'eye-toggle',
    'maximize-minimize',
    'copy-check',
] as const;

export type MorphPairName = (typeof MORPH_PAIR_NAMES)[number];
export type MorphState = 'a' | 'b';

export interface MorphStrokeEndpoint {
    readonly d: string;
    readonly opacity?: number;
    readonly pathLength?: number;
    readonly pathOffset?: number;
    readonly y?: number;
    readonly rotate?: number;
}

export interface MorphStroke {
    readonly id: string;
    readonly a: MorphStrokeEndpoint;
    readonly b: MorphStrokeEndpoint;
    /**
     * 'merge': stays visible while collapsing onto another stroke, then fades right at arrival
     * 'draw': becomes visible immediately when drawing on, stays visible until retracted when drawing off
     * 'retract': fades smoothly as it shrinks/tucks away
     */
    readonly fadeMode?: 'merge' | 'draw' | 'retract';
}

export const MORPH_PAIRS: Record<MorphPairName, readonly MorphStroke[]> = {
    // Lens splits into upper-left and lower-right semicircles that pinch symmetrically
    // onto the '/' arm of X, while the handle extends straight along its 45° axis into '\'.
    'search-close': [
        {
            id: 'lens-upper',
            a: { d: 'M15.1 5.9 C12.56 3.37 8.44 3.37 5.9 5.9 C3.37 8.44 3.37 12.56 5.9 15.1' },
            b: { d: 'M18 6 C16 8 14 10 12 12 C10 14 8 16 6 18' },
        },
        {
            id: 'lens-lower',
            a: { d: 'M15.1 5.9 C17.63 8.44 17.63 12.56 15.1 15.1 C12.56 17.63 8.44 17.63 5.9 15.1', opacity: 1 },
            b: { d: 'M18 6 C16 8 14 10 12 12 C10 14 8 16 6 18', opacity: 0 },
            fadeMode: 'merge',
        },
        {
            id: 'handle',
            a: { d: 'M15.1 15.1 L20 20' },
            b: { d: 'M6 6 L18 18' },
        },
    ],

    // Top and bottom bars pull smoothly toward the center line first and scissor open
    // symmetrically around (12, 12) into '\' and '/'; middle bar contracts into the crossing.
    'menu-close': [
        {
            id: 'top',
            a: { d: 'M4 12 L20 12', y: -5, rotate: 0 },
            b: { d: 'M3.51 12 L20.49 12', y: 0, rotate: 45 },
        },
        {
            id: 'middle',
            a: { d: 'M4 12 L20 12', opacity: 1 },
            b: { d: 'M12 12 L12 12', opacity: 0 },
            fadeMode: 'retract',
        },
        {
            id: 'bottom',
            a: { d: 'M4 12 L20 12', y: 5, rotate: 0 },
            b: { d: 'M3.51 12 L20.49 12', y: 0, rotate: -45 },
        },
    ],

    // Stylized script glyphs (文 + A): the two crossing curves of 文 sweep open into '\' and '/',
    // while the top bar, stem, and A retract cleanly without mid-flight kinks.
    'languages-close': [
        {
            id: 'glyph-backslash',
            a: { d: 'M6 8.5 C7.3 10.6 9.3 12.3 11.5 13.5' },
            b: { d: 'M6 6 C10 10 14 14 18 18' },
        },
        {
            id: 'glyph-slash',
            a: { d: 'M4.5 13.5 C7.8 12.4 10 9.9 11 6.5' },
            b: { d: 'M6 18 C10 14 14 10 18 6' },
        },
        {
            id: 'glyph-bar',
            a: { d: 'M3.5 6.5 L12.5 6.5', pathLength: 1, opacity: 1 },
            b: { d: 'M6 6.5 L11 6.5', pathLength: 0, opacity: 0 },
            fadeMode: 'retract',
        },
        {
            id: 'glyph-stem',
            a: { d: 'M8 4 L8 6.5', pathLength: 1, opacity: 1 },
            b: { d: 'M8 6.5 L8 6.5', pathLength: 0, opacity: 0 },
            fadeMode: 'retract',
        },
        {
            id: 'latin-a',
            a: { d: 'M13 20 L16.75 11 L20.5 20', pathLength: 1, opacity: 1 },
            b: { d: 'M13.5 18.5 L16.5 12.5 L19.5 18.5', pathLength: 0, opacity: 0 },
            fadeMode: 'retract',
        },
        {
            id: 'latin-bar',
            a: { d: 'M14.3 17.4 L19.2 17.4', pathLength: 1, opacity: 1 },
            b: { d: 'M15 16.5 L18 16.5', pathLength: 0, opacity: 0 },
            fadeMode: 'retract',
        },
    ],

    // Round sphere unfolds into a 3-panel accordion flat map:
    // 8-segment circle flattens into the 8 map edges, curved meridians straighten into vertical fold creases,
    // and the equator contracts into the center.
    'globe-map': [
        {
            id: 'outer',
            a: {
                d: 'M4.63 6.84 C5.75 5.24 7.36 4.04 9.22 3.44 C11.03 2.85 12.97 2.85 14.78 3.44 C16.64 4.04 18.25 5.24 19.37 6.84 C21.54 9.94 21.54 14.06 19.37 17.16 C18.25 18.76 16.64 19.96 14.78 20.56 C12.97 21.15 11.03 21.15 9.22 20.56 C7.36 19.96 5.75 18.76 4.63 17.16 C2.46 14.06 2.46 9.94 4.63 6.84 Z',
            },
            b: {
                d: 'M3.5 6.5 C5.39 5.83 7.28 5.17 9.17 4.5 C11.06 5.17 12.94 5.83 14.83 6.5 C16.72 5.83 18.61 5.17 20.5 4.5 C20.5 8.83 20.5 13.17 20.5 17.5 C18.61 18.17 16.72 18.83 14.83 19.5 C12.94 18.83 11.06 18.17 9.17 17.5 C7.28 18.17 5.39 18.83 3.5 19.5 C3.5 15.17 3.5 10.83 3.5 6.5 Z',
            },
        },
        {
            id: 'meridian-left',
            a: { d: 'M12 3 C9.79 3 8 7.03 8 12 C8 16.97 9.79 21 12 21' },
            b: { d: 'M9.17 4.5 C9.17 6.67 9.17 8.83 9.17 11 C9.17 13.17 9.17 15.33 9.17 17.5' },
        },
        {
            id: 'meridian-right',
            a: { d: 'M12 3 C14.21 3 16 7.03 16 12 C16 16.97 14.21 21 12 21' },
            b: { d: 'M14.83 6.5 C14.83 8.67 14.83 10.83 14.83 13 C14.83 15.17 14.83 17.33 14.83 19.5' },
        },
        {
            id: 'equator',
            a: { d: 'M3 12 L21 12', opacity: 1 },
            b: { d: 'M12 12 L12 12', opacity: 0 },
            fadeMode: 'retract',
        },
    ],

    // Eye contour splits via exact de Casteljau subdivision along the diagonal so the lids part
    // cleanly around the slash without masks; the iris shrinks away as the slash draws across.
    'eye-toggle': [
        {
            id: 'lid-upper-right',
            a: { d: 'M6.97 6.97 C11.86 3.93 18.18 5.6 21.5 12 C20.32 14.27 18.76 15.95 17.03 17.03' },
            b: { d: 'M10.57 5.61 C14.64 4.96 18.95 7.09 21.5 12 C20.97 13.02 20.36 13.93 19.7 14.71' },
        },
        {
            id: 'lid-lower-left',
            a: { d: 'M17.03 17.03 C12.14 20.07 5.82 18.4 2.5 12 C3.68 9.73 5.24 8.05 6.97 6.97' },
            b: { d: 'M13.43 18.39 C9.36 19.04 5.05 16.91 2.5 12 C3.03 10.98 3.64 10.07 4.3 9.29' },
        },
        {
            id: 'iris',
            a: {
                d: 'M14.12 9.88 C15.29 11.05 15.29 12.95 14.12 14.12 C12.95 15.29 11.05 15.29 9.88 14.12 C8.71 12.95 8.71 11.05 9.88 9.88 C11.05 8.71 12.95 8.71 14.12 9.88 Z',
                opacity: 1,
            },
            b: {
                d: 'M12.14 11.86 C12.22 11.94 12.22 12.06 12.14 12.14 C12.06 12.22 11.94 12.22 11.86 12.14 C11.78 12.06 11.78 11.94 11.86 11.86 C11.94 11.78 12.06 11.78 12.14 11.86 Z',
                opacity: 0,
            },
            fadeMode: 'retract',
        },
        {
            id: 'slash',
            a: { d: 'M4 4 L20 20', pathLength: 0, opacity: 0 },
            b: { d: 'M4 4 L20 20', pathLength: 1, opacity: 1 },
            fadeMode: 'draw',
        },
    ],

    // All four corner brackets slide diagonally inward, flattening cleanly through a 45° line
    // at 50% and inverting into inward-facing corners while keeping the exact 16x16 optical frame.
    'maximize-minimize': [
        {
            id: 'tl',
            a: { d: 'M4 8.5 L4 6 C4 4.9 4.9 4 6 4 L8.5 4' },
            b: { d: 'M4 9 L7 9 C8.1 9 9 8.1 9 7 L9 4' },
        },
        {
            id: 'tr',
            a: { d: 'M15.5 4 L18 4 C19.1 4 20 4.9 20 6 L20 8.5' },
            b: { d: 'M15 4 L15 7 C15 8.1 15.9 9 17 9 L20 9' },
        },
        {
            id: 'br',
            a: { d: 'M20 15.5 L20 18 C20 19.1 19.1 20 18 20 L15.5 20' },
            b: { d: 'M20 15 L17 15 C15.9 15 15 15.9 15 17 L15 20' },
        },
        {
            id: 'bl',
            a: { d: 'M8.5 20 L6 20 C4.9 20 4 19.1 4 18 L4 15.5' },
            b: { d: 'M9 20 L9 17 C9 15.9 8.1 15 7 15 L4 15' },
        },
    ],

    // The front sheet's lower body opens directly into the checkmark while its top cap
    // and the back sheet tuck inward and retract.
    'copy-check': [
        {
            id: 'front-lower',
            a: { d: 'M9 11.5 L9 17.5 C9 18.88 10.12 20 11.5 20 L17.5 20 C18.88 20 20 18.88 20 17.5 L20 11.5' },
            b: { d: 'M5 12.5 L9.5 17 C10.33 16.17 11.17 15.33 12 14.5 L15 11.5 C15.67 10.83 16.33 10.17 17 9.5 L19 7.5' },
        },
        {
            id: 'front-top',
            a: { d: 'M9 11.5 C9 10.12 10.12 9 11.5 9 L17.5 9 C18.88 9 20 10.12 20 11.5', pathLength: 1, opacity: 1 },
            b: { d: 'M11 13 C12 12 13 11 14 10 L16 8 C17 7.5 18 7.5 19 7.5', pathLength: 0, opacity: 0 },
            fadeMode: 'retract',
        },
        {
            id: 'back-sheet',
            a: { d: COPY_BACK_PATH, pathLength: 1, opacity: 1 },
            b: { d: 'M7 15 L7 10.5 C7 9.5 7.8 9 9 9 L14 9', pathLength: 0, opacity: 0 },
            fadeMode: 'retract',
        },
    ],
};
