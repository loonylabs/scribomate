import React from 'react';

interface StampProps {
  day: string;     // e.g. "17"
  month: string;   // e.g. "MAI" (caps, 3 letters)
  year: string;    // e.g. "2026"
  /** Pixel-scale multiplier — every dimension and font-size is `base × size`.
      Default 1 (56×66 px). Mock S7a uses 0.72. */
  size?: number;
  /** Rotation in degrees. Default 3. Mock S7a uses 6. */
  rotate?: number;
  className?: string;
}

// Postage stamp with perforated edges. Position: caller wraps in an absolute container.
export function Stamp({ day, month, year, size = 1, rotate = 3, className }: StampProps) {
  const mintDark = 'var(--color-mint-dark)';
  const mintLight = 'var(--color-mint-400)';
  const W = 56 * size;
  const H = 66 * size;
  const pad = 4 * size;
  const innerPad = 3 * size;
  const dayFs = 18 * size;
  const smallFs = 7 * size;
  const dividerW = 18 * size;
  const gap = 2 * size;

  return (
    <div
      className={className}
      style={{
        width: W,
        height: H,
        padding: pad,
        transform: `rotate(${rotate}deg)`,
        boxShadow: '0 4px 8px -2px rgba(0,0,0,.25)',
        background: mintDark,
        backgroundImage: `radial-gradient(circle at ${pad}px ${pad}px, transparent ${2.5 * size}px, ${mintDark} ${3 * size}px)`,
        backgroundSize: `${8 * size}px ${8 * size}px`,
      }}
    >
      <div
        style={{
          width: '100%',
          height: '100%',
          background: mintDark,
          border: '1px dashed rgba(237,252,249,.4)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: innerPad,
        }}
      >
        <div
          style={{
            fontFamily: 'Lora, serif',
            fontStyle: 'italic',
            fontSize: dayFs,
            fontWeight: 500,
            color: mintLight,
            lineHeight: 1,
          }}
        >
          {day}
        </div>
        <div
          style={{
            fontSize: smallFs,
            fontWeight: 700,
            letterSpacing: '0.18em',
            color: mintLight,
            marginTop: gap,
          }}
        >
          {month}
        </div>
        <div
          aria-hidden="true"
          style={{ width: dividerW, height: 1, background: mintLight, margin: `${gap * 2}px 0`, opacity: 0.5 }}
        />
        <div
          style={{
            fontSize: smallFs,
            fontWeight: 700,
            letterSpacing: '0.18em',
            color: 'rgba(237,252,249,.85)',
          }}
        >
          {year}
        </div>
      </div>
    </div>
  );
}
