import React from 'react';

interface OpenedLetterGlyphProps {
  size?: number;
  className?: string;
}

// Small "envelope with flap peeled back" SVG. Used on the dashboard
// "Päckchen geöffnet" ("pack opened") snippet (Mira-Cards 01b) in place of the WaxSeal.
export function OpenedLetterGlyph({ size = 40, className }: OpenedLetterGlyphProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size * 0.84}
      viewBox="0 0 40 34"
      fill="none"
      aria-hidden="true"
    >
      <rect x="2" y="8" width="36" height="24" fill="#f1e7d2" stroke="#9a3a20" strokeWidth="1.4" />
      <line x1="2" y1="11" x2="38" y2="11" stroke="#9a3a20" strokeOpacity=".25" strokeWidth="1" />
      <polygon
        points="2,8 38,8 20,-2"
        fill="#e9dcc0"
        stroke="#9a3a20"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <rect x="11" y="3" width="18" height="18" fill="#fdfbf7" stroke="#4c1d95" strokeWidth="1" />
      <line x1="14" y1="9" x2="26" y2="9" stroke="#4c1d95" strokeOpacity=".55" strokeWidth="0.8" />
      <line x1="14" y1="12" x2="24" y2="12" stroke="#4c1d95" strokeOpacity=".55" strokeWidth="0.8" />
      <line x1="14" y1="15" x2="26" y2="15" stroke="#4c1d95" strokeOpacity=".55" strokeWidth="0.8" />
    </svg>
  );
}
