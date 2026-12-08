import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import WithdrawalClient from './WithdrawalClient';
import { getServerT } from '@/lib/i18n/server';
import { isValidLocale } from '@/lib/i18n/locale';
import { buildAlternates, ogLocale } from '@/lib/seo/hreflang';

interface Props {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: rawLocale } = await params;
  if (!isValidLocale(rawLocale)) return {};

  const t = await getServerT(rawLocale);
  const alternates = buildAlternates({
    pathDe: '/legal/withdrawal',
    pathEn: '/en/legal/withdrawal',
    currentLocale: rawLocale,
  });

  const title = t('legal.withdrawal.metaTitle', 'Widerrufsbelehrung');
  const description = t(
    'legal.withdrawal.metaDescription',
    'Widerrufsrecht, Folgen des Widerrufs und Muster-Widerrufsformular für Scribomate.',
  );

  return {
    title,
    description,
    alternates,
    openGraph: {
      title,
      description,
      url: alternates.canonical,
      siteName: 'Scribomate',
      locale: ogLocale(rawLocale),
    },
  };
}

export default async function WithdrawalPage({ params }: Props) {
  const { locale: rawLocale } = await params;
  if (!isValidLocale(rawLocale)) notFound();
  return <WithdrawalClient />;
}
