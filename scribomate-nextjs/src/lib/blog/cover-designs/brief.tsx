/**
 * Brief — cover design for "Personalisierte Geschichten".
 *
 * Off-white lined letter paper with a faint red margin line, a dashed
 * stamp top-right ("FÜR DEIN KIND"), italic letter preamble in mid-band,
 * and the post title at the bottom.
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
  /** Locale-aware preamble + stamp label */
  locale: 'de' | 'en';
}

export function Brief({ title, kicker, badge, palette, locale }: Props): React.ReactElement {
  const lineCount = 9;
  const lineGap = 60;
  const firstLine = 70;

  const preamble = locale === 'de'
    ? 'Liebe Eltern,\nfür euer Kind,\nin seinem Namen.'
    : 'Dear parents,\nfor your child,\nin their own name.';

  const stampLabel = locale === 'de' ? ['FÜR', 'DEIN KIND'] : ['FOR', 'YOUR CHILD'];

  return (
    <div
      style={{
        width: W,
        height: H,
        display: 'flex',
        position: 'relative',
        background: '#fdfaf2',
        overflow: 'hidden',
      }}
    >
      {/* Paper texture: horizontal rules + red margin line */}
      <svg
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        style={{ position: 'absolute', top: 0, left: 0 }}
      >
        {Array.from({ length: lineCount }).map((_, i) => (
          <line
            key={i}
            x1="0"
            y1={firstLine + i * lineGap}
            x2={W}
            y2={firstLine + i * lineGap}
            stroke="#e8d9b8"
            strokeWidth="1.2"
          />
        ))}
        <line x1="120" y1="0" x2="120" y2={H} stroke="#f4c4c4" strokeWidth="1.4" opacity="0.55" />
        <line x1="124" y1="0" x2="124" y2={H} stroke="#f4c4c4" strokeWidth="1.4" opacity="0.55" />
      </svg>

      {/* Badge — top left (aligned to right of margin) */}
      <div
        style={{
          position: 'absolute',
          top: 40,
          left: 160,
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

      {/* Stamp — top right, dashed border, slight tilt */}
      <div
        style={{
          position: 'absolute',
          top: 54,
          right: 60,
          width: 200,
          height: 240,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: palette.tint,
          border: `4px dashed ${palette.color}`,
          padding: 16,
          transform: 'rotate(6deg)',
        }}
      >
        <div
          style={{
            display: 'flex',
            fontFamily: 'Lora',
            fontWeight: 600,
            fontSize: 72,
            lineHeight: 1,
            color: palette.color,
            marginBottom: 8,
          }}
        >
          ★
        </div>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            fontFamily: 'Lora',
            fontStyle: 'italic',
            fontWeight: 600,
            fontSize: 22,
            lineHeight: 1.1,
            color: palette.deep,
            textAlign: 'center',
            letterSpacing: '0.04em',
          }}
        >
          {stampLabel.map((line, i) => (
            <span key={i} style={{ display: 'flex' }}>{line}</span>
          ))}
        </div>
      </div>

      {/* Letter preamble — italic, sits on the mid lines */}
      <div
        style={{
          position: 'absolute',
          left: 160,
          top: 130,
          display: 'flex',
          flexDirection: 'column',
          fontFamily: 'Lora',
          fontStyle: 'italic',
          fontSize: 30,
          lineHeight: 1.95,
          color: '#7a6a52',
          letterSpacing: '0.01em',
        }}
      >
        {preamble.split('\n').map((line, i) => (
          <span key={i} style={{ display: 'flex' }}>{line}</span>
        ))}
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
