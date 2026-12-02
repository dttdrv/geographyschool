import { useRef, type ReactNode } from 'react';
import { motion, type HTMLMotionProps } from 'framer-motion';
import LiquidSurface from './LiquidSurface';

/** a column of map buttons on one piece of glass; a pressed button swells its part of it */
const Capsule = ({ className = '', children, ...props }: Omit<HTMLMotionProps<'div'>, 'children'> & { children: ReactNode }) => {
    const box = useRef<HTMLDivElement>(null);
    return (
        <motion.div ref={box} className={`control-group ${className}`} {...props}>
            <LiquidSurface target={box} pressable=".zoom-btn" />
            {children}
        </motion.div>
    );
};

export default Capsule;
