import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Languages, X } from 'lucide-react';
import { motion, AnimatePresence, animate, useMotionValue, useTransform, type MotionValue } from 'framer-motion';
import SearchBar from './SearchBar';
import { useOnClickOutside } from '../../hooks/useOnClickOutside';
import { iconSwap, springs, stagger } from '../../utils/animations';
import { liquidPath, ROW } from '../../utils/liquid';
import type { SearchResult } from '../../utils/searchEngine';
import type { SupportedLanguage, Translation } from '../../utils/translations';

const LANGUAGES: SupportedLanguage[] = ['en', 'bg', 'it'];

/** the area the two shapes move in; open, either one fills it */
const WIDTH = 400;
const GAP = 12;
const SEARCH_CLOSED = 260;
const PHONE_SEARCH_CLOSED = 160;
/** how much a pressed shape swells on every side */
const PRESS_GROW = 3;

interface Layout { a0: number; a1: number; b0: number; b1: number }

/** where the search pill (a) and the language pill (b) sit in each state */
function layout(width: number, phone: boolean, searchOpen: boolean, langOpen: boolean): Layout {
    if (phone) {
        const half = (searchOpen ? width : PHONE_SEARCH_CLOSED) / 2;
        return { a0: width / 2 - half, a1: width / 2 + half, b0: width, b1: width };
    }
    // open, the other pill slides into this one's end and is part of it
    if (searchOpen) return { a0: 0, a1: width, b0: width - ROW, b1: width };
    if (langOpen) return { a0: 0, a1: ROW, b0: 0, b1: width };
    const left = (width - SEARCH_CLOSED - GAP - ROW) / 2;
    return { a0: left, a1: left + SEARCH_CLOSED, b0: left + SEARCH_CLOSED + GAP, b1: left + SEARCH_CLOSED + GAP + ROW };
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
    /** the bar's full width on a phone, where there is no language pill */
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
    const phone = phoneWidth !== null;
    const width = phoneWidth ?? WIDTH;

    const target = layout(width, phone, searchOpen, langOpen && !phone);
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
        liquidPath({ x0, x1, top: 0, height: h, grow: ga }, phone ? null : { x0: y0, x1: y1, top: 0, height: ROW, grow: gb }));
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
                style={{ x: a0, width: searchWidth, height }}
                animate={{ opacity: langOpen && !phone ? 0 : 1 }}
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

            {!phone && (
                <motion.div
                    className="top-bar-lang"
                    style={{ x: b0, width: langWidth }}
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
                        <AnimatePresence mode="wait" initial={false}>
                            <motion.span key={langOpen ? 'close' : 'languages'} className="icon-swap" {...iconSwap}>
                                {langOpen ? <X size={22} /> : <Languages size={22} />}
                            </motion.span>
                        </AnimatePresence>
                    </button>
                </motion.div>
            )}
        </div>
    );
};

export default memo(TopBar);
