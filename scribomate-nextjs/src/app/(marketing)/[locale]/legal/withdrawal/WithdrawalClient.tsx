'use client';

/**
 * Widerrufsbelehrung (withdrawal instruction).
 *
 * Rendered generically from `legal.withdrawal` in public/locales/<lang>/landing.json.
 * The public repository ships placeholder texts only: the original wording was
 * written by a lawyer for the operator of the live service and is not licensed
 * for reuse. Insert your own, reviewed legal text before running this anywhere.
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { ScreenLayout } from '@/components/layout';

/** Address block, used both in the instruction and in the model form. */
function AddressBlock() {
  const { t } = useTranslation();
  return (
    <div className="my-6 pl-6 border-l-2 border-violet-500/40 space-y-1 text-text-secondary">
      <p className="font-semibold text-text-primary">{t('legal.withdrawal.addressName')}</p>
      <p>{t('legal.withdrawal.addressStreet')}</p>
      <p>{t('legal.withdrawal.addressCity')}</p>
      <p>{t('legal.withdrawal.addressCountry')}</p>
      <p>{t('legal.withdrawal.addressEmail')}</p>
    </div>
  );
}

/** A blank line the user fills in when printing the form. */
function FormField({ label }: { label: string }) {
  return (
    <div className="space-y-2">
      <p className="text-sm text-text-secondary">{label}</p>
      <div className="h-px bg-border" />
    </div>
  );
}

export default function WithdrawalClient() {
  const { t } = useTranslation();

  return (
    <ScreenLayout>
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0">
        <div className="absolute top-[-10%] right-[-10%] w-[40%] h-[40%] bg-violet-500/5 blur-[120px] rounded-full animate-pulse" />
      </div>

      <main className="container mx-auto px-6 py-16 max-w-4xl relative z-10">
        <div className="text-center mb-16">
          <h1 className="text-5xl md:text-6xl font-serif font-bold bg-gradient-to-b from-text-primary to-text-secondary bg-clip-text text-transparent mb-4 tracking-tight">
            {t('legal.withdrawal.title')}
          </h1>
          <div className="h-[2px] w-24 bg-gradient-to-r from-violet-600 to-cyan-500 mx-auto rounded-full" />
        </div>

        <div className="bg-panel p-10 md:p-16 rounded-[2.5rem] border-2 border-border shadow-2xl space-y-14">
          {/* Date only, no version tag: `legal.version` read "Version 1.2", which
              matched no version this project keeps — CURRENT_TOS_VERSION is a date,
              and the withdrawal notice is not versioned at all. An assurance-shaped
              number without anything behind it is worse than none. */}
          <div className="flex items-center gap-4 text-[10px] font-bold tracking-[0.2em] uppercase text-text-muted">
            <p>{t('legal.lastUpdatedStatic')}</p>
          </div>

          {/* "Widerrufsrecht" (right of withdrawal) */}
          <section className="space-y-4">
            <h2 className="text-2xl font-serif font-bold text-text-primary">
              {t('legal.withdrawal.rightTitle')}
            </h2>
            <p className="text-text-secondary leading-relaxed">
              {t('legal.withdrawal.rightIntro')}
            </p>
            <AddressBlock />
            <p className="text-text-secondary leading-relaxed">
              {t('legal.withdrawal.rightDeclaration')}
            </p>
            <p className="text-text-secondary leading-relaxed">
              {t('legal.withdrawal.rightDeadline')}
            </p>
          </section>

          {/* "Folgen des Widerrufs" (consequences of withdrawal) */}
          <section className="space-y-4">
            <h2 className="text-2xl font-serif font-bold text-text-primary">
              {t('legal.withdrawal.consequencesTitle')}
            </h2>
            <p className="text-text-secondary leading-relaxed">
              {t('legal.withdrawal.consequencesText')}
            </p>
            <p className="text-text-secondary leading-relaxed">
              {t('legal.withdrawal.consequencesLemonSqueezy')}
            </p>
          </section>

          {/* "Erlöschen des Widerrufsrechts" (expiry of the right of withdrawal) */}
          <section className="space-y-4">
            <h2 className="text-2xl font-serif font-bold text-text-primary">
              {t('legal.withdrawal.expiryTitle')}
            </h2>
            <p className="text-text-secondary leading-relaxed">
              {t('legal.withdrawal.expiryIntro')}
            </p>
            <p className="text-text-secondary leading-relaxed">
              {t('legal.withdrawal.expiryConditions')}
            </p>
            <p className="text-text-secondary leading-relaxed">
              {t('legal.withdrawal.expiryCredits')}
            </p>
          </section>

          {/* "Muster-Widerrufsformular" (model withdrawal form) */}
          <section className="space-y-6">
            <h2 className="text-2xl font-serif font-bold text-text-primary">
              {t('legal.withdrawal.formTitle')}
            </h2>
            <p className="text-text-secondary italic leading-relaxed">
              {t('legal.withdrawal.formIntro')}
            </p>

            <div className="p-8 rounded-2xl border-2 border-dashed border-border space-y-6">
              <div>
                <p className="font-semibold text-text-primary">{t('legal.withdrawal.formTo')}</p>
                <AddressBlock />
              </div>

              <p className="text-text-secondary leading-relaxed">
                {t('legal.withdrawal.formDeclaration')}
              </p>

              <div className="space-y-6 pt-2">
                <FormField label={t('legal.withdrawal.formOrderedAt')} />
                <FormField label={t('legal.withdrawal.formName')} />
                <FormField label={t('legal.withdrawal.formAddress')} />
                <FormField label={t('legal.withdrawal.formEmail')} />
                <FormField label={t('legal.withdrawal.formDate')} />
                <FormField label={t('legal.withdrawal.formSignature')} />
              </div>
            </div>
          </section>
        </div>
      </main>
    </ScreenLayout>
  );
}
