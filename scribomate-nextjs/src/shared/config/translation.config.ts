/**
 * Translation Configuration
 *
 * Supported locales for the multi-language translation system.
 * Designed for N languages — add new entries to expand.
 *
 * @since Translation Detail Panel (TR02)
 */

export interface TranslationLocaleConfig {
  code: string;
  label: string;
  labelEn: string;
  flag: string;
}

/**
 * All supported translation locales.
 * Add entries here to support more languages.
 */
export const TRANSLATION_LOCALES: TranslationLocaleConfig[] = [
  { code: 'de', label: 'Deutsch', labelEn: 'German', flag: 'DE' },
  { code: 'en', label: 'English', labelEn: 'English', flag: 'US' },
  { code: 'fr', label: 'Fran\u00e7ais', labelEn: 'French', flag: 'FR' },
  { code: 'es', label: 'Espa\u00f1ol', labelEn: 'Spanish', flag: 'ES' },
  { code: 'it', label: 'Italiano', labelEn: 'Italian', flag: 'IT' },
  { code: 'pt', label: 'Portugu\u00eas', labelEn: 'Portuguese', flag: 'PT' },
];

/**
 * Get locale config by code.
 */
export function getLocaleConfig(code: string): TranslationLocaleConfig | undefined {
  return TRANSLATION_LOCALES.find((l) => l.code === code);
}

/**
 * Get available target locales (all locales minus the native one).
 */
export function getAvailableTargetLocales(nativeLocale: string): TranslationLocaleConfig[] {
  return TRANSLATION_LOCALES.filter((l) => l.code !== nativeLocale);
}

/**
 * Get locale label for display (e.g. "Deutsch" for 'de').
 */
export function getLocaleLabel(code: string): string {
  return getLocaleConfig(code)?.label ?? code.toUpperCase();
}
