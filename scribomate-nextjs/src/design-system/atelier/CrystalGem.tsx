import React from 'react';

export type CrystalRarity = 'common' | 'magic' | 'epic' | 'legendary';

interface CrystalPalette {
  fill: string;
  light: string;
  dark: string;
  bezel: string;
  bezelDark: string;
}

/**
 * Tier palettes mapped to gem/metal combinations:
 *   common    → pearl in silver bezel
 *   magic     → sapphire in silver bezel
 *   epic      → amethyst in gold bezel
 *   legendary → topaz/citrine in gold bezel
 */
export const CRYSTAL_PALETTE: Record<CrystalRarity, CrystalPalette> = {
  common: {
    fill: '#cfccc4',
    light: '#f3f0e8',
    dark: '#5e5a52',
    bezel: '#a8a59c',
    bezelDark: '#615f57',
  },
  magic: {
    fill: '#3d7ed0',
    light: '#a5c8f0',
    dark: '#0c2a5e',
    bezel: '#b8b3a4',
    bezelDark: '#6e6a5e',
  },
  epic: {
    fill: '#7c3aed',
    light: '#c9b5fa',
    dark: '#2e0f70',
    bezel: '#caa14a',
    bezelDark: '#7d5f1c',
  },
  legendary: {
    fill: '#e0961e',
    light: '#fbd472',
    dark: '#6e3a06',
    bezel: '#e8c270',
    bezelDark: '#7d5a1c',
  },
};

interface CrystalGemProps {
  rarity?: CrystalRarity;
  size?: number;
  className?: string;
}

interface Facet {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  shade: 'lit' | 'mid' | 'dark' | 'darker';
}

/**
 * CrystalGem — "Brillantschliff" round gem in a metal bezel.
 *
 * Eight radiating facets with alternating shading, a metallic bezel ring,
 * a central table, and two specular highlights. The gem fill uses a radial
 * gradient (light crown → dark pavilion edge).
 *
 * Used as the rarity badge on card-detail and (small) as a bullet in the
 * rarity-line ornament. Tier palette selects gem + metal combination.
 */
export function CrystalGem({ rarity = 'common', size = 40, className }: CrystalGemProps) {
  const palette = CRYSTAL_PALETTE[rarity];
  const gid = `gemA-fill-${rarity}`;
  const bgid = `gemA-bezel-${rarity}`;

  // 8 radiating facets — upper half lit, lower half darker.
  const facets: Facet[] = [];
  for (let i = 0; i < 8; i++) {
    const a1 = (i / 8) * Math.PI * 2 - Math.PI / 2 - Math.PI / 8;
    const a2 = ((i + 1) / 8) * Math.PI * 2 - Math.PI / 2 - Math.PI / 8;
    const r = 13;
    const shade: Facet['shade'] =
      i === 0
        ? 'lit'
        : i === 1
          ? 'lit'
          : i === 2
            ? 'mid'
            : i === 3
              ? 'dark'
              : i === 4
                ? 'darker'
                : i === 5
                  ? 'darker'
                  : i === 6
                    ? 'dark'
                    : 'mid';
    facets.push({
      x1: 16 + Math.cos(a1) * r,
      y1: 16 + Math.sin(a1) * r,
      x2: 16 + Math.cos(a2) * r,
      y2: 16 + Math.sin(a2) * r,
      shade,
    });
  }

  const facetFill = (shade: Facet['shade']) =>
    shade === 'lit' || shade === 'mid' ? '#fff' : '#000';
  const facetOpacity = (shade: Facet['shade']) =>
    shade === 'lit' ? 0.28 : shade === 'mid' ? 0.1 : shade === 'dark' ? 0.18 : 0.32;

  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
      style={{ filter: 'drop-shadow(0 2.5px 3.5px rgba(20,10,0,.55))', overflow: 'visible' }}
    >
      <defs>
        <radialGradient id={gid} cx="35%" cy="32%" r="72%">
          <stop offset="0%" stopColor={palette.light} />
          <stop offset="38%" stopColor={palette.fill} />
          <stop offset="100%" stopColor={palette.dark} />
        </radialGradient>
        <linearGradient id={bgid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff" stopOpacity="0.5" />
          <stop offset="18%" stopColor={palette.bezel} />
          <stop offset="55%" stopColor={palette.bezel} />
          <stop offset="100%" stopColor={palette.bezelDark} />
        </linearGradient>
      </defs>

      {/* Bezel ring */}
      <circle cx="16" cy="16" r="15.5" fill={`url(#${bgid})`} stroke={palette.bezelDark} strokeWidth="0.6" />
      {/* Inner bezel shadow */}
      <circle cx="16" cy="16" r="13.5" fill="none" stroke={palette.bezelDark} strokeWidth="0.6" opacity="0.55" />
      {/* Main gem disc */}
      <circle cx="16" cy="16" r="13" fill={`url(#${gid})`} />

      {/* Facet shading */}
      {facets.map((f, i) => (
        <polygon
          key={`facet-${i}`}
          points={`16,16 ${f.x1.toFixed(2)},${f.y1.toFixed(2)} ${f.x2.toFixed(2)},${f.y2.toFixed(2)}`}
          fill={facetFill(f.shade)}
          opacity={facetOpacity(f.shade)}
        />
      ))}
      {/* Facet seam lines from center */}
      {facets.map((f, i) => (
        <line
          key={`seam-${i}`}
          x1="16"
          y1="16"
          x2={f.x1.toFixed(2)}
          y2={f.y1.toFixed(2)}
          stroke={palette.dark}
          strokeWidth="0.35"
          opacity="0.55"
        />
      ))}

      {/* Center table */}
      <circle cx="16" cy="16" r="4" fill={palette.light} opacity="0.55" />
      <circle cx="16" cy="16" r="4" fill="none" stroke={palette.dark} strokeWidth="0.3" opacity="0.7" />

      {/* Specular highlights */}
      <ellipse cx="11.5" cy="10.5" rx="2.2" ry="3.2" fill="#fff" opacity="0.78" transform="rotate(-25 11.5 10.5)" />
      <circle cx="20.5" cy="13" r="0.9" fill="#fff" opacity="0.65" />
      {/* Bezel rim catch-light */}
      <path d="M 6 11 A 11 11 0 0 1 19 4.5" fill="none" stroke="#fff" strokeWidth="0.7" opacity="0.5" />
    </svg>
  );
}
