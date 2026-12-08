'use client';

// src/components/design-system/GridPattern.tsx
import React from 'react';
import { useTheme } from '@/lib/contexts/ThemeContext';

export const GridPattern: React.FC = () => {
  const { mode } = useTheme();

  // Different grid colors for light/dark modes
  // Light mode uses Rosy Granite (#92828d) for warm feel
  const gridColor = mode === 'dark'
    ? 'rgba(139, 92, 246, 0.05)' // Purple tint for dark mode
    : 'rgba(146, 130, 141, 0.06)'; // Rosy Granite for warm light mode

  return (
    <div
      className="absolute inset-0 pointer-events-none z-0"
      style={{
        backgroundImage: `
          linear-gradient(${gridColor} 1px, transparent 1px),
          linear-gradient(90deg, ${gridColor} 1px, transparent 1px)
        `,
        backgroundSize: '50px 50px',
      }}
    />
  );
};

export default GridPattern;
