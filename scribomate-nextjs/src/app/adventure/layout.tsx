'use client';

// Initialize i18n globally for the adventure route group.
//
// Adventure pages live OUTSIDE the (app) group on purpose (the in-game UI
// fills the viewport, no global nav chrome) — but that also means none of
// the (app) layout's providers run here. Without this side-effect import
// the `react-i18next` instance never gets `initReactI18next` called, so
// every `t('key')` returns the raw key. Calls that pass a fallback string
// (`t('key', 'Inventar')`) silently return the fallback; calls without a
// fallback (`t('adventure.minigames.simonSays.title')`) leak the raw key
// to the UI. This single side-effect import is enough — useTranslation
// just needs *some* import path to have evaluated the config module.
import '@/lib/i18n/config';

import type { ReactNode } from 'react';

export default function AdventureLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
