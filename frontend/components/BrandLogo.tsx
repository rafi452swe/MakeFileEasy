import React from "react";

interface BrandLogoProps {
  size?: number;
  className?: string;
}

export function BrandLogo({ size = 34, className = "" }: BrandLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id="mfe-logo-grad" x1="2" y1="2" x2="38" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F97316" />
          <stop offset="60%" stopColor="#FFB52E" />
          <stop offset="100%" stopColor="#FFC857" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill="url(#mfe-logo-grad)" />
      {/* Document body */}
      <path
        d="M12.5 9.5C12.5 8.67 13.17 8 14 8H22.2L28.5 14.3V29.5C28.5 30.33 27.83 31 27 31H14C13.17 31 12.5 30.33 12.5 29.5V9.5Z"
        fill="#FFFFFF"
        fillOpacity="0.96"
      />
      {/* Folded page corner */}
      <path d="M22.2 8V13.3C22.2 13.85 22.65 14.3 23.2 14.3H28.5L22.2 8Z" fill="#FDE6B8" />
      {/* Conversion arrow */}
      <path
        d="M16.2 21.5H23.8M23.8 21.5L20.9 18.6M23.8 21.5L20.9 24.4"
        stroke="#F97316"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Subtle document line */}
      <path
        d="M16.2 25.6H20.2"
        stroke="#25212B"
        strokeOpacity="0.28"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
