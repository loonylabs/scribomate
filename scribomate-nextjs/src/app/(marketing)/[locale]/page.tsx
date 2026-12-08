import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { LandingPageUnauth } from '@/components/Landing';
import { PROXY_USER_HEADERS } from '@/proxy';
import { getServerT } from '@/lib/i18n/server';
import { isValidLocale } from '@/lib/i18n/locale';
import { buildAlternates, ogLocale } from '@/lib/seo/hreflang';

/**
 * Marketing landing page (Server Component, locale-aware).
 *
 * Behavior matrix (unchanged from pre-i18n):
 *   - anonymous           → render LandingPageUnauth
 *   - approved / admin    → already redirected to /dashboard by proxy.ts
 *   - pending             → render LandingPageUnauth + WaitlistBanner
 *
 * Locale comes from the URL `[locale]` segment (validated by parent layout).
 * Cookie + Server-T are kept in sync by `src/proxy.ts`.
 */

interface Props {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: rawLocale } = await params;
  if (!isValidLocale(rawLocale)) return {};

  const t = await getServerT(rawLocale);
  const alternates = buildAlternates({
    pathDe: '/',
    pathEn: '/en',
    currentLocale: rawLocale,
  });

  const title = t(
    'landing.meta.title',
    rawLocale === 'de'
      ? 'Scribomate – Die Geschichte, die nur für dein Kind gemacht wurde'
      : 'Scribomate – The story made just for your child',
  );
  const description = t(
    'landing.meta.description',
    rawLocale === 'de'
      ? 'Dein Kind als Hauptfigur, in Minuten fertig – illustriert und vorgelesen.'
      : 'Your child as the main character, ready in minutes — illustrated and read aloud.',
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
      images: [
        {
          url: `/api/og/landing/${rawLocale}`,
          width: 1200,
          height: 630,
          alt: 'Scribomate',
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      site: '@scribomate',
      title,
      description,
      images: [`/api/og/landing/${rawLocale}`],
    },
  };
}

export default async function HomePage({ params }: Props) {
  const { locale: rawLocale } = await params;
  if (!isValidLocale(rawLocale)) {
    notFound();
  }

  const h = await headers();
  // user-id present here means pending (approved was redirected by proxy);
  // empty header means anonymous.
  const isPendingUser = !!h.get(PROXY_USER_HEADERS.id);
  return <LandingPageUnauth showWaitlistBanner={isPendingUser} locale={rawLocale} />;
}
