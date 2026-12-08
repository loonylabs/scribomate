import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import ImprintClient from './ImprintClient';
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
    pathDe: '/legal/imprint',
    pathEn: '/en/legal/imprint',
    currentLocale: rawLocale,
  });

  const title = t(
    'legal.imprint.meta.title',
    rawLocale === 'de' ? 'Impressum' : 'Imprint',
  );
  const description = t(
    'legal.imprint.meta.description',
    rawLocale === 'de'
      ? 'Impressum – Platzhalter.'
      : 'Imprint – placeholder.',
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

export default async function ImprintPage({ params }: Props) {
  const { locale: rawLocale } = await params;
  if (!isValidLocale(rawLocale)) notFound();
  return <ImprintClient />;
}
