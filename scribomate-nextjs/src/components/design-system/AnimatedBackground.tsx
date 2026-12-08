'use client';

// src/components/design-system/AnimatedBackground.tsx
import React from 'react';
import { useTheme } from '@/lib/contexts/ThemeContext';

export const AnimatedBackground: React.FC = () => {
  const { mode } = useTheme();

  if (mode === 'light') {
    // Light mode: Very subtle warm tints - almost invisible ambient lighting
    // Note: Main background color comes from body via bg-background token in globals.css
    return (
      <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
        {/* Very subtle warm tint - Top Left */}
        <div
          className="absolute top-[10%] left-[-15%] w-[45%] h-[45%] bg-orange-100 rounded-full mix-blend-multiply filter blur-[150px] opacity-[0.08] animate-pulse"
          style={{ animationDuration: '12s' }}
        />

        {/* Very subtle violet tint - Bottom Right - matches brand */}
        <div
          className="absolute bottom-[-15%] right-[-15%] w-[45%] h-[45%] bg-violet-100 rounded-full mix-blend-multiply filter blur-[150px] opacity-[0.06] animate-pulse"
          style={{ animationDuration: '14s', animationDelay: '2s' }}
        />
      </div>
    );
  }

  // Dark mode: Minimalist atmospheric glow
  return (
    <div className="absolute inset-0 bg-background z-0 overflow-hidden">
      {/* Primary Violet Glow - Pushed down to avoid header clash */}
      <div
        className="absolute top-[15%] left-[-10%] w-[60%] h-[60%] bg-violet-900/10 rounded-full blur-[150px] animate-pulse"
        style={{ animationDuration: '10s' }}
      />

      {/* Secondary Cyan Glow - Bottom Right */}
      <div
        className="absolute bottom-[-10%] right-[-10%] w-[60%] h-[60%] bg-cyan-900/10 rounded-full blur-[150px] animate-pulse"
        style={{ animationDuration: '12s', animationDelay: '1s' }}
      />

      {/* Center Ambient Light - Lowered significantly */}
      <div
        className="absolute bottom-[20%] left-[20%] right-[20%] h-[40%] bg-indigo-900/5 rounded-full blur-[120px] animate-pulse"
        style={{ animationDuration: '15s', animationDelay: '2s' }}
      />
    </div>
  );
};

export default AnimatedBackground;
