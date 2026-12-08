/**
 * Multi-Voice V2 — Localized message resolver for preflight validator errors.
 *
 * The validator (preflightValidator.ts) returns structured `PreflightError`
 * objects with stable codes + interpolation context. The UI uses this helper
 * to resolve them into user-friendly localized strings via i18next.
 *
 * Pattern: pass the `t` function from `useTranslation()` so this helper stays
 * pure and testable (no hidden i18n dependency).
 */

import type { TFunction } from 'i18next';
import type { PreflightError } from './preflightValidator';

/**
 * Format a single preflight error as a localized string.
 *
 * Looks up `voice.preflight.<code>` and interpolates the error's `context`.
 * If the specific code has no translation, falls back to a generic
 * `voice.preflight.unknown` message before the bare code identifier — so a
 * missing key never surfaces as `"EMPTY_SEGMENT"` to an end user.
 */
export function formatPreflightError(
  t: TFunction,
  err: PreflightError,
): string {
  const key = `voice.preflight.${err.code}`;
  const genericFallback = t('voice.preflight.unknown', { defaultValue: err.code });
  return t(key, { ...(err.context ?? {}), defaultValue: genericFallback });
}

/**
 * Format a list of preflight errors for a single toast/banner.
 *
 * Strategy: show the first error in full, append "+ N more issue(s)" counter
 * if there are additional errors. Avoids overwhelming the user with a wall
 * of validation messages while still indicating multiple issues exist.
 */
export function formatPreflightErrors(
  t: TFunction,
  errors: PreflightError[],
): string {
  if (errors.length === 0) return '';
  const first = formatPreflightError(t, errors[0]);
  if (errors.length === 1) return first;
  const more = t('voice.preflight.more', { count: errors.length - 1 });
  return `${first}\n${more}`;
}
