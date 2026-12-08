'use client';

// src/components/SeriesManager/SeriesEpisodesStep.tsx
/**
 * Episode Management step - List, reorder, and manage episodes.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/navigation';
import { useUserRole } from '@/lib/hooks/useUserRole';
import { ListOrdered, Plus } from 'lucide-react';
import { Button } from '@/components/design-system';
import { EpisodeCard } from './EpisodeCard';
import { SEOMetadataModal } from '@/components/shared/ExportStudio/SEOMetadataModal';
import { useSeries } from '@/lib/contexts/SeriesContext';
import { useDeletePreview } from '@/lib/contexts/DeletePreviewContext';
import { useToast } from '@/lib/hooks/useToast';
import { BookSyncService } from '@/lib/services/bookSync.service';
import { apiClient } from '@/lib/services/api.client';

import { useJobPipeline } from '@/lib/hooks/jobs';
import { useModelSelection } from '@/lib/contexts/ModelSelectionContext';
import type { Series, SeriesEpisode, BookSeoMetadata, SocialOverlayMetadata, YoutubeSeoMetadata } from '@/types/series.types';
import type { ScribomateBookData } from '@/types/ScribomateBookData';

import { apiFetch } from '@/lib/api/apiFetch';
interface SeriesEpisodesStepProps {
  series: Series;
  episodes: SeriesEpisode[];
}

export const SeriesEpisodesStep: React.FC<SeriesEpisodesStepProps> = ({
  series,
  episodes,
}) => {
  const { t } = useTranslation();
  const router = useRouter();
  const { isAdmin } = useUserRole();
  const toast = useToast();
  const runPipeline = useJobPipeline();
  const { showDeletePreview } = useDeletePreview();
  const { createEpisode, updateEpisode, deleteEpisode } = useSeries();
  const { getSelectedModel } = useModelSelection();

  // Fetch book titles for linked episodes
  const [bookTitles, setBookTitles] = useState<Record<string, string>>({});

  useEffect(() => {
    const bookIds = episodes
      .map((e) => e.bookId)
      .filter((id): id is string => !!id);

    if (bookIds.length === 0) return;

    let cancelled = false;
    Promise.all(
      bookIds.map((id) =>
        BookSyncService.fetchBook(id)
          .then((book) => [id, book.title] as const)
          .catch(() => null)
      )
    ).then((results) => {
      if (cancelled) return;
      const map: Record<string, string> = {};
      for (const r of results) {
        if (r) map[r[0]] = r[1];
      }
      setBookTitles(map);
    });
    return () => { cancelled = true; };
  }, [episodes]);

  const handleEditTitle = useCallback(async (episode: SeriesEpisode, newTitle: string) => {
    await updateEpisode(series.id, episode.id, { title: newTitle });
    toast.success(t('seriesManager.episodes.titleUpdated', 'Episode title updated'));
  }, [series.id, updateEpisode, t, toast]);

  const handleSyncTitle = useCallback(async (episode: SeriesEpisode) => {
    if (!episode.bookId) return;
    const bookTitle = bookTitles[episode.bookId];
    if (!bookTitle || bookTitle === episode.title) return;
    try {
      await updateEpisode(series.id, episode.id, { title: bookTitle });
      toast.success(t('seriesManager.episodes.titleSynced', 'Episode title updated from book'));
    } catch {
      toast.error(t('seriesManager.episodes.syncError', 'Failed to sync title'));
    }
  }, [series.id, bookTitles, updateEpisode, t, toast]);

  const [generatingEpisodeId, setGeneratingEpisodeId] = useState<string | null>(null);

  // SEO Modal state — per-platform buckets (BookSeoMetadata)
  const [seoModalEpisode, setSeoModalEpisode] = useState<SeriesEpisode | null>(null);
  const [seoData, setSeoData] = useState<BookSeoMetadata | null>(null);
  const [isGeneratingYoutubeSeo, setIsGeneratingYoutubeSeo] = useState(false);
  const [isGeneratingTiktokSeo, setIsGeneratingTiktokSeo] = useState(false);
  const [isGeneratingInstagramSeo, setIsGeneratingInstagramSeo] = useState(false);
  const [isLoadingSeo, setIsLoadingSeo] = useState(false);

  // Load SEO data from the linked book when opening modal
  useEffect(() => {
    if (seoModalEpisode?.bookId) {
      setIsLoadingSeo(true);
      apiFetch(`/api/books/${seoModalEpisode.bookId}`)
        .then((res) => res.json())
        .then((data) => {
          // API returns { success: true, data: { book: {...} } }
          const book = data.data?.book || data.book;
          if (data.success && book) {
            const bookData = book.book_data as ScribomateBookData | null;
            setSeoData(bookData?.book?.seo || null);
          }
        })
        .catch((error) => {
          console.error('Failed to load book SEO data:', error);
        })
        .finally(() => {
          setIsLoadingSeo(false);
        });
    } else if (seoModalEpisode && !seoModalEpisode.bookId) {
      // Episode has no book linked yet
      setSeoData(null);
    }
  }, [seoModalEpisode]);

  const handleOpenSeo = useCallback((episode: SeriesEpisode) => {
    setSeoModalEpisode(episode);
  }, []);

  const handleCloseSeo = useCallback(() => {
    setSeoModalEpisode(null);
    setSeoData(null);
  }, []);

  const handleGenerateYoutubeSeo = useCallback(async (options?: { channelName?: string; footerText?: string }) => {
    if (!seoModalEpisode?.bookId) {
      toast.error(t('seo.noBookLinked', 'Episode has no linked book. Start writing first.'));
      return;
    }

    setIsGeneratingYoutubeSeo(true);
    try {
      const r = await runPipeline<{ seo: YoutubeSeoMetadata }>(
        '/api/ai/seo/book/generate/initiate',
        {
          bookId: seoModalEpisode.bookId,
          episodeId: seoModalEpisode.id,
          model: getSelectedModel('generate-book-seo-metadata'),
          channelName: options?.channelName,
          footerText: options?.footerText,
        },
        'SeriesEpisodesStep.generateYoutubeSeo',
      );

      if (!r.ok) {
        if (r.reason === 'error') toast.error(r.message || t('seo.generateError', 'Failed to generate SEO metadata'));
        return;
      }

      if (r.data.seo) {
        setSeoData((prev) => ({ ...(prev ?? {}), youtube: r.data.seo }));
        toast.successWithQuota(
          t('seo.youtube.generated', 'YouTube SEO generated'),
          { creditsUsed: r.quotaInfo.creditsUsed, creditsRemaining: 0, costInDollars: r.quotaInfo.costDollars ?? 0 },
        );
      }
    } finally {
      setIsGeneratingYoutubeSeo(false);
    }
  }, [seoModalEpisode, t, toast, runPipeline]);

  const handleGenerateTiktokSeo = useCallback(async (options?: { channelName?: string }) => {
    if (!seoModalEpisode?.bookId) {
      toast.error(t('seo.noBookLinked', 'Episode has no linked book. Start writing first.'));
      return;
    }

    setIsGeneratingTiktokSeo(true);
    try {
      const r = await runPipeline<{ seo: SocialOverlayMetadata }>(
        '/api/ai/seo/book/tiktok/initiate',
        {
          bookId: seoModalEpisode.bookId,
          model: getSelectedModel('generate-book-seo-tiktok'),
          channelName: options?.channelName,
        },
        'SeriesEpisodesStep.generateTiktokSeo',
      );

      if (!r.ok) {
        if (r.reason === 'error') toast.error(r.message || t('seo.generateError', 'Failed to generate SEO metadata'));
        return;
      }

      if (r.data.seo) {
        setSeoData((prev) => ({ ...(prev ?? {}), tiktok: r.data.seo }));
        toast.successWithQuota(
          t('seo.tiktok.generated', 'TikTok SEO generated'),
          { creditsUsed: r.quotaInfo.creditsUsed, creditsRemaining: 0, costInDollars: r.quotaInfo.costDollars ?? 0 },
        );
      }
    } finally {
      setIsGeneratingTiktokSeo(false);
    }
  }, [seoModalEpisode, t, toast, runPipeline]);

  const handleGenerateInstagramSeo = useCallback(async (options?: { channelName?: string }) => {
    if (!seoModalEpisode?.bookId) {
      toast.error(t('seo.noBookLinked', 'Episode has no linked book. Start writing first.'));
      return;
    }

    setIsGeneratingInstagramSeo(true);
    try {
      const r = await runPipeline<{ seo: SocialOverlayMetadata }>(
        '/api/ai/seo/book/instagram/initiate',
        {
          bookId: seoModalEpisode.bookId,
          model: getSelectedModel('generate-book-seo-instagram'),
          channelName: options?.channelName,
        },
        'SeriesEpisodesStep.generateInstagramSeo',
      );

      if (!r.ok) {
        if (r.reason === 'error') toast.error(r.message || t('seo.generateError', 'Failed to generate SEO metadata'));
        return;
      }

      if (r.data.seo) {
        setSeoData((prev) => ({ ...(prev ?? {}), instagram: r.data.seo }));
        toast.successWithQuota(
          t('seo.instagram.generated', 'Instagram SEO generated'),
          { creditsUsed: r.quotaInfo.creditsUsed, creditsRemaining: 0, costInDollars: r.quotaInfo.costDollars ?? 0 },
        );
      }
    } finally {
      setIsGeneratingInstagramSeo(false);
    }
  }, [seoModalEpisode, t, toast, runPipeline]);

  const handleSaveSeo = useCallback(async (seo: BookSeoMetadata) => {
    if (!seoModalEpisode?.bookId) return;

    try {
      // Fetch current book data first
      const bookResponse = await apiFetch(`/api/books/${seoModalEpisode.bookId}`);
      const bookResult = await bookResponse.json();

      if (!bookResult.success) {
        throw new Error('Failed to fetch book data');
      }

      const book = bookResult.data?.book || bookResult.book;
      const currentBookData = book.book_data as ScribomateBookData;
      const updatedBookData: ScribomateBookData = {
        ...currentBookData,
        book: {
          ...currentBookData?.book,
          seo,
        },
      };

      // Update book data using PUT (this codepath does not call the PATCH endpoint)
      const response = await apiFetch(`/api/books/${seoModalEpisode.bookId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookData: updatedBookData }),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to save SEO metadata');
      }

      setSeoData(seo);
      toast.success(t('seo.saved', 'SEO metadata saved'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('seo.saveError', 'Failed to save SEO metadata'));
    }
  }, [seoModalEpisode, t, toast]);

  const handleGenerateSummary = useCallback(async (episode: SeriesEpisode) => {
    if (!episode.bookId) return;
    setGeneratingEpisodeId(episode.id);
    try {
      const requestBody = {
        bookId: episode.bookId,
        episodeId: episode.id,
        model: getSelectedModel('generate-book-summary'),
      };

      const r = await runPipeline(
        '/api/ai/book-summary/generate/initiate',
        requestBody,
        'SeriesEpisodesStep.generateSummary',
      );

      if (!r.ok) {
        if (r.reason === 'error') {
          toast.error(r.message || t('seriesManager.episodes.summaryError', 'Failed to generate summary'));
        }
        return;
      }

      toast.success(t('seriesManager.episodes.summaryGenerated', 'Book summary generated'));
      // Refresh episodes to pick up the new episodeData
      await updateEpisode(series.id, episode.id, {});
    } finally {
      setGeneratingEpisodeId(null);
    }
  }, [series.id, updateEpisode, t, toast, runPipeline]);

  const sortedEpisodes = [...episodes].sort(
    (a, b) => a.displayOrder - b.displayOrder || a.episodeNumber - b.episodeNumber
  );

  /** Creates a book for the episode, links it, and returns the book ID.
   *  If the episode already has a book, returns the existing bookId (guard). */
  const createBookForEpisode = useCallback(async (episode: SeriesEpisode): Promise<string> => {
    if (episode.bookId) {
      await BookSyncService.activateBook(episode.bookId);
      return episode.bookId;
    }

    const book = await BookSyncService.createBook(
      episode.title || `Episode ${episode.episodeNumber}`,
      {},
      undefined,
      series.worldId
    );
    await apiClient.put(`/api/books/${book.id}`, { seriesId: series.id });
    await BookSyncService.activateBook(book.id);
    await updateEpisode(series.id, episode.id, {
      bookId: book.id,
      status: 'in_progress',
    });
    return book.id;
  }, [series, updateEpisode]);

  const handleStartEpisode = useCallback(async (episode: SeriesEpisode) => {
    try {
      const bookId = await createBookForEpisode(episode);
      router.push(`/book-creator?bookId=${bookId}`);
    } catch {
      toast.error(t('seriesManager.episodes.startError', 'Failed to start episode'));
    }
  }, [createBookForEpisode, router, t, toast]);

  const handleBrainstormEpisode = useCallback(async (episode: SeriesEpisode) => {
    try {
      const bookId = await createBookForEpisode(episode);
      // Navigate to whiteboard with series context params
      router.push(
        `/whiteboard?bookId=${bookId}&seriesId=${series.id}&episodeId=${episode.id}`
      );
    } catch {
      toast.error(t('seriesManager.episodes.brainstormError', 'Failed to start brainstorming'));
    }
  }, [createBookForEpisode, series.id, router, t, toast]);

  const handleViewBook = useCallback((episode: SeriesEpisode) => {
    if (!episode.bookId) return;

    // If whiteboard was started but extraction not completed, go to whiteboard.
    // Otherwise go to book creator — but only for admins: for everyone else the
    // Book Creator redirects to the dashboard, so the whiteboard (which carries
    // the story pipeline and the export exit) is where their book lives.
    const whiteboardHref =
      `/whiteboard?bookId=${episode.bookId}&seriesId=${series.id}&episodeId=${episode.id}`;

    if (episode.whiteboardSessionId && !episode.episodeData?.extractionComplete) {
      router.push(whiteboardHref);
    } else if (isAdmin) {
      router.push(`/book-creator?bookId=${episode.bookId}`);
    } else {
      router.push(whiteboardHref);
    }
  }, [router, series.id, isAdmin]);

  const handleDeleteEpisode = useCallback(async (episode: SeriesEpisode) => {
    showDeletePreview(
      {
        entityType: 'episode',
        entityId: episode.id,
        entityTitle: episode.title || `Episode ${episode.episodeNumber}`,
        parentId: series.id,
      },
      async (confirmed, cascadeOptions) => {
        if (!confirmed) return;

        try {
          await deleteEpisode(series.id, episode.id, cascadeOptions);
          toast.success(t('seriesManager.episodes.deleted', 'Episode deleted'));
        } catch {
          toast.error(t('seriesManager.episodes.deleteError', 'Failed to delete episode'));
        }
      }
    );
  }, [series.id, deleteEpisode, showDeletePreview, t, toast]);

  const handleAddEpisode = useCallback(async () => {
    try {
      const nextNumber = episodes.length + 1;
      await createEpisode(series.id, `Episode ${nextNumber}`, {
        episodeNumber: nextNumber,
      });
      toast.success(t('seriesManager.episodes.created', 'Episode created'));
    } catch {
      toast.error(t('seriesManager.episodes.createError', 'Failed to create episode'));
    }
  }, [series.id, episodes.length, createEpisode, t, toast]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <ListOrdered className="w-6 h-6 text-accent-violet" />
          <div>
            <h2 className="text-lg font-semibold text-text-primary">
              {t('seriesManager.episodes.title', 'Episodes')}
            </h2>
            <p className="text-sm text-text-secondary">
              {t('seriesManager.episodes.subtitle', 'Manage your episode order and status.')}
              <span className="text-text-muted ml-1">({sortedEpisodes.length})</span>
            </p>
          </div>
        </div>
        <Button variant="cta" size="sm" onClick={handleAddEpisode}>
          <Plus className="w-4 h-4" />
          <span>{t('seriesManager.episodes.add', 'Add Episode')}</span>
        </Button>
      </div>

      {/* Episode List */}
      {sortedEpisodes.length > 0 ? (
        <div className="space-y-2">
          {sortedEpisodes.map((episode) => (
            <EpisodeCard
              key={episode.id}
              episode={episode}
              bookTitle={episode.bookId ? bookTitles[episode.bookId] : undefined}
              onStartEpisode={isAdmin ? handleStartEpisode : undefined}
              onBrainstormEpisode={handleBrainstormEpisode}
              onViewBook={handleViewBook}
              onSyncTitle={handleSyncTitle}
              onEditTitle={handleEditTitle}
              onDelete={handleDeleteEpisode}
              onGenerateSummary={handleGenerateSummary}
              isGeneratingSummary={generatingEpisodeId === episode.id}
              onOpenSeo={handleOpenSeo}
            />
          ))}
        </div>
      ) : (
        <div className="text-center py-12 px-4 rounded-xl border-2 border-dashed border-border">
          <ListOrdered className="w-10 h-10 text-text-muted mx-auto mb-3" />
          <p className="text-sm text-text-muted">
            {t('seriesManager.episodes.empty', 'No episodes yet. Generate ideas or add episodes manually.')}
          </p>
        </div>
      )}

      {/* SEO Metadata Modal - SEO is stored in the linked book (per-platform buckets) */}
      {seoModalEpisode && (
        <SEOMetadataModal
          isOpen={!!seoModalEpisode}
          onClose={handleCloseSeo}
          seoData={seoData}
          entityTitle={seoModalEpisode.title || `Episode ${seoModalEpisode.episodeNumber}`}
          entityId={seoModalEpisode.bookId || seoModalEpisode.id}
          isGeneratingYoutube={isGeneratingYoutubeSeo || isLoadingSeo}
          isGeneratingTiktok={isGeneratingTiktokSeo}
          isGeneratingInstagram={isGeneratingInstagramSeo}
          onGenerateYoutube={seoModalEpisode.bookId ? handleGenerateYoutubeSeo : undefined}
          onGenerateTiktok={seoModalEpisode.bookId ? handleGenerateTiktokSeo : undefined}
          onGenerateInstagram={seoModalEpisode.bookId ? handleGenerateInstagramSeo : undefined}
          onSave={seoModalEpisode.bookId ? handleSaveSeo : undefined}
        />
      )}
    </div>
  );
};
