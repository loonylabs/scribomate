import React from 'react';

interface LinedPaperBGProps {
  /** Paper background colour (default amber cream). */
  bg?: string;
  /** Rule colour (default warm amber, 45 % alpha). */
  ruleColor?: string;
  /** Vertical rule spacing (default 26 px). */
  ruleStep?: number;
  /** Distance of the margin line from the left edge (default 38 px). 0 = off. */
  marginX?: number;
  /** Colour of the margin line (default burgundy 55 % alpha). */
  marginColor?: string;
  /** Number of punched holes on the left edge (default 6, 0 = off). */
  holes?: number;
  /** Hole colour (default warm grey). */
  holeBg?: string;
  /** Speckle overlay in the corners. */
  speckle?: boolean;
  /** Vertical offset for the margin line + holes (default 0). Account for the header height. */
  topOffset?: number;
}

/**
 * Ruled Atelier paper — fixed background for entire screens
 * (e.g. the adventure page behind header + narration + verb tray).
 *
 * Does NOT render the rules inside the bottom sheet — `LinedSheetShell`
 * does that with its own geometry.
 *
 * Layers:
 *   1. `position: absolute, inset: 0` — fills the parent completely
 *   2. amber paper background + repeating-linear-gradient rules
 *   3. burgundy margin stroke (left, at `marginX`)
 *   4. row of punched holes on the far left
 *   5. speckle in the corners (top left, bottom right)
 *
 * The parent MUST have `position: relative`.
 */
export function LinedPaperBG({
  bg = '#f3e8c7',
  ruleColor = 'rgba(194,162,106,0.45)',
  ruleStep = 26,
  marginX = 38,
  marginColor = 'rgba(163,90,26,0.55)',
  holes = 6,
  holeBg = '#d5cbb4',
  speckle = true,
  topOffset = 0,
}: LinedPaperBGProps) {
  return (
    <>
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          background: bg,
          backgroundImage: `repeating-linear-gradient(0deg, transparent 0 ${ruleStep - 1}px, ${ruleColor} ${ruleStep - 1}px ${ruleStep}px)`,
          pointerEvents: 'none',
          zIndex: 0,
        }}
      />
      {speckle && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            background:
              'radial-gradient(circle at 14% 18%, rgba(110,33,16,.05), transparent 35%), ' +
              'radial-gradient(circle at 86% 82%, rgba(76,29,149,.07), transparent 40%)',
            zIndex: 0,
          }}
        />
      )}
      {marginX > 0 && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: topOffset,
            bottom: 0,
            left: marginX,
            width: 1.5,
            background: marginColor,
            pointerEvents: 'none',
            zIndex: 0,
          }}
        />
      )}
      {holes > 0 && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: topOffset,
            bottom: 0,
            left: 14,
            width: 12,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-around',
            alignItems: 'center',
            pointerEvents: 'none',
            zIndex: 0,
          }}
        >
          {Array.from({ length: holes }).map((_, i) => (
            <div
              key={i}
              style={{
                width: 12,
                height: 12,
                borderRadius: '50%',
                background: holeBg,
                boxShadow:
                  'inset 0 1px 1px rgba(0,0,0,.22), 0 1px 0 rgba(255,255,255,.5)',
              }}
            />
          ))}
        </div>
      )}
    </>
  );
}
