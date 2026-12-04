import { useEffect, useRef } from 'react';
import { subscribeCoords, type MapCoords } from '../../utils/coords';

const TARGET_PX = 100;

/** a round distance whose bar is about TARGET_PX wide at this latitude and zoom */
function scaleFor({ lat, zoom }: MapCoords) {
    const metersPerPixel = 78271.517 * Math.cos(lat * Math.PI / 180) / 2 ** zoom;
    const target = TARGET_PX * metersPerPixel;
    const step = 10 ** Math.max(1, Math.floor(Math.log10(target)));
    const meters = Math.max(step, Math.round(target / step) * step);
    return { width: meters / metersPerPixel, label: meters >= 1000 ? unit('kilometer').format(meters / 1000) : unit('meter').format(meters) };
}

// "km" in the page's language ("км"); built once per language, this runs every frame
const units = new Map<string, Intl.NumberFormat>();
function unit(name: 'kilometer' | 'meter') {
    const key = `${document.documentElement.lang}:${name}`;
    if (!units.has(key)) units.set(key, new Intl.NumberFormat(document.documentElement.lang || 'en', { style: 'unit', unit: name }));
    return units.get(key)!;
}

const degrees = (value: number, positive: string, negative: string) => `${Math.abs(value).toFixed(4)}° ${value < 0 ? negative : positive}`;

/** Cursor position and map scale, printed on the map itself. Written straight to the DOM: it changes every frame. */
const CoordinatesReadout = ({ onDark }: { onDark: boolean }) => {
    const root = useRef<HTMLDivElement>(null);
    const text = useRef<HTMLSpanElement>(null);
    const bar = useRef<HTMLDivElement>(null);
    const label = useRef<HTMLDivElement>(null);

    useEffect(() => {
        let lastCoords = '';
        let lastLabel = '';
        let lastWidth = -1;
        let ready = false;
        return subscribeCoords(coords => {
            if (!root.current || !text.current || !bar.current || !label.current) return;
            const coordsStr = `${degrees(coords.lat, 'N', 'S')}   ${degrees(coords.lng, 'E', 'W')}`;
            if (coordsStr !== lastCoords) {
                lastCoords = coordsStr;
                text.current.textContent = coordsStr;
            }
            const scale = scaleFor(coords);
            const widthPx = Math.round(scale.width * 2) / 2;
            if (widthPx !== lastWidth) {
                lastWidth = widthPx;
                bar.current.style.width = `${widthPx}px`;
            }
            if (scale.label !== lastLabel) {
                lastLabel = scale.label;
                label.current.textContent = scale.label;
            }
            if (!ready) {
                ready = true;
                root.current.dataset.ready = '';
            }
        });
    }, []);

    return (
        <div ref={root} className={`coordinates-readout ${onDark ? 'on-dark' : ''}`}>
            <span ref={text} className="coords-text" />
            <div className="scale-container">
                <div ref={bar} className="scale-bar" />
                <div ref={label} className="scale-label" />
            </div>
        </div>
    );
};

export default CoordinatesReadout;
