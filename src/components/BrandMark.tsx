import React from 'react';

interface BrandMarkProps {
  className?: string;
}

/**
 * Geometric SQL Engineering Workbench emblem for HelperSQL:
 * Theme-aware container frame + layered database disc + SQL terminal chevron (`>_`).
 * Uses CSS custom properties with Graphite & Copper fallbacks so it adapts automatically
 * to any `[data-theme]` palette.
 */
export const BrandMark: React.FC<BrandMarkProps> = ({ className = 'w-4 h-4' }) => {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="1.5"
        y="1.5"
        width="21"
        height="21"
        rx="5"
        fill="var(--bg-panel, #17191E)"
        stroke="var(--border-strong, #343844)"
        strokeWidth="1.5"
      />
      {/* Database cylinder top cap */}
      <ellipse
        cx="12"
        cy="7.2"
        rx="5.6"
        ry="2.1"
        stroke="var(--accent-primary, #E59A3C)"
        strokeWidth="1.5"
      />
      {/* Cylinder side walls */}
      <path
        d="M6.4 7.2V11.3C6.4 12.46 8.9 13.4 12 13.4C15.1 13.4 17.6 12.46 17.6 11.3V7.2"
        stroke="var(--accent-primary, #E59A3C)"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      {/* SQL terminal prompt chevron >_ */}
      <path
        d="M7.6 15.6L9.9 17.4L7.6 19.2"
        stroke="var(--text-primary, #F3F4F6)"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M11.8 19H16.4"
        stroke="var(--status-ok, #10B981)"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
};
