/**
 * Konstellation — cover design for "Ideen & Inspiration".
 *
 * Network of word-nodes connected by faint pink lines — a brainstorm
 * map. Six generic story-words form the constellation.
 *
 * Word labels are HTML divs (Satori handles those reliably);
 * connecting lines + nodes are SVG.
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

export function Konstellation({ title, kicker, badge, palette, locale }: Props): React.ReactElement {
  const wordNodes = locale === 'de'
    ? [
        { x: 200, y: 180, label: 'Drache' },
        { x: 470, y: 130, label: 'Mond' },
        { x: 760, y: 200, label: 'Schwester' },
        { x: 320, y: 340, label: 'Wald' },
        { x: 580, y: 320, label: 'Geheimnis' },
        { x: 920, y: 360, label: 'Schlüssel' },
      ]
    : [
        { x: 200, y: 180, label: 'Dragon' },
        { x: 470, y: 130, label: 'Moon' },
        { x: 760, y: 200, label: 'Sister' },
        { x: 320, y: 340, label: 'Forest' },
        { x: 580, y: 320, label: 'Secret' },
        { x: 920, y: 360, label: 'Key' },
      ];

  const edges = [
    [0, 1], [1, 2], [0, 3], [3, 4], [4, 2], [4, 5], [2, 5],
  ];

  return (
    <div
      style={{
        width: W,
        height: H,
        display: 'flex',
        position: 'relative',
        background: '#fdf6f9',
        overflow: 'hidden',
      }}
    >
      {/* Constellation graph — shapes only (lines + nodes) */}
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: 'absolute', top: 0, left: 0 }}>
        <g stroke={palette.color} strokeWidth="2" opacity="0.42">
          {edges.map(([from, to], i) => (
            <line
              key={i}
              x1={wordNodes[from].x}
              y1={wordNodes[from].y}
              x2={wordNodes[to].x}
              y2={wordNodes[to].y}
            />
          ))}
        </g>
        {wordNodes.map((n, i) => (
          <g key={i}>
            <circle cx={n.x} cy={n.y} r="9" fill={palette.color} />
            <circle cx={n.x} cy={n.y} r="22" fill="none" stroke={palette.color} strokeWidth="1.5" opacity="0.4" />
          </g>
        ))}
      </svg>

      {/* HTML word labels — Satori-friendly */}
      {wordNodes.map((n, i) => (
        <div
          key={i}
          style={{
            position: 'absolute',
            top: n.y - 56,
            left: n.x - 100,
            width: 200,
            display: 'flex',
            justifyContent: 'center',
            fontFamily: 'Lora',
            fontStyle: 'italic',
            fontWeight: 500,
            fontSize: 28,
            color: palette.deep,
          }}
        >
          {n.label}
        </div>
      ))}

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
