/**
 * Design Tokens - Single Source of Truth
 *
 * This file defines all design tokens used throughout the application.
 * Structure: Primitives → Semantic → Component Level
 *
 * Tokens are organized in a hierarchy:
 * - Primitives: Raw color values, base spacing, base typography
 * - Semantic: Named tokens with meaning (primary, success, danger, etc.)
 * - Component: Component-specific token combinations
 */

// ============================================================================
// PRIMITIVE COLORS
// ============================================================================

export const primitiveColors = {
  // Violet/Purple - Brand Primary
  violet: {
    50: '#f3e8ff',
    100: '#ede9fe',
    200: '#ddd6fe',
    300: '#c4b5fd',
    400: '#a78bfa',
    500: '#a855f7',
    600: '#9333ea',
    700: '#8b5cf6',  // Brand Primary
    800: '#7c3aed',
    900: '#6d28d9',
  },

  // Cyan/Teal - Secondary
  cyan: {
    50: '#ecf9fe',
    100: '#cef3fe',
    200: '#a3e8fc',
    300: '#68ddf9',
    400: '#06b6d4',  // Brand Secondary
    500: '#0891b2',
    600: '#0e7490',
    700: '#155e75',
    800: '#164e63',
    900: '#083344',
  },

  // Pink/Magenta - Accent
  pink: {
    50: '#fdf2f8',
    100: '#fce7f3',
    200: '#fbcfe8',
    300: '#f8b4d8',
    400: '#f472b6',
    500: '#ec4899',  // Brand Accent
    600: '#db2777',
    700: '#be185d',
    800: '#9d174d',
    900: '#831843',
  },

  // Emerald - Success
  emerald: {
    50: '#f0fdf4',
    100: '#dcfce7',
    200: '#bbf7d0',
    300: '#86efac',
    400: '#4ade80',
    500: '#22c55e',
    600: '#16a34a',
    700: '#15803d',
    800: '#166534',
    900: '#145231',
  },

  // Red - Danger/Error
  red: {
    50: '#fef2f2',
    100: '#fee2e2',
    200: '#fecaca',
    300: '#fca5a5',
    400: '#f87171',
    500: '#ef4444',
    600: '#dc2626',
    700: '#b91c1c',
    800: '#991b1b',
    900: '#7f1d1d',
  },

  // Amber/Orange - Warning
  amber: {
    50: '#fffbeb',
    100: '#fef3c7',
    200: '#fde68a',
    300: '#fcd34d',
    400: '#fbbf24',
    500: '#f59e0b',
    600: '#d97706',
    700: '#b45309',
    800: '#92400e',
    900: '#78350f',
  },

  // Gray - Neutral
  gray: {
    50: '#f9fafb',
    100: '#f3f4f6',
    200: '#e5e7eb',
    300: '#d1d5db',
    400: '#9ca3af',
    500: '#6b7280',
    600: '#4b5563',
    700: '#374151',
    800: '#1f2937',
    900: '#111827',
  },

  // Slate - Dark Mode
  slate: {
    50: '#f8fafc',
    100: '#f1f5f9',
    200: '#e2e8f0',
    300: '#cbd5e1',
    400: '#94a3b8',
    500: '#64748b',
    600: '#475569',
    700: '#334155',
    800: '#1e293b',
    900: '#0f172a',
    950: '#020617',
  },

  // Black/White
  black: '#000000',
  white: '#ffffff',
} as const;

// ============================================================================
// SEMANTIC COLORS
// ============================================================================

export const semanticColors = {
  light: {
    // Backgrounds
    background: primitiveColors.white,
    surface: primitiveColors.white,
    panel: primitiveColors.gray[50], // New
    card: primitiveColors.white,
    highlight: primitiveColors.gray[100], // New

    // Text
    text: {
      primary: primitiveColors.gray[900],
      secondary: primitiveColors.gray[700],
      muted: primitiveColors.gray[500],
      inverse: primitiveColors.white,
    },

    // Interactive
    primary: primitiveColors.violet[700],
    secondary: primitiveColors.cyan[400],
    accent: primitiveColors.pink[500],

    // Status
    success: primitiveColors.emerald[600],
    danger: primitiveColors.red[600],
    warning: primitiveColors.amber[500],
    info: primitiveColors.cyan[500],

    // Borders
    border: primitiveColors.gray[200],
    borderSubtle: primitiveColors.gray[100],

    // Overlays
    overlay: 'rgba(0, 0, 0, 0.5)',
  },

  dark: {
    // Backgrounds
    background: '#050505', // True Dark
    surface: '#121212',    // Material Dark
    panel: '#0A0A0A',      // Dark Panel
    card: '#121212',       // Match Surface
    highlight: '#18181b',  // Zinc 900

    // Text
    text: {
      primary: '#f3f4f6', // Gray 100
      secondary: '#9ca3af', // Gray 400
      muted: primitiveColors.gray[500],
      inverse: '#050505',
    },

    // Interactive
    primary: primitiveColors.violet[600],
    secondary: primitiveColors.cyan[400],
    accent: primitiveColors.pink[500],

    // Status
    success: primitiveColors.emerald[500],
    danger: primitiveColors.red[500],
    warning: primitiveColors.amber[400],
    info: primitiveColors.cyan[400],

    // Borders
    border: '#27272A', // Zinc 800
    borderSubtle: 'rgba(39, 39, 42, 0.5)',

    // Overlays
    overlay: 'rgba(0, 0, 0, 0.8)',
  },
} as const;

// ============================================================================
// TYPOGRAPHY TOKENS
// ============================================================================

export const typography = {
  fontFamily: {
    sans: 'var(--font-inter), system-ui, -apple-system, sans-serif',
    serif: 'var(--font-lora), serif',
  },

  fontSize: {
    xs: { size: '12px', lineHeight: '16px' },
    sm: { size: '14px', lineHeight: '20px' },
    base: { size: '16px', lineHeight: '24px' },
    lg: { size: '18px', lineHeight: '28px' },
    xl: { size: '20px', lineHeight: '28px' },
    '2xl': { size: '24px', lineHeight: '32px' },
    '3xl': { size: '30px', lineHeight: '36px' },
    '4xl': { size: '36px', lineHeight: '40px' },
  },

  fontWeight: {
    normal: 400,
    medium: 500,
    semibold: 600,
    bold: 700,
  },
} as const;

// ============================================================================
// SPACING TOKENS
// ============================================================================

export const spacing = {
  0: '0px',
  1: '4px',
  2: '8px',
  3: '12px',
  4: '16px',
  5: '20px',
  6: '24px',
  8: '32px',
  10: '40px',
  12: '48px',
  16: '64px',
  20: '80px',
  24: '96px',
} as const;

// ============================================================================
// BORDER RADIUS TOKENS
// ============================================================================

export const borderRadius = {
  none: '0px',
  sm: '4px',
  md: '6px',
  lg: '8px',
  xl: '12px',
  '2xl': '16px',
  full: '9999px',
} as const;

// ============================================================================
// SHADOW TOKENS
// ============================================================================

export const shadows = {
  light: {
    none: 'none',
    xs: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
    sm: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)',
    md: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)',
    lg: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)',
    xl: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
  },
  dark: {
    none: 'none',
    xs: '0 1px 2px 0 rgba(0, 0, 0, 0.2)',
    sm: '0 1px 3px 0 rgba(0, 0, 0, 0.3), 0 1px 2px 0 rgba(0, 0, 0, 0.2)',
    md: '0 4px 6px -1px rgba(0, 0, 0, 0.4), 0 2px 4px -1px rgba(0, 0, 0, 0.3)',
    lg: '0 10px 15px -3px rgba(0, 0, 0, 0.5), 0 4px 6px -2px rgba(0, 0, 0, 0.3)',
    xl: '0 20px 25px -5px rgba(0, 0, 0, 0.5), 0 10px 10px -5px rgba(0, 0, 0, 0.3)',
  },
  glow: {
    purple: '0 0 20px rgba(139, 92, 246, 0.4)',
    purpleLg: '0 0 20px rgba(139, 92, 246, 0.4), 0 10px 30px rgba(139, 92, 246, 0.2)',
    cyan: '0 0 20px rgba(6, 182, 212, 0.4)',
    cyanLg: '0 0 20px rgba(6, 182, 212, 0.4), 0 10px 30px rgba(6, 182, 212, 0.2)',
    pink: '0 0 20px rgba(236, 72, 153, 0.4)',
    pinkLg: '0 0 20px rgba(236, 72, 153, 0.4), 0 10px 30px rgba(236, 72, 153, 0.2)',
  },
} as const;

// ============================================================================
// ANIMATION TOKENS
// ============================================================================

export const animations = {
  duration: {
    fast: '100ms',
    base: '200ms',
    slow: '300ms',
    slower: '500ms',
  },
  timingFunction: {
    linear: 'linear',
    in: 'cubic-bezier(0.4, 0, 1, 1)',
    out: 'cubic-bezier(0, 0, 0.2, 1)',
    inOut: 'cubic-bezier(0.4, 0, 0.2, 1)',
    easeOutQuart: 'cubic-bezier(0.25, 1, 0.25, 1)',
  },
} as const;

// ============================================================================
// COMPONENT-LEVEL TOKENS
// ============================================================================

export const componentTokens = {
  button: {
    primary: {
      light: {
        bg: primitiveColors.violet[700],
        text: primitiveColors.white,
        border: primitiveColors.violet[700],
        hover: primitiveColors.violet[800],
      },
      dark: {
        bg: primitiveColors.violet[600],
        text: primitiveColors.white,
        border: primitiveColors.violet[600],
        hover: primitiveColors.violet[700],
      },
    },
    secondary: {
      light: {
        bg: primitiveColors.gray[100],
        text: primitiveColors.gray[900],
        border: primitiveColors.gray[300],
        hover: primitiveColors.gray[200],
      },
      dark: {
        bg: primitiveColors.slate[800],
        text: primitiveColors.slate[100],
        border: primitiveColors.slate[700],
        hover: primitiveColors.slate[700],
      },
    },
    ghost: {
      light: {
        bg: 'transparent',
        text: primitiveColors.gray[900],
        border: 'transparent',
        hover: primitiveColors.gray[50],
      },
      dark: {
        bg: 'transparent',
        text: primitiveColors.slate[100],
        border: 'transparent',
        hover: primitiveColors.slate[900],
      },
    },
  },

  card: {
    light: {
      bg: primitiveColors.white,
      border: primitiveColors.gray[200],
      shadow: 'rgba(0, 0, 0, 0.1)',
    },
    dark: {
      bg: primitiveColors.slate[800],
      border: primitiveColors.slate[700],
      shadow: 'rgba(0, 0, 0, 0.3)',
    },
  },

  input: {
    light: {
      bg: primitiveColors.white,
      border: primitiveColors.gray[300],
      text: primitiveColors.gray[900],
      placeholder: primitiveColors.gray[400],
      focus: primitiveColors.violet[600],
    },
    dark: {
      bg: primitiveColors.slate[800],
      border: primitiveColors.slate[700],
      text: primitiveColors.slate[100],
      placeholder: primitiveColors.slate[500],
      focus: primitiveColors.violet[500],
    },
  },
} as const;

// ============================================================================
// EXPORT COMPLETE THEME OBJECT
// ============================================================================

export const tokens = {
  colors: {
    primitives: primitiveColors,
    semantic: semanticColors,
  },
  typography,
  spacing,
  borderRadius,
  shadows,
  animations,
  components: componentTokens,
} as const;

// Export for convenience
export default tokens;
