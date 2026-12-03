import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { LanguagesCloseIcon } from './icons';
import { motion, AnimatePresence, animate, useMotionValue, useTransform, type MotionValue } from 'framer-motion';
import SearchBar from './SearchBar';
import { useOnClickOutside } from '../../hooks/useOnClickOutside';
import { springs, stagger } from '../../utils/animations';
import { liquidPath, ROW } from '../../utils/liquid';
import type { SearchResult } from '../../utils/searchEngine';
import type { SupportedLanguage, Translation } from '../../utils/translations';

const LANGUAGES: SupportedLanguage[] = ['en', 'bg', 'it'];

/** the area the two shapes move in; open, either one fills it */
const WIDTH = 360;
const GAP = 12;
const SEARCH_CLOSED = 248;
/** how much a pressed shape swells on every side */
const PRESS_GROW = 3;

interface Layout { a0: number; a1: number; b0: number; b1: number }

/** where the search pill (a) and the language pill (b) sit in each state */
function layout(width: number, searchOpen: boolean, langOpen: boolean): Layout {
    // open, the other pill slides into this one's end and is part of it
    if (searchOpen) return { a0: 0, a1: width, b0: width - ROW, b1: width };
    if (langOpen) return { a0: 0, a1: ROW, b0: 0, b1: width };
    // closed, the search takes what the language pill leaves (a phone has less than SEARCH_CLOSED)
    const closed = Math.min(SEARCH_CLOSED, width - GAP - ROW);
    const left = (width - closed - GAP - ROW) / 2;
    return { a0: left, a1: left + closed, b0: left + closed + GAP, b1: left + closed + GAP + ROW };
}

const useSpringTo = (value: MotionValue<number>, target: number) => {
    useEffect(() => {
        const controls = animate(value, target, springs.liquid);
        return () => controls.stop();
    }, [value, target]);
};

interface TopBarProps {
    translations: Translation;
    language: SupportedLanguage;
    onLangChange: (lang: SupportedLanguage) => void;
    onSelect: (result: SearchResult) => void;
    /** the bar's full width on a phone, narrower than on a computer */
    phoneWidth: number | null;
    /** changes when another panel opens: search and language close */
    closeSignal: number;
    /** search or language opened: other panels close */
    onOpen: () => void;
}

/**
 * Search and language as one piece of glass: two pills that, when one opens, run into each other,
 * join with a liquid neck and become one shape, which then grows down into the search results.
 * The outline is computed every frame (utils/liquid.ts) and the glass is clipped to it.
 */
const TopBar = ({ translations, language, onLangChange, onSelect, phoneWidth, closeSignal, onOpen }: TopBarProps) => {
    const [searchOpen, setSearchOpen] = useState(false);
    const [langOpen, setLangOpen] = useState(false);
    const [bodyHeight, setBodyHeight] = useState(0);
    const width = phoneWidth ?? WIDTH;

    const target = layout(width, searchOpen, langOpen);
    const a0 = useMotionValue(target.a0), a1 = useMotionValue(target.a1);
    const b0 = useMotionValue(target.b0), b1 = useMotionValue(target.b1);
    const height = useMotionValue(ROW);
    const growA = useMotionValue(0), growB = useMotionValue(0);
    useSpringTo(a0, target.a0);
    useSpringTo(a1, target.a1);
    useSpringTo(b0, target.b0);
    useSpringTo(b1, target.b1);
    useSpringTo(height, ROW + (searchOpen ? bodyHeight : 0));

    const outline = useTransform([a0, a1, b0, b1, height, growA, growB], ([x0, x1, y0, y1, h, ga, gb]: number[]) =>
        liquidPath({ x0, x1, top: 0, height: h, grow: ga }, { x0: y0, x1: y1, top: 0, height: ROW, grow: gb }));
    const clip = useTransform(outline, d => `path('${d}')`);
    const searchWidth = useTransform([a0, a1], ([x0, x1]: number[]) => x1 - x0);
    const langWidth = useTransform([b0, b1], ([x0, x1]: number[]) => x1 - x0);

    // a pressed pill swells and springs back when let go
    const pressOn = (grow: MotionValue<number>) => () => void animate(grow, PRESS_GROW, { duration: 0.12 });
    const pressOff = (grow: MotionValue<number>) => () => void animate(grow, 0, { type: 'spring', duration: 0.45, bounce: 0.5 });

    const root = useRef<HTMLDivElement>(null);
    useOnClickOutside(root, useCallback(() => setLangOpen(false), []));
    const onSearchOpen = useCallback((open: boolean) => {
        setSearchOpen(open);
        if (open) setLangOpen(false);
    }, []);
    const [seenClose, setSeenClose] = useState(closeSignal);
    if (closeSignal !== seenClose) {
        setSeenClose(closeSignal);
        setLangOpen(false);
    }
    useEffect(() => { if (searchOpen || langOpen) onOpen(); }, [searchOpen, langOpen, onOpen]);

    return (
        <div ref={root} className="top-bar" style={{ width }}>
            <svg className="top-bar-shadow" width={width} height={ROW} aria-hidden="true">
                <motion.path d={outline} />
            </svg>
            <motion.div className={`top-bar-glass ${searchOpen ? 'is-open' : ''}`} style={{ clipPath: clip, height }} />
            {/* the lit rim follows only the outside of the joined shape: the filled outline minus itself shrunk by a pixel */}
            <svg className="top-bar-edge" width={width} height={ROW} aria-hidden="true">
                <defs>
                    <filter id="top-bar-rim" x="-5%" y="-5%" width="110%" height="110%">
                        <feMorphology in="SourceAlpha" operator="erode" radius="1" result="inside" />
                        <feComposite in="SourceGraphic" in2="inside" operator="out" />
                    </filter>
                </defs>
                <motion.path d={outline} filter="url(#top-bar-rim)" />
            </svg>

            <motion.div
                className="top-bar-search"
                style={{ x: a0, width: searchWidth, height, pointerEvents: langOpen ? 'none' : 'auto' }}
                animate={{ opacity: langOpen ? 0 : 1 }}
                transition={{ duration: 0.18 }}
                onPointerDown={searchOpen ? undefined : pressOn(growA)}
                onPointerUp={pressOff(growA)}
                onPointerLeave={pressOff(growA)}
            >
                <SearchBar
                    translations={translations}
                    language={language}
                    onOpenChange={onSearchOpen}
                    onBodyHeight={setBodyHeight}
                    onSelect={onSelect}
                    closeSignal={closeSignal}
                />
            </motion.div>

            <motion.div
                className="top-bar-lang"
                // hidden inside the open search it must not take the search's clicks
                style={{ x: b0, width: langWidth, pointerEvents: searchOpen ? 'none' : 'auto' }}
                animate={{ opacity: searchOpen ? 0 : 1 }}
                transition={{ duration: 0.18 }}
                onPointerDown={langOpen ? undefined : pressOn(growB)}
                onPointerUp={pressOff(growB)}
                onPointerLeave={pressOff(growB)}
            >
                <AnimatePresence>
                    {langOpen && (
                        <motion.div className="lang-options" variants={stagger.parent} initial="initial" animate="animate" exit={{ opacity: 0, transition: { duration: 0.1 } }}>
                            {LANGUAGES.map(lang => (
                                <motion.button
                                    key={lang}
                                    variants={stagger.child}
                                    className={`lang-option-btn ${language === lang ? 'active' : ''}`}
                                    onClick={() => { onLangChange(lang); setLangOpen(false); }}
                                >
                                    {lang.toUpperCase()}
                                </motion.button>
                            ))}
                        </motion.div>
                    )}
                </AnimatePresence>
                <button
                    className={`lang-toggle ${langOpen ? 'is-close' : ''}`}
                    onClick={() => setLangOpen(open => !open)}
                    title={translations.ui.language}
                    aria-label={translations.ui.language}
                    aria-expanded={langOpen}
                >
                    <LanguagesCloseIcon open={langOpen} size={22} />
                </button>
            </motion.div>
        </div>
    );
};

export default memo(TopBar);
