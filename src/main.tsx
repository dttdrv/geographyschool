import { createRoot } from 'react-dom/client'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import './index.css'
import App from './App.tsx'
import { startMapPrewarm } from './components/Map/prewarm'

// Kick off MapContainer, MapLibre's worker, and the initial z2 Europe tiles in parallel
void import('./components/Map/MapContainer')
startMapPrewarm(workerUrl)

createRoot(document.getElementById('root')!).render(
  // <StrictMode>
  <App />
  // </StrictMode>,
)
