import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { Icon, MenuCloseIcon, GlobeMapIcon, EyeToggleIcon, MaximizeMinimizeIcon } from './icons';
import { motion, AnimatePresence, animate, useMotionValue, useTransform, type MotionValue } from 'framer-motion';
import './Overlay.css';
import TopBar from './TopBar';
import RightStack from './RightStack';
import LiquidSurface from './LiquidSurface';
import CoordinatesReadout from './CoordinatesReadout';
import { warmCountryOptions } from '../../utils/countryNames';
import { useWindowSize } from '../../hooks/useWindowSize';
import { useOnClickOutside } from '../../hooks/useOnClickOutside';
import { ATTRIBUTION, MAP_STYLES, TOPO_MAPS, type Credit, type MapStyleId } from '../Map/mapStyles';
import type { MapTool } from '../Map/mapController';
import { springs } from '../../utils/animations';
import type { SearchResult } from '../../utils/searchEngine';
import type { Translation, SupportedLanguage } from '../../utils/translations';

import LayerMenu from './LayerMenu';

export type Language = SupportedLanguage;

const PANEL_WIDTH = 360;
const PANEL_RADIUS = 44;
const DOCK_HEIGHT = 54;

/** the parts appear once the map has loaded, one after another. A part that holds glass neither fades nor moves as a
 *  whole: it drives --fade, and its glass fades in place while its contents grow in (.fades in Overlay.css) */
const SPRING_IN = { type: 'spring' as const, duration: 0.7, bounce: 0.28 };
const emergeGlass = (delay: number) => ({
    initial: { '--fade': 0 },
    animate: { '--fade': 1 },
    transition: { ...SPRING_IN, delay }
});
/** the panel around its content: the content's padding and the close button's row */
const PANEL_CHROME = 22 + 8 + 64;
const MOBILE_BREAKPOINT = 768;

interface OverlayProps {
    /** the map has loaded: the controls appear with it, not over an empty screen */
    ready: boolean;
    onToolChange: (tool: MapTool) => void;
    onLayerChange: (layer: MapStyleId) => void;
    measurement: string;
    onClearMeasurement: () => void;
    currentLang: Language;
    onLangChange: (lang: Language) => void;
    translations: Translation;
    currentLayer: MapStyleId;
    /** the official topographic maps in view, whose credits join the line */
    topoMaps: string[];
    showGraticules: boolean;
    onToggleGraticules: () => void;
    showLabels: boolean;
    onToggleLabels: () => void;
    showBorders: boolean;
    onToggleBorders: () => void;
    terrain3d: boolean;
    onToggleTerrain3d: () => void;
    selectedAdminCountry: string | null;
    onSelectAdminCountry: (country: string | null) => void;
    activeTool: MapTool;
    globe: boolean;
    onToggleGlobe: () => void;
    onLocationSelect: (result: SearchResult) => void;
    onZoomIn: () => void;
    onZoomOut: () => void;
    onLocateMe: () => Promise<void>;
}

/** restarts the stroke-trace animation of a button's icon */
const trace = (button: HTMLElement) => {
    button.classList.remove('tracing');
    void button.offsetWidth;
    button.classList.add('tracing');
};

const Overlay = ({
    onToolChange, onLayerChange, measurement, onClearMeasurement,
    currentLang, onLangChange, translations, currentLayer, topoMaps,
    showGraticules, onToggleGraticules, showLabels, onToggleLabels, showBorders, onToggleBorders, terrain3d, onToggleTerrain3d,
    selectedAdminCountry, onSelectAdminCountry, activeTool, globe, onToggleGlobe,
    onLocationSelect, onZoomIn, onZoomOut, onLocateMe, ready
}: OverlayProps) => {
    const [showLayers, setShowLayers] = useState(false);
    // one panel at a time: opening the menu closes search and language, and they close the menu
    const [topBarClose, setTopBarClose] = useState(0);
    const closeLayers = useCallback(() => setShowLayers(false), []);
    const [uiVisible, setUiVisible] = useState(true);
    const [isFullscreen, setIsFullscreen] = useState(false);
    // the closed dock's width, measured from its buttons: "auto" would be measured while the panel is still inside
    const [dockWidth, setDockWidth] = useState<number | null>(null);
    const measureDock = useCallback((row: HTMLDivElement | null) => { if (row) setDockWidth(row.offsetWidth); }, []);
    // the open panel is as tall as what it holds, so an opened list grows the whole surface
    const [panelHeight, setPanelHeight] = useState(500);
    const measurePanel = useCallback((body: HTMLDivElement | null) => {
        if (!body) return;
        const observer = new ResizeObserver(() => setPanelHeight(body.offsetHeight + PANEL_CHROME));
        observer.observe(body);
        return () => observer.disconnect();
    }, []);

    const { width: windowWidth, height: windowHeight } = useWindowSize();
    const dockRef = useRef<HTMLDivElement>(null);
    const isMobile = windowWidth < MOBILE_BREAKPOINT;

    // The dock and the panel are one shape driven by one spring (0 = dock, 1 = panel). Width and height follow
    // the spring together, so it grows evenly from the bottom edge (a lead for either made it pass through a tall
    // narrow pill); its corners stay as round as the shape allows and settle into the panel's at the end.
    const progress = useMotionValue(0);
    const closedWidth = useMotionValue(dockWidth ?? 0);
    const openWidth = useMotionValue(0), openHeight = useMotionValue(0);
    useEffect(() => { if (dockWidth !== null) closedWidth.set(dockWidth); }, [dockWidth, closedWidth]);
    useEffect(() => warmCountryOptions(currentLang), [currentLang]);
    useEffect(() => {
        openWidth.set(Math.min(PANEL_WIDTH, windowWidth - 32));
        // the space above the dock, less a margin at the top. The dock's distance from the bottom is measured: it
        // includes a phone's safe area (home indicator), which CSS adds and a constant here would not
        const wrapper = dockRef.current;
        const phone = windowWidth < MOBILE_BREAKPOINT;
        const below = wrapper ? windowHeight - wrapper.getBoundingClientRect().bottom : phone ? 32 : 24;
        openHeight.set(Math.min(panelHeight, windowHeight - below - (phone ? 16 : 24)));
    }, [windowWidth, windowHeight, panelHeight, showLayers, openWidth, openHeight]);
    useEffect(() => {
        const run = animate(progress, showLayers ? 1 : 0, { type: 'spring', duration: 0.5, bounce: 0.15 });
        return () => run.stop();
    }, [showLayers, progress]);
    const dockW = useTransform([progress, closedWidth, openWidth], ([p, from, to]: number[]) => from + (to - from) * p);
    const dockH = useTransform([progress, openHeight], ([p, to]: number[]) => DOCK_HEIGHT + (to - DOCK_HEIGHT) * p);
    const dockSize = useMemo((): [MotionValue<number>, MotionValue<number>] => [dockW, dockH], [dockW, dockH]);
    // from the dock's pill ends to the panel's corners in step with the spring, never rounder than the shape allows:
    // one smooth path, where settling from a big round blob made the corners jump at the end
    const dockR = useTransform([dockW, dockH, progress], ([w, h, p]: number[]) =>
        Math.min(Math.min(w, h) / 2, DOCK_HEIGHT / 2 + (PANEL_RADIUS - DOCK_HEIGHT / 2) * p));

    // stays correct when the user leaves fullscreen with Escape
    useEffect(() => {
        const sync = () => setIsFullscreen(Boolean(document.fullscreenElement));
        document.addEventListener('fullscreenchange', sync);
        return () => document.removeEventListener('fullscreenchange', sync);
    }, []);

    const toggleFullscreen = () => {
        const request = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
        request.catch(error => console.error('[fullscreen]', error));
    };

    useOnClickOutside(dockRef, closeLayers);

    // the ruler button also clears a finished measurement, whose distance is written on the map
    const ruling = activeTool === 'measure-distance' || Boolean(measurement);
    // the globe floats in dark space, so text printed on the map is light there too
    const onDark = MAP_STYLES[currentLayer].isDark || globe;

    const toggleLayers = () => {
        if (!showLayers) {
            onToolChange(null);
            setTopBarClose(n => n + 1);
        }
        setShowLayers(!showLayers);
    };

    return (
        <div className="overlay-container">
            {/* TOP CENTER: search and language, one piece of glass (TopBar) */}
            <AnimatePresence>
                {ready && uiVisible && (
                    <motion.div
                        className="top-center-group fades"
                        {...emergeGlass(0.05)}
                        exit={{ '--fade': 0, transition: springs.snappy }}
                    >
                        <TopBar
                            translations={translations}
                            language={currentLang}
                            onLangChange={onLangChange}
                            onSelect={onLocationSelect}
                            phoneWidth={isMobile ? windowWidth - 88 : null}
                            closeSignal={topBarClose}
                            onOpen={closeLayers}
                        />
                    </motion.div>
                )}
            </AnimatePresence>

            {/* BOTTOM LEFT: coordinates and scale */}
            <AnimatePresence>
                {ready && uiVisible && !isMobile && (
                    <motion.div
                        className="bottom-left-stack"
                        initial={{ opacity: 0, scale: 0.72 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ ...SPRING_IN, delay: 0.3 }}
                        style={{ transformOrigin: '0 100%' }}
                        exit={{ x: -80, opacity: 0, transition: springs.snappy }}
                    >
                        <CoordinatesReadout onDark={onDark} />
                    </motion.div>
                )}
            </AnimatePresence>

            {/* BOTTOM RIGHT: zoom; locate and globe; fullscreen and "hide UI", as one liquid stack
                that runs into the last button when the UI hides */}
            {ready && <RightStack
                translations={translations}
                visible={uiVisible}
                phone={isMobile}
                covered={isMobile && showLayers}
                onZoomIn={onZoomIn}
                onZoomOut={onZoomOut}
                onLocateMe={onLocateMe}
                globeButton={
                    <button
                        className="zoom-btn"
                        onClick={onToggleGlobe}
                        title={globe ? translations.view.flat : translations.view.globe}
                        aria-label={globe ? translations.view.flat : translations.view.globe}
                    >
                        <GlobeMapIcon flat={globe} size={22} />
                    </button>
                }
                fullscreenButton={
                    <AnimatePresence initial={false}>
                        {uiVisible && !isMobile && (
                            <motion.button
                                key="fullscreen"
                                className="zoom-btn"
                                initial={{ opacity: 0, scale: 0.6 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, scale: 0.6, transition: { duration: 0.12 } }}
                                onClick={event => { trace(event.currentTarget); toggleFullscreen(); }}
                                title={isFullscreen ? translations.view.exitFullscreen : translations.view.fullscreen}
                                aria-label={isFullscreen ? translations.view.exitFullscreen : translations.view.fullscreen}
                            >
                                <MaximizeMinimizeIcon maximized={isFullscreen} size={22} />
                            </motion.button>
                        )}
                    </AnimatePresence>
                }
                hideButton={
                    <button
                        className="zoom-btn"
                        onClick={event => { trace(event.currentTarget); setUiVisible(!uiVisible); }}
                        title={uiVisible ? translations.view.hideUI : translations.view.showUI}
                        aria-label={uiVisible ? translations.view.hideUI : translations.view.showUI}
                    >
                        <EyeToggleIcon hidden={uiVisible} size={22} />
                    </button>
                }
            />}

            {/* BOTTOM CENTER: the dock grows into the layer panel */}
            <AnimatePresence>
                {ready && uiVisible && (
                    <motion.div
                        className="dock-wrapper fades"
                        ref={dockRef}
                        {...emergeGlass(0.12)}
                        exit={{ '--fade': 0, transition: springs.liquid }}
                    >
                        {/* the glass is drawn around the dock rather than on it, so a pressed button can swell past its edge */}
                        <LiquidSurface target={dockRef} radius={dockR} size={dockSize} pressable=".dock-btn, .dock-center-btn" />
                        <motion.div className="morphing-dock" style={{ width: dockW, height: dockH, borderRadius: dockR }}>
                            {/* the two contents cross: the leaving one is taken out of the layout at once */}
                            <AnimatePresence mode="popLayout" initial={false}>
                                {showLayers ? (
                                    <motion.div
                                        key="panel"
                                        className="morphed-panel-content"
                                        initial={{ opacity: 0, scale: 0.94, filter: 'blur(8px)' }}
                                        animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                                        exit={{ opacity: 0, scale: 0.96, filter: 'blur(6px)', transition: { duration: 0.12 } }}
                                        transition={{ duration: 0.3, delay: 0.14, ease: [0.23, 1, 0.32, 1] }}
                                    >
                                        <div ref={measurePanel}>
                                        <div className="panel-header">{translations.ui.mapLayers}</div>
                                            <LayerMenu
                                                activeLayer={currentLayer}
                                                onLayerChange={onLayerChange}
                                                showGraticules={showGraticules}
                                                onToggleGraticules={onToggleGraticules}
                                                showLabels={showLabels}
                                                onToggleLabels={onToggleLabels}
                                                showBorders={showBorders}
                                                onToggleBorders={onToggleBorders}
                                                terrain3d={terrain3d}
                                                onToggleTerrain3d={onToggleTerrain3d}
                                                translations={translations}
                                                language={currentLang}
                                                selectedAdminCountry={selectedAdminCountry}
                                                onSelectAdminCountry={onSelectAdminCountry}
                                            />
                                        </div>
                                    </motion.div>
                                ) : (
                                    <motion.div
                                        key="dock"
                                        ref={measureDock}
                                        className="dock-buttons"
                                        initial={{ opacity: 0, scale: 0.9, filter: 'blur(6px)' }}
                                        animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                                        exit={{ opacity: 0, filter: 'blur(6px)', transition: { duration: 0.1 } }}
                                        transition={{ duration: 0.22, delay: 0.16, ease: [0.23, 1, 0.32, 1] }}
                                    >
                                        <button
                                            className={`dock-btn ${activeTool === 'marker' ? 'active' : ''}`}
                                            onClick={() => onToolChange(activeTool === 'marker' ? null : 'marker')}
                                            title={translations.tools.marker}
                                            aria-label={translations.tools.marker}
                                            aria-pressed={activeTool === 'marker'}
                                        >
                                            <Icon name="map-pin" />
                                        </button>
                                        <div className="dock-divider" />
                                        <div className="dock-btn-placeholder" />
                                        <div className="dock-divider" />
                                        <button
                                            className={`dock-btn ${ruling ? 'active' : ''}`}
                                            onClick={() => (ruling ? onClearMeasurement() : onToolChange('measure-distance'))}
                                            title={ruling && measurement ? translations.ui.clearMeasurement : translations.tools.measure}
                                            aria-label={ruling && measurement ? translations.ui.clearMeasurement : translations.tools.measure}
                                            aria-pressed={ruling}
                                        >
                                            <Icon name="ruler" />
                                        </button>
                                    </motion.div>
                                )}
                            </AnimatePresence>

                            {/* one button for both states, so it is always under the same finger */}
                            <button
                                className={`dock-center-btn ${showLayers ? 'is-close' : ''}`}
                                onClick={toggleLayers}
                                title={translations.tools.layers}
                                aria-label={translations.tools.layers}
                                aria-expanded={showLayers}
                            >
                                <MenuCloseIcon open={showLayers} size={22} />
                            </button>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            <div className={`map-attribution ${onDark ? 'on-dark' : ''}`}>
                {[...ATTRIBUTION[currentLayer], ...(currentLayer === 'topographic' ? topoMaps.flatMap((code): Credit[] => [{ text: ' · ' }, ...TOPO_MAPS[code].credit]) : [])]
                    .map(({ text, href }, i) => (href ? <a key={i} href={href} target="_blank" rel="noopener noreferrer">{text}</a> : <span key={i}>{text}</span>))}
            </div>
        </div>
    );
};

export default Overlay;
