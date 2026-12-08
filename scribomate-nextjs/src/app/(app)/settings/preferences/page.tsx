'use client';

import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Shield, Sparkles } from 'lucide-react';
import { ScreenLayout } from '@/components/layout';
import { useAuth } from '@/lib/contexts/AuthContext';
import { cn } from '@/lib/utils';
import { getJudyPreferences, updateJudyPreference } from '@/lib/judy';
import { logger } from '@/lib/logging';
import { AudioPreferencesSection } from '@/components/settings/AudioPreferencesSection';

interface ConsentSettings {
  analyticsConsent: boolean;
  marketingConsent: boolean;
  personalizedAdsConsent: boolean;
}

/**
 * Preferences Settings Screen
 * Manage application preferences like privacy, consent, and notifications
 */
export default function PreferencesPage() {
  const { t } = useTranslation();
  const { user } = useAuth();

  const [consent, setConsent] = useState<ConsentSettings>({
    analyticsConsent: false,
    marketingConsent: false,
    personalizedAdsConsent: false,
  });
  const [judyTipsEnabled, setJudyTipsEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Load consent settings and Judy preferences
  useEffect(() => {
    const loadSettings = async () => {
      try {
        // Load consent settings from localStorage
        const stored = localStorage.getItem('consent_settings');
        if (stored) {
          setConsent(JSON.parse(stored));
        }

        // Load Judy preferences from API
        const judyPrefs = await getJudyPreferences();
        setJudyTipsEnabled(judyPrefs.tipsEnabled);
      } catch (error) {
        logger.error('Failed to load settings', { context: 'PreferencesPage', error: String(error) });
      } finally {
        setLoading(false);
      }
    };

    loadSettings();
  }, []);

  // Save consent setting
  const updateConsent = async (key: keyof ConsentSettings, value: boolean) => {
    setSaving(true);
    try {
      const newConsent = { ...consent, [key]: value };
      setConsent(newConsent);
      localStorage.setItem('consent_settings', JSON.stringify(newConsent));
      // In a real app, also save to backend
    } catch (error) {
      logger.error('Failed to save consent', { context: 'PreferencesPage', error: String(error) });
    } finally {
      setSaving(false);
    }
  };

  // Save Judy tips preference
  const updateJudyTips = async (value: boolean) => {
    setSaving(true);
    try {
      setJudyTipsEnabled(value);
      await updateJudyPreference('tipsEnabled', value);
    } catch (error) {
      logger.error('Failed to save Judy preference', { context: 'PreferencesPage', error: String(error) });
      // Revert on error
      setJudyTipsEnabled(!value);
    } finally {
      setSaving(false);
    }
  };

  // Toggle component
  const Toggle = ({
    checked,
    onChange,
    disabled,
  }: {
    checked: boolean;
    onChange: (value: boolean) => void;
    disabled?: boolean;
  }) => (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      disabled={disabled}
      className={cn(
        "relative w-12 h-6 rounded-full transition-all duration-300",
        checked ? "bg-violet-600 shadow-lg shadow-violet-500/20" : "bg-highlight border border-border",
        disabled && "opacity-50 cursor-not-allowed"
      )}
    >
      <span
        className={cn(
          "absolute top-1 left-1 w-4 h-4 rounded-full transition-all duration-300 shadow-sm",
          checked ? "translate-x-6 bg-white" : "bg-text-muted"
        )}
      />
    </button>
  );

  return (
    <ScreenLayout>
      {/* Decorative background glow */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0">
        <div className="absolute top-[-10%] right-[-10%] w-[40%] h-[40%] bg-violet-500/5 blur-[120px] rounded-full animate-pulse" />
      </div>

      <div className="max-w-4xl mx-auto px-6 py-12 relative z-10">
        {/* Header */}
        <div className="mb-12">
          <h1 className="text-5xl md:text-6xl font-serif font-bold bg-gradient-to-b from-text-primary to-text-secondary bg-clip-text text-transparent mb-4 tracking-tight">
            {t('settings.account.preferences.title', 'Preferences')}
          </h1>
          <div className="h-[2px] w-20 bg-gradient-to-r from-violet-600 to-cyan-500 rounded-full mb-6" />
          <p className="text-lg text-text-secondary font-light">
            {t('settings.account.preferences.desc', 'Customize your privacy and application experience')}
          </p>
        </div>

        {/* Privacy & Consent Settings */}
        <div className="mb-12">
          <h2 className="text-xs font-bold tracking-[0.2em] uppercase text-text-muted mb-6 flex items-center gap-3">
            <Shield className="w-4 h-4" />
            {t('settings.preferences.privacy', 'Privacy & Consent')}
          </h2>
          <div className="bg-panel p-8 rounded-3xl border border-border/40 space-y-8 shadow-2xl">
            {/* Analytics Consent */}
            <div className="flex items-center justify-between gap-6">
              <div className="flex-1">
                <h3 className="text-lg font-serif font-bold text-text-primary mb-1">
                  {t('settings.preferences.analyticsConsent', 'Analytics')}
                </h3>
                <p className="text-sm text-text-secondary font-light leading-relaxed">
                  {t('settings.preferences.analyticsDesc', 'Help us improve the authoring experience by sharing anonymous usage data')}
                </p>
              </div>
              <Toggle
                checked={consent.analyticsConsent}
                onChange={(value) => updateConsent('analyticsConsent', value)}
                disabled={loading || saving}
              />
            </div>

            {/* Divider */}
            <div className="h-px bg-border/40 w-full" />

            {/* Marketing Consent */}
            <div className="flex items-center justify-between gap-6">
              <div className="flex-1">
                <h3 className="text-lg font-serif font-bold text-text-primary mb-1">
                  {t('settings.preferences.marketingConsent', 'Marketing Communications')}
                </h3>
                <p className="text-sm text-text-secondary font-light leading-relaxed">
                  {t('settings.preferences.marketingDesc', 'Receive updates about new creative features and promotions')}
                </p>
              </div>
              <Toggle
                checked={consent.marketingConsent}
                onChange={(value) => updateConsent('marketingConsent', value)}
                disabled={loading || saving}
              />
            </div>

            {/* Divider */}
            <div className="h-px bg-border/40 w-full" />

            {/* Personalized Ads */}
            <div className="flex items-center justify-between gap-6">
              <div className="flex-1">
                <h3 className="text-lg font-serif font-bold text-text-primary mb-1">
                  {t('settings.preferences.personalizedAds', 'Personalized Experience')}
                </h3>
                <p className="text-sm text-text-secondary font-light leading-relaxed">
                  {t('settings.preferences.personalizedAdsDesc', 'Allow us to tailor the application experience to your interests')}
                </p>
              </div>
              <Toggle
                checked={consent.personalizedAdsConsent}
                onChange={(value) => updateConsent('personalizedAdsConsent', value)}
                disabled={loading || saving}
              />
            </div>
          </div>
        </div>

        {/* Adventure Audio Settings (Music + SFX, localStorage-backed) */}
        <AudioPreferencesSection />

        {/* Judy Assistant Settings */}
        <div className="mb-12">
          <h2 className="text-xs font-bold tracking-[0.2em] uppercase text-text-muted mb-6 flex items-center gap-3">
            <Sparkles className="w-4 h-4" />
            {t('judy.settings.title', 'Judy Assistant')}
          </h2>
          <div className="bg-panel p-8 rounded-3xl border border-border/40 space-y-8 shadow-2xl">
            <div className="flex items-center justify-between gap-6">
              <div className="flex-1">
                <h3 className="text-lg font-serif font-bold text-text-primary mb-1">
                  {t('judy.settings.tipsEnabled', 'Show Tips')}
                </h3>
                <p className="text-sm text-text-secondary font-light leading-relaxed">
                  {t('judy.settings.tipsDescription', 'Display helpful tips and suggestions from Judy while you write')}
                </p>
              </div>
              <Toggle
                checked={judyTipsEnabled}
                onChange={updateJudyTips}
                disabled={loading || saving}
              />
            </div>
          </div>
        </div>

      </div>
    </ScreenLayout>
  );
}
