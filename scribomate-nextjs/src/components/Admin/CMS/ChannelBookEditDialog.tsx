'use client';

/**
 * Edit dialog for a channel book assignment.
 * Allows editing slug, SEO description, platform links, featured status,
 * and featured book assets (PDF + audio upload, SEO keywords).
 *
 * @since Story cms02: CMS Admin UI
 * @updated Featured Book Preview: Added asset uploads + SEO keywords
 */

import React, { useState, useRef, useEffect } from 'react';
import NextImage from 'next/image';
import { useTranslation } from 'react-i18next';
import { X, Loader2, Wand2, Upload, Trash2, FileText, Volume2, ImageIcon, Images, Plus, Download } from 'lucide-react';
import { Button } from '@/components/design-system';
import { generateSlug, isValidSlug } from '@/lib/cms/slug.utils';
import {
  uploadFeaturedAsset,
  deleteFeaturedAsset,
  deleteFeaturedCover,
  buildFeaturedAssetPath,
} from '@/lib/cms/featured-assets.utils';
import { useConfirmDialog } from '@/lib/contexts/ConfirmDialogContext';
import { ChannelCoverPickerModal } from './ChannelCoverPickerModal';
import { cn } from '@/lib/utils';
import type {
  CmsChannelBookWithDetails,
  UpdateChannelBookInput,
  BookPlatformLinks,
} from '@/lib/types/cms.types';

import { apiFetch } from '@/lib/api/apiFetch';
interface ChannelBookEditDialogProps {
  book: CmsChannelBookWithDetails;
  channelName: string;
  onSave: (id: string, data: UpdateChannelBookInput) => Promise<void>;
  onClose: () => void;
}

export function ChannelBookEditDialog({
  book,
  channelName,
  onSave,
  onClose,
}: ChannelBookEditDialogProps) {
  const { t } = useTranslation();

  const [slug, setSlug] = useState(book.slug || '');
  const [seoDescription, setSeoDescription] = useState(book.seoDescription || '');
  const [seoKeywords, setSeoKeywords] = useState<string[]>(book.seoKeywords || []);

  // SEO data from Export Studio (loaded on mount)
  const [exportSeo, setExportSeo] = useState<{ shortDescription?: string; tags?: string[] } | null>(null);

  useEffect(() => {
    apiFetch(`/api/admin/books/${book.bookId}/seo`)
      .then((r) => r.json())
      .then((json) => {
        if (json?.data) setExportSeo(json.data);
      })
      .catch(() => {/* silently ignore */});
  }, [book.bookId]);
  const [keywordInput, setKeywordInput] = useState('');
  const [isFeatured, setIsFeatured] = useState(book.isFeatured);
  const [displayOrder, setDisplayOrder] = useState(book.displayOrder);
  const [platformLinks, setPlatformLinks] = useState<BookPlatformLinks>({
    youtube: book.platformLinks?.youtube || '',
    spotify: book.platformLinks?.spotify || '',
  });
  const [slugError, setSlugError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Featured asset state
  const [publicPdfUrl, setPublicPdfUrl] = useState<string | null>(book.publicPdfUrl || null);
  const [publicAudioUrl, setPublicAudioUrl] = useState<string | null>(book.publicAudioUrl || null);
  const [publicCoverUrl, setPublicCoverUrl] = useState<string | null>(book.publicCoverUrl || null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const { confirmAsync } = useConfirmDialog();
  const [isUploadingPdf, setIsUploadingPdf] = useState(false);
  const [isUploadingAudio, setIsUploadingAudio] = useState(false);
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  const handleSlugChange = (value: string) => {
    setSlug(value);
    if (value && !isValidSlug(value)) {
      setSlugError(t('admin.cms.slugInvalid', 'Only lowercase letters, numbers, and hyphens'));
    } else {
      setSlugError(null);
    }
  };

  const effectiveSlug = slug || book.slug || '';

  const handleUploadPdf = async (file: File) => {
    if (!effectiveSlug) {
      setUploadError('Set a slug before uploading assets');
      return;
    }
    setIsUploadingPdf(true);
    setUploadError(null);
    try {
      const path = buildFeaturedAssetPath(channelName, effectiveSlug, 'pdf');
      const url = await uploadFeaturedAsset(file, path);
      setPublicPdfUrl(url);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'PDF upload failed');
    } finally {
      setIsUploadingPdf(false);
    }
  };

  const handleUploadAudio = async (file: File) => {
    if (!effectiveSlug) {
      setUploadError('Set a slug before uploading assets');
      return;
    }
    setIsUploadingAudio(true);
    setUploadError(null);
    try {
      const path = buildFeaturedAssetPath(channelName, effectiveSlug, 'audio');
      const url = await uploadFeaturedAsset(file, path);
      setPublicAudioUrl(url);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Audio upload failed');
    } finally {
      setIsUploadingAudio(false);
    }
  };

  const handleDeletePdf = async () => {
    if (!effectiveSlug) return;
    const confirmed = await confirmAsync({
      title: 'Delete PDF?',
      message: 'The uploaded PDF will be removed from the public bucket.',
      destructive: true,
      confirmText: 'Delete',
    });
    if (!confirmed) return;
    try {
      const path = buildFeaturedAssetPath(channelName, effectiveSlug, 'pdf');
      await deleteFeaturedAsset(path);
      setPublicPdfUrl(null);
    } catch {
      setUploadError('Failed to delete PDF');
    }
  };

  const handleDeleteAudio = async () => {
    if (!effectiveSlug) return;
    const confirmed = await confirmAsync({
      title: 'Delete audio?',
      message: 'The uploaded audio will be removed from the public bucket.',
      destructive: true,
      confirmText: 'Delete',
    });
    if (!confirmed) return;
    try {
      const path = buildFeaturedAssetPath(channelName, effectiveSlug, 'audio');
      await deleteFeaturedAsset(path);
      setPublicAudioUrl(null);
    } catch {
      setUploadError('Failed to delete audio');
    }
  };

  const handleUploadCover = async (file: File) => {
    if (!effectiveSlug) {
      setUploadError('Set a slug before uploading assets');
      return;
    }
    setIsUploadingCover(true);
    setUploadError(null);
    try {
      const path = buildFeaturedAssetPath(channelName, effectiveSlug, 'cover', file.type);
      // Atomic: route persists public_cover_url on cms_channel_books itself.
      const url = await uploadFeaturedAsset(file, path, book.id);
      setPublicCoverUrl(url);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Cover upload failed');
    } finally {
      setIsUploadingCover(false);
    }
  };

  const handleDeleteCover = async () => {
    if (!effectiveSlug) return;
    const confirmed = await confirmAsync({
      title: 'Delete cover?',
      message: 'The cover image will be removed from the public bucket and cleared from this entry.',
      destructive: true,
      confirmText: 'Delete',
    });
    if (!confirmed) return;
    try {
      // Use a representative path — the route lists + removes all cover.* files
      // in the folder and nulls public_cover_url on cms_channel_books.
      const path = buildFeaturedAssetPath(channelName, effectiveSlug, 'cover');
      await deleteFeaturedCover(path, book.id);
      setPublicCoverUrl(null);
    } catch {
      setUploadError('Failed to delete cover');
    }
  };

  const handleAddKeyword = () => {
    const trimmed = keywordInput.trim().toLowerCase();
    if (trimmed && !seoKeywords.includes(trimmed) && seoKeywords.length < 20) {
      setSeoKeywords([...seoKeywords, trimmed]);
      setKeywordInput('');
    }
  };

  const handleRemoveKeyword = (keyword: string) => {
    setSeoKeywords(seoKeywords.filter((k) => k !== keyword));
  };

  const handleSave = async () => {
    if (slug && !isValidSlug(slug)) return;

    const data: UpdateChannelBookInput = {};

    if ((slug || null) !== book.slug) data.slug = slug || undefined;
    if ((seoDescription || null) !== book.seoDescription) data.seoDescription = seoDescription || undefined;
    if (isFeatured !== book.isFeatured) data.isFeatured = isFeatured;
    if (displayOrder !== book.displayOrder) data.displayOrder = displayOrder;

    // SEO keywords
    const keywordsChanged = JSON.stringify(seoKeywords) !== JSON.stringify(book.seoKeywords || []);
    if (keywordsChanged) data.seoKeywords = seoKeywords;

    // Public asset URLs
    if (publicPdfUrl !== (book.publicPdfUrl || null)) data.publicPdfUrl = publicPdfUrl;
    if (publicAudioUrl !== (book.publicAudioUrl || null)) data.publicAudioUrl = publicAudioUrl;

    const youtubeChanged = (platformLinks.youtube || '') !== (book.platformLinks?.youtube || '');
    const spotifyChanged = (platformLinks.spotify || '') !== (book.platformLinks?.spotify || '');
    if (youtubeChanged || spotifyChanged) {
      data.platformLinks = {
        ...(platformLinks.youtube ? { youtube: platformLinks.youtube } : {}),
        ...(platformLinks.spotify ? { spotify: platformLinks.spotify } : {}),
      };
    }

    if (Object.keys(data).length === 0) {
      onClose();
      return;
    }

    try {
      setIsSaving(true);
      await onSave(book.id, data);
      onClose();
    } catch {
      // Error handled by hook
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="bg-panel border border-border rounded-2xl shadow-xl w-full max-w-lg mx-4 max-h-[80vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h3 className="text-lg font-semibold text-text-primary">
            {t('admin.cms.editBook', 'Edit Book Assignment')}
          </h3>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-highlight-hover text-text-muted"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto overflow-x-hidden flex-1 space-y-4">
          {/* Book info (read-only) */}
          <div className="text-sm text-text-secondary">
            <strong className="text-text-primary">{book.bookTitle}</strong>
            <span className="ml-2">{book.locale === 'de' ? '\u{1F1E9}\u{1F1EA}' : '\u{1F1FA}\u{1F1F8}'}</span>
          </div>

          {/* Slug */}
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-1">
              URL Slug
            </label>
            <p className="text-xs text-text-muted mb-1.5">
              /channels/{channelName}/
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={slug}
                onChange={(e) => handleSlugChange(e.target.value)}
                placeholder="my-book-title"
                className={cn(
                  'flex-1 min-w-0 px-3 py-2 text-sm rounded-lg border bg-panel text-text-primary placeholder:text-text-muted',
                  slugError ? 'border-red-500' : 'border-border'
                )}
              />
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  const generated = generateSlug(book.bookTitle);
                  setSlug(generated);
                  setSlugError(null);
                }}
              >
                <Wand2 className="w-4 h-4" />
              </Button>
            </div>
            {slugError && <p className="text-xs text-red-500 mt-1">{slugError}</p>}
          </div>

          {/* SEO Description */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-sm font-medium text-text-secondary">
                SEO Description
              </label>
              {exportSeo?.shortDescription && (
                <button
                  type="button"
                  onClick={() => setSeoDescription(exportSeo.shortDescription!)}
                  className="flex items-center gap-1 text-xs text-accent-violet hover:text-accent-violet/80 transition-colors"
                >
                  <Download className="w-3 h-3" />
                  Load from Export Studio
                </button>
              )}
            </div>
            <textarea
              value={seoDescription}
              onChange={(e) => setSeoDescription(e.target.value)}
              placeholder="Meta description (150-160 chars ideal)"
              rows={2}
              className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-panel text-text-primary placeholder:text-text-muted resize-none"
            />
            <p className="text-xs text-text-muted mt-1">{seoDescription.length}/160</p>
          </div>

          {/* SEO Keywords */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-sm font-medium text-text-secondary">
                SEO Keywords
              </label>
              {exportSeo?.tags && exportSeo.tags.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSeoKeywords(exportSeo.tags!.slice(0, 20))}
                  className="flex items-center gap-1 text-xs text-accent-violet hover:text-accent-violet/80 transition-colors"
                >
                  <Download className="w-3 h-3" />
                  Load from Export Studio ({exportSeo.tags.length})
                </button>
              )}
            </div>
            <div className="flex gap-2 mb-2">
              <input
                type="text"
                value={keywordInput}
                onChange={(e) => setKeywordInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddKeyword();
                  }
                }}
                placeholder="Add keyword..."
                className="flex-1 min-w-0 px-3 py-2 text-sm rounded-lg border border-border bg-panel text-text-primary placeholder:text-text-muted"
              />
              <Button
                variant="secondary"
                size="sm"
                onClick={handleAddKeyword}
                disabled={!keywordInput.trim() || seoKeywords.length >= 20}
              >
                <Plus className="w-4 h-4" />
              </Button>
            </div>
            {seoKeywords.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {seoKeywords.map((kw) => (
                  <span
                    key={kw}
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-full bg-accent-violet/10 text-accent-violet border border-accent-violet/20"
                  >
                    {kw}
                    <button
                      onClick={() => handleRemoveKeyword(kw)}
                      className="hover:text-red-500 transition-colors"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Platform Links */}
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-2">
              Platform Links
            </label>
            <div className="space-y-2">
              <div>
                <label className="block text-xs text-text-muted mb-0.5">YouTube URL</label>
                <input
                  type="url"
                  value={platformLinks.youtube || ''}
                  onChange={(e) =>
                    setPlatformLinks((prev) => ({ ...prev, youtube: e.target.value }))
                  }
                  placeholder="https://youtube.com/watch?v=..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-panel text-text-primary placeholder:text-text-muted"
                />
              </div>
              <div>
                <label className="block text-xs text-text-muted mb-0.5">Spotify URL</label>
                <input
                  type="url"
                  value={platformLinks.spotify || ''}
                  onChange={(e) =>
                    setPlatformLinks((prev) => ({ ...prev, spotify: e.target.value }))
                  }
                  placeholder="https://open.spotify.com/episode/..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-panel text-text-primary placeholder:text-text-muted"
                />
              </div>
            </div>
          </div>

          {/* Featured Toggle */}
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <label className="text-sm font-medium text-text-primary">
                {t('admin.cms.featured', 'Featured on Landing Page')}
              </label>
              <p className="text-xs text-text-muted">
                {t('admin.cms.featuredHint', 'Show this book prominently on the landing page')}
              </p>
            </div>
            <button
              onClick={() => setIsFeatured(!isFeatured)}
              className={cn(
                'relative shrink-0 w-11 h-6 rounded-full transition-colors',
                isFeatured ? 'bg-primary' : 'bg-highlight'
              )}
            >
              <span
                className={cn(
                  'absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform',
                  isFeatured ? 'translate-x-5' : 'translate-x-0'
                )}
              />
            </button>
          </div>

          {/* Featured Assets — shown only when featured is on */}
          {isFeatured && (
            <div className="p-3 rounded-lg border border-accent-violet/20 bg-accent-violet/5 space-y-3">
              <h4 className="text-sm font-semibold text-text-primary">
                Featured Preview Assets
              </h4>
              <p className="text-xs text-text-muted">
                Upload PDF and audio for the ebook preview modal. Files are publicly accessible.
              </p>

              {uploadError && (
                <p className="text-xs text-red-500">{uploadError}</p>
              )}

              {!effectiveSlug && (
                <p className="text-xs text-amber-500">
                  Set a URL slug before uploading assets.
                </p>
              )}

              {/* PDF Upload */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="w-4 h-4 text-text-muted shrink-0" />
                  <span className="text-sm text-text-primary truncate">
                    {publicPdfUrl ? 'PDF uploaded' : 'No PDF'}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  {publicPdfUrl && (
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={handleDeletePdf}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => pdfInputRef.current?.click()}
                    disabled={isUploadingPdf || !effectiveSlug}
                  >
                    {isUploadingPdf ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                  </Button>
                  <input
                    ref={pdfInputRef}
                    type="file"
                    accept="application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleUploadPdf(file);
                      e.target.value = '';
                    }}
                  />
                </div>
              </div>

              {/* Audio Upload */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Volume2 className="w-4 h-4 text-text-muted shrink-0" />
                  <span className="text-sm text-text-primary truncate">
                    {publicAudioUrl ? 'Audio uploaded' : 'No audio'}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  {publicAudioUrl && (
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={handleDeleteAudio}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => audioInputRef.current?.click()}
                    disabled={isUploadingAudio || !effectiveSlug}
                  >
                    {isUploadingAudio ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                  </Button>
                  <input
                    ref={audioInputRef}
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleUploadAudio(file);
                      e.target.value = '';
                    }}
                  />
                </div>
              </div>

              {/* Cover Image Upload */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {publicCoverUrl ? (
                    <div className="relative w-16 h-16 rounded border border-border overflow-hidden bg-highlight shrink-0">
                      <NextImage
                        src={publicCoverUrl}
                        alt="Cover preview"
                        fill
                        sizes="64px"
                        className="object-cover"
                        unoptimized
                      />
                    </div>
                  ) : (
                    <ImageIcon className="w-4 h-4 text-text-muted shrink-0" />
                  )}
                  <span className="text-sm text-text-primary truncate">
                    {publicCoverUrl ? 'Cover uploaded' : 'No cover (OG image)'}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  {publicCoverUrl && (
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={handleDeleteCover}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setPickerOpen(true)}
                    disabled={isUploadingCover || !effectiveSlug}
                    title="Pick from Thumbnails"
                  >
                    <Images className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => coverInputRef.current?.click()}
                    disabled={isUploadingCover || !effectiveSlug}
                    title="Upload Cover"
                  >
                    {isUploadingCover ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                  </Button>
                  <input
                    ref={coverInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleUploadCover(file);
                      e.target.value = '';
                    }}
                  />
                </div>
              </div>
            </div>
          )}

          <ChannelCoverPickerModal
            isOpen={pickerOpen}
            onClose={() => setPickerOpen(false)}
            bookId={book.bookId}
            channelBookId={book.id}
            channelName={channelName}
            slug={effectiveSlug}
            onPicked={(url) => setPublicCoverUrl(url)}
          />

          {/* Display Order */}
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-1">
              Display Order
            </label>
            <input
              type="number"
              min={0}
              value={displayOrder}
              onChange={(e) => setDisplayOrder(parseInt(e.target.value) || 0)}
              className="w-20 px-3 py-2 text-sm rounded-lg border border-border bg-panel text-text-primary"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 p-4 border-t border-border">
          <Button variant="secondary" size="sm" onClick={onClose}>
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button
            variant="cta"
            size="sm"
            onClick={handleSave}
            disabled={isSaving || !!slugError}
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              t('common.save', 'Save')
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
