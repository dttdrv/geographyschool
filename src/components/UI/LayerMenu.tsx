import { memo, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { m, AnimatePresence, animate, useMotionValue, useTransform } from 'framer-motion';
import { Icon } from './icons';
import './LayerMenu.css';
import { springs, stagger } from '../../utils/animations';
import { MAP_STYLES, type MapStyleId } from '../Map/mapStyles';
import { countryOptions } from '../../utils/countryNames';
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
    terrain3d: boolean;
    onToggleTerrain3d: () => void;
    translations: Translation;
    language: string;
    selectedAdminCountry: string | null;
    onSelectAdminCountry: (country: string | null) => void;
}

const STYLE_IDS = Object.keys(MAP_STYLES) as MapStyleId[];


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
        <m.button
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
        </m.button>
    );
};

const FLICK_PX_PER_S = 300;
/** how far a press on the thumb moves before it is a drag */
const DRAG_START = 3;
/** the stretch of a drag its release speed is measured over */
const VELOCITY_WINDOW_MS = 100;

/** Political | Satellite. Tap a side, or drag or flick the white thumb. A drag also ends in a click on
 *  whichever side it was released over, which asks for the same style the drag does. */
const StyleSwitch = ({ active, labels, onChange }: { active: MapStyleId; labels: Record<MapStyleId, string>; onChange: (id: MapStyleId) => void }) => {
    const track = useRef<HTMLDivElement>(null);
    const index = STYLE_IDS.indexOf(active);
    // thumb position in segments (0 = first); the thumb is one segment wide, so 100% of itself is one step
    const position = useMotionValue(index);
    const x = useTransform(position, value => `${value * 100}%`);
    // a press on the thumb; it becomes a drag once it has moved DRAG_START px, so a tap stays a tap
    const drag = useRef<{ pointer: number; from: number; startX: number; dragging: boolean; samples: { x: number; t: number }[] } | null>(null);

    useEffect(() => {
        const controls = animate(position, index, springs.soft);
        return () => controls.stop();
    }, [index, position]);

    const step = () => (track.current?.clientWidth ?? 1) / STYLE_IDS.length;
    const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
        const left = track.current?.getBoundingClientRect().left ?? 0;
        // only a drag that starts on the thumb moves it
        if (drag.current || Math.floor((event.clientX - left) / step()) !== index) return;
        drag.current = { pointer: event.pointerId, from: index, startX: event.clientX, dragging: false, samples: [{ x: event.clientX, t: event.timeStamp }] };
    };
    const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
        const press = drag.current;
        if (!press || press.pointer !== event.pointerId) return;
        const offset = event.clientX - press.startX;
        if (!press.dragging) {
            if (Math.abs(offset) < DRAG_START) return;
            press.dragging = true;
            event.currentTarget.setPointerCapture(event.pointerId);
        }
        press.samples.push({ x: event.clientX, t: event.timeStamp });
        while (press.samples.length > 2 && event.timeStamp - press.samples[0].t > VELOCITY_WINDOW_MS) press.samples.shift();
        position.set(Math.min(STYLE_IDS.length - 1, Math.max(0, press.from + offset / step())));
    };
    const onPointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
        const press = drag.current;
        if (!press || press.pointer !== event.pointerId) return;
        drag.current = null;
        if (!press.dragging) return;
        // px/s over the last moments of the drag, as a flick is judged
        const [first, last] = [press.samples[0], press.samples[press.samples.length - 1]];
        const velocity = last.t > first.t ? (last.x - first.x) / (last.t - first.t) * 1000 : 0;
        const flick = Math.abs(velocity) > FLICK_PX_PER_S ? Math.sign(velocity) * 0.5 : 0;
        const next = Math.min(STYLE_IDS.length - 1, Math.max(0, Math.round(position.get() + flick)));
        if (next === index) animate(position, index, springs.soft);
        else onChange(STYLE_IDS[next]);
    };

    return (
        <m.div
            variants={stagger.child}
            className="segmented-control"
            role="tablist"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
        >
            <div ref={track} className="segment-track">
                <m.div className="active-pill-bg" style={{ x, width: `${100 / STYLE_IDS.length}%` }} />
                {STYLE_IDS.map(id => (
                    <button key={id} type="button" role="tab" aria-selected={active === id} className="segment-item" onClick={() => onChange(id)}>
                        {labels[id]}
                    </button>
                ))}
            </div>
        </m.div>
    );
};

const ROW_HEIGHT = 52;
const ITEM_HEIGHT = 44;
const POPOUT_MAX_HEIGHT = 380;

interface RegionPopoutProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    label: string;
    options: { code: string | null; name: string }[];
    selected: string | null;
    onChoose: (code: string | null) => void;
}

interface Box { left: number; bottom: number; width: number; height: number }

/**
 * The country list grows up out of its row, over the panel, as the row's own glass stretching
 * upwards; closing, it sinks back into the row. It lives in the dock's wrapper: outside the panel's
 * clipping, but "inside the dock" for the click that closes the panel.
 */
const RegionPopout = ({ open, onOpenChange, label, options, selected, onChoose }: RegionPopoutProps) => {
    const trigger = useRef<HTMLButtonElement>(null);
    const menu = useRef<HTMLDivElement>(null);
    const [place, setPlace] = useState<{ host: HTMLElement; from: Box; to: Box } | null>(null);

    const show = () => {
        const button = trigger.current;
        const host = button?.closest<HTMLElement>('.dock-wrapper');
        if (!button || !host) return;
        const outer = host.getBoundingClientRect(), row = button.getBoundingClientRect();
        const box = { left: row.left - outer.left, bottom: outer.bottom - row.bottom, width: row.width };
        // up to the panel's header at most
        const height = Math.min(options.length * ITEM_HEIGHT + 12, POPOUT_MAX_HEIGHT, row.bottom - outer.top - 64);
        setPlace({ host, from: { ...box, height: ROW_HEIGHT }, to: { ...box, height } });
        onOpenChange(true);
    };

    // anything touched outside the row and the menu closes it; so does Escape
    useEffect(() => {
        if (!open) return;
        const onDown = (event: PointerEvent) => {
            const target = event.target as Node;
            if (!trigger.current?.contains(target) && !menu.current?.contains(target)) onOpenChange(false);
        };
        const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onOpenChange(false); };
        document.addEventListener('pointerdown', onDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('pointerdown', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [open, onOpenChange]);

    return (
        <>
            <button
                ref={trigger}
                type="button"
                className={`dropdown-trigger ${open ? 'is-open' : ''}`}
                aria-haspopup="listbox"
                aria-expanded={open}
                onClick={() => (open ? onOpenChange(false) : show())}
            >
                <span>{label}</span>
                <Icon name="chevron-down" size={16} className="dropdown-chevron" />
            </button>
            {place && createPortal(
                <AnimatePresence>
                    {open && (
                        <m.div
                            ref={menu}
                            className="region-popout"
                            initial={{ ...place.from }}
                            animate={{ ...place.to, transition: springs.liquid }}
                            exit={{ ...place.from, transition: { ...springs.snappy, bounce: 0 } }}
                        >
                            <m.div
                                className="region-popout-list"
                                role="listbox"
                                style={{ width: place.to.width, height: place.to.height }}
                                initial={{ opacity: 0, filter: 'blur(6px)' }}
                                animate={{ opacity: 1, filter: 'blur(0px)', transition: { duration: 0.25, delay: 0.18 } }}
                                exit={{ opacity: 0, filter: 'blur(6px)', transition: { duration: 0.1 } }}
                            >
                                {options.map(country => (
                                    <button
                                        key={country.code ?? 'none'}
                                        type="button"
                                        role="option"
                                        aria-selected={selected === country.code}
                                        className="dropdown-item"
                                        onClick={() => onChoose(country.code)}
                                    >
                                        {country.name}
                                        {selected === country.code && <Icon name="check" size={16} />}
                                    </button>
                                ))}
                            </m.div>
                        </m.div>
                    )}
                </AnimatePresence>,
                place.host
            )}
        </>
    );
};

const LayerMenu = ({
    activeLayer, onLayerChange,
    showGraticules, onToggleGraticules,
    showLabels, onToggleLabels,
    showBorders, onToggleBorders,
    terrain3d, onToggleTerrain3d,
    translations, language, selectedAdminCountry, onSelectAdminCountry
}: LayerMenuProps) => {
    const [dropdownOpen, setDropdownOpen] = useState(false);
    const t = translations.overlays;
    const countries = countryOptions(language);
    const choose = (code: string | null) => {
        onSelectAdminCountry(code);
        setDropdownOpen(false);
    };
    const selectedName = countries.find(c => c.code === selectedAdminCountry)?.name;
    const options = selectedName ? [{ code: null, name: t.none }, ...countries] : countries;

    return (
        <m.div className="layer-menu-container" variants={stagger.parent} initial="initial" animate="animate">
            <StyleSwitch active={activeLayer} labels={translations.layers} onChange={onLayerChange} />

            <div className="glass-divider" />

            <div className="zone-b-layers">
                <Toggle label={t.graticules} isOn={showGraticules} onToggle={onToggleGraticules} />
                {/* the switch reads "Hide Labels", so it is on while labels are hidden */}
                <Toggle label={t.labels} isOn={!showLabels} onToggle={onToggleLabels} />
                <Toggle label={t.borders} isOn={showBorders} onToggle={onToggleBorders} />
                {/* relief and buildings in 3D; the map can be tilted and turned only while it is on */}
                <Toggle label={t.terrain3d} isOn={terrain3d} onToggle={onToggleTerrain3d} />
            </div>

            <div className="glass-divider" />

            <m.div variants={stagger.child} className="dropdown-section">
                <span className="section-label">{t.administrativeRegions}</span>
                <RegionPopout
                    open={dropdownOpen}
                    onOpenChange={setDropdownOpen}
                    label={selectedName ?? t.none}
                    options={options}
                    selected={selectedAdminCountry}
                    onChoose={choose}
                />
            </m.div>
        </m.div>
    );
};

export default memo(LayerMenu);
