'use client';

/**
 * /pricing — Router page that forwards to /credit-promo (anonymous) or
 * /credit-packages (authenticated).
 *
 * Locale-aware: forwards to the locale-correct credit-promo URL so EN-users
 * stay on /en/credit-promo instead of falling back to DE.
 */
import { use, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { useAuth } from '@/lib/contexts/AuthContext';
import {
  DEFAULT_LOCALE,
  isValidLocale,
  localizedHref,
  type Locale,
} from '@/lib/i18n/locale';

interface Props {
  params: Promise<{ locale: string }>;
}

export default function PricingPage({ params }: Props) {
  const { locale: rawLocale } = use(params);
  const locale: Locale = isValidLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;
  const { t } = useTranslation();
  const router = useRouter();
  const { user, isLoading } = useAuth();

  useEffect(() => {
    if (isLoading) return;
    if (user) {
      router.replace('/credit-packages');
    } else {
      router.replace(localizedHref('/credit-promo', locale));
    }
  }, [user, isLoading, router, locale]);

  return (
    <ScreenLayout>
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-center">
          <Loader2 className="w-8 h-8 animate-spin text-purple-600 dark:text-purple-400 mx-auto" />
          <p className="mt-4 text-text-secondary">
            {t('pricing.loading', 'Loading pricing...')}
          </p>
        </div>
      </div>
    </ScreenLayout>
  );
}
