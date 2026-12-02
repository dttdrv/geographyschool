import { memo, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Search, X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import SearchDropdown from './SearchDropdown';
import { iconSwap } from '../../utils/animations';
import { initializeSearchEngine, searchPlaces, type SearchResult } from '../../utils/searchEngine';
import type { Translation } from '../../utils/translations';

interface SearchBarProps {
    translations: Translation;
    language: string;
    onOpenChange: (open: boolean) => void;
    /** height the results need below the bar's row; 0 while none show */
    onBodyHeight: (height: number) => void;
    onSelect: (result: SearchResult) => void;
    /** changes when another panel opens: the search closes */
    closeSignal: number;
}

const DEBOUNCE_MS = 80;
const MAX_RESULTS = 8;
/** The search field and its results. The glass shape around them is drawn by TopBar. */
const SearchBar = ({ translations, language, onOpenChange, onBodyHeight, onSelect, closeSignal }: SearchBarProps) => {
    const [query, setQuery] = useState('');
    const [open, setOpen] = useState(false);
    const [ready, setReady] = useState(false);
    const [answer, setAnswer] = useState<{ query: string; results: SearchResult[] }>({ query: '', results: [] });
    const [selected, setSelected] = useState(0);
    const [bodyHeight, setBodyHeight] = useState(0);
    const input = useRef<HTMLInputElement>(null);
    const trimmed = query.trim();

    // the place data is most of a megabyte: fetched when the pointer reaches the bar (or it gets focus),
    // so a lesson that never searches never downloads it
    const boot = () => void initializeSearchEngine().then(() => setReady(true), error => console.error('[search]', error));

    useEffect(() => onOpenChange(open), [open, onOpenChange]);

    useEffect(() => {
        if (!open || !trimmed) return;
        const timer = window.setTimeout(() => searchPlaces(trimmed, MAX_RESULTS, results => {
            setAnswer({ query: trimmed, results });
            setSelected(0);
        }), DEBOUNCE_MS);
        return () => window.clearTimeout(timer);
    }, [open, trimmed]);

    // results of an earlier query stay up while the next one is on its way
    const results = open && trimmed ? answer.results : [];
    const status = !ready ? 'loading' : results.length ? 'results' : 'empty';
    const showBody = open && Boolean(trimmed) && (!ready || results.length > 0 || answer.query === trimmed);
    useEffect(() => onBodyHeight(showBody ? bodyHeight : 0), [showBody, bodyHeight, onBodyHeight]);

    const close = () => {
        setOpen(false);
        setQuery('');
        setAnswer({ query: '', results: [] });
        input.current?.blur();
    };
    // another panel opened: closed while rendering, so the old results never show for a frame
    const [seenClose, setSeenClose] = useState(closeSignal);
    if (closeSignal !== seenClose) {
        setSeenClose(closeSignal);
        setOpen(false);
        setQuery('');
        setAnswer({ query: '', results: [] });
    }
    useEffect(() => { if (closeSignal) input.current?.blur(); }, [closeSignal]);

    const select = (result: SearchResult) => {
        onSelect(result);
        close();
    };

    const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') return close();
        if (!results.length) return;
        if (event.key === 'ArrowDown') setSelected(i => (i + 1) % results.length);
        else if (event.key === 'ArrowUp') setSelected(i => (i - 1 + results.length) % results.length);
        else if (event.key === 'Enter') select(results[Math.min(selected, results.length - 1)]);
        else return;
        event.preventDefault();
    };

    return (
        <div className="search-content" onPointerEnter={boot}>
            <div className="search-row">
                <button
                    type="button"
                    className={`search-icon ${open ? 'is-close' : ''}`}
                    aria-label={translations.ui.searchPlaceholder}
                    // mousedown would blur the input before the click decides what to do
                    onMouseDown={event => event.preventDefault()}
                    onClick={() => (open ? close() : input.current?.focus())}
                >
                    <AnimatePresence mode="wait" initial={false}>
                        <motion.span key={open ? 'close' : 'search'} className="icon-swap" {...iconSwap}>
                            {open ? <X size={20} /> : <Search size={20} />}
                        </motion.span>
                    </AnimatePresence>
                </button>
                <input
                    ref={input}
                    type="text"
                    className="search-input"
                    value={query}
                    placeholder={translations.ui.searchPlaceholder}
                    aria-label={translations.ui.searchPlaceholder}
                    autoComplete="off"
                    spellCheck={false}
                    onChange={event => setQuery(event.target.value)}
                    onFocus={() => { setOpen(true); boot(); }}
                    onBlur={() => { if (!query) setOpen(false); }}
                    onKeyDown={onKeyDown}
                />
            </div>
            <SearchDropdown
                results={results}
                status={status}
                isVisible={showBody}
                onHeight={setBodyHeight}
                selectedIndex={Math.min(selected, results.length - 1)}
                onSelect={select}
                onHover={setSelected}
                highlightText={trimmed}
                language={language}
                translations={translations}
            />
        </div>
    );
};

export default memo(SearchBar);
