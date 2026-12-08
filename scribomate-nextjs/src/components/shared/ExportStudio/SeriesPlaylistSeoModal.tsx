/**
 * SeriesPlaylistSeoModal - Legacy flat SEO modal used by SERIES-PLAYLIST
 * metadata (`SeriesData.seo`).
 *
 * Book-level SEO has its own per-platform modal (`SEOMetadataModal`) with
 * YouTube + TikTok + Instagram tabs. Series playlists are YouTube-only,
 * so this modal stays flat with a single TubeBuddy-Score panel and no tabs.
 *
 * Body is a deliberate near-copy of the pre-refactor `SEOMetadataModal`
 * so the series-playlist UX is not disturbed by the book-multi-platform
 * refactor.
 */

'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  X,
  Copy,
  Check,
  Sparkles,
  Loader2,
  Save,
  Tag,
  FileText,
  Type,
  File,
  CheckCircle2,
  XCircle,
  Tv,
  Link2,
} from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import { cn } from '@/lib/utils';
import { RichTooltip } from '@/components/shared/RichTooltip';
import type { SeoMetadata } from '@/types/series.types';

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

// --- TubeBuddy SEO Score ---

interface SeoScoreResult {
  tagsInTitle: { pass: boolean; score: number; matched: number; total: number };
  tagsInDescription: { pass: boolean; score: number; matched: number; total: number };
  tagsInBoth: { pass: boolean; score: number; matched: number };
  tagCharacters: { pass: boolean; score: number; used: number; max: number };
  titleWordsInDescription: { pass: boolean; score: number; matched: number; total: number };
  totalScore: number;
  maxScore: number;
}

/** Stopwords to exclude from title-word matching */
const STOPWORDS = new Set([
  // EN
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'is', 'it', 'by', 'with', 'as', 'from',
  // DE
  'der', 'die', 'das', 'ein', 'eine', 'und', 'oder', 'aber', 'in', 'im', 'an', 'am', 'auf', 'zu', 'für', 'von', 'ist', 'es', 'mit', 'als', 'aus',
]);

/**
 * Compute a TubeBuddy-aligned SEO score.
 *
 * Thresholds have been calibrated against the real TubeBuddy browser extension:
 * - Tags in Title: pass at 3+ (TubeBuddy awards full points around 3)
 * - Tags in Description: pass at 6+
 * - Shared Tags (title & description): pass at 3+ (not 1 — that was too lax)
 * - Tag Characters: linear fill from 0 to 450 chars gives full points; overflow above 500 scales down
 * - Title Words in Description: pass at 100% ratio (all content words); proportional below
 */
function computeSeoScore(title: string, description: string, tags: string[]): SeoScoreResult {
  const titleLower = title.toLowerCase();
  const descLower = description.toLowerCase();
  const tagsLower = tags.map((t) => t.toLowerCase().trim()).filter(Boolean);

  // 1. Tags in Title — pass at 3+, proportional otherwise
  const tagsFoundInTitle = tagsLower.filter((tag) => titleLower.includes(tag));
  const tagsInTitleTarget = 3;
  const tagsInTitlePass = tagsFoundInTitle.length >= tagsInTitleTarget;
  const tagsInTitleScore = Math.round((Math.min(tagsFoundInTitle.length, tagsInTitleTarget) / tagsInTitleTarget) * 20);

  // 2. Tags in Description — pass at 6+, proportional otherwise
  const tagsFoundInDesc = tagsLower.filter((tag) => descLower.includes(tag));
  const tagsInDescTarget = 6;
  const tagsInDescPass = tagsFoundInDesc.length >= tagsInDescTarget;
  const tagsInDescScore = Math.round((Math.min(tagsFoundInDesc.length, tagsInDescTarget) / tagsInDescTarget) * 20);

  // 3. Shared Tags — pass at 3+, proportional otherwise
  const tagsInBoth = tagsLower.filter((tag) => titleLower.includes(tag) && descLower.includes(tag));
  const tagsInBothTarget = 3;
  const tagsInBothPass = tagsInBoth.length >= tagsInBothTarget;
  const tagsInBothScore = Math.round((Math.min(tagsInBoth.length, tagsInBothTarget) / tagsInBothTarget) * 20);

  // 4. Tag Characters — proportional fill of 500-char budget
  // TubeBuddy awards full points when tags fill ~450-500 chars, scales linearly below.
  // Over-limit (>500) scales down fast (YouTube rejects >500 anyway).
  const tagCharsUsed = tags.join(',').length;
  const tagCharsTarget = 450; // full points above this
  const tagCharsMax = 500;
  let tagCharsScore: number;
  if (tagCharsUsed === 0) {
    tagCharsScore = 0;
  } else if (tagCharsUsed > tagCharsMax) {
    tagCharsScore = Math.max(0, 20 - Math.round(((tagCharsUsed - tagCharsMax) / 10) * 4));
  } else if (tagCharsUsed >= tagCharsTarget) {
    tagCharsScore = 20;
  } else {
    tagCharsScore = Math.round((tagCharsUsed / tagCharsTarget) * 20);
  }
  const tagCharsPass = tagCharsUsed >= tagCharsTarget && tagCharsUsed <= tagCharsMax;

  // 5. Title Words in Description — strict: every content word should appear
  const titleWords = titleLower
    .replace(/[^a-zA-Z0-9äöüßÄÖÜ\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
  const titleWordsInDesc = titleWords.filter((word) => descLower.includes(word));
  const titleWordRatio = titleWords.length > 0 ? titleWordsInDesc.length / titleWords.length : 0;
  // Pass at 100% — TubeBuddy expects all content words present. Score scales linearly.
  const titleWordsPass = titleWordRatio >= 1.0;
  const titleWordsScore = Math.round(titleWordRatio * 20);

  return {
    tagsInTitle: { pass: tagsInTitlePass, score: tagsInTitleScore, matched: tagsFoundInTitle.length, total: tagsLower.length },
    tagsInDescription: { pass: tagsInDescPass, score: tagsInDescScore, matched: tagsFoundInDesc.length, total: tagsLower.length },
    tagsInBoth: { pass: tagsInBothPass, score: tagsInBothScore, matched: tagsInBoth.length },
    tagCharacters: { pass: tagCharsPass, score: Math.max(0, tagCharsScore), used: tagCharsUsed, max: tagCharsMax },
    titleWordsInDescription: { pass: titleWordsPass, score: titleWordsScore, matched: titleWordsInDesc.length, total: titleWords.length },
    totalScore: tagsInTitleScore + tagsInDescScore + tagsInBothScore + Math.max(0, tagCharsScore) + titleWordsScore,
    maxScore: 100,
  };
}

// --- Modal ---

interface SeriesPlaylistSeoModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Current SEO data (if any) */
  seoData?: SeoMetadata | null;
  /** Series title for header */
  entityTitle: string;
  /** Series id for forwarding to API calls */
  entityId: string;
  /**
   * Book language (used to key the per-language footer-text default + storage).
   * Falls back to 'de' if not provided.
   */
  bookLanguage?: string;
  /** Callback when SEO data is updated */
  onSeoUpdate?: (seo: SeoMetadata) => void;
  /** Whether generation is in progress (controlled externally) */
  isGenerating?: boolean;
  /** Callback to trigger AI generation (receives optional channelName + footer text) */
  onGenerate?: (options?: { channelName?: string; footerText?: string }) => void;
  /** Callback to save edited SEO data */
  onSave?: (seo: SeoMetadata) => void;
}

interface CopyState {
  title: boolean;
  description: boolean;
  shortDescription: boolean;
  tags: boolean;
  videoFilename: boolean;
}

export function SeriesPlaylistSeoModal({
  isOpen,
  onClose,
  seoData,
  entityTitle,
  bookLanguage,
  onSeoUpdate: _onSeoUpdate,
  isGenerating = false,
  onGenerate,
  onSave,
}: SeriesPlaylistSeoModalProps) {
  const { t } = useTranslation();

  // Resolve effective locale for the footer-text defaults/storage.
  // Prefer the explicit book language; fall back to 'de' (matches API default).
  const effectiveLocale: string = bookLanguage ?? 'de';

  // Local editing state
  const [editedSeo, setEditedSeo] = useState<SeoMetadata | null>(null);
  const [copyState, setCopyState] = useState<CopyState>({
    title: false,
    description: false,
    shortDescription: false,
    tags: false,
    videoFilename: false,
  });
  const [hasChanges, setHasChanges] = useState(false);

  // Channel name for brand SEO (persisted via localStorage)
  const [channelName, setChannelName] = useState(() => {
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

  // Re-sync when language changes (e.g. user switches books in the same modal instance)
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

  // Sync local state when modal opens or seoData changes
  useEffect(() => {
    if (isOpen && seoData) {
      setEditedSeo({ ...seoData });
      setHasChanges(false);
    } else if (isOpen && !seoData) {
      setEditedSeo(null);
      setHasChanges(false);
    }
  }, [isOpen, seoData]);

  // Handle ESC key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Live SEO score
  const seoScore = useMemo(() => {
    if (!editedSeo) return null;
    return computeSeoScore(editedSeo.title, editedSeo.description, editedSeo.tags);
  }, [editedSeo]);

  const handleCopy = useCallback(async (field: keyof CopyState, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopyState((prev) => ({ ...prev, [field]: true }));
      setTimeout(() => {
        setCopyState((prev) => ({ ...prev, [field]: false }));
      }, 2000);
    } catch (error) {
      console.error('Failed to copy:', error);
    }
  }, []);

  const handleFieldChange = useCallback((
    field: keyof Omit<SeoMetadata, 'generatedAt'>,
    value: string | string[]
  ) => {
    setEditedSeo((prev) => {
      if (!prev) return prev;
      return { ...prev, [field]: value };
    });
    setHasChanges(true);
  }, []);

  const handleTagChange = useCallback((tagsString: string) => {
    const tags = tagsString
      .split(',')
      .map((tag) => tag.trim())
      .filter((tag) => tag.length > 0);
    handleFieldChange('tags', tags);
  }, [handleFieldChange]);

  const handleSave = useCallback(() => {
    if (editedSeo && onSave) {
      onSave(editedSeo);
      setHasChanges(false);
    }
  }, [editedSeo, onSave]);

  if (!isOpen) return null;

  const hasSeoData = !!editedSeo;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal — wider (max-w-4xl) */}
      <div className="relative bg-panel flex flex-col w-full h-full border-border overflow-hidden lg:rounded-xl lg:shadow-xl lg:border lg:max-w-4xl lg:mx-4 lg:h-auto lg:max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border">
          <div>
            <h2 className="text-lg font-semibold text-text-primary">
              {t('seo.playlistModalTitle', 'Playlist SEO')}
            </h2>
            <p className="text-xs text-text-muted mt-0.5">
              {t('seo.forSeries', 'Series: {{title}}', { title: entityTitle })}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-highlight-hover transition-colors"
          >
            <X className="w-5 h-5 text-text-muted" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {!hasSeoData ? (
            /* Empty state */
            <div className="text-center py-12">
              <FileText className="h-12 w-12 text-text-muted mx-auto mb-3" />
              <h3 className="font-semibold text-text-primary">
                {t('seo.noData', 'No SEO Data Yet')}
              </h3>
              <p className="text-sm text-text-muted mt-1 mb-4">
                {t('seo.generatePrompt', 'Generate optimized metadata for YouTube and social media.')}
              </p>
              {/* Channel name input (shown in empty state too) */}
              <div className="max-w-sm mx-auto mb-3">
                <label className="flex items-center gap-1.5 text-sm font-medium text-text-primary mb-1">
                  <Tv className="w-4 h-4 text-violet-500" />
                  {t('seo.channelName', 'Channel Name')}
                </label>
                <input
                  type="text"
                  value={channelName}
                  onChange={(e) => handleChannelNameChange(e.target.value)}
                  className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500"
                  placeholder={t('seo.channelNamePlaceholder', 'e.g. Scribomate Kids')}
                />
              </div>
              {/* Footer text (backlink) */}
              <div className="max-w-sm mx-auto mb-4">
                <label className="flex items-center gap-1.5 text-sm font-medium text-text-primary mb-1">
                  <Link2 className="w-4 h-4 text-violet-500" />
                  {t('seo.footerText', 'Description Footer')}
                </label>
                <textarea
                  value={footerText}
                  onChange={(e) => handleFooterTextChange(e.target.value)}
                  rows={2}
                  className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500 resize-none"
                  placeholder={t('seo.footerTextPlaceholder', 'e.g. Created with Scribomate — https://scribomate.ai')}
                />
                <p className="text-xs text-text-muted mt-1">
                  {t('seo.footerTextHint', 'Appended to every generated description. Stored per language. Leave empty to skip.')}
                </p>
              </div>
              {onGenerate && (
                <Button
                  variant="cta"
                  onClick={() => onGenerate({ channelName: channelName || undefined, footerText: footerText.trim() || undefined })}
                  disabled={isGenerating}
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      {t('seo.generating', 'Generating...')}
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4 mr-2" />
                      {t('seo.generate', 'Generate SEO Metadata')}
                    </>
                  )}
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* SEO Score Panel */}
              {seoScore && <SeoScorePanel score={seoScore} />}

              {/* Channel Name */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-sm font-medium text-text-primary">
                  <Tv className="w-4 h-4 text-violet-500" />
                  {t('seo.channelName', 'Channel Name')}
                </label>
                <input
                  type="text"
                  value={channelName}
                  onChange={(e) => handleChannelNameChange(e.target.value)}
                  className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500"
                  placeholder={t('seo.channelNamePlaceholder', 'e.g. Scribomate Kids')}
                />
                <p className="text-xs text-text-muted">
                  {t('seo.channelNameHint', 'Used in tags and description for brand SEO.')}
                </p>
              </div>

              {/* Description Footer (backlink) */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-sm font-medium text-text-primary">
                  <Link2 className="w-4 h-4 text-violet-500" />
                  {t('seo.footerText', 'Description Footer')}
                </label>
                <textarea
                  value={footerText}
                  onChange={(e) => handleFooterTextChange(e.target.value)}
                  rows={2}
                  className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500 resize-none"
                  placeholder={t('seo.footerTextPlaceholder', 'e.g. Created with Scribomate — https://scribomate.ai')}
                />
                <p className="text-xs text-text-muted">
                  {t('seo.footerTextHint', 'Appended to every generated description. Stored per language. Leave empty to skip.')}
                </p>
              </div>

              {/* Title */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-1.5 text-sm font-medium text-text-primary">
                    <Type className="w-4 h-4 text-violet-500" />
                    {t('seo.title', 'Title')}
                    <span className="text-xs text-text-muted">
                      ({editedSeo.title.length}/100)
                    </span>
                  </label>
                  <RichTooltip content={t('common.copy', 'Copy')} size="compact">
                  <button
                    onClick={() => handleCopy('title', editedSeo.title)}
                    className="p-1 rounded hover:bg-highlight-hover transition-colors"
                  >
                    {copyState.title ? (
                      <Check className="w-4 h-4 text-green-500" />
                    ) : (
                      <Copy className="w-4 h-4 text-text-muted" />
                    )}
                  </button>
                  </RichTooltip>
                </div>
                <input
                  type="text"
                  value={editedSeo.title}
                  onChange={(e) => handleFieldChange('title', e.target.value.slice(0, 100))}
                  className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500"
                  placeholder={t('seo.titlePlaceholder', 'SEO-optimized video title')}
                />
              </div>

              {/* Description */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-1.5 text-sm font-medium text-text-primary">
                    <FileText className="w-4 h-4 text-violet-500" />
                    {t('seo.description', 'Description')}
                    <span className="text-xs text-text-muted">
                      ({editedSeo.description.length}/5000)
                    </span>
                  </label>
                  <RichTooltip content={t('common.copy', 'Copy')} size="compact">
                  <button
                    onClick={() => handleCopy('description', editedSeo.description)}
                    className="p-1 rounded hover:bg-highlight-hover transition-colors"
                  >
                    {copyState.description ? (
                      <Check className="w-4 h-4 text-green-500" />
                    ) : (
                      <Copy className="w-4 h-4 text-text-muted" />
                    )}
                  </button>
                  </RichTooltip>
                </div>
                <textarea
                  value={editedSeo.description}
                  onChange={(e) => handleFieldChange('description', e.target.value.slice(0, 5000))}
                  rows={5}
                  className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500 resize-y min-h-[120px]"
                  placeholder={t('seo.descriptionPlaceholder', 'YouTube video description with keywords and hashtags')}
                />
              </div>

              {/* Short Description */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-1.5 text-sm font-medium text-text-primary">
                    <FileText className="w-4 h-4 text-emerald-500" />
                    {t('seo.shortDescription', 'Short Description')}
                    <span className="text-xs text-text-muted">
                      ({(editedSeo.shortDescription?.length ?? 0)}/160)
                    </span>
                    <span className="text-xs text-text-muted font-normal">— Google / CMS</span>
                  </label>
                  <RichTooltip content={t('common.copy', 'Copy')} size="compact">
                  <button
                    onClick={() => handleCopy('shortDescription', editedSeo.shortDescription ?? '')}
                    className="p-1 rounded hover:bg-highlight-hover transition-colors"
                    disabled={!editedSeo.shortDescription}
                  >
                    {copyState.shortDescription ? (
                      <Check className="w-4 h-4 text-green-500" />
                    ) : (
                      <Copy className="w-4 h-4 text-text-muted" />
                    )}
                  </button>
                  </RichTooltip>
                </div>
                <textarea
                  value={editedSeo.shortDescription ?? ''}
                  onChange={(e) => handleFieldChange('shortDescription', e.target.value.slice(0, 160))}
                  rows={2}
                  className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500 resize-none"
                  placeholder={t('seo.shortDescriptionPlaceholder', 'Concise meta description for Google and CMS pages (max 160 chars)')}
                />
              </div>

              {/* Tags */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-1.5 text-sm font-medium text-text-primary">
                    <Tag className="w-4 h-4 text-violet-500" />
                    {t('seo.tags', 'Tags')}
                    <span className="text-xs text-text-muted">
                      ({editedSeo.tags.length}/30)
                    </span>
                    <span className={cn(
                      'text-xs',
                      seoScore && seoScore.tagCharacters.used > 500
                        ? 'text-red-500 font-medium'
                        : 'text-text-muted'
                    )}>
                      &middot; {seoScore?.tagCharacters.used ?? 0}/500 chars
                    </span>
                  </label>
                  <RichTooltip content={t('common.copy', 'Copy')} size="compact">
                  <button
                    onClick={() => handleCopy('tags', editedSeo.tags.join(', '))}
                    className="p-1 rounded hover:bg-highlight-hover transition-colors"
                  >
                    {copyState.tags ? (
                      <Check className="w-4 h-4 text-green-500" />
                    ) : (
                      <Copy className="w-4 h-4 text-text-muted" />
                    )}
                  </button>
                  </RichTooltip>
                </div>
                <textarea
                  value={editedSeo.tags.join(', ')}
                  onChange={(e) => handleTagChange(e.target.value)}
                  rows={4}
                  className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500 resize-y min-h-[80px]"
                  placeholder={t('seo.tagsPlaceholder', 'Comma-separated tags: Audiobook, Kids Story, ...')}
                />
                {/* Tag preview */}
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {editedSeo.tags.slice(0, 15).map((tag, i) => (
                    <span
                      key={i}
                      className="px-2 py-0.5 text-xs bg-violet-500/10 text-violet-600 dark:text-violet-400 rounded-full"
                    >
                      {tag}
                    </span>
                  ))}
                  {editedSeo.tags.length > 15 && (
                    <span className="px-2 py-0.5 text-xs text-text-muted">
                      +{editedSeo.tags.length - 15} {t('common.more', 'more')}
                    </span>
                  )}
                </div>
              </div>

              {/* Enrichment transparency panel — book-only feature; series playlists do not have keyword research data */}

              {/* Filename */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-1.5 text-sm font-medium text-text-primary">
                    <File className="w-4 h-4 text-violet-500" />
                    {t('seo.filename', 'Video Filename')}
                  </label>
                  <RichTooltip content={t('common.copy', 'Copy')} size="compact">
                  <button
                    onClick={() => handleCopy('videoFilename', editedSeo.videoFilename)}
                    className="p-1 rounded hover:bg-highlight-hover transition-colors"
                  >
                    {copyState.videoFilename ? (
                      <Check className="w-4 h-4 text-green-500" />
                    ) : (
                      <Copy className="w-4 h-4 text-text-muted" />
                    )}
                  </button>
                  </RichTooltip>
                </div>
                <input
                  type="text"
                  value={editedSeo.videoFilename}
                  onChange={(e) => handleFieldChange('videoFilename', e.target.value.slice(0, 200))}
                  className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary text-sm font-mono focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500"
                  placeholder={t('seo.filenamePlaceholder', 'video-filename.mp4')}
                />
              </div>

              {/* Generated timestamp */}
              {editedSeo.generatedAt && (
                <p className="text-xs text-text-muted">
                  {t('seo.generatedAt', 'Generated: {{date}}', {
                    date: new Date(editedSeo.generatedAt).toLocaleString(),
                  })}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 p-4 border-t border-border">
          <div>
            {hasSeoData && onGenerate && (
              <Button
                variant="primary"
                onClick={() => onGenerate({ channelName: channelName || undefined, footerText: footerText.trim() || undefined })}
                disabled={isGenerating}
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    {t('seo.regenerating', 'Regenerating...')}
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 mr-2" />
                    {t('seo.regenerate', 'Regenerate')}
                  </>
                )}
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={onClose}>
              {t('common.close', 'Close')}
            </Button>
            {hasSeoData && onSave && (
              <Button
                variant="cta"
                onClick={handleSave}
                disabled={!hasChanges}
              >
                <Save className="w-4 h-4 mr-2" />
                {t('common.save', 'Save')}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// --- SEO Score Panel sub-component ---

function SeoScorePanel({ score }: { score: SeoScoreResult }) {
  const { t } = useTranslation();

  const scoreColor = score.totalScore >= 80
    ? 'text-green-500'
    : score.totalScore >= 50
      ? 'text-yellow-500'
      : 'text-red-500';

  const scoreBg = score.totalScore >= 80
    ? 'bg-green-500/10 border-green-500/20'
    : score.totalScore >= 50
      ? 'bg-yellow-500/10 border-yellow-500/20'
      : 'bg-red-500/10 border-red-500/20';

  const checks = [
    {
      label: t('seo.score.tagsInTitle', 'Tags in Title'),
      detail: `${score.tagsInTitle.matched}/3+`,
      pass: score.tagsInTitle.pass,
      points: score.tagsInTitle.score,
    },
    {
      label: t('seo.score.tagsInDescription', 'Tags in Description'),
      detail: `${score.tagsInDescription.matched}/6+`,
      pass: score.tagsInDescription.pass,
      points: score.tagsInDescription.score,
    },
    {
      label: t('seo.score.tagsInBoth', 'Tags in Title & Description'),
      detail: `${score.tagsInBoth.matched}/3+ shared`,
      pass: score.tagsInBoth.pass,
      points: score.tagsInBoth.score,
    },
    {
      label: t('seo.score.tagCharacters', 'Tag Characters'),
      detail: `${score.tagCharacters.used}/${score.tagCharacters.max}`,
      pass: score.tagCharacters.pass,
      points: score.tagCharacters.score,
    },
    {
      label: t('seo.score.titleWordsInDesc', 'Title Words in Description'),
      detail: `${score.titleWordsInDescription.matched}/${score.titleWordsInDescription.total}`,
      pass: score.titleWordsInDescription.pass,
      points: score.titleWordsInDescription.score,
    },
  ];

  return (
    <div className={cn('rounded-lg border p-3', scoreBg)}>
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm font-medium text-text-primary">
          {t('seo.score.title', 'TubeBuddy SEO Score')}
        </span>
        <span className={cn('text-lg font-bold', scoreColor)}>
          {score.totalScore}/{score.maxScore}
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
        {checks.map((check) => (
          <div key={check.label} className="flex items-center gap-2 text-xs">
            {check.pass ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-green-500 shrink-0" />
            ) : (
              <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
            )}
            <span className="text-text-secondary truncate">{check.label}</span>
            <span className="text-text-muted ml-auto shrink-0">
              {check.detail} ({check.points}/20)
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
