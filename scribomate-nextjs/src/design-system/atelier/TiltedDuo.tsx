import React from 'react';

interface TiltedDuoProps<T> {
  items: T[];
  render: (item: T, index: number) => React.ReactNode;
  /** Tilt in degrees (default ±1.4°). Index 0 tilts left, index 1 tilts right. */
  tilt?: number;
}

export function TiltedDuo<T>({ items, render, tilt = 1.4 }: TiltedDuoProps<T>) {
  const left = items[0];
  const right = items[1];
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '1fr 1fr',
        gap: 12,
      }}
    >
      <div
        style={{
          transform: `rotate(${-tilt}deg)`,
          transformOrigin: 'center top',
        }}
      >
        {left !== undefined && render(left, 0)}
      </div>
      <div
        style={{
          transform: `rotate(${tilt}deg)`,
          transformOrigin: 'center top',
        }}
      >
        {right !== undefined && render(right, 1)}
      </div>
    </div>
  );
}
