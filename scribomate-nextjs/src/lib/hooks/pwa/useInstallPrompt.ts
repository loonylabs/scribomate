'use client';

/**
 * useInstallPrompt — exposes the PWA install state + a way to trigger it.
 *
 * Browser support breakdown:
 *   - Android Chrome / Edge / Samsung Internet: fires `beforeinstallprompt`,
 *     we capture the event and replay it via `promptInstall()`.
 *   - Desktop Chrome: same event, same flow.
 *   - iOS Safari 16.4+: NO `beforeinstallprompt`. User must add to home
 *     screen manually via the Share menu. `promptInstall()` returns
 *     `{ outcome: 'manual-required' }` so callers can show the ios modal.
 *   - iOS Chrome/Firefox: built on WebKit, no install support at all
 *     (Apple restriction). `canInstall === false`.
 *
 * `isInstalled` is true when the app runs in standalone display-mode,
 * which is the case when the user opens the installed PWA from the
 * home screen. While running in standalone mode, banners and install
 * buttons should not render.
 */

import { useCallback, useEffect, useState } from 'react';

export type PwaPlatform = 'android' | 'ios-safari' | 'desktop' | 'other';

export interface UseInstallPromptResult {
  /** True iff `promptInstall()` can do anything meaningful. */
  canInstall: boolean;
  /** True iff the page is currently rendered from an installed PWA shell. */
  isInstalled: boolean;
  /** Detected user-agent class (used to pick the correct prompt flow). */
  platform: PwaPlatform;
  /**
   * Triggers the install flow appropriate for the platform.
   *
   *   - 'accepted' / 'dismissed': native browser prompt finished (Android, desktop)
   *   - 'manual-required': iOS — caller should open the IosInstallModal
   *   - 'unavailable': platform supports nothing (iOS Chrome etc.)
   */
  promptInstall: () => Promise<'accepted' | 'dismissed' | 'manual-required' | 'unavailable'>;
}

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

function detectPlatform(): PwaPlatform {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent;
  const isIOS = /iPad|iPhone|iPod/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  if (isIOS) {
    // iOS Chrome/Firefox report their own UA tokens but use WebKit. We only
    // surface "ios-safari" when the user is actually in Safari — others get
    // 'other' so we don't promise an install flow we can't deliver.
    const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua);
    return isSafari ? 'ios-safari' : 'other';
  }
  if (isAndroid) return 'android';
  return 'desktop';
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia?.('(display-mode: standalone)').matches) return true;
  // iOS-specific check: Safari sets navigator.standalone in standalone PWAs.
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true;
}

export function useInstallPrompt(): UseInstallPromptResult {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [platform, setPlatform] = useState<PwaPlatform>('other');
  const [isInstalled, setIsInstalled] = useState(false);

  useEffect(() => {
    setPlatform(detectPlatform());
    setIsInstalled(detectStandalone());

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  // canInstall: Android+desktop need the captured event; iOS-Safari shows
  // the manual-instructions modal so we always claim canInstall=true for it.
  const canInstall =
    !isInstalled &&
    (deferredPrompt !== null || platform === 'ios-safari');

  const promptInstall = useCallback(async (): Promise<
    'accepted' | 'dismissed' | 'manual-required' | 'unavailable'
  > => {
    if (isInstalled) return 'accepted';
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      return choice.outcome;
    }
    if (platform === 'ios-safari') {
      return 'manual-required';
    }
    return 'unavailable';
  }, [deferredPrompt, isInstalled, platform]);

  return { canInstall, isInstalled, platform, promptInstall };
}
