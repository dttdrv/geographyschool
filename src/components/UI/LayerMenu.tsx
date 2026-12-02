import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence, animate, useMotionValue, useTransform, type PanInfo } from 'framer-motion';
import { ChevronDown, Check } from 'lucide-react';
import './LayerMenu.css';
import { springs, stagger } from '../../utils/animations';
import { MAP_STYLES, type MapStyleId } from '../Map/mapStyles';
import { COUNTRIES } from '../../utils/countries';
import type { Translation } from '../../utils/translations';

interface LayerMenuProps {
    activeLayer: MapStyleId;
    onLayerChange: (layer: MapStyleId) => void;
    showGraticules: boolean;
    onToggleGraticules: () => void;
    showLabels: boolean;
    onToggleLabels: () => void;
    showBorders: boolean;
    onToggleBorders: () => void;
    translations: Translation;
    language: string;
    selectedAdminCountry: string | null;
    onSelectAdminCountry: (country: string | null) => void;
}

const STYLE_IDS = Object.keys(MAP_STYLES) as MapStyleId[];

const TRIGGER_HEIGHT = 52;
const DROPDOWN_OPEN_HEIGHT = 300;

const SWIPE_PX = 8;

/** a switch: tap it, or swipe it the way it should go */
const Toggle = ({ label, isOn, onToggle }: { label: string; isOn: boolean; onToggle: () => void }) => {
    const downX = useRef(0);
    // one handler decides both, from how far the pointer travelled: a swipe towards where the switch already is does nothing
    const onClick = (event: React.MouseEvent) => {
        const travelled = event.clientX - downX.current;
        if (Math.abs(travelled) < SWIPE_PX || travelled > 0 !== isOn) onToggle();
    };
    return (
        <motion.button
            variants={stagger.child}
            type="button"
            role="switch"
            aria-checked={isOn}
            className="toggle-row"
            onPointerDown={event => { downX.current = event.clientX; }}
            onClick={onClick}
        >
            <span className="toggle-label">{label}</span>
            <span className="toggle-switch"><span className="toggle-handle" /></span>
        </motion.button>
    );
};

const FLICK_PX_PER_S = 300;

/** Political | Satellite. Tap a side, or drag or flick the white thumb. A drag also ends in a click on
 *  whichever side it was released over, which asks for the same style the drag does. */
const StyleSwitch = ({ active, labels, onChange }: { active: MapStyleId; labels: Record<MapStyleId, string>; onChange: (id: MapStyleId) => void }) => {
    const track = useRef<HTMLDivElement>(null);
    const index = STYLE_IDS.indexOf(active);
    // thumb position in segments (0 = first); the thumb is one segment wide, so 100% of itself is one step
    const position = useMotionValue(index);
    const x = useTransform(position, value => `${value * 100}%`);
    const drag = useRef<{ from: number } | null>(null);

    useEffect(() => {
        const controls = animate(position, index, springs.soft);
        return () => controls.stop();
    }, [index, position]);

    const step = () => (track.current?.clientWidth ?? 1) / STYLE_IDS.length;
    const onPanStart = (event: PointerEvent) => {
        const left = track.current?.getBoundingClientRect().left ?? 0;
        // only a drag that starts on the thumb moves it
        if (Math.floor((event.clientX - left) / step()) === index) drag.current = { from: index };
    };
    const onPan = (_: PointerEvent, info: PanInfo) => {
        if (drag.current) position.set(Math.min(STYLE_IDS.length - 1, Math.max(0, drag.current.from + info.offset.x / step())));
    };
    const onPanEnd = (_: PointerEvent, info: PanInfo) => {
        if (!drag.current) return;
        drag.current = null;
        const flick = Math.abs(info.velocity.x) > FLICK_PX_PER_S ? Math.sign(info.velocity.x) * 0.5 : 0;
        const next = Math.min(STYLE_IDS.length - 1, Math.max(0, Math.round(position.get() + flick)));
        if (next === index) animate(position, index, springs.soft);
        else onChange(STYLE_IDS[next]);
    };

    return (
        <motion.div variants={stagger.child} className="segmented-control" role="tablist" onPanStart={onPanStart} onPan={onPan} onPanEnd={onPanEnd}>
            <div ref={track} className="segment-track">
                <motion.div className="active-pill-bg" style={{ x, width: `${100 / STYLE_IDS.length}%` }} />
                {STYLE_IDS.map(id => (
                    <button key={id} type="button" role="tab" aria-selected={active === id} className="segment-item" onClick={() => onChange(id)}>
                        {labels[id]}
                    </button>
                ))}
            </div>
        </motion.div>
    );
};

const LayerMenu = ({
    activeLayer, onLayerChange,
    showGraticules, onToggleGraticules,
    showLabels, onToggleLabels,
    showBorders, onToggleBorders,
    translations, language, selectedAdminCountry, onSelectAdminCountry
}: LayerMenuProps) => {
    const [dropdownOpen, setDropdownOpen] = useState(false);
    const t = translations.overlays;
    const countries = useMemo(() => {
        const names = new Intl.DisplayNames(language, { type: 'region' });
        return COUNTRIES.map(({ code, iso2 }) => ({ code, name: names.of(iso2) ?? iso2 }));
    }, [language]);
    const choose = (code: string | null) => {
        onSelectAdminCountry(code);
        setDropdownOpen(false);
    };

    return (
        <motion.div className="layer-menu-container" variants={stagger.parent} initial="initial" animate="animate">
            <StyleSwitch active={activeLayer} labels={translations.layers} onChange={onLayerChange} />

            <div className="glass-divider" />

            <div className="zone-b-layers">
                <Toggle label={t.graticules} isOn={showGraticules} onToggle={onToggleGraticules} />
                {/* the switch reads "Hide Labels", so it is on while labels are hidden */}
                <Toggle label={t.labels} isOn={!showLabels} onToggle={onToggleLabels} />
                <Toggle label={t.borders} isOn={showBorders} onToggle={onToggleBorders} />
            </div>

            <div className="glass-divider" />

            <motion.div variants={stagger.child} className="dropdown-section">
                <span className="section-label">{t.administrativeRegions}</span>
                {/* the trigger holds its place; the surface around it grows upwards into the list */}
                <div className="custom-dropdown">
                    <motion.div
                        className={`dropdown-surface ${dropdownOpen ? 'is-open' : ''}`}
                        initial={false}
                        animate={{ height: dropdownOpen ? DROPDOWN_OPEN_HEIGHT : TRIGGER_HEIGHT, borderRadius: dropdownOpen ? 24 : 26 }}
                        transition={springs.liquid}
                    >
                        <AnimatePresence initial={false}>
                            {dropdownOpen && (
                                <motion.div
                                    className="dropdown-menu-list"
                                    role="listbox"
                                    variants={stagger.parent}
                                    initial="initial"
                                    animate="animate"
                                    exit={{ opacity: 0, transition: { duration: 0.1 } }}
                                >
                                    {[{ code: null, name: t.none }, ...countries].map(country => (
                                        <motion.button
                                            key={country.code ?? 'none'}
                                            variants={stagger.child}
                                            type="button"
                                            role="option"
                                            aria-selected={selectedAdminCountry === country.code}
                                            className="dropdown-item"
                                            onClick={() => choose(country.code)}
                                        >
                                            {country.name}
                                            {selectedAdminCountry === country.code && <Check size={16} />}
                                        </motion.button>
                                    ))}
                                </motion.div>
                            )}
                        </AnimatePresence>
                        <button type="button" className="dropdown-trigger" aria-expanded={dropdownOpen} onClick={() => setDropdownOpen(open => !open)}>
                            <span>{countries.find(c => c.code === selectedAdminCountry)?.name ?? t.none}</span>
                            <ChevronDown size={16} className="dropdown-chevron" />
                        </button>
                    </motion.div>
                </div>
            </motion.div>
        </motion.div>
    );
};

export default memo(LayerMenu);
