import { useEffect, useRef, useState, useCallback } from 'react';
import { LazyMotion, MotionConfig, domAnimation } from 'framer-motion';
import type { MapRef } from './components/Map/MapContainer';
import type { MapTool } from './components/Map/mapController';
import type { MapStyleId } from './components/Map/mapStyles';
import Overlay, { type Language } from './components/UI/Overlay';
import { translations, type SupportedLanguage } from './utils/translations';
import type { SearchResult } from './utils/searchEngine';
import { usePreventUIZoom } from './hooks/usePreventUIZoom';

// the map engine is most of the download, so it is a chunk of its own, fetched from the start. It is mounted from
// state, not through lazy() and Suspense: React holds a Suspense boundary's reveal until 300 ms after its fallback
// showed, which kept the map from starting for that long whenever the chunk came sooner
const mapModule = import('./components/Map/MapContainer');
type MapView = typeof import('./components/Map/MapContainer').default;

const LANGUAGE_KEY = 'language';

/** the language chosen last time, else the browser's if we have it, else English */
function initialLanguage(): SupportedLanguage {
  const known = (code: string | null | undefined): code is SupportedLanguage => Boolean(code && code in translations);
  const saved = localStorage.getItem(LANGUAGE_KEY);
  if (known(saved)) return saved;
  return navigator.languages.map(tag => tag.slice(0, 2)).find(known) ?? 'en';
}

function App() {
  usePreventUIZoom();

  const mapRef = useRef<MapRef>(null);
  const [measurement, setMeasurement] = useState('');
  const [currentLang, setCurrentLang] = useState<Language>(initialLanguage);
  const [globe, setGlobe] = useState(false);

  useEffect(() => {
    localStorage.setItem(LANGUAGE_KEY, currentLang);
    document.documentElement.lang = currentLang;
  }, [currentLang]);
  const [currentLayer, setCurrentLayer] = useState<MapStyleId>('political');
  const [showGraticules, setShowGraticules] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [showBorders, setShowBorders] = useState(true);
  const [terrain3d, setTerrain3d] = useState(false);
  const [selectedAdminCountry, setSelectedAdminCountry] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<MapTool>(null);

  // choosing a tool (or none) starts clean: the previous measurement goes with its line
  const handleToolChange = useCallback((tool: MapTool) => {
    setActiveTool(tool);
    setMeasurement('');
    mapRef.current?.setTool(tool);
  }, []);

  const handleClearMeasurement = useCallback(() => {
    setActiveTool(null);
    setMeasurement('');
    mapRef.current?.clearMeasurement();
  }, []);

  const handleToolDone = useCallback(() => setActiveTool(null), []);
  const [MapContainer, setMapContainer] = useState<MapView | null>(null);
  useEffect(() => {
    let live = true;
    mapModule.then(module => { if (live) setMapContainer(() => module.default); }, error => console.error('[map] load:', error));
    return () => { live = false; };
  }, []);
  const [mapReady, setMapReady] = useState(false);
  const [topoMaps, setTopoMaps] = useState<string[]>([]);
  const handleReady = useCallback(() => setMapReady(true), []);
  const handleLocationSelect = useCallback((place: SearchResult) =>
    mapRef.current?.flyToLocation([place.lng, place.lat], place.zoom, undefined, place.name), []);

  return (
    // animations without drag and layout, which nothing uses: a smaller framer-motion. strict: a stray motion.* throws
    <LazyMotion features={domAnimation} strict>
    <MotionConfig reducedMotion="user">
      <div className="App">
        {MapContainer && (
          <MapContainer
            ref={mapRef}
            onMeasure={setMeasurement}
            onToolDone={handleToolDone}
            onMeasureClear={handleClearMeasurement}
            onTopoMaps={setTopoMaps}
            activeLayer={currentLayer}
            showGraticules={showGraticules}
            showLabels={showLabels}
            showBorders={showBorders}
            selectedAdminCountry={selectedAdminCountry}
            currentLang={currentLang}
            globe={globe}
            terrain3d={terrain3d}
            onReady={handleReady}
          />
        )}
        <Overlay
          onToolChange={handleToolChange}
          onLayerChange={setCurrentLayer}
          measurement={measurement}
          onClearMeasurement={handleClearMeasurement}
          currentLang={currentLang}
          onLangChange={setCurrentLang}
          translations={translations[currentLang]}
          currentLayer={currentLayer}
          topoMaps={topoMaps}
          showGraticules={showGraticules}
          onToggleGraticules={useCallback(() => setShowGraticules(on => !on), [])}
          showLabels={showLabels}
          onToggleLabels={useCallback(() => setShowLabels(on => !on), [])}
          showBorders={showBorders}
          onToggleBorders={useCallback(() => setShowBorders(on => !on), [])}
          terrain3d={terrain3d}
          onToggleTerrain3d={useCallback(() => setTerrain3d(on => !on), [])}
          selectedAdminCountry={selectedAdminCountry}
          onSelectAdminCountry={setSelectedAdminCountry}
          activeTool={activeTool}
          globe={globe}
          onToggleGlobe={useCallback(() => setGlobe(on => !on), [])}
          onLocationSelect={handleLocationSelect}
          onZoomIn={useCallback(() => mapRef.current?.zoomIn(), [])}
          onZoomOut={useCallback(() => mapRef.current?.zoomOut(), [])}
          onLocateMe={useCallback(() => mapRef.current?.locateMe() ?? Promise.resolve(), [])}
          ready={mapReady}
        />
      </div>
    </MotionConfig>
    </LazyMotion>
  );
}

export default App;
