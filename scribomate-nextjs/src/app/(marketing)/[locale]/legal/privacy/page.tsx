import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import PrivacyClient from './PrivacyClient';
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
    pathDe: '/legal/privacy',
    pathEn: '/en/legal/privacy',
    currentLocale: rawLocale,
  });

  const title = t(
    'legal.privacy.meta.title',
    rawLocale === 'de' ? 'Datenschutzerklärung' : 'Privacy Policy',
  );
  const description = t(
    'legal.privacy.meta.description',
    rawLocale === 'de'
      ? 'Datenschutzerklärung – Platzhalter.'
      : 'Privacy policy – placeholder.',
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

export default async function PrivacyPage({ params }: Props) {
  const { locale: rawLocale } = await params;
  if (!isValidLocale(rawLocale)) notFound();
  return <PrivacyClient />;
}
