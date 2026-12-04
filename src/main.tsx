import { createRoot } from 'react-dom/client'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import './index.css'
import App from './App.tsx'
import { startMapPrewarm } from './components/Map/prewarm'

// MapLibre's worker and the first tiles start alongside the map chunk (App.tsx fetches it)
startMapPrewarm(workerUrl)

createRoot(document.getElementById('root')!).render(
  // <StrictMode>
  <App />
  // </StrictMode>,
)
