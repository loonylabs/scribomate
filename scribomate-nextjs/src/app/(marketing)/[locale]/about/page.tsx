import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AboutClient } from './AboutClient';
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
    pathDe: '/about',
    pathEn: '/en/about',
    currentLocale: rawLocale,
  });

  const title = t('about.meta.title');
  const description = t('about.meta.description');

  return {
    title,
    description,
    alternates,
    openGraph: {
      title,
      description,
      type: 'profile',
      url: alternates.canonical,
      siteName: 'Scribomate',
      locale: ogLocale(rawLocale),
    },
  };
}

export default async function AboutPage({ params }: Props) {
  const { locale: rawLocale } = await params;
  if (!isValidLocale(rawLocale)) notFound();
  return <AboutClient />;
}
