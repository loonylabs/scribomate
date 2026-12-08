/**
 * Landing OG Image — Design D (Hybrid: Hero Echo × Typography First)
 *
 * Port from `previews/og-mockups/landing-redesign.html` (Design D).
 * Renders 1200×630 via Satori (`next/og`). All values here mirror the
 * Mock D CSS 1:1 — the mock canvas is already 1200×630 (it's just
 * transform-scaled down to 70 % for screen display).
 *
 * Satori-specific tweaks vs the HTML mock:
 *   - Pseudo-elements (::before / ::after) replaced by real divs. Affects
 *     the moon crescent (white circle + book-coloured cutout) and the paw
 *     centre toe.
 *   - The Lora-italic gradient headline is split into TWO explicit lines
 *     (prefix on line 1, highlight + suffix on line 2). Inline wrapping
 *     across `<span style={{display:'flex'}}>` flex items doesn't behave
 *     like CSS inline text, so we control the break.
 *   - Books carry `transformOrigin: 'center'` because Satori's default is
 *     top-left (CSS default is centre).
 */

import type { Locale } from '@/lib/i18n/locale';

const W = 1200;
const H = 630;

// Color tokens — kept in sync with previews/og-mockups/landing-redesign.html
const CREAM = '#fdfbf7';
const TEXT = '#262626';
const TEXT_SOFT = '#4a4542';
const TEXT_MUTED = '#92828d';
const VIOLET = '#8b5cf6';
const VIOLET_DARK = '#7c3aed';
const MINT_DARK = '#2cc4b0';
const ORANGE = '#ff8c42';
const ICON_MINT = '#3eddc8';

const YELLOW_GRADIENT = 'linear-gradient(160deg, #fbbf24 0%, #ff8c42 50%, #f97316 100%)';
const VIOLET_GRADIENT = 'linear-gradient(160deg, #4c1d95 0%, #7c3aed 50%, #a78bfa 100%)';
const TEAL_GRADIENT = 'linear-gradient(160deg, #1a534e 0%, #1d7f74 50%, #3eddc8 100%)';

export const OG_SIZE = { width: W, height: H } as const;

export interface RenderLandingOgInput {
  locale: Locale;
  headlinePrefix: string;
  headlineHighlight: string;
  headlineSuffix: string;
  subline: string;
}

export function renderLandingOg(input: RenderLandingOgInput): React.ReactElement {
  return (
    <div
      style={{
        width: W,
        height: H,
        display: 'flex',
        position: 'relative',
        background: CREAM,
        overflow: 'hidden',
        fontFamily: 'Inter',
      }}
    >
      {/* Soft radial glows — violet (top-right) + mint (bottom-left) */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: W,
          height: H,
          display: 'flex',
          backgroundImage:
            'radial-gradient(circle at 85% 25%, rgba(167,139,250,0.10) 0%, transparent 45%), radial-gradient(circle at 15% 90%, rgba(62,221,200,0.10) 0%, transparent 45%)',
        }}
      />

      {/* Brand row — top left (icon + wordmark) */}
      <BrandRow />

      {/* Headline + divider + subline — left column, exact Mock D values */}
      <div
        style={{
          position: 'absolute',
          top: 170,
          left: 72,
          maxWidth: 620,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <Headline
          prefix={input.headlinePrefix}
          highlight={input.headlineHighlight}
          suffix={input.headlineSuffix}
        />
        <div
          style={{
            width: 80,
            height: 3,
            background: MINT_DARK,
            borderRadius: 2,
            marginTop: 24,
            marginBottom: 24,
            display: 'flex',
          }}
        />
        <div
          style={{
            fontFamily: 'Lora',
            fontStyle: 'italic',
            fontWeight: 500,
            fontSize: 22,
            color: TEXT_SOFT,
            lineHeight: 1.45,
            maxWidth: 540,
            display: 'flex',
          }}
        >
          {`"${input.subline}"`}
        </div>
      </div>

      {/* URL — bottom left */}
      <div
        style={{
          position: 'absolute',
          bottom: 48,
          left: 72,
          fontSize: 16,
          color: TEXT_MUTED,
          fontWeight: 500,
          letterSpacing: '0.02em',
          display: 'flex',
        }}
      >
        scribomate.ai
      </div>

      {/* Book stack — right side, locale-aware decorative titles */}
      <BookStack locale={input.locale} />
    </div>
  );
}

// Decorative book-cover content. Not piped through i18n — these are
// design-time copy that designers can tune here without touching JSON.
const BOOKS_BY_LOCALE: Record<
  Locale,
  {
    yellow: { title: [string, string]; meta: string };
    teal: { title: [string, string]; meta: string };
    violet: { title: [string, string]; meta: string };
  }
> = {
  de: {
    yellow: { title: ['Der Mond', 'und der Fuchs'], meta: '+ Kapitel 1' },
    teal: { title: ['Bello', 'findet Mut'], meta: '+ Gutenacht' },
    violet: { title: ['Mira und das', 'Sternenschiff'], meta: '+ Abenteuer' },
  },
  en: {
    yellow: { title: ['The Moon', 'and the Fox'], meta: '+ Chapter 1' },
    teal: { title: ['Bello', 'finds Courage'], meta: '+ Bedtime' },
    violet: { title: ['Mira and the', 'Starship'], meta: '+ Adventure' },
  },
};

// ───────────────────────────────────────────────────────────────────────────
// Brand row
// ───────────────────────────────────────────────────────────────────────────

function BrandRow(): React.ReactElement {
  return (
    <div
      style={{
        position: 'absolute',
        top: 56,
        left: 72,
        display: 'flex',
        alignItems: 'center',
      }}
    >
      {/* Scribomate book mark — transparent (no violet tile container) per brand spec.
          Synced with src/app/icon.svg + public/scribomate-mark.svg. */}
      <svg width="40" height="40" viewBox="0 0 32 32" fill="none" style={{ marginRight: 12 }}>
        <path d="M4 8C4 8 6 7 10 7C14 7 16 8 16 8V26C16 26 14 25 10 25C6 25 4 26 4 26V8Z" fill={VIOLET_DARK} />
        <path d="M28 8C28 8 26 7 22 7C18 7 16 8 16 8V26C16 26 18 25 22 25C26 25 28 26 28 26V8Z" fill="#a78bfa" />
        <path d="M16 8.1L16 25.6" stroke="#5b21b6" strokeWidth="0.8" strokeLinecap="round" />
        <path d="M25 3L25.9 6.2L29 7L25.9 7.8L25 11L24.1 7.8L21 7L24.1 6.2Z" fill={ICON_MINT} />
      </svg>
      <div
        style={{
          fontFamily: 'Lora',
          fontWeight: 600,
          fontSize: 32,
          color: VIOLET_DARK,
          letterSpacing: '-0.01em',
          display: 'flex',
        }}
      >
        Scribomate
      </div>
    </div>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// Headline — two explicit lines (Satori-friendly)
// ───────────────────────────────────────────────────────────────────────────

function Headline({
  prefix,
  highlight,
  suffix,
}: {
  prefix: string;
  highlight: string;
  suffix: string;
}): React.ReactElement {
  // Mirror Mock D's wrap: the gradient highlight sits INLINE at the end of
  // the last prefix line. `\n` in the prefix is the line-break marker so
  // we can place the inline gradient deterministically (Satori's Lora is
  // wider than the browser's, so natural wrap can't be relied on).
  //
  // Gradient highlight: a flex-row line wrapper + plain text span + gradient
  // span. The gradient span sizes to its text content because flex-row items
  // don't stretch in the main axis, so background-clip:text fills the actual
  // glyph width (no violet-only-no-orange bug).
  const prefixLines = prefix.split('\n');
  return (
    <div
      style={{
        fontFamily: 'Lora',
        fontWeight: 600,
        fontSize: 56,
        lineHeight: 1.08,
        letterSpacing: '-0.02em',
        color: TEXT,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {prefixLines.map((line, i) => {
        const isLast = i === prefixLines.length - 1;
        if (!isLast) {
          return (
            <div key={i} style={{ display: 'flex' }}>
              {line}
            </div>
          );
        }
        // Last prefix line — append inline gradient highlight. Use a flex
        // gap because Satori trims leading/trailing whitespace inside spans,
        // which would weld the gradient onto the previous word.
        return (
          <div key={i} style={{ display: 'flex', gap: '0.28em' }}>
            <span style={{ display: 'flex' }}>{line}</span>
            <span
              style={{
                display: 'flex',
                backgroundImage: `linear-gradient(90deg, ${VIOLET} 0%, ${ORANGE} 100%)`,
                backgroundClip: 'text',
                WebkitBackgroundClip: 'text',
                color: 'transparent',
              }}
            >
              {highlight}
            </span>
          </div>
        );
      })}
      {suffix !== '' && <div style={{ display: 'flex' }}>{suffix}</div>}
    </div>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// Book stack — three rotated books. Container offsets mirror Mock D's
// `.design-d .stack` (right:-20, top:60, width 540 → covers canvas x:680..1220).
// ───────────────────────────────────────────────────────────────────────────

const BOOK_W = 200;
const BOOK_H = 280;

function BookStack({ locale }: { locale: Locale }): React.ReactElement {
  const books = BOOKS_BY_LOCALE[locale];
  return (
    <div
      style={{
        position: 'absolute',
        top: 60,
        right: -20,
        width: 540,
        height: 540,
        display: 'flex',
      }}
    >
      {/* Render order matters — last child sits on top. Mock D uses
          z-index 1/3/2 (yellow/violet/teal), so visually violet covers both
          neighbours. Mirror that by drawing yellow → teal → violet. */}
      <Book
        kind="yellow"
        top={80}
        left={60}
        rotate={-9}
        title={books.yellow.title}
        meta={books.yellow.meta}
      />
      <Book
        kind="teal"
        top={110}
        left={300}
        rotate={10}
        title={books.teal.title}
        meta={books.teal.meta}
      />
      <Book
        kind="violet"
        top={40}
        left={180}
        rotate={3}
        title={books.violet.title}
        meta={books.violet.meta}
      />
    </div>
  );
}

interface BookProps {
  kind: 'yellow' | 'violet' | 'teal';
  top: number;
  left: number;
  rotate: number;
  title: [string, string];
  meta: string;
}

function Book({ kind, top, left, rotate, title, meta }: BookProps): React.ReactElement {
  const background =
    kind === 'yellow' ? YELLOW_GRADIENT : kind === 'violet' ? VIOLET_GRADIENT : TEAL_GRADIENT;

  return (
    <div
      style={{
        position: 'absolute',
        top,
        left,
        width: BOOK_W,
        height: BOOK_H,
        borderRadius: 6,
        background,
        boxShadow: '0 24px 48px -16px rgba(0,0,0,0.25), 0 4px 12px rgba(0,0,0,0.1)',
        overflow: 'hidden',
        display: 'flex',
        transform: `rotate(${rotate}deg)`,
        transformOrigin: 'center',
      }}
    >
      {kind === 'yellow' && <MoonDeco />}
      {kind === 'violet' && <StarDeco />}
      {kind === 'teal' && <PawDeco />}

      {/* Title — flush to the top-left corner. Satori's flex-column +
          justify-content: space-between behaved unreliably here, so absolute
          positioning gives us pixel-exact placement matching Mock D. */}
      <div
        style={{
          position: 'absolute',
          top: 18,
          left: 20,
          right: 20,
          fontFamily: 'Lora',
          fontWeight: 600,
          color: 'white',
          fontSize: 16,
          lineHeight: 1.15,
          zIndex: 3,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <span style={{ display: 'flex' }}>{title[0]}</span>
        <span style={{ display: 'flex' }}>{title[1]}</span>
      </div>
      {/* Meta — flush to the bottom-left corner */}
      <div
        style={{
          position: 'absolute',
          bottom: 18,
          left: 20,
          fontFamily: 'Inter',
          fontSize: 10,
          color: 'rgba(255,255,255,0.75)',
          letterSpacing: '0.16em',
          textTransform: 'uppercase',
          fontWeight: 500,
          zIndex: 3,
          display: 'flex',
        }}
      >
        {meta}
      </div>
    </div>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// Decorations — converted from CSS pseudo-elements to real divs
// ───────────────────────────────────────────────────────────────────────────

function MoonDeco(): React.ReactElement {
  return (
    <>
      {/* Main moon — solid white for visible crescent contrast */}
      <div
        style={{
          position: 'absolute',
          top: 80,
          left: 22,
          width: 110,
          height: 110,
          borderRadius: 55,
          background: '#ffffff',
          display: 'flex',
        }}
      />
      {/* Cutout — book-coloured circle on top → carves the crescent */}
      <div
        style={{
          position: 'absolute',
          top: 72,
          left: 48,
          width: 96,
          height: 96,
          borderRadius: 48,
          background: YELLOW_GRADIENT,
          display: 'flex',
          zIndex: 1,
        }}
      />
    </>
  );
}

function StarDeco(): React.ReactElement {
  // Inline SVG instead of the ✦ glyph because neither Lora nor Inter ships
  // that codepoint and Satori — unlike the browser — has no system-font
  // fallback. Slender 4-pointed star with concave sides.
  return (
    <div
      style={{
        position: 'absolute',
        top: 90,
        right: 26,
        width: 64,
        height: 64,
        display: 'flex',
      }}
    >
      <svg width="64" height="64" viewBox="0 0 64 64" fill="none">
        <path
          d="M32 2 Q33 30 62 32 Q33 34 32 62 Q31 34 2 32 Q31 30 32 2 Z"
          fill="rgba(255,255,255,0.7)"
        />
      </svg>
    </div>
  );
}

function PawDeco(): React.ReactElement {
  const toeColor = 'rgba(255,255,255,0.95)';
  const TOE_W = 22;
  const TOE_H = 32;
  // Wrapper provides a clean positioning context for the 4 absolute children
  // (Satori drops siblings rendered straight from a fragment). The wrapper
  // uses left/right positioning for the toes — Satori is fine with `right`
  // on the wrapper level, but the rotated toes get unreliable layout when
  // the rotation pivot is computed against a `right`-anchored box. Using
  // `left` for the rotated side toes avoids that bug.
  return (
    <div
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: BOOK_W,
        height: BOOK_H,
        display: 'flex',
        zIndex: 2,
      }}
    >
      {/* Main pad — kidney-shape border-radius (matches Mock D exactly). */}
      <div
        style={{
          position: 'absolute',
          top: 110,
          left: 118,
          width: 44,
          height: 36,
          borderRadius: '50% 50% 45% 45% / 60% 60% 40% 40%',
          background: toeColor,
          display: 'flex',
        }}
      />
      {/* Centre toe */}
      <div
        style={{
          position: 'absolute',
          top: 74,
          left: 129,
          width: TOE_W,
          height: TOE_H,
          borderRadius: '50%',
          background: toeColor,
          display: 'flex',
        }}
      />
      {/* Left toe — rotated ccw. Sits slightly higher and farther from the
          centre toe so the 3 toes read as distinct ovals (Mock D feel) and
          don't visually merge into a single blob. */}
      <div
        style={{
          position: 'absolute',
          top: 80,
          left: 99,
          width: TOE_W,
          height: TOE_H,
          borderRadius: '50%',
          background: toeColor,
          transform: 'rotate(-22deg)',
          transformOrigin: '50% 50%',
          display: 'flex',
        }}
      />
      {/* Right toe — rotated cw. Pulled slightly closer to centre than the
          symmetric position (would be left: 159) because the book's 10°
          clockwise rotation pushes the right side outward visually. */}
      <div
        style={{
          position: 'absolute',
          top: 78,
          left: 144,
          width: TOE_W,
          height: TOE_H,
          borderRadius: '50%',
          background: toeColor,
          transform: 'rotate(22deg)',
          transformOrigin: '50% 50%',
          display: 'flex',
        }}
      />
    </div>
  );
}
