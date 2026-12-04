// The cursor position changes every frame while the mouse moves. It goes straight to the
// one readout that shows it instead of through React state, which re-rendered the whole UI.
export interface MapCoords {
    lat: number;
    lng: number;
    zoom: number;
}

let listener: ((coords: MapCoords) => void) | null = null;
let last: MapCoords | null = null;

export const hasCoordsSubscriber = () => listener !== null;

export const publishCoords = (coords: MapCoords) => {
    last = coords;
    listener?.(coords);
};

export const subscribeCoords = (fn: (coords: MapCoords) => void) => {
    listener = fn;
    if (last) fn(last);
    return () => {
        if (listener === fn) listener = null;
    };
};
