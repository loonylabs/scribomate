/**
 * Sternennacht — cover design for "Magie des Erzählens".
 *
 * Dark blue night sky with stars, crescent moon, and a soft purple swirl.
 * Italic Lora title in cream. Translucent badge top-left.
 *
 * Satori-safe: no backdrop-filter, no drop-shadow filters.
 */

import type { CoverPalette } from './cover-config';

const W = 1200;
const H = 630;
const CREAM = '#fef3c7';

interface Props {
  title: string;
  kicker: string;
  badge: string;
  palette: CoverPalette;
}

export function Sternennacht({ title, kicker, badge }: Props): React.ReactElement {
  // Dense star field — 90 stars confined to the upper 60% so the title
  // block at the bottom stays a calm, star-free zone. We use a seeded
  // LCG for pseudo-random coordinates instead of `i * prime % W`, which
  // would lay consecutive stars on a fixed (Δx, Δy) vector and produce
  // visible diagonal streaks.
  const STAR_BAND = Math.floor(H * 0.6);
  const lcg = (seed: number) => {
    let s = seed >>> 0;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 0xffffffff;
    };
  };
  const rand = lcg(424242);
  const stars = Array.from({ length: 90 }, (_, i) => {
    const cx = Math.floor(rand() * W);
    const cy = Math.floor(rand() * STAR_BAND);
    const sizeRoll = rand();
    const r = sizeRoll < 0.12 ? 4 : sizeRoll < 0.4 ? 2.5 : 1.5;
    const o = 0.4 + rand() * 0.55;
    return { cx, cy, r, o, key: i };
  });

  return (
    <div
      style={{
        width: W,
        height: H,
        display: 'flex',
        position: 'relative',
        background: 'linear-gradient(180deg, #1a1530 0%, #221a3a 35%, #1d1632 100%)',
        overflow: 'hidden',
      }}
    >
      {/* Stars + moon + swirls in one SVG */}
      <svg
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        style={{ position: 'absolute', top: 0, left: 0 }}
      >
        {stars.map((s) => (
          <circle key={s.key} cx={s.cx} cy={s.cy} r={s.r} fill={CREAM} opacity={s.o} />
        ))}
        {/* Crescent moon — top right */}
        <circle cx="1020" cy="160" r="62" fill={CREAM} opacity="0.92" />
        <circle cx="998" cy="146" r="62" fill="#1a1530" />
        {/* Soft purple swirls — kept above title band */}
        <path
          d="M -40 320 Q 300 230, 600 280 T 1260 250"
          stroke="#a78bfa"
          strokeWidth="2"
          fill="none"
          opacity="0.45"
        />
        <path
          d="M -40 370 Q 360 280, 660 330 T 1260 300"
          stroke="#c4b5fd"
          strokeWidth="1.5"
          fill="none"
          opacity="0.3"
        />
      </svg>

      {/* Badge — top left */}
      <div
        style={{
          position: 'absolute',
          top: 36,
          left: 40,
          display: 'flex',
          fontFamily: 'Inter',
          fontSize: 18,
          fontWeight: 700,
          letterSpacing: '0.22em',
          color: CREAM,
          background: 'rgba(254,243,199,0.14)',
          padding: '10px 22px',
          borderRadius: 9999,
          border: '1px solid rgba(254,243,199,0.35)',
        }}
      >
        {badge}
      </div>

      {/* Title block — bottom left */}
      <div
        style={{
          position: 'absolute',
          left: 60,
          right: 60,
          bottom: 60,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div
          style={{
            display: 'flex',
            fontFamily: 'Lora',
            fontStyle: 'italic',
            fontWeight: 500,
            fontSize: 64,
            lineHeight: 1.12,
            letterSpacing: '-0.01em',
            color: CREAM,
            marginBottom: 18,
          }}
        >
          {title}
        </div>
        {kicker && (
          <div
            style={{
              display: 'flex',
              fontFamily: 'Inter',
              fontWeight: 500,
              fontSize: 22,
              color: 'rgba(254,243,199,0.7)',
              letterSpacing: '0.02em',
            }}
          >
            {kicker}
          </div>
        )}
      </div>
    </div>
  );
}
