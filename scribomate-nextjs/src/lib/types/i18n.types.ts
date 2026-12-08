/**
 * i18n Type Definitions
 */

export interface Translatable {
  i18nKey: string;
  default?: string;
  params?: Record<string, string | number>;
}
