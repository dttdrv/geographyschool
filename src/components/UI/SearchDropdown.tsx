import { useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Icon, type StaticIconName } from './icons';
import { springs } from '../../utils/animations';
import type { SearchResult } from '../../utils/searchEngine';
import type { Translation } from '../../utils/translations';

interface SearchDropdownProps {
    results: SearchResult[];
    /** 'loading' before the index exists, 'empty' once a search came back with nothing */
    status: 'loading' | 'empty' | 'results';
    isVisible: boolean;
    /** reports the height of what is shown, which the bar grows to */
    onHeight: (height: number) => void;
    selectedIndex: number;
    onSelect: (result: SearchResult) => void;
    onHover: (index: number) => void;
    highlightText: string;
    language: string;
    translations: Translation;
}

const TYPES: Record<SearchResult['type'], { icon: StaticIconName; color: string }> = {
    continent: { icon: 'continent', color: '#0f766e' },
    ocean: { icon: 'ocean', color: '#1d4ed8' },
    country: { icon: 'flag', color: '#059669' },
    capital: { icon: 'capital', color: '#7c3aed' },
    city: { icon: 'city', color: '#2563eb' },
    town: { icon: 'town', color: '#0891b2' },
    village: { icon: 'village', color: '#4d7c0f' },
    landmark: { icon: 'landmark', color: '#b45309' },
    street: { icon: 'street', color: '#475569' },
    district: { icon: 'district', color: '#db2777' }
};

const Highlighted = ({ text, highlight }: { text: string; highlight: string }) => {
    const at = highlight ? text.toLowerCase().indexOf(highlight.toLowerCase()) : -1;
    if (at < 0) return <>{text}</>;
    return <>{text.slice(0, at)}<mark>{text.slice(at, at + highlight.length)}</mark>{text.slice(at + highlight.length)}</>;
};

const SearchDropdown = ({ results, status, isVisible, onHeight, selectedIndex, onSelect, onHover, highlightText, language, translations }: SearchDropdownProps) => {
    const list = useRef<HTMLDivElement>(null);
    const regionNames = useMemo(() => new Intl.DisplayNames(language, { type: 'region' }), [language]);

    // the bar follows the height of what is in it, so results arriving or leaving resize it smoothly
    const observer = useRef<ResizeObserver | null>(null);
    const measure = (body: HTMLDivElement | null) => {
        observer.current?.disconnect();
        if (!body) return;
        observer.current = new ResizeObserver(() => onHeight(body.offsetHeight));
        observer.current.observe(body);
    };

    // keeps the chosen row in view by scrolling the list alone: scrollIntoView also scrolled the
    // clipped bar around it, and the search field jumped out of sight for a frame
    useEffect(() => {
        const box = list.current, row = box?.children[selectedIndex] as HTMLElement | undefined;
        if (!box || !row) return;
        if (row.offsetTop < box.scrollTop) box.scrollTop = row.offsetTop;
        else if (row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = row.offsetTop + row.offsetHeight - box.clientHeight;
    }, [selectedIndex]);

    return (
        <AnimatePresence>
            {isVisible && (
                <motion.div
                    className="search-dropdown"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0, transition: { duration: 0.1 } }}
                    transition={{ duration: 0.15 }}
                    // keeps focus in the input while a result is clicked
                    onMouseDown={event => event.preventDefault()}
                >
                    <div ref={measure}>
                    {status === 'loading' && (
                        <div className="search-message"><Icon name="spinner" size={18} className="spin" />{translations.search.loading}</div>
                    )}
                    {status === 'empty' && (
                        <div className="search-message">{translations.search.noResults} “{highlightText}”</div>
                    )}
                    {status === 'results' && (
                        <div ref={list} className="search-results" role="listbox">
                            {results.map((result, index) => {
                                const { icon, color } = TYPES[result.type];
                                const typeLabel = translations.search[result.type];
                                const name = (language === 'bg' ? result.nameBg : language === 'it' ? result.nameIt : undefined) ?? result.name;
                                const country = result.countryCode ? regionNames.of(result.countryCode) : undefined;
                                return (
                                    <motion.div
                                        key={result.id}
                                        role="option"
                                        aria-selected={index === selectedIndex}
                                        className="search-result"
                                        style={{ '--type-color': color } as React.CSSProperties}
                                        initial={{ opacity: 0, x: -10 }}
                                        animate={{ opacity: 1, x: 0 }}
                                        transition={{ ...springs.snappy, delay: Math.min(index, 6) * 0.03 }}
                                        onMouseEnter={() => onHover(index)}
                                        onClick={() => onSelect(result)}
                                    >
                                        <div className="search-result-icon"><Icon name={icon} size={16} /></div>
                                        <div className="search-result-text">
                                            <div className="search-result-name"><Highlighted text={name} highlight={highlightText} /></div>
                                            {/* a country has no country: its line shows the English name when another one is displayed */}
                                            <div className="search-result-sub">{result.type !== 'country' ? [result.context, country].filter(Boolean).join(', ') : name !== result.name ? result.name : ''}</div>
                                        </div>
                                        <div className="search-result-badge">{typeLabel}</div>
                                    </motion.div>
                                );
                            })}
                        </div>
                    )}
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    );
};

export default SearchDropdown;
