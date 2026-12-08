import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import { ENABLED_LOCALES } from '@/lib/i18n/locale';

// Import translations — split into feature-based files for maintainability,
// merged back into a single namespace to avoid any runtime changes.
import enCommon from '@/../public/locales/en/common.json';
import enWhiteboard from '@/../public/locales/en/whiteboard.json';
import enBookCreator from '@/../public/locales/en/book-creator.json';
import enSectionCreator from '@/../public/locales/en/section-creator.json';
import enExportStudio from '@/../public/locales/en/export-studio.json';
import enSettings from '@/../public/locales/en/settings.json';
import enLanding from '@/../public/locales/en/landing.json';
import enTranslation from '@/../public/locales/en/translation.json';
import enVoice from '@/../public/locales/en/voice.json';
import enJobs from '@/../public/locales/en/jobs.json';
import enAdventure from '@/../public/locales/en/adventure.json';
import enStoryReader from '@/../public/locales/en/story-reader.json';
import enMiraCards from '@/../public/locales/en/mira-cards.json';
import enPlayer from '@/../public/locales/en/player.json';
import enPwa from '@/../public/locales/en/pwa.json';

import deCommon from '@/../public/locales/de/common.json';
import deWhiteboard from '@/../public/locales/de/whiteboard.json';
import deBookCreator from '@/../public/locales/de/book-creator.json';
import deSectionCreator from '@/../public/locales/de/section-creator.json';
import deExportStudio from '@/../public/locales/de/export-studio.json';
import deSettings from '@/../public/locales/de/settings.json';
import deLanding from '@/../public/locales/de/landing.json';
import deTranslation from '@/../public/locales/de/translation.json';
import deVoice from '@/../public/locales/de/voice.json';
import deJobs from '@/../public/locales/de/jobs.json';
import deAdventure from '@/../public/locales/de/adventure.json';
import deStoryReader from '@/../public/locales/de/story-reader.json';
import deMiraCards from '@/../public/locales/de/mira-cards.json';
import dePlayer from '@/../public/locales/de/player.json';
import dePwa from '@/../public/locales/de/pwa.json';

const enTranslations = {
  ...enCommon, ...enWhiteboard, ...enBookCreator, ...enSectionCreator,
  ...enExportStudio, ...enSettings, ...enLanding, ...enTranslation, ...enVoice, ...enJobs,
  ...enAdventure, ...enStoryReader, ...enMiraCards, ...enPlayer, ...enPwa,
};
const deTranslations = {
  ...deCommon, ...deWhiteboard, ...deBookCreator, ...deSectionCreator,
  ...deExportStudio, ...deSettings, ...deLanding, ...deTranslation, ...deVoice, ...deJobs,
  ...deAdventure, ...deStoryReader, ...deMiraCards, ...dePlayer, ...dePwa,
};

/**
 * Get initial language for SSR/client consistency.
 *
 * Reads in order:
 *   1. URL pathname `/en/...` or `/de/...` (= the user's CURRENT locale)
 *   2. `i18nextLng` cookie (= the user's last-seen locale)
 *   3. undefined → LanguageDetector falls back to navigator/fallbackLng
 *
 * Path takes precedence over cookie because the URL is the source of truth
 * for Marketing pages. Without this, a user landing on `/en/faq` with a
 * stale `i18nextLng=de` cookie would see DE text on an EN page.
 */
function getInitialLanguage(): string | undefined {
  if (typeof window !== 'undefined') {
    // 1. URL-prefix wins.
    const pathFirstSegment = window.location.pathname.split('/').filter(Boolean)[0]?.toLowerCase();
    if (pathFirstSegment === 'en' || pathFirstSegment === 'de') {
      return pathFirstSegment;
    }
    // 2. Cookie fallback.
    const cookieMatch = document.cookie.match(/i18nextLng=([^;]+)/);
    if (cookieMatch) {
      return cookieMatch[1];
    }
  }
  return undefined;
}

/**
 * Set language cookie when language changes.
 * This ensures server can read the language for consistent SSR.
 */
function setLanguageCookie(lng: string) {
  if (typeof document !== 'undefined') {
    // Set cookie with 1 year expiry, accessible to server
    document.cookie = `i18nextLng=${lng};path=/;max-age=31536000;SameSite=Lax`;
  }
}

const initialLanguage = getInitialLanguage();

// Initialize i18next
i18n
  .use(LanguageDetector) // Detect user language
  .use(initReactI18next) // Pass i18n instance to react-i18next
  .init({
    resources: {
      en: {
        translation: enTranslations,
      },
      de: {
        translation: deTranslations,
      },
    },
    // Use cookie language if available for SSR consistency
    lng: initialLanguage,
    fallbackLng: 'de', // Default to German for German market

    // The `navigator` detector below reads the browser language and therefore
    // knows nothing about the locale switch-off. Without this bound, every
    // English-configured environment would get an English app as soon as the
    // cookie is missing. Derived from ENABLED_LOCALES so that bringing English
    // back stays a one-line change in locale.ts with nothing to update here.
    supportedLngs: [...ENABLED_LOCALES],
    debug: process.env.NODE_ENV === 'development',

    interpolation: {
      escapeValue: false, // React already escapes values
    },

    // Language detector options.
    // Cookie is the single source of truth — the proxy (src/proxy.ts) sets
    // i18nextLng based on Accept-Language on the first request, so the
    // server-rendered output and the client always agree (no hydration
    // flash). LocalStorage was removed from order/caches because divergence
    // between cookie and LS produced server-vs-client text mismatches.
    // Path-detector first: when the URL says `/en/...`, use 'en' regardless
    // of cookie state. Falls back to cookie / navigator when no locale-prefix
    // is in the URL (App-area like /dashboard).
    detection: {
      order: ['path', 'cookie', 'navigator'],
      caches: ['cookie'],
      lookupCookie: 'i18nextLng',
      lookupFromPathIndex: 0,
      cookieMinutes: 525600, // 1 year
    },

    // React options
    react: {
      useSuspense: false, // Disable suspense mode for SSR compatibility
    },
  });

// Sync language changes to cookie
i18n.on('languageChanged', (lng) => {
  setLanguageCookie(lng);
});

// Set initial cookie if not present but language was detected
if (initialLanguage) {
  setLanguageCookie(initialLanguage);
} else if (typeof document !== 'undefined' && i18n.language) {
  // Set cookie after detection completes
  setLanguageCookie(i18n.language);
}

export default i18n;
