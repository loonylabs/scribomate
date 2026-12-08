import React from 'react';

interface WaxSealProps {
  letter?: string;
  size?: number;
  rotate?: number;
  className?: string;
}

// Round wax seal (Mira-Cards "M" letter). Used on the dashboard "Päckchen wartet" ("pack is waiting") snippet.
export function WaxSeal({ letter = 'M', size = 44, rotate = -8, className }: WaxSealProps) {
  return (
    <div
      className={className}
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        background: 'radial-gradient(circle at 32% 30%, #c75a36 0%, #9a3a20 55%, #6e2510 100%)',
        boxShadow:
          '0 4px 8px -2px rgba(60,20,10,.5), inset 0 -3px 6px rgba(40,10,5,.4), inset 0 2px 3px rgba(255,200,170,.4)',
        transform: `rotate(${rotate}deg)`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
      }}
    >
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 2,
          borderRadius: '50%',
          border: '0.5px dashed rgba(255,220,190,.35)',
        }}
      />
      <div
        style={{
          fontFamily: 'Lora, serif',
          fontStyle: 'italic',
          fontWeight: 600,
          fontSize: size * 0.5,
          color: '#fdf2d8',
          textShadow: '0 1px 0 rgba(40,10,5,.5)',
          lineHeight: 1,
          marginTop: -2,
        }}
      >
        {letter}
      </div>
    </div>
  );
}
