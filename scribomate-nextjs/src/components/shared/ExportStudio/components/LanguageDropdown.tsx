/**
 * LanguageDropdown Component
 *
 * Small dropdown for switching export languages across all export detail views.
 * Shows native locale + translated locales. Disabled locales show a tooltip
 * explaining what's missing (TTS audio, translation text).
 *
 * @since Translation Story 4 (TR04)
 */

'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Globe, ChevronDown, Check } from 'lucide-react';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { getLocaleConfig } from '@/shared/config/translation.config';
import type { AvailableLocale } from '@/lib/utils/translationTimeline.utils';

export interface LanguageDropdownProps {
  /** Currently active locale code (e.g. 'de') */
  activeLocale: string;
  /** Native language of the book */
  nativeLocale: string;
  /** All available locales with readiness info */
  availableLocales: AvailableLocale[];
  /** Callback when locale changes */
  onChange: (locale: string) => void;
}

export function LanguageDropdown({
  activeLocale,
  nativeLocale,
  availableLocales,
  onChange,
}: LanguageDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  // Don't render if there's only the native locale (no translations)
  if (availableLocales.length <= 1) {
    return null;
  }

  const activeConfig = getLocaleConfig(activeLocale);
  const activeLabel = activeConfig?.flag ?? activeLocale.toUpperCase();

  return (
    <div ref={dropdownRef} className="relative">
      <RichTooltip content="Switch language" size="compact">
        <button
          onClick={() => setIsOpen(!isOpen)}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border bg-panel/80 hover:bg-highlight-hover text-text-primary text-sm transition-colors"
        >
          <Globe className="w-3.5 h-3.5" />
          <span className="font-medium">{activeLabel}</span>
          <ChevronDown className={`w-3 h-3 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
        </button>
      </RichTooltip>

      {isOpen && (
        <div className="absolute top-full left-0 mt-1 w-56 rounded-lg border border-border bg-panel shadow-lg z-50 py-1 animate-in fade-in slide-in-from-top-2 duration-150">
          {availableLocales.map((localeInfo) => {
            const config = getLocaleConfig(localeInfo.locale);
            const isActive = localeInfo.locale === activeLocale;
            const isNative = localeInfo.locale === nativeLocale;
            const isDisabled = !localeInfo.ready && !isNative;

            let statusText = '';
            if (isNative) {
              statusText = 'Native';
            } else if (localeInfo.ready) {
              statusText = 'Ready';
            } else if (localeInfo.missingTranslation > 0) {
              statusText = `${localeInfo.missingTranslation} untranslated`;
            } else if (localeInfo.missingTts > 0) {
              statusText = `${localeInfo.missingTts} missing TTS`;
            }

            return (
              <button
                key={localeInfo.locale}
                onClick={() => {
                  if (!isDisabled) {
                    onChange(localeInfo.locale);
                    setIsOpen(false);
                  }
                }}
                disabled={isDisabled}
                className={`w-full flex items-center justify-between px-3 py-2 text-sm transition-colors ${
                  isActive
                    ? 'bg-violet-500/10 text-violet-600 dark:text-violet-400'
                    : isDisabled
                    ? 'text-text-muted cursor-not-allowed opacity-60'
                    : 'text-text-primary hover:bg-highlight-hover'
                }`}
                title={
                  isDisabled
                    ? `${config?.labelEn || localeInfo.locale}: ${statusText}`
                    : undefined
                }
              >
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono w-5">{config?.flag ?? localeInfo.locale.toUpperCase()}</span>
                  <span>{config?.label ?? localeInfo.locale.toUpperCase()}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className={`text-xs ${
                    isNative || localeInfo.ready
                      ? 'text-green-500'
                      : 'text-text-muted'
                  }`}>
                    {statusText}
                  </span>
                  {isActive && <Check className="w-3.5 h-3.5 text-violet-500" />}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
