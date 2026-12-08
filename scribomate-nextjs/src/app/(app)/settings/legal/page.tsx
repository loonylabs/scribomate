'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { FileText, Shield, Info, Scale } from 'lucide-react';
import { ScreenLayout } from '@/components/layout';
import { Button } from '@/components/design-system';

/**
 * Legal Settings Screen
 * Displays links to privacy policy, terms, and imprint
 */
export default function LegalSettingsPage() {
  const { t } = useTranslation();
  const router = useRouter();

  return (
    <ScreenLayout>
      <div className="max-w-4xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold bg-gradient-to-r from-indigo-600 via-purple-600 to-cyan-600 dark:from-purple-400 dark:via-pink-400 dark:to-cyan-400 bg-clip-text text-transparent mb-2">
            {t('settings.legal.title', 'Legal Information')}
          </h1>
          <p className="text-text-secondary">
            {t('settings.legal.desc', 'View our legal documents and policies')}
          </p>
        </div>

        {/* Legal Documents */}
        <div className="space-y-6">
          {/* Terms of Service */}
          <div className="bg-panel backdrop-blur-sm p-6 rounded-2xl border border-orange-500/20">
            <div className="flex items-start justify-between mb-4">
              <div className="flex-1">
                <h2 className="text-xl font-semibold text-text-primary mb-2">
                  {t('settings.legal.terms.title', 'Terms of Service')}
                </h2>
                <p className="text-text-secondary">
                  {t('settings.legal.terms.desc', 'Read our terms and conditions for using the service')}
                </p>
              </div>
              <Scale className="w-8 h-8 text-orange-500 flex-shrink-0" />
            </div>
            <Button
              variant="gradientOrange"
              size="lg"
              onClick={() => router.push('/legal/terms')}
            >
              {t('settings.legal.terms.read', 'Read Terms')}
            </Button>
          </div>

          {/* Privacy Policy */}
          <div className="bg-panel backdrop-blur-sm p-6 rounded-2xl border border-purple-500/20">
            <div className="flex items-start justify-between mb-4">
              <div className="flex-1">
                <h2 className="text-xl font-semibold text-text-primary mb-2">
                  {t('settings.legal.privacy.title', 'Privacy Policy')}
                </h2>
                <p className="text-text-secondary">
                  {t('settings.legal.privacy.desc', 'Learn how we collect, use, and protect your data')}
                </p>
              </div>
              <Shield className="w-8 h-8 text-purple-500 flex-shrink-0" />
            </div>
            <Button
              variant="gradientPurple"
              size="lg"
              onClick={() => router.push('/legal/privacy')}
            >
              {t('settings.legal.privacy.read', 'Read Privacy Policy')}
            </Button>
          </div>

          {/* Withdrawal instruction — must remain permanently available to the
              user after purchase (a legal requirement). */}
          <div className="bg-panel backdrop-blur-sm p-6 rounded-2xl border border-orange-500/20">
            <div className="flex items-start justify-between mb-4">
              <div className="flex-1">
                <h2 className="text-xl font-semibold text-text-primary mb-2">
                  {t('settings.legal.withdrawal.title', 'Widerrufsbelehrung')}
                </h2>
                <p className="text-text-secondary">
                  {t(
                    'settings.legal.withdrawal.desc',
                    'Ihr Widerrufsrecht, die Folgen des Widerrufs und das Muster-Widerrufsformular',
                  )}
                </p>
              </div>
              <FileText className="w-8 h-8 text-orange-500 flex-shrink-0" />
            </div>
            <Button
              variant="gradientOrange"
              size="lg"
              onClick={() => router.push('/legal/withdrawal')}
            >
              {t('settings.legal.withdrawal.read', 'Widerrufsbelehrung lesen')}
            </Button>
          </div>

          {/* Imprint */}
          <div className="bg-panel backdrop-blur-sm p-6 rounded-2xl border border-green-500/20">
            <div className="flex items-start justify-between mb-4">
              <div className="flex-1">
                <h2 className="text-xl font-semibold text-text-primary mb-2">
                  {t('settings.legal.imprint.title', 'Imprint')}
                </h2>
                <p className="text-text-secondary">
                  {t('settings.legal.imprint.desc', 'Company information and contact details')}
                </p>
              </div>
              <Info className="w-8 h-8 text-green-500 flex-shrink-0" />
            </div>
            <Button
              variant="success"
              size="lg"
              onClick={() => router.push('/legal/imprint')}
            >
              {t('settings.legal.imprint.view', 'View Imprint')}
            </Button>
          </div>
        </div>

        {/* Information Section */}
        <div className="mt-8 p-6 rounded-xl bg-blue-500/10 border border-blue-500/30">
          <div className="flex gap-4">
            <Shield className="w-8 h-8 text-blue-500 flex-shrink-0" />
            <div>
              <h3 className="text-lg font-semibold text-text-primary mb-2">
                {t('settings.legal.privacyMatters.title', 'Your Privacy Matters')}
              </h3>
              <p className="text-text-secondary text-sm">
                {t('settings.legal.privacyMatters.desc', 'Placeholder – insert your own legal text here.')}
              </p>
            </div>
          </div>
        </div>
      </div>
    </ScreenLayout>
  );
}
