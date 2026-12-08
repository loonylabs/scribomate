import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import FaqClient from './FaqClient';
import { FaqPageJsonLd } from '@/components/seo/FaqPageJsonLd';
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
    pathDe: '/faq',
    pathEn: '/en/faq',
    currentLocale: rawLocale,
  });

  const title = t(
    'faq.meta.title',
    rawLocale === 'de' ? 'FAQ – Häufige Fragen' : 'FAQ – Frequently Asked Questions',
  );
  const description = t(
    'faq.meta.description',
    rawLocale === 'de'
      ? 'Wie funktioniert KI-Bucherstellung? Was kostet Scribomate? Antworten zu KI-Geschichten, Preisen, Credits und Datenschutz.'
      : 'How does AI book creation work? What does Scribomate cost? FAQ about AI story generation, pricing, credits, and data privacy.',
  );

  return {
    title,
    description,
    alternates,
    openGraph: {
      title,
      description,
      type: 'website',
      url: alternates.canonical,
      siteName: 'Scribomate',
      locale: ogLocale(rawLocale),
    },
  };
}

export default async function FAQPage({ params }: Props) {
  const { locale: rawLocale } = await params;
  if (!isValidLocale(rawLocale)) {
    notFound();
  }
  return (
    <>
      <FaqPageJsonLd locale={rawLocale} />
      <FaqClient />
    </>
  );
}
