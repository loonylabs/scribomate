/**
 * Quota / credit system constants — single source of truth.
 *
 * Previously these values were duplicated in 6 places (creditReservation,
 * usage-logger, cost-calculator, ttiQuota, ttvQuota, section-audio/route).
 * Drift between the definitions would produce ledger inconsistencies —
 * e.g. if someone changed $1 == 100_000 credits in one file but not in the
 * others, estimate, worker deduction and display would all yield different
 * values.
 *
 * All files MUST import from here. Local const definitions are technical
 * debt and do not pass code review.
 */

/**
 * Exchange rate: 1 USD = 100,000 internal credits.
 *
 * Used in: LLM credit reservation (creditReservation.ts), TTI cost
 * calculation (ttiQuota.ts), TTV cost calculation (ttvQuota.ts), TTS cost
 * calculation (section-audio + Layer 4 estimators), usage logging
 * (usage-logger.service.ts), display pricing (cost-calculator.service.ts).
 *
 * If this value changes, ALL routes must re-evaluate their estimateCost
 * phase — the drift test in CI catches that automatically.
 */
export const CREDITS_PER_DOLLAR = 100_000;
