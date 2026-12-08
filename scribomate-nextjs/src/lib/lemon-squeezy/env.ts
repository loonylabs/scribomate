/**
 * Lemon Squeezy Environment Access
 *
 * Single place where Lemon Squeezy env vars are read. Everything else in this
 * module imports from here — no direct `process.env.LEMONSQUEEZY_*` elsewhere.
 *
 * NAMING:
 * The canonical prefix is `LEMONSQUEEZY_` — no underscore between LEMON and
 * SQUEEZY. Variables set as `LEMON_SQUEEZY_API_KEY`, `LEMON_SQUEEZY_STORE_ID` or
 * `LEMON_SQUEEZY_WEBHOOK_SECRET` are never read: every credential stays silently
 * empty and no purchase can complete.
 * `readEnv` therefore reports the misspelled variant explicitly instead of just
 * saying "not set".
 */

/** Canonical prefix. The underscore variant is a known misspelling, not an alias. */
const MISSPELLED_PREFIX = 'LEMON_SQUEEZY_';

export type LSMode = 'live' | 'test';

/**
 * Read a Lemon Squeezy env var.
 *
 * @param suffix e.g. 'API_KEY' → reads LEMONSQUEEZY_API_KEY (live)
 *                                  or LEMONSQUEEZY_TEST_API_KEY (test)
 */
export function readEnv(suffix: string, mode: LSMode = 'live'): string | undefined {
  const name = mode === 'test' ? `LEMONSQUEEZY_TEST_${suffix}` : `LEMONSQUEEZY_${suffix}`;
  const value = process.env[name];
  if (value) return value;

  // Nothing under the canonical name — check whether the misspelled variant is
  // set, so the error message can name the actual problem.
  const misspelled = process.env[`${MISSPELLED_PREFIX}${suffix}`];
  if (misspelled && mode === 'live') {
    throw new Error(
      `Environment variable "${name}" is not set, but "${MISSPELLED_PREFIX}${suffix}" is. ` +
        `The canonical prefix is LEMONSQUEEZY_ (no underscore after LEMON). ` +
        `Rename the variable in your deployment environment.`
    );
  }

  return undefined;
}

/**
 * Read a required env var, or throw with a message that names the variable.
 */
export function requireEnv(suffix: string, mode: LSMode = 'live'): string {
  const value = readEnv(suffix, mode);
  if (!value) {
    const name = mode === 'test' ? `LEMONSQUEEZY_TEST_${suffix}` : `LEMONSQUEEZY_${suffix}`;
    throw new Error(`Environment variable "${name}" is not set.`);
  }
  return value;
}

/** Env var suffixes required for a mode to be usable. */
const REQUIRED_SUFFIXES = [
  'API_KEY',
  'STORE_ID',
  'WEBHOOK_SECRET',
  'VARIANT_STARTER',
  'VARIANT_CREATOR',
  'VARIANT_PRO',
] as const;

export interface LSConfigCheck {
  mode: LSMode;
  ok: boolean;
  /** Names of variables that are missing entirely. */
  missing: string[];
  /** Names that are only set under the misspelled `LEMON_SQUEEZY_` prefix. */
  misspelled: string[];
}

/**
 * Check whether a mode is fully configured. Never throws — meant for startup
 * diagnostics and health endpoints, where a report beats an exception.
 */
export function checkConfig(mode: LSMode = 'live'): LSConfigCheck {
  const missing: string[] = [];
  const misspelled: string[] = [];

  for (const suffix of REQUIRED_SUFFIXES) {
    const name = mode === 'test' ? `LEMONSQUEEZY_TEST_${suffix}` : `LEMONSQUEEZY_${suffix}`;
    if (process.env[name]) continue;

    if (mode === 'live' && process.env[`${MISSPELLED_PREFIX}${suffix}`]) {
      misspelled.push(name);
    } else {
      missing.push(name);
    }
  }

  return { mode, ok: missing.length === 0 && misspelled.length === 0, missing, misspelled };
}

/**
 * Whether the test-store credentials are present. Admins can only trigger test
 * purchases when this is true.
 */
export function isTestModeAvailable(): boolean {
  return checkConfig('test').ok;
}
