import type { SVGProps } from 'react';
import { STATIC_ICONS, type StaticIconName } from './paths';

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'children' | 'viewBox' | 'width' | 'height'> {
    name: StaticIconName;
    /** Rendered width and height in CSS pixels (default 22). */
    size?: number;
}

export function Icon({
    name,
    size = 22,
    className,
    'aria-hidden': ariaHidden,
    'aria-label': ariaLabel,
    ...rest
}: IconProps) {
    const paths = STATIC_ICONS[name];
    const hidden = ariaHidden ?? (ariaLabel ? undefined : true);

    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            width={size}
            height={size}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            className={className}
            aria-hidden={hidden}
            aria-label={ariaLabel}
            {...rest}
        >
            {paths.map((segment, index) => (
                <path key={index} d={segment.d} fill={segment.body ? undefined : 'none'} />
            ))}
        </svg>
    );
}
