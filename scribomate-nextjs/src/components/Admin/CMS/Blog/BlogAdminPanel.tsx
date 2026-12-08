'use client';

/**
 * Blog Admin Panel
 *
 * Lists all blog posts (drafts + published), grouped by translation_group_id.
 * Provides create/edit/delete + "Add translation" actions.
 *
 * @since Blog CMS
 */

import React, { useMemo, useState } from 'react';
import {
  Loader2, AlertCircle, Plus, Pencil, Trash2, Globe, Eye, EyeOff, TagIcon,
} from 'lucide-react';
import { Button } from '@/components/design-system';
import { useConfirmDialog } from '@/lib/contexts/ConfirmDialogContext';
import { useCmsBlogPosts } from '@/lib/hooks/admin/useCmsBlogPosts';
import { BlogPostEditDialog } from './BlogPostEditDialog';
import { cn } from '@/lib/utils';
import type { CmsBlogPost, BlogLocale } from '@/lib/types/cms-blog.types';
import {
  buildBlogPostPath,
  getBlogCategoryView,
} from '@/lib/config/blog-categories.config';

interface DialogState {
  open: boolean;
  post?: CmsBlogPost;
  defaultLocale?: BlogLocale;
  defaultTranslationGroupId?: string;
}

export function BlogAdminPanel() {
  const { posts, loading, error, loadPosts, createPost, updatePost, deletePost } = useCmsBlogPosts();
  const { showConfirm } = useConfirmDialog();
  const [dialog, setDialog] = useState<DialogState>({ open: false });

  const grouped = useMemo(() => groupByTranslationGroup(posts), [posts]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center py-12">
        <AlertCircle className="w-10 h-10 text-red-500 mb-2" />
        <p className="text-text-primary font-medium mb-1">Fehler beim Laden</p>
        <p className="text-text-secondary text-sm mb-3">{error}</p>
        <Button variant="secondary" onClick={loadPosts}>Erneut versuchen</Button>
      </div>
    );
  }

  const handleDelete = (post: CmsBlogPost) => {
    showConfirm(
      {
        title: 'Post löschen?',
        message: `"${post.title}" wird unwiderruflich gelöscht.`,
        confirmText: 'Löschen',
        cancelText: 'Abbrechen',
      },
      (confirmed) => {
        if (confirmed) {
          deletePost(post.id).catch(() => { /* toast handled in hook */ });
        }
      },
    );
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-text-primary">Blog-Posts</h2>
          <p className="text-sm text-text-muted">
            {posts.length} Posts insgesamt — {posts.filter((p) => p.isPublished).length} veröffentlicht
          </p>
        </div>
        <Button variant="cta" onClick={() => setDialog({ open: true })}>
          <Plus className="w-4 h-4 mr-1" />
          Neuer Post
        </Button>
      </div>

      {/* Empty state */}
      {posts.length === 0 && (
        <div className="text-center py-16 rounded-xl border border-dashed border-border">
          <p className="text-text-muted">Noch keine Posts. Lege den ersten an.</p>
        </div>
      )}

      {/* Grouped list */}
      <div className="space-y-3">
        {grouped.map((group) => (
          <TranslationGroupCard
            key={group.translationGroupId}
            posts={group.posts}
            onEdit={(post) => setDialog({ open: true, post })}
            onDelete={handleDelete}
            onAddTranslation={(missingLocale, translationGroupId) =>
              setDialog({
                open: true,
                defaultLocale: missingLocale,
                defaultTranslationGroupId: translationGroupId,
              })
            }
          />
        ))}
      </div>

      {/* Dialog */}
      {dialog.open && (
        <BlogPostEditDialog
          post={dialog.post}
          defaultLocale={dialog.defaultLocale}
          defaultTranslationGroupId={dialog.defaultTranslationGroupId}
          onCreate={createPost}
          onUpdate={updatePost}
          onClose={() => setDialog({ open: false })}
        />
      )}
    </div>
  );
}

// =============================================================================
// Translation Group Card
// =============================================================================

interface GroupCardProps {
  posts: CmsBlogPost[];
  onEdit: (post: CmsBlogPost) => void;
  onDelete: (post: CmsBlogPost) => void;
  onAddTranslation: (missingLocale: BlogLocale, translationGroupId: string) => void;
}

function TranslationGroupCard({ posts, onEdit, onDelete, onAddTranslation }: GroupCardProps) {
  const locales = new Set(posts.map((p) => p.locale));
  const missingLocale: BlogLocale | null = !locales.has('de')
    ? 'de'
    : !locales.has('en')
      ? 'en'
      : null;
  const translationGroupId = posts[0].translationGroupId;

  return (
    <div className="rounded-xl border border-border bg-panel overflow-hidden">
      {posts
        .sort((a, b) => a.locale.localeCompare(b.locale))
        .map((post, idx) => (
          <div
            key={post.id}
            className={cn(
              'flex items-center gap-3 p-3',
              idx > 0 && 'border-t border-border/50',
            )}
          >
            <span className="text-lg">{post.locale === 'de' ? '🇩🇪' : '🇺🇸'}</span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-text-primary truncate">
                  {post.title}
                </span>
                <span
                  className={cn(
                    'px-1.5 py-0.5 rounded-full text-[10px] font-medium',
                    post.isPublished
                      ? 'bg-green-500/10 text-green-600'
                      : 'bg-amber-500/10 text-amber-600',
                  )}
                >
                  {post.isPublished ? (
                    <span className="flex items-center gap-0.5"><Eye className="w-3 h-3" /> Live</span>
                  ) : (
                    <span className="flex items-center gap-0.5"><EyeOff className="w-3 h-3" /> Draft</span>
                  )}
                </span>
              </div>
              <div className="flex items-center gap-3 text-xs text-text-muted mt-0.5">
                <span>{buildBlogPostPath(post.category, post.slug, post.locale)}</span>
                <span className="px-1.5 py-0.5 rounded-full bg-primary/10 text-primary font-medium">
                  {getBlogCategoryView(post.category, post.locale).shortName}
                </span>
                {post.readingTimeMinutes != null && <span>{post.readingTimeMinutes} min Lesezeit</span>}
                {post.tags.length > 0 && (
                  <span className="flex items-center gap-0.5">
                    <TagIcon className="w-3 h-3" />
                    {post.tags.slice(0, 3).join(', ')}
                    {post.tags.length > 3 && ` +${post.tags.length - 3}`}
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={() => onEdit(post)}
                className="p-1.5 rounded-lg text-text-muted hover:bg-highlight-hover transition-colors"
                title="Bearbeiten"
              >
                <Pencil className="w-4 h-4" />
              </button>
              <button
                onClick={() => onDelete(post)}
                className="p-1.5 rounded-lg text-text-muted hover:bg-red-500/10 hover:text-red-500 transition-colors"
                title="Löschen"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}

      {missingLocale && (
        <div className="border-t border-border/50 p-2 bg-surface/30 flex justify-end">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onAddTranslation(missingLocale, translationGroupId)}
          >
            <Globe className="w-3.5 h-3.5 mr-1" />
            {missingLocale === 'de' ? '🇩🇪 Deutsche' : '🇺🇸 Englische'} Übersetzung anlegen
          </Button>
        </div>
      )}
    </div>
  );
}

// =============================================================================
// Helpers
// =============================================================================

interface TranslationGroup {
  translationGroupId: string;
  posts: CmsBlogPost[];
}

function groupByTranslationGroup(posts: CmsBlogPost[]): TranslationGroup[] {
  const map = new Map<string, CmsBlogPost[]>();
  for (const post of posts) {
    const list = map.get(post.translationGroupId) ?? [];
    list.push(post);
    map.set(post.translationGroupId, list);
  }
  return Array.from(map.entries())
    .map(([translationGroupId, posts]) => ({ translationGroupId, posts }))
    .sort((a, b) => {
      const aMax = Math.max(...a.posts.map((p) => new Date(p.updatedAt).getTime()));
      const bMax = Math.max(...b.posts.map((p) => new Date(p.updatedAt).getTime()));
      return bMax - aMax;
    });
}
