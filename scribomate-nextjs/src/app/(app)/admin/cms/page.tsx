'use client';

/**
 * Admin CMS Page
 *
 * Unified content management: channel editing + book-to-channel assignment.
 * Channels are listed as collapsible cards. Each channel shows its books
 * with CRUD actions (add, edit, remove, toggle featured).
 *
 * @since Story cms02: CMS Admin UI
 */

import React, { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Loader2,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Star,
  Trash2,
  Pencil,
  Plus,
  Globe,
  GlobeLock,
  ExternalLink,
  Volume2,
  Link2,
} from 'lucide-react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { AdminGuard } from '@/components/shared';
import { Button } from '@/components/design-system';
import { useConfirmDialog } from '@/lib/contexts/ConfirmDialogContext';
import { cn } from '@/lib/utils';
import { useCmsChannels } from '@/lib/hooks/admin/useCmsChannels';
import { useCmsChannelBooks } from '@/lib/hooks/admin/useCmsChannelBooks';
import { AddBookToChannelDialog } from '@/components/Admin/CMS/AddBookToChannelDialog';
import { ChannelBookEditDialog } from '@/components/Admin/CMS/ChannelBookEditDialog';
import { BlogAdminPanel } from '@/components/Admin/CMS/Blog/BlogAdminPanel';
import type {
  CmsChannel,
  CmsChannelBookWithDetails,
  ChannelPlatformLinks,
} from '@/lib/types/cms.types';

// =============================================================================
// Platform Links Editor (inline in channel card)
// =============================================================================

function PlatformLinksEditor({
  links,
  onSave,
  isSaving,
}: {
  links: ChannelPlatformLinks;
  onSave: (links: ChannelPlatformLinks) => void;
  isSaving: boolean;
}) {
  const { t } = useTranslation();
  const [values, setValues] = useState<ChannelPlatformLinks>({
    youtube_de: links.youtube_de || '',
    youtube_en: links.youtube_en || '',
    spotify_de: links.spotify_de || '',
    spotify_en: links.spotify_en || '',
  });

  const hasChanges =
    values.youtube_de !== (links.youtube_de || '') ||
    values.youtube_en !== (links.youtube_en || '') ||
    values.spotify_de !== (links.spotify_de || '') ||
    values.spotify_en !== (links.spotify_en || '');

  const fields: { key: keyof ChannelPlatformLinks; label: string }[] = [
    { key: 'youtube_de', label: 'YouTube DE' },
    { key: 'youtube_en', label: 'YouTube EN' },
    { key: 'spotify_de', label: 'Spotify DE' },
    { key: 'spotify_en', label: 'Spotify EN' },
  ];

  return (
    <div className="mt-3 p-3 bg-surface/50 rounded-lg border border-border/50 space-y-2">
      <p className="text-xs font-medium text-text-secondary mb-2">
        {t('admin.cms.platformLinks', 'Channel Platform Links')}
      </p>
      {fields.map(({ key, label }) => (
        <div key={key} className="flex items-center gap-2">
          <span className="text-xs text-text-muted w-24 shrink-0">{label}</span>
          <input
            type="url"
            value={values[key] || ''}
            onChange={(e) => setValues((prev) => ({ ...prev, [key]: e.target.value }))}
            placeholder="https://..."
            className="flex-1 px-2 py-1.5 text-xs rounded border border-border bg-panel text-text-primary placeholder:text-text-muted"
          />
        </div>
      ))}
      {hasChanges && (
        <div className="flex justify-end pt-1">
          <Button
            variant="cta"
            size="sm"
            onClick={() => {
              // Clean empty strings to undefined
              const cleaned: ChannelPlatformLinks = {};
              if (values.youtube_de) cleaned.youtube_de = values.youtube_de;
              if (values.youtube_en) cleaned.youtube_en = values.youtube_en;
              if (values.spotify_de) cleaned.spotify_de = values.spotify_de;
              if (values.spotify_en) cleaned.spotify_en = values.spotify_en;
              onSave(cleaned);
            }}
            disabled={isSaving}
          >
            {isSaving ? <Loader2 className="w-3 h-3 animate-spin" /> : t('common.save', 'Save')}
          </Button>
        </div>
      )}
    </div>
  );
}

// =============================================================================
// Channel Book Card
// =============================================================================

function ChannelBookCard({
  book,
  channelName,
  onEdit,
  onRemove,
  onToggleFeatured,
}: {
  book: CmsChannelBookWithDetails;
  channelName: string;
  onEdit: () => void;
  onRemove: () => void;
  onToggleFeatured: () => void;
}) {
  const localeFlag = book.locale === 'de' ? '🇩🇪' : '🇺🇸';
  const linkCount =
    (book.platformLinks?.youtube ? 1 : 0) + (book.platformLinks?.spotify ? 1 : 0);

  return (
    <div
      className={cn(
        'p-3 rounded-lg border transition-colors',
        book.isFeatured
          ? 'bg-amber-500/5 border-amber-500/20'
          : 'bg-panel border-border'
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <span className="text-base">{localeFlag}</span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-text-primary truncate">
                {book.bookTitle}
              </span>
              {book.isFeatured && (
                <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
              )}
            </div>
            <div className="flex items-center gap-2 text-xs text-text-muted">
              {book.slug && (
                <span className="flex items-center gap-0.5">
                  <Link2 className="w-3 h-3" />
                  /channels/{channelName}/{book.slug}
                </span>
              )}
              <span>{book.sectionCount} sections</span>
              {book.hasAudio && (
                <span className="flex items-center gap-0.5 text-blue-500">
                  <Volume2 className="w-3 h-3" />
                </span>
              )}
              {linkCount > 0 && (
                <span className="flex items-center gap-0.5">
                  <ExternalLink className="w-3 h-3" />
                  {linkCount} links
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={onToggleFeatured}
            title={book.isFeatured ? 'Remove from featured' : 'Mark as featured'}
            className={cn(
              'p-1.5 rounded-lg transition-colors',
              book.isFeatured
                ? 'text-amber-500 hover:bg-amber-500/10'
                : 'text-text-muted hover:bg-highlight-hover'
            )}
          >
            <Star className={cn('w-4 h-4', book.isFeatured && 'fill-amber-500')} />
          </button>
          <button
            onClick={onEdit}
            className="p-1.5 rounded-lg text-text-muted hover:bg-highlight-hover transition-colors"
          >
            <Pencil className="w-4 h-4" />
          </button>
          <button
            onClick={onRemove}
            className="p-1.5 rounded-lg text-text-muted hover:bg-red-500/10 hover:text-red-500 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// Channel Card (collapsible)
// =============================================================================

function ChannelCard({
  channel,
  isExpanded,
  onToggle,
  onUpdateChannel,
}: {
  channel: CmsChannel;
  isExpanded: boolean;
  onToggle: () => void;
  onUpdateChannel: (id: string, data: import('@/lib/types/cms.types').UpdateChannelInput) => Promise<CmsChannel>;
}) {
  const { t } = useTranslation();
  const { showConfirm } = useConfirmDialog();
  const { books, loading: booksLoading, addBook, updateBook, removeBook } =
    useCmsChannelBooks(isExpanded ? channel.id : null);

  const [showPlatformLinks, setShowPlatformLinks] = useState(false);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [editingBook, setEditingBook] = useState<CmsChannelBookWithDetails | null>(null);
  const [isSavingLinks, setIsSavingLinks] = useState(false);

  const platformLinkCount = Object.values(channel.platformLinks || {}).filter(Boolean).length;

  const handleToggleActive = useCallback(async () => {
    await onUpdateChannel(channel.id, { isActive: !channel.isActive });
  }, [channel, onUpdateChannel]);

  const handleSavePlatformLinks = useCallback(
    async (links: ChannelPlatformLinks) => {
      try {
        setIsSavingLinks(true);
        await onUpdateChannel(channel.id, { platformLinks: links });
      } finally {
        setIsSavingLinks(false);
      }
    },
    [channel.id, onUpdateChannel]
  );

  const handleToggleFeatured = useCallback(
    async (book: CmsChannelBookWithDetails) => {
      await updateBook(book.id, { isFeatured: !book.isFeatured });
    },
    [updateBook]
  );

  const handleRemoveBook = useCallback(
    (book: CmsChannelBookWithDetails) => {
      showConfirm(
        {
          title: t('admin.cms.removeBookTitle', 'Remove Book?'),
          message: t(
            'admin.cms.removeBookMessage',
            `Remove "${book.bookTitle}" from this channel? The book itself will not be deleted.`
          ),
          confirmText: t('common.remove', 'Remove'),
          cancelText: t('common.cancel', 'Cancel'),
        },
        (confirmed) => {
          if (confirmed) {
            removeBook(book.id);
          }
        }
      );
    },
    [showConfirm, removeBook, t]
  );

  return (
    <div className="bg-panel rounded-xl border border-border overflow-hidden">
      {/* Channel Header */}
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between p-4 hover:bg-highlight-hover transition-colors text-left"
      >
        <div className="flex items-center gap-3">
          <span className="text-2xl">{channel.emoji}</span>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-text-primary">
                {t(channel.titleKey, channel.name)}
              </span>
              <span
                className={cn(
                  'px-2 py-0.5 rounded-full text-xs font-medium',
                  channel.isActive
                    ? 'bg-green-500/10 text-green-600'
                    : 'bg-text-muted/10 text-text-muted'
                )}
              >
                {channel.isActive ? 'Active' : 'Inactive'}
              </span>
            </div>
            <div className="flex items-center gap-3 text-xs text-text-muted mt-0.5">
              <span>#{channel.displayOrder}</span>
              <span>{platformLinkCount} platform links</span>
              {isExpanded && <span>{books.length} books</span>}
            </div>
          </div>
        </div>
        {isExpanded ? (
          <ChevronUp className="w-5 h-5 text-text-muted" />
        ) : (
          <ChevronDown className="w-5 h-5 text-text-muted" />
        )}
      </button>

      {/* Expanded Content */}
      {isExpanded && (
        <div className="px-4 pb-4 space-y-3">
          {/* Channel Actions */}
          <div className="flex items-center gap-2 border-t border-border/50 pt-3">
            <Button
              variant={channel.isActive ? 'secondary' : 'cta'}
              size="sm"
              onClick={handleToggleActive}
            >
              {channel.isActive ? (
                <>
                  <GlobeLock className="w-4 h-4 mr-1" />
                  {t('admin.cms.deactivate', 'Deactivate')}
                </>
              ) : (
                <>
                  <Globe className="w-4 h-4 mr-1" />
                  {t('admin.cms.activate', 'Activate')}
                </>
              )}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowPlatformLinks(!showPlatformLinks)}
            >
              <ExternalLink className="w-4 h-4 mr-1" />
              {t('admin.cms.editLinks', 'Platform Links')}
              {showPlatformLinks ? (
                <ChevronUp className="w-3 h-3 ml-1" />
              ) : (
                <ChevronDown className="w-3 h-3 ml-1" />
              )}
            </Button>
          </div>

          {/* Platform Links Editor */}
          {showPlatformLinks && (
            <PlatformLinksEditor
              links={channel.platformLinks}
              onSave={handleSavePlatformLinks}
              isSaving={isSavingLinks}
            />
          )}

          {/* Books Section */}
          <div className="border-t border-border/50 pt-3">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-sm font-medium text-text-secondary">
                {t('admin.cms.booksInChannel', 'Books in this channel')}
              </h4>
              <Button
                variant="primary"
                size="sm"
                onClick={() => setShowAddDialog(true)}
              >
                <Plus className="w-4 h-4 mr-1" />
                {t('admin.cms.addBook', 'Add Book')}
              </Button>
            </div>

            {booksLoading ? (
              <div className="flex items-center justify-center py-6">
                <Loader2 className="w-5 h-5 animate-spin text-text-muted" />
              </div>
            ) : books.length === 0 ? (
              <div className="text-center py-6 text-text-muted text-sm">
                {t('admin.cms.noChannelBooks', 'No books assigned to this channel yet.')}
              </div>
            ) : (
              <div className="space-y-2">
                {books.map((book) => (
                  <ChannelBookCard
                    key={book.id}
                    book={book}
                    channelName={channel.name}
                    onEdit={() => setEditingBook(book)}
                    onRemove={() => handleRemoveBook(book)}
                    onToggleFeatured={() => handleToggleFeatured(book)}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Add Book Dialog */}
          {showAddDialog && (
            <AddBookToChannelDialog
              channelId={channel.id}
              channelName={channel.name}
              existingBooks={books}
              onAdd={async (data) => {
                await addBook({
                  bookId: data.bookId,
                  locale: data.locale,
                  slug: data.slug,
                  seoDescription: data.seoDescription,
                });
              }}
              onClose={() => setShowAddDialog(false)}
            />
          )}

          {/* Edit Book Dialog */}
          {editingBook && (
            <ChannelBookEditDialog
              book={editingBook}
              channelName={channel.name}
              onSave={updateBook}
              onClose={() => setEditingBook(null)}
            />
          )}
        </div>
      )}
    </div>
  );
}

// =============================================================================
// Main CMS Page Content
// =============================================================================

type CmsTab = 'channels' | 'blog';

function CmsPageContent() {
  const { t } = useTranslation();
  const { channels, loading, error, loadChannels, updateChannel } = useCmsChannels();
  const [expandedChannelId, setExpandedChannelId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<CmsTab>('channels');

  if (loading) {
    return (
      <ScreenLayout>
        <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh]">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
          <p className="mt-4 text-text-secondary">
            {t('common.loading', 'Loading...')}
          </p>
        </div>
      </ScreenLayout>
    );
  }

  if (error) {
    return (
      <ScreenLayout>
        <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh]">
          <AlertCircle className="w-12 h-12 text-red-500 mb-4" />
          <p className="text-text-primary font-medium mb-2">
            {t('admin.cms.errorTitle', 'Failed to load channels')}
          </p>
          <p className="text-text-secondary text-sm mb-4">{error}</p>
          <Button variant="secondary" onClick={loadChannels}>
            {t('common.retry', 'Retry')}
          </Button>
        </div>
      </ScreenLayout>
    );
  }

  return (
    <ScreenLayout>
      <div className="container mx-auto px-6 py-8 max-w-4xl relative z-10">
        {/* Header */}
        <div className="mb-6">
          <h1 className="text-3xl font-bold bg-gradient-to-r from-indigo-600 via-purple-600 to-cyan-600 dark:from-purple-400 dark:via-pink-400 dark:to-cyan-400 bg-clip-text text-transparent mb-2">
            {t('admin.cms.title', 'Content Management')}
          </h1>
          <p className="text-text-secondary">
            {t(
              'admin.cms.description',
              'Manage channels and assign books for public content discovery.'
            )}
          </p>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 mb-6 border-b border-border">
          <TabButton
            active={activeTab === 'channels'}
            onClick={() => setActiveTab('channels')}
          >
            Channels
          </TabButton>
          <TabButton
            active={activeTab === 'blog'}
            onClick={() => setActiveTab('blog')}
          >
            Blog
          </TabButton>
        </div>

        {activeTab === 'blog' && <BlogAdminPanel />}

        {activeTab === 'channels' && (
          <>
        {/* Summary Stats */}
        <div className="grid grid-cols-3 gap-4 mb-8">
          <div className="bg-panel rounded-xl p-4 border border-border">
            <div className="flex items-center gap-2 mb-1">
              <Globe className="w-4 h-4 text-text-muted" />
              <span className="text-sm text-text-muted">Channels</span>
            </div>
            <span className="text-2xl font-bold text-text-primary">{channels.length}</span>
          </div>
          <div className="bg-panel rounded-xl p-4 border border-border">
            <div className="flex items-center gap-2 mb-1">
              <Globe className="w-4 h-4 text-green-500" />
              <span className="text-sm text-text-muted">Active</span>
            </div>
            <span className="text-2xl font-bold text-green-600">
              {channels.filter((c) => c.isActive).length}
            </span>
          </div>
          <div className="bg-panel rounded-xl p-4 border border-border">
            <div className="flex items-center gap-2 mb-1">
              <Star className="w-4 h-4 text-amber-500" />
              <span className="text-sm text-text-muted">Inactive</span>
            </div>
            <span className="text-2xl font-bold text-text-primary">
              {channels.filter((c) => !c.isActive).length}
            </span>
          </div>
        </div>

        {/* Channel List */}
        <div className="space-y-3">
          {channels.map((channel) => (
            <ChannelCard
              key={channel.id}
              channel={channel}
              isExpanded={expandedChannelId === channel.id}
              onToggle={() =>
                setExpandedChannelId(
                  expandedChannelId === channel.id ? null : channel.id
                )
              }
              onUpdateChannel={updateChannel}
            />
          ))}
        </div>

        {/* Info Note */}
        <div className="mt-8 p-4 bg-blue-500/5 border border-blue-500/20 rounded-xl">
          <p className="text-sm text-text-secondary">
            <strong className="text-text-primary">
              {t('admin.cms.noteTitle', 'Note:')}
            </strong>{' '}
            {t(
              'admin.cms.noteText',
              'Books assigned to active channels are visible to the public. Toggle the active status to control channel visibility. Use the featured flag to highlight books on the landing page.'
            )}
          </p>
        </div>
        </>
        )}
      </div>
    </ScreenLayout>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors',
        active
          ? 'border-primary text-primary'
          : 'border-transparent text-text-muted hover:text-text-primary',
      )}
    >
      {children}
    </button>
  );
}

// =============================================================================
// Page Export
// =============================================================================

export default function AdminCmsPage() {
  return (
    <AdminGuard allowModerator>
      <CmsPageContent />
    </AdminGuard>
  );
}
