import React from 'react';

export type ItemGlyphKind = 'key' | 'gem' | 'trophy' | 'quill' | 'default';

interface ItemGlyphProps {
  kind: ItemGlyphKind;
  size?: number;
  color?: string;
  className?: string;
}

export function ItemGlyph({
  kind,
  size = 28,
  color = 'var(--color-violet-ink)',
  className,
}: ItemGlyphProps) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: color,
    strokeWidth: 1.6,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
  };

  switch (kind) {
    case 'key':
      return (
        <svg {...common}>
          <circle cx="8" cy="12" r="4" />
          <path d="M12 12h9" />
          <path d="M17 12v3" />
          <path d="M20 12v2" />
        </svg>
      );
    case 'gem':
      return (
        <svg {...common}>
          <path d="M6 4h12l4 6-10 11L2 10z" />
          <path d="M6 4l4 6h4l4-6" />
          <path d="M10 10l2 11 2-11" />
        </svg>
      );
    case 'trophy':
      return (
        <svg {...common}>
          <path d="M8 4h8v4a4 4 0 01-8 0z" />
          <path d="M4 5h4v3a3 3 0 01-3-3" />
          <path d="M20 5h-4v3a3 3 0 003-3" />
          <path d="M10 13v3h4v-3" />
          <path d="M8 20h8" />
          <path d="M10 16l-1 4" />
          <path d="M14 16l1 4" />
        </svg>
      );
    case 'quill':
      return (
        <svg {...common}>
          <path d="M4 20s2-9 8-14c3-2.5 7-3 8-2-1 1-1.5 5-3 8-3 4-9 6-13 8z" />
          <path d="M4 20l5-5" />
          <path d="M10 9l5 5" />
        </svg>
      );
    case 'default':
    default:
      return (
        <svg {...common}>
          <path d="M5 8h14v11a1 1 0 01-1 1H6a1 1 0 01-1-1z" />
          <path d="M5 8V6a2 2 0 012-2h10a2 2 0 012 2v2" />
          <path d="M9 12h6" />
          <path d="M9 16h4" />
        </svg>
      );
  }
}
