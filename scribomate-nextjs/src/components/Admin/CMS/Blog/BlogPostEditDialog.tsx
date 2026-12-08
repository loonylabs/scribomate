'use client';

/**
 * Blog Post Edit Dialog
 *
 * Create or edit a blog post. Includes Tiptap editor, cover upload, tags, SEO.
 *
 * @since Blog CMS
 */

import React, { useState, useCallback } from 'react';
import { X, Loader2, Plus, Globe } from 'lucide-react';
import type { JSONContent } from '@tiptap/core';
import { Button } from '@/components/design-system';
import { generateSlug, isValidSlug } from '@/lib/cms/slug.utils';
import {
  uploadBlogAsset,
  buildBlogInlinePath,
} from '@/lib/cms/blog-assets.utils';
import { BlogEditor } from './BlogEditor';
import { cn } from '@/lib/utils';
import type { CmsBlogPost, BlogLocale } from '@/lib/types/cms-blog.types';
import type {
  CreateBlogPostBody,
  UpdateBlogPostBody,
} from '@/lib/api/schemas/blog.schemas';
import {
  BLOG_CATEGORIES_LIST,
  getCategorySlugForLocale,
  type BlogCategorySlug,
} from '@/lib/config/blog-categories.config';

const EMPTY_DOC: JSONContent = { type: 'doc', content: [{ type: 'paragraph' }] };

interface Props {
  post?: CmsBlogPost;
  defaultLocale?: BlogLocale;
  defaultTranslationGroupId?: string;
  onCreate?: (data: CreateBlogPostBody) => Promise<CmsBlogPost>;
  onUpdate?: (id: string, data: UpdateBlogPostBody) => Promise<CmsBlogPost>;
  onClose: () => void;
}

export function BlogPostEditDialog({
  post,
  defaultLocale = 'de',
  defaultTranslationGroupId,
  onCreate,
  onUpdate,
  onClose,
}: Props) {
  const isEdit = Boolean(post);
  const postIdForUploads = post?.id ?? crypto.randomUUID();

  const [locale, setLocale] = useState<BlogLocale>(post?.locale ?? defaultLocale);
  const [category, setCategory] = useState<BlogCategorySlug | ''>(post?.category ?? '');
  const [slug, setSlug] = useState(post?.slug ?? '');
  const [title, setTitle] = useState(post?.title ?? '');
  const [excerpt, setExcerpt] = useState(post?.excerpt ?? '');
  const [content, setContent] = useState<JSONContent>(post?.content ?? EMPTY_DOC);
  const [tags, setTags] = useState<string[]>(post?.tags ?? []);
  const [tagInput, setTagInput] = useState('');
  const [seoTitle, setSeoTitle] = useState(post?.seoTitle ?? '');
  const [seoDescription, setSeoDescription] = useState(post?.seoDescription ?? '');
  const [isPublished, setIsPublished] = useState(post?.isPublished ?? false);
  const [showCta, setShowCta] = useState(post?.showCta ?? true);
  const [slugError, setSlugError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSlugChange = (v: string) => {
    setSlug(v);
    if (v && !isValidSlug(v)) {
      setSlugError('Nur Kleinbuchstaben, Zahlen und Bindestriche');
    } else {
      setSlugError(null);
    }
  };

  const handleAutoSlug = () => {
    if (title) {
      const generated = generateSlug(title);
      setSlug(generated);
      setSlugError(null);
    }
  };

  const handleAddTag = () => {
    const trimmed = tagInput.trim().toLowerCase().replace(/\s+/g, '-');
    if (trimmed && !tags.includes(trimmed) && tags.length < 10 && /^[a-z0-9-]+$/.test(trimmed)) {
      setTags([...tags, trimmed]);
      setTagInput('');
    }
  };

  const handleRemoveTag = (tag: string) => {
    setTags(tags.filter((t) => t !== tag));
  };

  const handleUploadInlineImage = useCallback(async (file: File): Promise<string> => {
    const baseName = file.name.replace(/\.[^.]+$/, '');
    const path = buildBlogInlinePath(postIdForUploads, baseName, file.type);
    return uploadBlogAsset(file, path);
  }, [postIdForUploads]);

  const handleSave = async () => {
    if (!title.trim()) {
      setError('Titel ist erforderlich');
      return;
    }
    if (!category) {
      setError('Rubrik ist erforderlich');
      return;
    }
    if (!slug || !isValidSlug(slug)) {
      setError('Gültiger Slug ist erforderlich');
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      if (isEdit && post && onUpdate) {
        const update: UpdateBlogPostBody = {
          slug,
          category: category as BlogCategorySlug,
          title,
          excerpt: excerpt || null,
          content,
          tags,
          seoTitle: seoTitle || null,
          seoDescription: seoDescription || null,
          isPublished,
          showCta,
        };
        await onUpdate(post.id, update);
      } else if (onCreate) {
        const create: CreateBlogPostBody = {
          locale,
          slug,
          category: category as BlogCategorySlug,
          title,
          excerpt: excerpt || undefined,
          content,
          tags,
          seoTitle: seoTitle || undefined,
          seoDescription: seoDescription || undefined,
          isPublished,
          showCta,
          ...(defaultTranslationGroupId && { translationGroupId: defaultTranslationGroupId }),
        };
        await onCreate(create);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Speichern fehlgeschlagen');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-panel rounded-xl border border-border w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 className="text-lg font-semibold text-text-primary">
            {isEdit ? 'Post bearbeiten' : 'Neuer Post'}
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-text-muted hover:bg-highlight-hover transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-sm text-red-500">
              {error}
            </div>
          )}

          {/* Locale (only on create) */}
          {!isEdit && (
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-1">
                Sprache
              </label>
              <select
                value={locale}
                onChange={(e) => setLocale(e.target.value as BlogLocale)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-panel text-text-primary"
              >
                <option value="de">🇩🇪 Deutsch</option>
                <option value="en">🇺🇸 English</option>
              </select>
              {defaultTranslationGroupId && (
                <p className="mt-1 text-xs text-text-muted flex items-center gap-1">
                  <Globe className="w-3 h-3" />
                  Übersetzung wird mit dem Original verknüpft
                </p>
              )}
            </div>
          )}

          {/* Category */}
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-1">
              Rubrik <span className="text-red-500">*</span>
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as BlogCategorySlug | '')}
              className="w-full px-3 py-2 rounded-lg border border-border bg-panel text-text-primary"
            >
              <option value="">— Rubrik wählen —</option>
              {BLOG_CATEGORIES_LIST.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.nameByLocale.de} / {cat.nameByLocale.en}
                </option>
              ))}
            </select>
          </div>

          {/* Title */}
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-1">
              Titel
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-panel text-text-primary"
              placeholder="Z.B. Personalisiertes Kinderbuch erstellen — der ultimative Guide"
            />
          </div>

          {/* Slug */}
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-1">
              Slug (URL-Pfad)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={slug}
                onChange={(e) => handleSlugChange(e.target.value)}
                className={cn(
                  'flex-1 px-3 py-2 rounded-lg border bg-panel text-text-primary',
                  slugError ? 'border-red-500' : 'border-border',
                )}
                placeholder="personalisiertes-kinderbuch-erstellen"
              />
              <Button variant="secondary" size="md" onClick={handleAutoSlug} disabled={!title}>
                Auto
              </Button>
            </div>
            {slugError && <p className="mt-1 text-xs text-red-500">{slugError}</p>}
            {slug && !slugError && (
              <p className="mt-1 text-xs text-text-muted">
                /blog/
                {category
                  ? getCategorySlugForLocale(category as BlogCategorySlug, locale)
                  : '<rubrik>'}
                /{slug}
              </p>
            )}
          </div>

          {/* Excerpt */}
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-1">
              Excerpt (Vorschau-Text, max 500 Zeichen)
            </label>
            <textarea
              value={excerpt}
              onChange={(e) => setExcerpt(e.target.value)}
              rows={2}
              maxLength={500}
              className="w-full px-3 py-2 rounded-lg border border-border bg-panel text-text-primary resize-none"
              placeholder="Kurzer Teaser für die Übersicht und Meta-Description-Fallback."
            />
          </div>

          {/* Cover is generated automatically from the category — no upload field. */}
          <div className="rounded-lg border border-border bg-surface/40 p-3 text-xs text-text-muted">
            Das Cover-Bild wird automatisch aus der gewählten Rubrik gerendert
            (siehe <code>src/lib/blog/cover-designs/</code>) — kein manueller
            Upload nötig.
          </div>

          {/* Tags */}
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-1">
              Tags (max 10, lowercase mit Bindestrich)
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary/10 text-primary text-xs"
                >
                  {tag}
                  <button onClick={() => handleRemoveTag(tag)}>
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddTag();
                  }
                }}
                placeholder="z.B. kinderbuch"
                className="flex-1 px-3 py-2 rounded-lg border border-border bg-panel text-text-primary text-sm"
              />
              <Button variant="secondary" size="md" onClick={handleAddTag}>
                <Plus className="w-4 h-4" />
              </Button>
            </div>
          </div>

          {/* Content */}
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-1">
              Inhalt
            </label>
            <BlogEditor value={content} onChange={setContent} onUploadImage={handleUploadInlineImage} />
          </div>

          {/* SEO */}
          <details className="rounded-lg border border-border bg-surface/50">
            <summary className="cursor-pointer p-3 text-sm font-medium text-text-secondary">
              SEO-Felder (optional, überschreiben Title/Excerpt für Suchmaschinen)
            </summary>
            <div className="p-3 pt-0 space-y-3">
              <div>
                <label className="block text-xs text-text-muted mb-1">SEO-Titel</label>
                <input
                  type="text"
                  value={seoTitle}
                  onChange={(e) => setSeoTitle(e.target.value)}
                  maxLength={70}
                  className="w-full px-3 py-2 rounded-lg border border-border bg-panel text-text-primary text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-text-muted mb-1">SEO-Description (max 160)</label>
                <textarea
                  value={seoDescription}
                  onChange={(e) => setSeoDescription(e.target.value)}
                  rows={2}
                  maxLength={160}
                  className="w-full px-3 py-2 rounded-lg border border-border bg-panel text-text-primary text-sm resize-none"
                />
              </div>
            </div>
          </details>

          {/* Publish */}
          <div className="flex items-center gap-3 p-3 rounded-lg bg-surface/50 border border-border">
            <input
              id="blog-published"
              type="checkbox"
              checked={isPublished}
              onChange={(e) => setIsPublished(e.target.checked)}
              className="w-4 h-4"
            />
            <label htmlFor="blog-published" className="text-sm text-text-primary cursor-pointer">
              Veröffentlichen{post?.publishedAt ? ` (zuerst veröffentlicht: ${new Date(post.publishedAt).toLocaleDateString('de-DE')})` : ''}
            </label>
          </div>

          {/* Show CTA */}
          <div className="flex items-center gap-3 p-3 rounded-lg bg-surface/50 border border-border">
            <input
              id="blog-show-cta"
              type="checkbox"
              checked={showCta}
              onChange={(e) => setShowCta(e.target.checked)}
              className="w-4 h-4"
            />
            <label htmlFor="blog-show-cta" className="text-sm text-text-primary cursor-pointer">
              Trial-CTA am Ende des Artikels anzeigen
            </label>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 p-4 border-t border-border">
          <Button variant="secondary" onClick={onClose} disabled={isSaving}>
            Abbrechen
          </Button>
          <Button variant="cta" onClick={handleSave} disabled={isSaving || !!slugError || !category}>
            {isSaving ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Speichere...
              </>
            ) : isEdit ? (
              'Speichern'
            ) : (
              'Erstellen'
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
