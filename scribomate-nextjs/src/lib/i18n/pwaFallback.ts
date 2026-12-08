'use client';

/**
 * usePwaT — Race-condition-safe variant of useTranslation for PWA components.
 *
 * Problem this solves:
 *   On slow devices (mobile Chrome PWA standalone, cold boot) the OfflineBanner
 *   and other offline-only-mounted components can mount BEFORE i18next has
 *   finished initialising. With `useSuspense: false` (our config), `useTranslation`
 *   returns `t = (key) => key`, so users see raw keys like
 *   `pwa.offline.banner.title` permanently — once mounted with that broken t,
 *   the component never re-renders to pick up the real t (i18n init-event
 *   firing is not enough to trigger re-render in all browsers).
 *
 * Strategy: hard-code the German + English translations by importing the same
 * pwa.json files that i18next bundles. When react-i18next reports ready=false,
 * fall back to the imported JSON directly. Single source of truth, no
 * duplicated strings.
 *
 * Usage:
 *   const t = usePwaT();
 *   <span>{t('pwa.offline.banner.title')}</span>
 *
 * Works only for keys under the `pwa.*` namespace.
 */

import type { i18n as I18nType } from 'i18next';
import { useTranslation } from 'react-i18next';
import dePwaJson from '@/../public/locales/de/pwa.json';
import enPwaJson from '@/../public/locales/en/pwa.json';

type PwaTable = Record<string, string>;

function flatten(obj: Record<string, unknown>, prefix = ''): PwaTable {
  return Object.entries(obj).reduce<PwaTable>((acc, [k, v]) => {
    const fullKey = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') {
      acc[fullKey] = v;
    } else if (typeof v === 'object' && v !== null) {
      Object.assign(acc, flatten(v as Record<string, unknown>, fullKey));
    }
    return acc;
  }, {});
}

const DE_FALLBACK: PwaTable = flatten(dePwaJson);
const EN_FALLBACK: PwaTable = flatten(enPwaJson);

/** Interpolate {{var}} placeholders using a simple values record. */
function interpolate(template: string, values?: Record<string, unknown>): string {
  if (!values) return template;
  return template.replace(/\{\{\s*([^}\s]+)\s*\}\}/g, (_, k) => {
    const v = values[k];
    return v === undefined || v === null ? '' : String(v);
  });
}

export function getPwaFallback(
  key: string,
  language: string | undefined,
  values?: Record<string, unknown>,
): string {
  const table = language?.toLowerCase().startsWith('en') ? EN_FALLBACK : DE_FALLBACK;
  const raw = table[key];
  if (!raw) return key;
  return interpolate(raw, values);
}

type TOptions = Record<string, unknown> | undefined;

/**
 * Accepts the i18next-style overloads we use in practice:
 *   t(key)
 *   t(key, options)           where options is an interpolation object
 *   t(key, fallbackString)    where the 2nd arg is a literal default string
 *
 * Returns a plain string in all cases (we never need the rich TFunctionResult).
 */
type TArg = TOptions | string;

function splitArgs(arg: TArg | undefined): { fallbackOverride: string | null; options: TOptions } {
  if (typeof arg === 'string') return { fallbackOverride: arg, options: undefined };
  return { fallbackOverride: null, options: arg };
}

/**
 * Race-safe t-function for `pwa.*` keys. Mirrors the i18next t signature
 * subset we use: `t(key)`, `t(key, { interpolation })`, `t(key, 'fallback')`.
 */
export function usePwaT(): (key: string, options?: TArg) => string {
  const { t, ready, i18n } = useTranslation();
  // Defensive: in test harnesses that mock react-i18next, `i18n` may be
  // undefined. Treat that as "ready, default DE" so production-style mocks
  // (`useTranslation: () => ({ t: (k) => k })`) keep working.
  const language = i18n?.language;
  const isReady = ready !== false;

  return (key: string, arg?: TArg) => {
    const { fallbackOverride, options } = splitArgs(arg);

    // Non-pwa key — passthrough to standard t. We use the i18next 3-arg
    // signature `t(key, defaultValue, options)` so test mocks that read the
    // second argument as a literal string keep working as before.
    if (!key.startsWith('pwa.')) {
      if (fallbackOverride !== null) {
        return t(key, fallbackOverride, options as never) as unknown as string;
      }
      return t(key, options as never) as unknown as string;
    }

    // i18n still warming up — hardcoded fallback table, bypass t entirely.
    if (!isReady) {
      return fallbackOverride ?? getPwaFallback(key, language, options);
    }
    // i18n ready — call t with our string fallback as the 2nd positional arg,
    // options as the 3rd. real i18next honours it; trivial mocks return the
    // 2nd arg verbatim which is the string we want anyway.
    const fallback = fallbackOverride ?? getPwaFallback(key, language, options);
    const result = t(key, fallback, options as never) as unknown as string;
    // Defensive: even with `ready=true` we can land in a state where t()
    // returns the key verbatim — observed when a component re-mounts during
    // an online→offline transition before react-i18next has flushed the
    // pwa resources to the store. Without this guard the user sees raw keys
    // like "pwa.offline.banner.title" until the next full app reload.
    // The cheapest signal of a missed lookup is `result === key`; pwa keys
    // are namespaced (`pwa.*`) and never legitimately equal their own value.
    if (result === key) return fallback;
    return result;
  };
}

/**
 * Plain (non-hook) helper for callers outside React (e.g. service-layer toasts
 * triggered from `useOfflineGuardedNavigate`, `handleOfflineFetchError`).
 *
 * Reads the language from the live i18n instance and falls back to the
 * hardcoded table on miss.
 */
export function pwaT(i18nInstance: I18nType, key: string, arg?: TArg): string {
  const { fallbackOverride, options } = splitArgs(arg);
  // Type-erase via unknown — i18next's TFunction is a complex overload set that
  // doesn't widen to a uniform signature. We only ever pass strings here.
  const t = i18nInstance.t.bind(i18nInstance) as unknown as (
    k: string,
    defOrOpts?: string | TOptions,
    opts?: TOptions,
  ) => string;

  if (!key.startsWith('pwa.')) {
    if (fallbackOverride !== null) {
      return t(key, fallbackOverride, options);
    }
    return t(key, options);
  }
  if (!i18nInstance.isInitialized) {
    return fallbackOverride ?? getPwaFallback(key, i18nInstance.language, options);
  }
  const fallback = fallbackOverride ?? getPwaFallback(key, i18nInstance.language, options);
  const result = t(key, fallback, options);
  // Mirror the hook's defensive guard — see usePwaT() above.
  if (result === key) return fallback;
  return result;
}
