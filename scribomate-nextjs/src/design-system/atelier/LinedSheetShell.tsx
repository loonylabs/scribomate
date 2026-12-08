import React from 'react';

interface LinedSheetShellProps {
  children: React.ReactNode;
  /** Ruled paper background (default amber tone). */
  bg?: string;
  /** Rule colour (default warm amber). */
  lineColor?: string;
  /** Rule spacing (default 17 px). */
  ruleStep?: number;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Amber-ruled Atelier sheet — the interior of a Vaul `Drawer.Content`.
 * It is wrapped on the OUTSIDE by `Drawer.Content` (radius + shadow live
 * there, because Vaul needs that DOM node for the snap animation). This shell
 * only provides the ruled background + dashed top border + the speckle overlay.
 */
export function LinedSheetShell({
  children,
  bg = '#faf2d8',
  lineColor = 'rgba(194,162,106,0.4)',
  ruleStep = 17,
  className,
  style,
}: LinedSheetShellProps) {
  return (
    <div
      className={className}
      style={{
        position: 'relative',
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        background: bg,
        backgroundImage: `repeating-linear-gradient(0deg, transparent 0 ${ruleStep - 1}px, ${lineColor} ${ruleStep - 1}px ${ruleStep}px)`,
        borderTop: '1.6px dashed var(--color-violet-ink)',
        borderTopLeftRadius: 14,
        borderTopRightRadius: 14,
        overflow: 'hidden',
        ...style,
      }}
    >
      {/* Subtle warm speckle in upper corners (atelier feel) */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          background:
            'radial-gradient(circle at 25% 12%, rgba(110,33,16,.05), transparent 40%), ' +
            'radial-gradient(circle at 85% 88%, rgba(110,33,16,.04), transparent 40%)',
        }}
      />
      {children}
    </div>
  );
}
