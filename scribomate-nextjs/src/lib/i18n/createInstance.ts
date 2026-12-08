/**
 * Creates a fresh i18next instance pre-loaded with all locale resources and
 * initialized to a specific locale. Used by `I18nProviderClient` to render
 * `'use client'` components with the correct URL-locale on the SERVER side
 * (eliminates the ~50ms DE-flash on /en/-pages that the singleton-based
 * config could not avoid).
 *
 * The shape of the resource object mirrors `src/lib/i18n/config.ts` exactly
 * so the runtime t-key surface is identical between the two paths.
 */

import i18next, { type i18n as I18nInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';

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
import enStoryReader from '@/../public/locales/en/story-reader.json';
import enMiraCards from '@/../public/locales/en/mira-cards.json';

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
import deStoryReader from '@/../public/locales/de/story-reader.json';
import deMiraCards from '@/../public/locales/de/mira-cards.json';

import type { Locale } from './locale';

const enTranslations = {
  ...enCommon, ...enWhiteboard, ...enBookCreator, ...enSectionCreator,
  ...enExportStudio, ...enSettings, ...enLanding, ...enTranslation,
  ...enVoice, ...enJobs, ...enStoryReader, ...enMiraCards,
};
const deTranslations = {
  ...deCommon, ...deWhiteboard, ...deBookCreator, ...deSectionCreator,
  ...deExportStudio, ...deSettings, ...deLanding, ...deTranslation,
  ...deVoice, ...deJobs, ...deStoryReader, ...deMiraCards,
};

export function createI18nInstance(lng: Locale): I18nInstance {
  const instance = i18next.createInstance();
  instance.use(initReactI18next).init({
    resources: {
      en: { translation: enTranslations },
      de: { translation: deTranslations },
    },
    lng,
    fallbackLng: 'de',
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
    // No language detector — locale is fixed by the parent (URL-locale).
  });
  return instance;
}
