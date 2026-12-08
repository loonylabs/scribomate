/**
 * Wording the customer agreed to, stored per purchase as evidence.
 *
 * This is a record of what was on screen at the time — not a display string.
 * Never edit an existing version: rows already reference it, and rewriting it
 * would retroactively change what past customers appear to have agreed to.
 * To change the wording, add a new version below and point CURRENT at it.
 *
 * Must stay in sync with `legal.consentCheckbox.withdrawalLabel` and
 * `.withdrawalDetails` in the landing.json of each locale.
 *
 * Moved here from purchase.service.ts on 2026-08-01 so that tests and tooling
 * can reference the exact text rather than retyping it. A test that invents
 * this wording proves nothing about what a real buyer saw.
 */

export const WITHDRAWAL_CONSENT_TEXTS = {
  /** Original wording, in use until 2026-07-31. Kept for historical rows. */
  'v1-2026-01': 'Platzhalter – hier eigene Zustimmungserklärung (Version 1) einsetzen.',

  /** Placeholder: insert your own consent wording. */
  'v2-2026-07': 'Platzhalter – hier eigene Zustimmungserklärung einsetzen.',
} as const;

export const CURRENT_WITHDRAWAL_CONSENT_VERSION = 'v2-2026-07';

export const WITHDRAWAL_CONSENT_TEXT =
  WITHDRAWAL_CONSENT_TEXTS[CURRENT_WITHDRAWAL_CONSENT_VERSION];
