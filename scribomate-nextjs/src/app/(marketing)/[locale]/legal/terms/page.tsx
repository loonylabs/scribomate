import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import TermsClient from './TermsClient';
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
    pathDe: '/legal/terms',
    pathEn: '/en/legal/terms',
    currentLocale: rawLocale,
  });

  const title = t(
    'legal.terms.meta.title',
    rawLocale === 'de' ? 'AGB – Nutzungsbedingungen' : 'Terms of Service',
  );
  const description = t(
    'legal.terms.meta.description',
    rawLocale === 'de'
      ? 'Faire Nutzungsbedingungen, Credit-System und Nutzerrechte.'
      : 'Scribomate terms of service. Fair usage, credit system, and user rights.',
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

export default async function TermsPage({ params }: Props) {
  const { locale: rawLocale } = await params;
  if (!isValidLocale(rawLocale)) notFound();
  return <TermsClient />;
}
