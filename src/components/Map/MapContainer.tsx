import { useEffect, useRef, useState, useImperativeHandle, forwardRef } from 'react';
import './MapContainer.css';
import './Popup.css';
import { createMapController, type MapController, type MapTool } from './mapController';
import type { MapLanguage, MapStyleId } from './mapStyles';
import { translations } from '../../utils/translations';

export interface MapContainerProps {
    onMeasure: (measurement: string) => void;
    onToolDone: () => void;
    onMeasureClear: () => void;
    /** the official topographic maps in view changed, for their credits */
    onTopoMaps: (codes: string[]) => void;
    /** the map has drawn its first view */
    onReady: () => void;
    activeLayer: MapStyleId;
    showGraticules: boolean;
    showLabels: boolean;
    showBorders: boolean;
    selectedAdminCountry: string | null;
    currentLang: MapLanguage;
    globe: boolean;
    terrain3d?: boolean;
}

export interface MapRef {
    flyToLocation: MapController['flyTo'];
    setTool: (tool: MapTool) => void;
    clearMeasurement: () => void;
    zoomIn: () => void;
    zoomOut: () => void;
    locateMe: () => Promise<void>;
}

const MapContainer = forwardRef<MapRef, MapContainerProps>((props, ref) => {
    const { activeLayer, showGraticules, showLabels, showBorders, selectedAdminCountry, currentLang, globe, terrain3d = false } = props;
    const container = useRef<HTMLDivElement>(null);
    const controller = useRef<MapController | null>(null);
    const [loaded, setLoaded] = useState(false);

    // the map is created once; its callbacks read the newest props through this
    const latest = useRef(props);
    useEffect(() => {
        latest.current = props;
    });

    useEffect(() => {
        const created = createMapController(container.current!, {
            initialLang: latest.current.currentLang,
            onLoad: () => { setLoaded(true); latest.current.onReady(); },
            onMeasure: text => latest.current.onMeasure(text),
            onToolDone: () => latest.current.onToolDone(),
            onMeasureClear: () => latest.current.onMeasureClear(),
            onTopoMaps: codes => latest.current.onTopoMaps(codes),
            text: () => translations[latest.current.currentLang]
        });
        controller.current = created;
        return () => {
            controller.current = null;
            created.destroy();
            setLoaded(false);
        };
    }, []);

    useImperativeHandle(ref, () => ({
        flyToLocation: (...args) => controller.current?.flyTo(...args),
        setTool: tool => controller.current?.setTool(tool),
        clearMeasurement: () => controller.current?.clearMeasurement(),
        zoomIn: () => controller.current?.zoomIn(),
        zoomOut: () => controller.current?.zoomOut(),
        locateMe: () => controller.current?.locateMe() ?? Promise.resolve()
    }), []);

    useEffect(() => { if (loaded) controller.current?.setBasemap(activeLayer); }, [loaded, activeLayer]);
    useEffect(() => { if (loaded) controller.current?.setLabels(showLabels); }, [loaded, showLabels]);
    useEffect(() => { if (loaded) controller.current?.setBorders(showBorders); }, [loaded, showBorders]);
    useEffect(() => { if (loaded) controller.current?.setGraticule(showGraticules); }, [loaded, showGraticules]);
    useEffect(() => { if (loaded) controller.current?.setAdminCountry(selectedAdminCountry); }, [loaded, selectedAdminCountry]);
    useEffect(() => { if (loaded) controller.current?.setLanguage(currentLang); }, [loaded, currentLang]);
    useEffect(() => { if (loaded) controller.current?.setGlobe(globe); }, [loaded, globe]);
    useEffect(() => { if (loaded) controller.current?.setTerrain3D(terrain3d); }, [loaded, terrain3d]);

    return <div ref={container} className={`map-container ${loaded ? 'is-loaded' : ''}`} />;
});

export default MapContainer;
