/**
 * Multi-Voice V2 — Barrel export for the voice module.
 *
 * Safe to import from via `@/lib/voice` — this module has no cascading
 * test impact (unlike @/lib/api barrel).
 */

export * from './constants';
export * from './types';
export * from './cascadeResolver';
export * from './preflightValidator';
export * from './ranges';
export { useVoicePreview } from './useVoicePreview';
