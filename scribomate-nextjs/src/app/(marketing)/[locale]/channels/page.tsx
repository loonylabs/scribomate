/**
 * /channels overview page — locale-aware Server Component.
 * Lists active channels from cms_channels.
 *
 * @since Story sc05: Channels Integration
 * @updated Story cms04: Rewritten to use DB queries
 * @updated i18n: Locale-prefix routing
 */

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getAdminClient } from '@/lib/supabase/admin';
import { ChannelsOverviewDB } from '@/components/Channels/ChannelsOverviewDB';
import { getServerT } from '@/lib/i18n/server';
import { isValidLocale } from '@/lib/i18n/locale';
import { buildAlternates, ogLocale } from '@/lib/seo/hreflang';
import { OfflineFallbackServer } from '@/components/pwa/OfflineFallback';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: rawLocale } = await params;
  if (!isValidLocale(rawLocale)) return {};

  const t = await getServerT(rawLocale);
  const alternates = buildAlternates({
    pathDe: '/channels',
    pathEn: '/en/channels',
    currentLocale: rawLocale,
  });

  const title = t('channels.meta.title', 'Channels - AI Audio Stories');
  const description = t(
    'channels.meta.description',
    'Free AI-generated audio stories on YouTube & Spotify. Bedtime stories, fairy tales, teen adventures & romance audiobooks.',
  );

  return {
    title,
    description,
    keywords: [
      'AI audio stories',
      'KI Hoerbuecher',
      'bedtime stories YouTube',
      'Gute Nacht Geschichten Spotify',
      'children audiobook',
      'Kinder Hoerbuch',
    ],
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

export default async function ChannelsPage({ params }: Props) {
  const { locale: rawLocale } = await params;
  if (!isValidLocale(rawLocale)) notFound();

  const adminClient = getAdminClient();
  const t = await getServerT(rawLocale);
  const backHref = rawLocale === 'en' ? '/en' : '/';

  let channelRows: Record<string, unknown>[] | null = null;
  try {
    const result = await adminClient
      .from('cms_channels')
      .select(`
        id, name, emoji, title_key, description_key,
        cms_channel_books(id)
      `)
      .eq('is_active', true)
      .order('display_order');
    if (result.error) throw result.error;
    channelRows = (result.data as Record<string, unknown>[] | null) ?? null;
  } catch {
    return (
      <OfflineFallbackServer
        title={t('pwa.offline.fallback.title', 'Not available offline')}
        body={t('pwa.offline.fallback.body', 'This page requires an internet connection.')}
        backLabel={t('pwa.offline.fallback.back', 'Back')}
        backHref={backHref}
      />
    );
  }

  const channels = (channelRows || []).map((row: Record<string, unknown>) => ({
    id: row.id as string,
    name: row.name as string,
    emoji: row.emoji as string,
    titleKey: row.title_key as string,
    descriptionKey: row.description_key as string,
    bookCount: Array.isArray(row.cms_channel_books)
      ? row.cms_channel_books.length
      : 0,
  }));

  return <ChannelsOverviewDB channels={channels} />;
}
