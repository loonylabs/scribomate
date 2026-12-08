/**
 * SEOMetadataModal — book-level multi-platform SEO modal.
 *
 * Tabs:
 *   - Allgemein: channel name, footer, keyword research, "Generate all" button
 *   - YouTube:   classic YouTube SEO (title, description, tags, filename, TubeBuddy score)
 *   - TikTok:    overlay hook + CTA + caption + 3-5 hashtags (rendered AS TEXT in the video)
 *   - Instagram: overlay hook + CTA + caption + ≤5 hashtags (Instagram hard cap)
 *
 * Each platform tab has its own generate / regenerate button. The "Generate all"
 * button on the Allgemein tab triggers all three platforms in parallel.
 *
 * Save flow: per-tab dirty state → onSave fires with the updated `BookSeoMetadata`.
 * The container is responsible for partial generates (YouTube/TikTok/Instagram)
 * and merging results back into the local edited container.
 *
 * Series-playlist SEO uses a separate `SeriesPlaylistSeoModal` — that's a
 * legacy flat shape and lives outside this multi-platform refactor.
 */

'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Tag, SettingsIcon, Hash, Camera } from 'lucide-react';
import type { BookSeoMetadata, SocialOverlayMetadata, YoutubeSeoMetadata } from '@/types/series.types';
import { TabBar } from '@/components/shared/TabBar/TabBar';
import type { TabConfig } from '@/components/shared/TabBar/types';
import { SeoGeneralTab } from './SEOMetadataModalParts/SeoGeneralTab';
import { SeoYoutubeTab } from './SEOMetadataModalParts/SeoYoutubeTab';
import { SeoSocialTab } from './SEOMetadataModalParts/SeoSocialTab';

type TabKey = 'general' | 'youtube' | 'tiktok' | 'instagram';

/**
 * Pick the bucket with the later `generatedAt`. Used to preserve unsaved
 * local edits when the parent state updates with a fresh Generate result for
 * a different bucket.
 */
function pickFresher<T extends { generatedAt?: string } | undefined>(local: T, external: T): T {
  if (!external) return local;
  if (!local) return external;
  const localTime = local.generatedAt ?? '';
  const externalTime = external.generatedAt ?? '';
  return externalTime > localTime ? external : local;
}

function mergeBookSeoByFreshness(local: BookSeoMetadata, external: BookSeoMetadata): BookSeoMetadata {
  const result: BookSeoMetadata = {};
  const youtube   = pickFresher(local.youtube,   external.youtube);
  const tiktok    = pickFresher(local.tiktok,    external.tiktok);
  const instagram = pickFresher(local.instagram, external.instagram);
  if (youtube)   result.youtube = youtube;
  if (tiktok)    result.tiktok = tiktok;
  if (instagram) result.instagram = instagram;
  return result;
}

/** Language-dependent default footer texts (backlink) */
const FOOTER_DEFAULTS: Record<string, string> = {
  de: 'Erstellt mit Scribomate — https://scribomate.ai',
  en: 'Created with Scribomate — https://scribomate.ai',
};

function getFooterStorageKey(locale: string): string {
  return `seo-footer-text-${locale}`;
}

function loadFooterText(locale: string): string {
  if (typeof window === 'undefined') return FOOTER_DEFAULTS[locale] ?? FOOTER_DEFAULTS.en;
  const stored = localStorage.getItem(getFooterStorageKey(locale));
  if (stored !== null) return stored;
  return FOOTER_DEFAULTS[locale] ?? FOOTER_DEFAULTS.en;
}

export interface SEOMetadataModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Current book SEO container */
  seoData?: BookSeoMetadata | null;
  /** Book title for header */
  entityTitle: string;
  /** Book id for forwarding to API calls (Keyword research panel uses it) */
  entityId: string;
  /** Book language (used for footer-text default per-locale) */
  bookLanguage?: string;
  /** Whether YouTube generation is in progress (controlled externally) */
  isGeneratingYoutube?: boolean;
  /** Whether TikTok generation is in progress */
  isGeneratingTiktok?: boolean;
  /** Whether Instagram generation is in progress */
  isGeneratingInstagram?: boolean;
  /** Trigger YouTube generation (receives optional channelName + footer text) */
  onGenerateYoutube?: (options?: { channelName?: string; footerText?: string }) => void;
  /** Trigger TikTok generation (receives optional channelName) */
  onGenerateTiktok?: (options?: { channelName?: string }) => void;
  /** Trigger Instagram generation (receives optional channelName) */
  onGenerateInstagram?: (options?: { channelName?: string }) => void;
  /** Callback when the user hits Save in any tab — full container merge */
  onSave?: (seo: BookSeoMetadata) => void;
}

export function SEOMetadataModal({
  isOpen,
  onClose,
  seoData,
  entityTitle,
  entityId,
  bookLanguage,
  isGeneratingYoutube = false,
  isGeneratingTiktok = false,
  isGeneratingInstagram = false,
  onGenerateYoutube,
  onGenerateTiktok,
  onGenerateInstagram,
  onSave,
}: SEOMetadataModalProps) {
  const { t } = useTranslation();

  const effectiveLocale: string = bookLanguage ?? 'de';

  const [activeTab, setActiveTab] = useState<TabKey>('general');
  const [editedSeo, setEditedSeo] = useState<BookSeoMetadata>({});
  const [dirtyTabs, setDirtyTabs] = useState<Record<'youtube' | 'tiktok' | 'instagram', boolean>>({
    youtube: false,
    tiktok: false,
    instagram: false,
  });

  // Channel name for brand SEO (persisted via localStorage)
  const [channelName, setChannelName] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('seo-channel-name') || 'Scribomate Kids';
    }
    return 'Scribomate Kids';
  });

  const handleChannelNameChange = useCallback((value: string) => {
    setChannelName(value);
    if (typeof window !== 'undefined') {
      localStorage.setItem('seo-channel-name', value);
    }
  }, []);

  // Footer text (backlink) — persisted per language in localStorage
  const [footerText, setFooterText] = useState<string>(() => loadFooterText(effectiveLocale));

  useEffect(() => {
    setFooterText(loadFooterText(effectiveLocale));
  }, [effectiveLocale]);

  const handleFooterTextChange = useCallback(
    (value: string) => {
      setFooterText(value);
      if (typeof window !== 'undefined') {
        localStorage.setItem(getFooterStorageKey(effectiveLocale), value);
      }
    },
    [effectiveLocale]
  );

  // Sync local state with the parent's seoData.
  //
  // We can't blindly mirror seoData on every parent update — the parent calls
  // setSeoData(prev => ({ ...prev, <bucket>: result })) after each per-platform
  // Generate. If we replaced editedSeo wholesale on every seoData change, the
  // user's unsaved edits in tab A would vanish whenever a Generate finishes
  // in tab B.
  //
  // Strategy: per bucket, take the version with the later `generatedAt`. The
  // server bumps generatedAt on every Generate; the user's edits keep the same
  // timestamp (they only mutate fields below the timestamp). So:
  //   - Initial open: external is fresher (or local is undefined) → take external
  //   - Generate roundtrip: external bucket has new generatedAt → take external
  //   - Mid-edit + unrelated Generate: edited bucket has same generatedAt as
  //     before → keep local (preserves edit)
  useEffect(() => {
    if (!isOpen) return;
    setEditedSeo((prev) => mergeBookSeoByFreshness(prev, seoData ?? {}));
  }, [isOpen, seoData]);

  // Reset dirty flags only on open transition — not on every external update.
  useEffect(() => {
    if (isOpen) {
      setDirtyTabs({ youtube: false, tiktok: false, instagram: false });
    }
  }, [isOpen]);

  // Handle ESC key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // ---------- Per-platform handlers ----------

  const handleYoutubeChange = useCallback((data: YoutubeSeoMetadata) => {
    setEditedSeo((prev) => ({ ...prev, youtube: data }));
    setDirtyTabs((prev) => ({ ...prev, youtube: true }));
  }, []);

  const handleTiktokChange = useCallback((data: SocialOverlayMetadata) => {
    setEditedSeo((prev) => ({ ...prev, tiktok: data }));
    setDirtyTabs((prev) => ({ ...prev, tiktok: true }));
  }, []);

  const handleInstagramChange = useCallback((data: SocialOverlayMetadata) => {
    setEditedSeo((prev) => ({ ...prev, instagram: data }));
    setDirtyTabs((prev) => ({ ...prev, instagram: true }));
  }, []);

  const handleSave = useCallback(() => {
    if (onSave) {
      onSave(editedSeo);
      setDirtyTabs({ youtube: false, tiktok: false, instagram: false });
    }
  }, [onSave, editedSeo]);

  const handleGenerateYoutubeClick = useCallback(() => {
    onGenerateYoutube?.({
      channelName: channelName || undefined,
      footerText: footerText.trim() || undefined,
    });
  }, [onGenerateYoutube, channelName, footerText]);

  const handleGenerateTiktokClick = useCallback(() => {
    onGenerateTiktok?.({ channelName: channelName || undefined });
  }, [onGenerateTiktok, channelName]);

  const handleGenerateInstagramClick = useCallback(() => {
    onGenerateInstagram?.({ channelName: channelName || undefined });
  }, [onGenerateInstagram, channelName]);

  const handleGenerateAll = useCallback(() => {
    handleGenerateYoutubeClick();
    handleGenerateTiktokClick();
    handleGenerateInstagramClick();
  }, [handleGenerateYoutubeClick, handleGenerateTiktokClick, handleGenerateInstagramClick]);

  if (!isOpen) return null;

  const isGeneratingAll = isGeneratingYoutube && isGeneratingTiktok && isGeneratingInstagram;

  const tabs: Record<TabKey, TabConfig> = {
    general:   { icon: SettingsIcon, labelKey: 'seo.tabs.general',   defaultLabel: 'Allgemein' },
    youtube:   { icon: Tag,          labelKey: 'seo.tabs.youtube',   defaultLabel: 'YouTube' },
    tiktok:    { icon: Hash,         labelKey: 'seo.tabs.tiktok',    defaultLabel: 'TikTok' },
    instagram: { icon: Camera,       labelKey: 'seo.tabs.instagram', defaultLabel: 'Instagram' },
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative bg-panel flex flex-col w-full h-full border-border overflow-hidden lg:rounded-xl lg:shadow-xl lg:border lg:max-w-4xl lg:mx-4 lg:h-auto lg:max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border">
          <div>
            <h2 className="text-lg font-semibold text-text-primary">
              {t('seo.modalTitle', 'SEO Metadata')}
            </h2>
            <p className="text-xs text-text-muted mt-0.5">
              {t('seo.forBook', 'For: {{title}}', { title: entityTitle })}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-highlight-hover transition-colors"
          >
            <X className="w-5 h-5 text-text-muted" />
          </button>
        </div>

        {/* Tab bar — shared TabBar component */}
        <TabBar
          tabs={tabs}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          styling={{ borderThickness: 2 }}
        />

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4">
          {activeTab === 'general' && (
            <SeoGeneralTab
              bookId={entityId}
              channelName={channelName}
              onChannelNameChange={handleChannelNameChange}
              footerText={footerText}
              onFooterTextChange={handleFooterTextChange}
              isGeneratingAll={isGeneratingAll}
              onGenerateAll={handleGenerateAll}
            />
          )}
          {activeTab === 'youtube' && (
            <SeoYoutubeTab
              data={editedSeo.youtube}
              onChange={handleYoutubeChange}
              isGenerating={isGeneratingYoutube}
              isDirty={dirtyTabs.youtube}
              onGenerate={handleGenerateYoutubeClick}
              onSave={handleSave}
            />
          )}
          {activeTab === 'tiktok' && (
            <SeoSocialTab
              platform="tiktok"
              data={editedSeo.tiktok}
              onChange={handleTiktokChange}
              isGenerating={isGeneratingTiktok}
              isDirty={dirtyTabs.tiktok}
              onGenerate={handleGenerateTiktokClick}
              onSave={handleSave}
            />
          )}
          {activeTab === 'instagram' && (
            <SeoSocialTab
              platform="instagram"
              data={editedSeo.instagram}
              onChange={handleInstagramChange}
              isGenerating={isGeneratingInstagram}
              isDirty={dirtyTabs.instagram}
              onGenerate={handleGenerateInstagramClick}
              onSave={handleSave}
            />
          )}
        </div>
      </div>
    </div>
  );
}
