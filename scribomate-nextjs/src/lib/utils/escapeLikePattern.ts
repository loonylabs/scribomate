/**
 * LIKE Pattern Escape Utility
 *
 * Escapes special characters in LIKE pattern queries to prevent
 * SQL pattern injection attacks.
 *
 * Security: Without escaping, user input like '%' or '_' could
 * match unintended records (% = any sequence, _ = any single char).
 *
 * @see Finding F-001 in docs/refactoringplans/04-security-review.md
 */

/**
 * Escapes LIKE pattern special characters in user input
 *
 * PostgreSQL LIKE uses:
 * - % to match any sequence of characters
 * - _ to match any single character
 * - \ as escape character
 *
 * @param input - Raw user input to be used in LIKE pattern
 * @returns Escaped string safe for LIKE queries
 *
 * @example
 * // User searches for "admin%test"
 * const safe = escapeLikePattern("admin%test");
 * // Returns: "admin\\%test"
 * // Query: .ilike(`%${safe}%`) matches literal "admin%test"
 */
export function escapeLikePattern(input: string): string {
  // Escape backslash first (order matters!), then % and _
  return input.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}
