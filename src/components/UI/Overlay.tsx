import { useState, useRef, useEffect, useCallback } from 'react';
import { Menu, MapPin, Ruler, X, Earth, Map as MapIcon, Eye, EyeOff, Maximize, Minimize } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import './Overlay.css';
import TopBar from './TopBar';
import ZoomControl from './ZoomControl';
import Capsule from './Capsule';
import LiquidSurface from './LiquidSurface';
import CoordinatesReadout from './CoordinatesReadout';
import { useWindowSize } from '../../hooks/useWindowSize';
import { useOnClickOutside } from '../../hooks/useOnClickOutside';
import { ATTRIBUTION, MAP_STYLES, type MapStyleId } from '../Map/mapStyles';
import type { MapTool } from '../Map/mapController';
import { iconSwap, springs, stagger } from '../../utils/animations';
import type { SearchResult } from '../../utils/searchEngine';
import type { Translation, SupportedLanguage } from '../../utils/translations';

import LayerMenu from './LayerMenu';

export type Language = SupportedLanguage;

const PANEL_WIDTH = 360;
/** the panel around its content: the content's padding and the close button's row */
const PANEL_CHROME = 22 + 8 + 64;
const MOBILE_BREAKPOINT = 768;

interface OverlayProps {
    onToolChange: (tool: MapTool) => void;
    onLayerChange: (layer: MapStyleId) => void;
    measurement: string;
    onClearMeasurement: () => void;
    currentLang: Language;
    onLangChange: (lang: Language) => void;
    translations: Translation;
    currentLayer: MapStyleId;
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
    currentLang, onLangChange, translations, currentLayer,
    showGraticules, onToggleGraticules, showLabels, onToggleLabels, showBorders, onToggleBorders, terrain3d, onToggleTerrain3d,
    selectedAdminCountry, onSelectAdminCountry, activeTool, globe, onToggleGlobe,
    onLocationSelect, onZoomIn, onZoomOut, onLocateMe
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
    const isMobile = windowWidth < MOBILE_BREAKPOINT;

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

    const dockRef = useRef<HTMLDivElement>(null);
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
                {uiVisible && (
                    <motion.div
                        className="top-center-group"
                        initial={{ y: -80, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: -80, opacity: 0 }}
                        transition={springs.snappy}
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
                {uiVisible && !isMobile && (
                    <motion.div
                        className="bottom-left-stack"
                        initial={{ x: -80, opacity: 0 }}
                        animate={{ x: 0, opacity: 1 }}
                        exit={{ x: -80, opacity: 0 }}
                        transition={springs.snappy}
                    >
                        <CoordinatesReadout onDark={onDark} />
                    </motion.div>
                )}
            </AnimatePresence>

            {/* BOTTOM RIGHT, in capsules of two: zoom; locate and globe; fullscreen and "hide UI".
                The last stays when everything else leaves, shrunk to the one button. */}
            <div className="bottom-right-stack">
                <AnimatePresence>
                    {uiVisible && (
                        <motion.div
                            className="map-buttons"
                            variants={stagger.parent}
                            initial="initial"
                            animate="animate"
                            exit={{ x: 80, opacity: 0 }}
                            transition={springs.snappy}
                        >
                            <ZoomControl onZoomIn={onZoomIn} onZoomOut={onZoomOut} onLocateMe={onLocateMe} translations={translations}>
                            <button
                                className="zoom-btn"
                                onClick={onToggleGlobe}
                                title={globe ? translations.view.flat : translations.view.globe}
                                aria-label={globe ? translations.view.flat : translations.view.globe}
                            >
                                <AnimatePresence mode="wait" initial={false}>
                                    <motion.span key={globe ? 'flat' : 'globe'} className="icon-swap" {...iconSwap}>
                                        {globe ? <MapIcon size={22} /> : <Earth size={22} />}
                                    </motion.span>
                                </AnimatePresence>
                            </button>
                            </ZoomControl>
                        </motion.div>
                    )}
                </AnimatePresence>

                <Capsule
                    initial={false}
                    animate={{ height: uiVisible && !isMobile ? 92 : 48 }}
                    transition={springs.liquid}
                >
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
                                {isFullscreen ? <Minimize size={22} /> : <Maximize size={22} />}
                            </motion.button>
                        )}
                    </AnimatePresence>
                    <button
                        className="zoom-btn"
                        onClick={event => { trace(event.currentTarget); setUiVisible(!uiVisible); }}
                        title={uiVisible ? translations.view.hideUI : translations.view.showUI}
                        aria-label={uiVisible ? translations.view.hideUI : translations.view.showUI}
                    >
                        {uiVisible ? <EyeOff size={22} /> : <Eye size={22} />}
                    </button>
                </Capsule>
            </div>

            {/* BOTTOM CENTER: the dock grows into the layer panel */}
            <AnimatePresence>
                {uiVisible && (
                    <motion.div
                        className="dock-wrapper"
                        ref={dockRef}
                        initial={{ y: 80, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: 80, opacity: 0 }}
                        transition={springs.liquid}
                    >
                        {/* the glass is drawn around the dock rather than on it, so a pressed button can swell past its edge */}
                        <LiquidSurface target={dockRef} maxRadius={32} pressable=".dock-btn, .dock-center-btn" />
                        <motion.div
                            className="morphing-dock"
                            initial={false}
                            animate={{
                                width: showLayers ? Math.min(PANEL_WIDTH, windowWidth - 32) : dockWidth ?? 'auto',
                                height: showLayers ? Math.min(panelHeight, windowHeight - 48) : 54,
                                borderRadius: showLayers ? 32 : 27
                            }}
                            // opening rises first and then widens; closing narrows first and then sinks
                            transition={{
                                ...springs.liquid,
                                height: { ...springs.liquid, delay: showLayers ? 0 : 0.12 },
                                width: { ...springs.liquid, delay: showLayers ? 0.12 : 0 }
                            }}
                        >
                            {/* the two contents cross: the leaving one is taken out of the layout at once */}
                            <AnimatePresence mode="popLayout" initial={false}>
                                {showLayers ? (
                                    <motion.div
                                        key="panel"
                                        className="morphed-panel-content"
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        exit={{ opacity: 0, transition: { duration: 0.1 } }}
                                        transition={{ duration: 0.25, delay: 0.1 }}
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
                                        initial={{ opacity: 0, scale: 0.9 }}
                                        animate={{ opacity: 1, scale: 1 }}
                                        exit={{ opacity: 0, transition: { duration: 0.08 } }}
                                        transition={{ duration: 0.2, delay: 0.12 }}
                                    >
                                        <button
                                            className={`dock-btn ${activeTool === 'marker' ? 'active' : ''}`}
                                            onClick={() => onToolChange(activeTool === 'marker' ? null : 'marker')}
                                            title={translations.tools.marker}
                                            aria-label={translations.tools.marker}
                                            aria-pressed={activeTool === 'marker'}
                                        >
                                            <MapPin size={22} />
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
                                            <Ruler size={22} />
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
                                <AnimatePresence mode="wait" initial={false}>
                                    <motion.span key={showLayers ? 'close' : 'menu'} className="icon-swap" {...iconSwap}>
                                        {showLayers ? <X size={22} /> : <Menu size={22} />}
                                    </motion.span>
                                </AnimatePresence>
                            </button>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            <div className={`map-attribution ${onDark ? 'on-dark' : ''}`}>
                {ATTRIBUTION[currentLayer].map(({ text, href }) => (href ? <a key={text} href={href} target="_blank" rel="noopener noreferrer">{text}</a> : text))}
            </div>
        </div>
    );
};

export default Overlay;
