import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/lib/**/*.{js,ts,jsx,tsx,mdx}',
    './src/design-system/**/*.{js,ts,jsx,tsx}',
  ],
  darkMode: 'class', // Use .dark class strategy for theme switching
  theme: {
    extend: {
      colors: {
        // Semantic color aliases using CSS variables (defined in tokens.css)
        // These are theme-aware and change based on light/dark mode
        background: 'var(--color-background)',
        surface: 'var(--color-surface)',
        panel: 'var(--color-panel)',
        card: 'var(--color-card)',
        highlight: 'var(--color-highlight)',
        'highlight-hover': 'var(--color-highlight-hover)',
        header: 'var(--color-header)',
        glass: 'var(--color-glass)',

        'text-primary': 'var(--color-text-primary)',
        'text-secondary': 'var(--color-text-secondary)',
        'text-muted': 'var(--color-text-muted)',
        'text-inverse': 'var(--color-text-inverse)',
        'text-on-primary': 'var(--color-text-on-primary)',
        'text-on-cta': 'var(--color-text-on-cta)',

        // Brand Colors - The Trio (with hover states)
        primary: 'var(--color-primary)',
        'primary-hover': 'var(--color-primary-hover)',
        cta: 'var(--color-cta)',
        'cta-hover': 'var(--color-cta-hover)',
        secondary: 'var(--color-secondary)',
        'secondary-hover': 'var(--color-secondary-hover)',
        accent: 'var(--color-accent)',
        'accent-hover': 'var(--color-accent-hover)',
        'accent-violet': 'var(--color-primary)',
        'accent-mint': 'var(--color-cta)',

        // Atelier-Tokens — Tinten-Akzente (Dashboard, BookManagementDialog)
        'violet-ink': 'var(--color-violet-ink)',
        'mint-dark': 'var(--color-mint-dark)',
        burgundy: 'var(--color-burgundy)',

        success: 'var(--color-success)',
        danger: 'var(--color-danger)',
        warning: 'var(--color-warning)',
        info: 'var(--color-info)',

        border: 'var(--color-border)',
        'border-subtle': 'var(--color-border-subtle)',
        'border-inset': 'var(--color-border-inset)',

        // Primitive color palette (defined in tokens.css)
        // These colors are consistent across light and dark mode
        violet: {
          50: 'var(--color-violet-50)',
          100: 'var(--color-violet-100)',
          200: 'var(--color-violet-200)',
          300: 'var(--color-violet-300)',
          400: 'var(--color-violet-400)',
          500: 'var(--color-violet-500)',
          600: 'var(--color-violet-600)',
          700: 'var(--color-violet-700)',
          800: 'var(--color-violet-800)',
          900: 'var(--color-violet-900)',
        },

        // Mint (Windsurf-inspired CTA)
        mint: {
          50: 'var(--color-mint-50)',
          100: 'var(--color-mint-100)',
          200: 'var(--color-mint-200)',
          300: 'var(--color-mint-300)',
          400: 'var(--color-mint-400)',
          500: 'var(--color-mint-500)',
          600: 'var(--color-mint-600)',
          700: 'var(--color-mint-700)',
          800: 'var(--color-mint-800)',
          900: 'var(--color-mint-900)',
        },

        // Orange (Pumpkin Spice Accent)
        orange: {
          50: 'var(--color-orange-50)',
          100: 'var(--color-orange-100)',
          200: 'var(--color-orange-200)',
          300: 'var(--color-orange-300)',
          400: 'var(--color-orange-400)',
          500: 'var(--color-orange-500)',
          600: 'var(--color-orange-600)',
          700: 'var(--color-orange-700)',
          800: 'var(--color-orange-800)',
          900: 'var(--color-orange-900)',
        },

        // Warm Gray (for Light Mode warmth)
        warm: {
          50: 'var(--color-warm-50)',
          100: 'var(--color-warm-100)',
          200: 'var(--color-warm-200)',
          300: 'var(--color-warm-300)',
          400: 'var(--color-warm-400)',
          500: 'var(--color-warm-500)',
          600: 'var(--color-warm-600)',
          700: 'var(--color-warm-700)',
          800: 'var(--color-warm-800)',
          900: 'var(--color-warm-900)',
        },

        cyan: {
          50: 'var(--color-cyan-50)',
          100: 'var(--color-cyan-100)',
          200: 'var(--color-cyan-200)',
          300: 'var(--color-cyan-300)',
          400: 'var(--color-cyan-400)',
          500: 'var(--color-cyan-500)',
          600: 'var(--color-cyan-600)',
          700: 'var(--color-cyan-700)',
          800: 'var(--color-cyan-800)',
          900: 'var(--color-cyan-900)',
        },

        pink: {
          50: 'var(--color-pink-50)',
          100: 'var(--color-pink-100)',
          200: 'var(--color-pink-200)',
          300: 'var(--color-pink-300)',
          400: 'var(--color-pink-400)',
          500: 'var(--color-pink-500)',
          600: 'var(--color-pink-600)',
          700: 'var(--color-pink-700)',
          800: 'var(--color-pink-800)',
          900: 'var(--color-pink-900)',
        },

        emerald: {
          50: 'var(--color-emerald-50)',
          100: 'var(--color-emerald-100)',
          200: 'var(--color-emerald-200)',
          300: 'var(--color-emerald-300)',
          400: 'var(--color-emerald-400)',
          500: 'var(--color-emerald-500)',
          600: 'var(--color-emerald-600)',
          700: 'var(--color-emerald-700)',
          800: 'var(--color-emerald-800)',
          900: 'var(--color-emerald-900)',
        },

        red: {
          50: 'var(--color-red-50)',
          100: 'var(--color-red-100)',
          200: 'var(--color-red-200)',
          300: 'var(--color-red-300)',
          400: 'var(--color-red-400)',
          500: 'var(--color-red-500)',
          600: 'var(--color-red-600)',
          700: 'var(--color-red-700)',
          800: 'var(--color-red-800)',
          900: 'var(--color-red-900)',
        },

        amber: {
          50: 'var(--color-amber-50)',
          100: 'var(--color-amber-100)',
          200: 'var(--color-amber-200)',
          300: 'var(--color-amber-300)',
          400: 'var(--color-amber-400)',
          500: 'var(--color-amber-500)',
          600: 'var(--color-amber-600)',
          700: 'var(--color-amber-700)',
          800: 'var(--color-amber-800)',
          900: 'var(--color-amber-900)',
        },

        gray: {
          50: 'var(--color-gray-50)',
          100: 'var(--color-gray-100)',
          200: 'var(--color-gray-200)',
          300: 'var(--color-gray-300)',
          400: 'var(--color-gray-400)',
          500: 'var(--color-gray-500)',
          600: 'var(--color-gray-600)',
          700: 'var(--color-gray-700)',
          800: 'var(--color-gray-800)',
          900: 'var(--color-gray-900)',
        },

        slate: {
          50: 'var(--color-slate-50)',
          100: 'var(--color-slate-100)',
          200: 'var(--color-slate-200)',
          300: 'var(--color-slate-300)',
          400: 'var(--color-slate-400)',
          500: 'var(--color-slate-500)',
          600: 'var(--color-slate-600)',
          700: 'var(--color-slate-700)',
          800: 'var(--color-slate-800)',
          900: 'var(--color-slate-900)',
          950: 'var(--color-slate-950)',
        },

        // Legacy neon colors (for backwards compat)
        'neon-purple': '#8b5cf6',
        'neon-cyan': '#06b6d4',
        'neon-pink': '#ec4899',

        // Dark mode palette (legacy)
        dark: {
          bg: '#050505',
          panel: '#0A0A0A',
          surface: '#121212',
          border: '#27272A',
          highlight: '#18181b',
        },

        // Light mode palette (legacy)
        light: {
          bg: '#FFFFFF',
          paper: '#FAFAF9',
          surface: '#FFFFFF',
          border: '#E5E7EB',
          text: '#111827',
          muted: '#6B7280',
        },

        brand: {
          primary: '#8b5cf6',
          subtle: '#f3e8ff',
          glow: 'rgba(139, 92, 246, 0.15)',
        },
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'system-ui', 'sans-serif'],
        serif: ['var(--font-lora)', 'serif'],
      },
      animation: {
        'spin': 'spin 1s linear infinite',
        'float': 'float 6s ease-in-out infinite',
        'glow': 'glow 2s ease-in-out infinite alternate',
        'fade-in': 'fadeIn 0.2s ease-out',
        'scale-in': 'scaleIn 0.2s ease-out',
        'morph': 'morph 6s ease-in-out infinite',
        'pulse-subtle': 'pulseSubtle 2s ease-in-out infinite',
        'pulse-slow': 'pulseSlow 3s ease-in-out infinite',
        'pulse-ring': 'pulseRing 2s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'nudge-ping': 'nudgePing 1.4s cubic-bezier(0, 0, 0.2, 1) infinite',
        'blob': 'blob 7s infinite',
        'judy-pulse': 'judyPulse 2s ease-in-out infinite',
        'slide-in-right': 'slideInRight 0.3s ease-out',
      },
      keyframes: {
        spin: {
          from: { transform: 'rotate(0deg)' },
          to: { transform: 'rotate(360deg)' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-10px)' },
        },
        glow: {
          from: { filter: 'drop-shadow(0 0 5px rgba(139, 92, 246, 0.4))' },
          to: { filter: 'drop-shadow(0 0 20px rgba(139, 92, 246, 0.8))' },
        },
        fadeIn: {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        scaleIn: {
          from: { opacity: '0', transform: 'scale(0.95)' },
          to: { opacity: '1', transform: 'scale(1)' },
        },
        morph: {
          '0%, 100%': { borderRadius: '60% 40% 30% 70% / 60% 30% 70% 40%' },
          '34%': { borderRadius: '30% 60% 70% 40% / 50% 60% 30% 60%' },
          '67%': { borderRadius: '55% 45% 45% 55% / 60% 50% 50% 60%' },
        },
        pulseSubtle: {
          '0%, 100%': { opacity: '1', transform: 'scale(1)' },
          '50%': { opacity: '0.95', transform: 'scale(1.02)' },
        },
        pulseSlow: {
          '0%, 100%': {
            borderColor: 'rgba(139, 92, 246, 0.5)',
            boxShadow: '0 0 0 0 rgba(139, 92, 246, 0)',
          },
          '50%': {
            borderColor: 'rgba(139, 92, 246, 0.7)',
            boxShadow: '0 0 15px 2px rgba(139, 92, 246, 0.3)',
          },
        },
        pulseRing: {
          '0%, 100%': {
            boxShadow: '0 0 0 2px rgba(139, 92, 246, 0.3), 0 0 0 6px rgba(139, 92, 246, 0.2)',
          },
          '50%': {
            boxShadow: '0 0 0 2px rgba(139, 92, 246, 0.5), 0 0 0 6px rgba(139, 92, 246, 0.3)',
          },
        },
        blob: {
          '0%, 100%': {
            transform: 'translate(0, 0) scale(1)',
          },
          '33%': {
            transform: 'translate(30px, -50px) scale(1.1)',
          },
          '66%': {
            transform: 'translate(-20px, 20px) scale(0.9)',
          },
        },
        judyPulse: {
          '0%, 100%': {
            transform: 'scale(1)',
            boxShadow: '0 0 0 0 rgba(255, 140, 66, 0)',
          },
          '50%': {
            transform: 'scale(1.05)',
            boxShadow: '0 0 0 8px rgba(255, 140, 66, 0.2)',
          },
        },
        nudgePing: {
          '0%': { boxShadow: '0 0 0 0 rgba(139, 92, 246, 0.9)' },
          '60%, 100%': { boxShadow: '0 0 0 10px rgba(139, 92, 246, 0)' },
        },
        slideInRight: {
          from: {
            opacity: '0',
            transform: 'translateX(16px)',
          },
          to: {
            opacity: '1',
            transform: 'translateX(0)',
          },
        },
      },
      backdropBlur: {
        xs: '2px',
      },
      boxShadow: {
        'glow-purple': '0 0 20px rgba(139, 92, 246, 0.4)',
        'glow-cyan': '0 0 20px rgba(6, 182, 212, 0.4)',
        'glow-pink': '0 0 20px rgba(236, 72, 153, 0.4)',
        'glow-mint': '0 0 20px rgba(62, 221, 200, 0.4)',
        'glow-orange': '0 0 20px rgba(255, 140, 66, 0.4)',
        'glow-purple-lg':
          '0 0 20px rgba(139, 92, 246, 0.4), 0 10px 30px rgba(139, 92, 246, 0.2)',
        'glow-cyan-lg':
          '0 0 20px rgba(6, 182, 212, 0.4), 0 10px 30px rgba(6, 182, 212, 0.2)',
        'glow-pink-lg':
          '0 0 20px rgba(236, 72, 153, 0.4), 0 10px 30px rgba(236, 72, 153, 0.2)',
        'glow-mint-lg':
          '0 0 20px rgba(62, 221, 200, 0.4), 0 10px 30px rgba(62, 221, 200, 0.2)',
        'glow-orange-lg':
          '0 0 20px rgba(255, 140, 66, 0.4), 0 10px 30px rgba(255, 140, 66, 0.2)',
        // Inset shadow for card styling (Windsurf-inspired)
        'inset-border': 'inset 0 0 0 1px var(--color-border-inset)',
        'inset-border-hover': 'inset 0 0 0 1px var(--color-border)',
      },
    },
  },
  plugins: [require('@tailwindcss/typography')],
};

export default config;
