import { useEffect, useRef, type RefObject } from 'react';

export const useOnClickOutside = (ref: RefObject<HTMLElement | null>, handler: () => void) => {
    const latest = useRef(handler);
    useEffect(() => {
        latest.current = handler;
    });
    useEffect(() => {
        const listener = (event: PointerEvent) => {
            if (ref.current && !ref.current.contains(event.target as Node)) latest.current();
        };
        document.addEventListener('pointerdown', listener);
        return () => document.removeEventListener('pointerdown', listener);
    }, [ref]);
};
