/**
 * Two-level versioning for the PWA update strategy.
 *
 * APP_VERSION is injected at build time from package.json via next.config.ts
 * (NEXT_PUBLIC_APP_VERSION). In the browser it is the version of the currently
 * loaded JS bundle.
 *
 * MIN_CLIENT_VERSION is hard-coded. The server sends it as the
 * X-Min-Client-Version header on every /api/* response. If the client has a
 * lower APP_VERSION than MIN_CLIENT_VERSION, the apiFetch wrapper triggers
 * the force-update modal.
 *
 * Bump rules:
 * - APP_VERSION: every deploy bumps it (PATCH/MINOR/MAJOR per SemVer)
 * - MIN_CLIENT_VERSION: raise ONLY for breaking changes, otherwise keep the
 *   old value. Never set it higher than APP_VERSION — otherwise the server
 *   locks itself out.
 */

export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? '0.0.0';

export const MIN_CLIENT_VERSION = '0.1.0';

/**
 * SemVer comparison (major.minor.patch). Pre-release tags like "1.0.0-beta.1"
 * are NOT supported — add the `semver` lib later if needed.
 * Returns true if `client` >= `minimum`.
 */
export function isVersionAtLeast(client: string, minimum: string): boolean {
  const parse = (v: string): [number, number, number] => {
    const parts = v.split('.').map((s) => Number.parseInt(s, 10));
    return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
  };
  const [cMaj, cMin, cPat] = parse(client);
  const [mMaj, mMin, mPat] = parse(minimum);
  if (cMaj !== mMaj) return cMaj > mMaj;
  if (cMin !== mMin) return cMin > mMin;
  return cPat >= mPat;
}

/**
 * Current version of the Terms of Service (ToS) / AGB.
 * Checked server-side and recorded in database upon acceptance.
 *
 * Raising this forces every user through a consent dialog on their next visit,
 * so only raise it when the terms change substantively — never for typos or
 * rewording. The privacy policy never needs consent at
 * all; it is information, not agreement.
 *
 * Versions (each a substantive change, so each re-asked for consent):
 * 2026-07-31: revised terms, including the scope of usage rights to
 *   generated content.
 * 2026-08-26: § 8 gained a paragraph on provided material (sound effects,
 *   music, overlays, templates): embedded use only, no separate
 *   redistribution. It has to be in the terms rather than the FAQ for the
 *   restriction to bind the user.
 */
export const CURRENT_TOS_VERSION = '2026-08-26';

