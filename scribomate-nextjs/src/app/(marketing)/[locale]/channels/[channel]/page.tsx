/**
 * /channels/[channel] — channel detail page with book grid.
 * Server component that validates the channel and loads books from DB.
 *
 * @since Story sc05: Channels Integration
 * @updated Story cms04: Rewritten to use DB queries
 * @updated i18n: Locale-prefix routing + locale-aware book filtering
 */

import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getAdminClient } from '@/lib/supabase/admin';
import { ChannelDetailClient } from '@/components/Channels/ChannelDetailClient';
import { BreadcrumbJsonLd } from '@/components/seo/BreadcrumbJsonLd';
import { CHANNEL_SEO } from '@/lib/config/channels/channelSeo.config';
import type { CmsChannelRow } from '@/lib/types/cms.types';
import { isValidLocale } from '@/lib/i18n/locale';
import { absoluteUrl, buildAlternates, ogLocale } from '@/lib/seo/hreflang';

interface Props {
  params: Promise<{ locale: string; channel: string }>;
}

async function getChannel(name: string) {
  const adminClient = getAdminClient();

  const { data } = await adminClient
    .from('cms_channels')
    .select('*')
    .eq('name', name)
    .eq('is_active', true)
    .single();

  return data as CmsChannelRow | null;
}

async function getChannelBooks(channelId: string) {
  const adminClient = getAdminClient();

  const { data } = await adminClient
    .from('cms_channel_books')
    .select(`
      id, locale, slug, display_order, public_cover_url, updated_at,
      book:cnt_books!inner (
        id, title, book_data,
        cnt_book_sections (id)
      )
    `)
    .eq('channel_id', channelId)
    .order('display_order');

  if (!data) return [];

  const bookIds = data.map((row: Record<string, unknown>) => {
    const book = row.book as Record<string, unknown>;
    return book.id as string;
  });

  let audioBookIds: Set<string> = new Set();
  if (bookIds.length > 0) {
    const { data: audioJobs } = await adminClient
      .from('sys_jobs_export')
      .select('book_id')
      .in('book_id', bookIds)
      .eq('export_type', 'section-audio')
      .eq('status', 'COMPLETED');

    if (audioJobs) {
      audioBookIds = new Set(
        (audioJobs as { book_id: string }[]).map((j) => j.book_id),
      );
    }
  }

  return data.map((row: Record<string, unknown>) => {
    const book = row.book as Record<string, unknown>;
    const sections = book.cnt_book_sections as { id: string }[] | null;
    return {
      id: row.id as string,
      slug: row.slug as string | null,
      locale: row.locale as string,
      bookTitle: book.title as string,
      sectionCount: sections?.length || 0,
      hasAudio: audioBookIds.has(book.id as string),
      coverUrl: (row.public_cover_url as string | null) ?? null,
      updatedAt: row.updated_at as string,
    };
  });
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: rawLocale, channel } = await params;
  if (!isValidLocale(rawLocale)) {
    return { title: 'Not Found | Scribomate' };
  }
  const channelData = await getChannel(channel);

  if (!channelData) {
    return { title: 'Not Found | Scribomate' };
  }

  const title = `${channel.charAt(0).toUpperCase() + channel.slice(1)} Stories - Channels`;
  const seo = CHANNEL_SEO[channel] || CHANNEL_SEO.kids;

  const alternates = buildAlternates({
    pathDe: `/channels/${channel}`,
    pathEn: `/en/channels/${channel}`,
    currentLocale: rawLocale,
  });

  return {
    title,
    description: rawLocale === 'de' ? seo.de : seo.en,
    keywords: seo.keywords,
    openGraph: {
      title,
      description: rawLocale === 'de' ? seo.de : seo.en,
      type: 'website',
      url: alternates.canonical,
      siteName: 'Scribomate',
      locale: ogLocale(rawLocale),
    },
    alternates,
  };
}

export default async function ChannelDetailPage({ params }: Props) {
  const { locale: rawLocale, channel } = await params;
  if (!isValidLocale(rawLocale)) notFound();

  const channelData = await getChannel(channel);

  if (!channelData) {
    notFound();
  }

  const allBooks = await getChannelBooks(channelData.id);
  // Filter to current locale (Phase 5b will add locale-aware channel metadata too)
  const books = allBooks.filter((b) => b.locale === rawLocale);

  const channelTitle = channel.charAt(0).toUpperCase() + channel.slice(1);
  const breadcrumbBaseUrl = rawLocale === 'de' ? '' : '/en';

  return (
    <>
      <BreadcrumbJsonLd
        items={[
          { name: 'Scribomate', url: absoluteUrl('/') },
          { name: 'Channels', url: absoluteUrl(`${breadcrumbBaseUrl}/channels`) },
          {
            name: channelTitle,
            url: absoluteUrl(`${breadcrumbBaseUrl}/channels/${channel}`),
          },
        ]}
      />
      <ChannelDetailClient
        channelName={channelData.name}
        titleKey={channelData.title_key}
        descriptionKey={channelData.description_key}
        platformLinks={channelData.platform_links as Record<string, string | undefined>}
        accentColor={channelData.accent_color}
        books={books}
      />
    </>
  );
}
