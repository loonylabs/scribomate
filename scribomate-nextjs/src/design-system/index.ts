/**
 * Design System Exports
 *
 * Central export point for all design system tokens and utilities.
 * Import from '@/design-system' for convenient access to design tokens.
 */

// Token exports
export {
  primitiveColors,
  semanticColors,
  typography,
  spacing,
  borderRadius,
  shadows,
  animations,
  componentTokens,
  tokens,
} from './tokens';

// Type exports
export type { Config as TailwindConfig } from 'tailwindcss';

// Re-export the complete tokens object as default
import tokens from './tokens';
export default tokens;
