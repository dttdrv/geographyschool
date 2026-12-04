// Public barrel for map style metadata and MapLibre style definition.
// Kept split between mapMeta.ts (used by UI) and mapStyleDef.ts (used only by the lazy MapContainer chunk)
// so UI imports never pull the full MapLibre style graph into the initial entry bundle.
export * from './mapMeta.ts';
export * from './mapStyleDef.ts';
