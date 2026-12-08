/**
 * Notizbuch — cover design for "Selbst schreiben (Werkstatt)".
 *
 * Squared graph paper with sketch annotations: a curve labeled
 * Anfang → Wendung → Schluss. The post title sits at the bottom.
 *
 * Text labels are HTML divs (Satori handles those reliably);
 * shapes are SVG.
 */

import type { CoverPalette } from './cover-config';
import { INK_PRIMARY, INK_SECONDARY } from './cover-config';

const W = 1200;
const H = 630;

interface Props {
  title: string;
  kicker: string;
  badge: string;
  palette: CoverPalette;
  locale: 'de' | 'en';
}

export function Notizbuch({ title, kicker, badge, palette, locale }: Props): React.ReactElement {
  const labels = locale === 'de'
    ? { start: 'Anfang', mid: 'Wendung', end: 'Schluss →' }
    : { start: 'Start', mid: 'Twist', end: 'End →' };

  // Build grid as repeated lines (Satori doesn't render <pattern>)
  const gridStep = 28;
  const verticals = Array.from({ length: Math.floor(W / gridStep) + 1 }, (_, i) => i * gridStep);
  const horizontals = Array.from({ length: Math.floor(H / gridStep) + 1 }, (_, i) => i * gridStep);

  // Annotation label style
  const labelStyle = {
    position: 'absolute' as const,
    display: 'flex',
    fontFamily: 'Lora',
    fontStyle: 'italic' as const,
    fontWeight: 500,
    fontSize: 26,
    color: palette.deep,
  };

  return (
    <div
      style={{
        width: W,
        height: H,
        display: 'flex',
        position: 'relative',
        background: '#faf7ee',
        overflow: 'hidden',
      }}
    >
      {/* Graph paper grid */}
      <svg
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        style={{ position: 'absolute', top: 0, left: 0, opacity: 0.55 }}
      >
        {verticals.map((x) => (
          <line key={`v${x}`} x1={x} y1={0} x2={x} y2={H} stroke="#c9c2b5" strokeWidth="0.6" />
        ))}
        {horizontals.map((y) => (
          <line key={`h${y}`} x1={0} y1={y} x2={W} y2={y} stroke="#c9c2b5" strokeWidth="0.6" />
        ))}
      </svg>

      {/* Sketch shapes — confined to upper band so title stays clear */}
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: 'absolute', top: 0, left: 0 }}>
        {/* 3-act curve: start (170,250) → peak (~380,180) → dip (600,260) → end (1020,220) */}
        <path
          d="M 170 250 Q 380 180, 600 260 Q 820 280, 1020 220"
          stroke={palette.color}
          strokeWidth="3.5"
          fill="none"
          opacity="0.85"
        />
        {/* Start node */}
        <circle cx="170" cy="250" r="22" stroke={palette.color} strokeWidth="3" fill="#faf7ee" />
        {/* Mid marker — triangle pointing down, below the dip */}
        <path
          d="M 590 295 L 612 295 L 601 320 Z"
          stroke={palette.color}
          strokeWidth="3"
          fill="none"
        />
      </svg>

      {/* HTML text labels — Satori-friendly */}
      <div style={{ ...labelStyle, top: 195, left: 130, width: 80, justifyContent: 'center' }}>
        {labels.start}
      </div>
      <div style={{ ...labelStyle, top: 330, left: 535, width: 130, justifyContent: 'center' }}>
        {labels.mid}
      </div>
      <div style={{ ...labelStyle, top: 168, left: 1005 }}>
        {labels.end}
      </div>

      {/* Badge — top left */}
      <div
        style={{
          position: 'absolute',
          top: 40,
          left: 60,
          display: 'flex',
          fontFamily: 'Inter',
          fontSize: 18,
          fontWeight: 700,
          letterSpacing: '0.22em',
          color: palette.deep,
          background: palette.tint,
          padding: '10px 22px',
          borderRadius: 9999,
          border: `1px solid ${palette.color}55`,
        }}
      >
        {badge}
      </div>

      {/* Title block — bottom */}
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
            fontWeight: 500,
            fontSize: 56,
            lineHeight: 1.1,
            letterSpacing: '-0.01em',
            color: INK_PRIMARY,
            marginBottom: 14,
          }}
        >
          {title}
        </div>
        {kicker && (
          <div
            style={{
              display: 'flex',
              fontFamily: 'Inter',
              fontSize: 22,
              color: INK_SECONDARY,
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
