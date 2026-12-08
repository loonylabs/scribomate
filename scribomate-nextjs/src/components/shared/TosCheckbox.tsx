'use client';

// src/components/shared/TosCheckbox.tsx
// AGB-Checkbox for registration (§ 305 BGB compliance)
// Must be checked before user can proceed with Google OAuth

import React from 'react';
import { Trans, useTranslation } from 'react-i18next';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { extractLocaleFromPath, localizedHref } from '@/lib/i18n/locale';

interface TosCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: boolean;
}

export const TosCheckbox: React.FC<TosCheckboxProps> = ({ checked, onChange, error }) => {
  const { t } = useTranslation();
  const pathname = usePathname() ?? '/';
  const currentLocale = extractLocaleFromPath(pathname);
  const termsHref = localizedHref('/legal/terms', currentLocale);
  const privacyHref = localizedHref('/legal/privacy', currentLocale);

  const flagReopenModal = () => {
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('scribomate-reopen-login', 'true');
    }
  };

  // Link components for Trans interpolation
  const TermsLink = ({ children }: { children?: React.ReactNode }) => (
    <Link
      href={termsHref}
      onClick={flagReopenModal}
      className="text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 underline transition-colors"
    >
      {children}
    </Link>
  );

  const PrivacyLink = ({ children }: { children?: React.ReactNode }) => (
    <Link
      href={privacyHref}
      onClick={flagReopenModal}
      className="text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 underline transition-colors"
    >
      {children}
    </Link>
  );

  return (
    <div className="space-y-2">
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
                ? "border-purple-600 bg-purple-600"
                : "border-border group-hover:border-purple-400"
          )}>
            {checked && (
              <Check className="w-3.5 h-3.5 text-white" strokeWidth={3} />
            )}
          </div>
        </div>
        <span className={cn(
          "text-sm",
          error ? "text-red-600 dark:text-red-400" : "text-text-secondary"
        )}>
          <Trans
            i18nKey="legal.consentCheckbox.tosLabel"
            components={[<TermsLink key="terms" />, <PrivacyLink key="privacy" />]}
          />
        </span>
      </label>
      {error && (
        <p className="text-sm text-red-600 dark:text-red-400 ml-8">
          {t('legal.consentCheckbox.tosRequired')}
        </p>
      )}
    </div>
  );
};

export default TosCheckbox;
