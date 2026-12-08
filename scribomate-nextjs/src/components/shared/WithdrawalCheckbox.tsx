'use client';

// src/components/shared/WithdrawalCheckbox.tsx
// Widerruf-Checkbox for credit purchases (§ 356 Abs. 5 BGB compliance)
// Must be shown BEFORE every credit purchase - not cacheable

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, ChevronUp, ExternalLink } from 'lucide-react';
import { cn } from '@/lib/utils';

interface WithdrawalCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: boolean;
}

export const WithdrawalCheckbox: React.FC<WithdrawalCheckboxProps> = ({ checked, onChange, error }) => {
  const { t } = useTranslation();
  const [showForm, setShowForm] = useState(false);

  return (
    <div className="space-y-3">
      {/* Main Checkbox */}
      <label className="flex items-start gap-3 cursor-pointer group">
        <div className="relative flex items-center justify-center mt-1">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
            className="sr-only peer"
          />
          <div className={cn(
            "w-5 h-5 border-2 rounded transition-all flex items-center justify-center",
            error
              ? "border-red-500 bg-red-50 dark:bg-red-900/20"
              : checked
                ? "border-orange-600 bg-orange-600"
                : "border-border group-hover:border-orange-400"
          )}>
            {checked && (
              <Check className="w-3.5 h-3.5 text-white" strokeWidth={3} />
            )}
          </div>
        </div>
        <span className={cn(
          "text-sm font-medium",
          error ? "text-red-600 dark:text-red-400" : "text-text-secondary"
        )}>
          {t('legal.consentCheckbox.withdrawalLabel')}
        </span>
      </label>

      {/* Error Message */}
      {error && (
        <p className="text-sm text-red-600 dark:text-red-400 ml-8">
          {t('legal.consentCheckbox.withdrawalRequired')}
        </p>
      )}

      {/* Details */}
      <div className="ml-8 p-3 bg-orange-50 dark:bg-orange-900/20 rounded-lg border border-orange-200 dark:border-orange-800">
        <p className="text-sm text-orange-800 dark:text-orange-200">
          {t('legal.consentCheckbox.withdrawalDetails')}
        </p>
        {/* The full instruction must be retrievable before the purchase is
            concluded (a legal requirement). Opens in a new tab so an in-progress
            checkout is not lost. */}
        <a
          href="/legal/withdrawal"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 mt-2 text-sm font-medium text-orange-700 dark:text-orange-300 underline hover:text-orange-900 dark:hover:text-orange-100 transition-colors"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          {t('legal.consentCheckbox.withdrawalReadFull')}
        </a>
      </div>

      {/* Collapsible Withdrawal Form */}
      <button
        type="button"
        onClick={() => setShowForm(!showForm)}
        className="ml-8 text-sm text-orange-600 dark:text-orange-400 underline hover:text-orange-700 dark:hover:text-orange-300 transition-colors flex items-center gap-1"
      >
        {showForm ? (
          <>
            <ChevronUp className="w-4 h-4" />
            {t('legal.consentCheckbox.withdrawalHideForm')}
          </>
        ) : (
          <>
            <ChevronDown className="w-4 h-4" />
            {t('legal.consentCheckbox.withdrawalShowForm')}
          </>
        )}
      </button>

      {showForm && (
        <div className="ml-8 p-4 bg-panel rounded-lg border border-orange-300 dark:border-orange-700">
          {/* Same source as the public instruction page, so the two cannot
              diverge — the form is part of the statutory wording. */}
          <h4 className="font-bold text-orange-700 dark:text-orange-300 mb-3">
            {t('legal.withdrawal.formTitle')}
          </h4>
          <p className="text-sm text-text-secondary italic mb-3">
            {t('legal.withdrawal.formIntro')}
          </p>
          <div className="space-y-2 text-sm text-text-secondary">
            <p className="font-semibold">{t('legal.withdrawal.formTo')}</p>
            <p>{t('legal.withdrawal.addressName')}</p>
            <p>{t('legal.withdrawal.addressStreet')}</p>
            <p>{t('legal.withdrawal.addressCity')}</p>
            <p>{t('legal.withdrawal.addressCountry')}</p>
            <p>{t('legal.withdrawal.addressEmail')}</p>
            <p className="pt-2">{t('legal.withdrawal.formDeclaration')}</p>
            <p>{t('legal.withdrawal.formOrderedAt')}</p>
            <p>{t('legal.withdrawal.formName')}</p>
            <p>{t('legal.withdrawal.formAddress')}</p>
            <p>{t('legal.withdrawal.formEmail')}</p>
            <p>{t('legal.withdrawal.formDate')}</p>
            <p>{t('legal.withdrawal.formSignature')}</p>
          </div>
        </div>
      )}
    </div>
  );
};

export default WithdrawalCheckbox;
