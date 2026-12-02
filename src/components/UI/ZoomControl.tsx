import { memo, useState, type ReactNode } from 'react';
import { Plus, Minus, Navigation } from 'lucide-react';
import { motion } from 'framer-motion';
import { stagger } from '../../utils/animations';
import type { Translation } from '../../utils/translations';

interface ZoomControlProps {
    onZoomIn: () => void;
    onZoomOut: () => void;
    onLocateMe: () => Promise<void>;
    translations: Translation;
    /** shares the capsule with "locate me" */
    children: ReactNode;
}

/** two capsules, top to bottom: zoom in and out; locate and whatever is passed in */
const ZoomControl = ({ onZoomIn, onZoomOut, onLocateMe, translations, children }: ZoomControlProps) => {
    const [locating, setLocating] = useState(false);
    const t = translations.controls;

    const locate = () => {
        if (locating) return;
        setLocating(true);
        void onLocateMe().finally(() => setLocating(false));
    };

    return (
        <>
            <motion.div variants={stagger.child} className="control-group glass">
                <button className="zoom-btn" onClick={onZoomIn} title={t.zoomIn} aria-label={t.zoomIn}>
                    <Plus size={22} />
                </button>
                <button className="zoom-btn" onClick={onZoomOut} title={t.zoomOut} aria-label={t.zoomOut}>
                    <Minus size={22} />
                </button>
            </motion.div>
            <motion.div variants={stagger.child} className="control-group glass">
                <button className={`zoom-btn ${locating ? 'locating' : ''}`} onClick={locate} title={t.locateMe} aria-label={t.locateMe} aria-busy={locating}>
                    <Navigation size={22} />
                </button>
                {children}
            </motion.div>
        </>
    );
};

export default memo(ZoomControl);
