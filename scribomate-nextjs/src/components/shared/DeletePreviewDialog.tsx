/**
 * DeletePreviewDialog - Shows what will be deleted and allows cascade options
 *
 * Displays a preview of all entities that will be affected when deleting
 * an entity, with toggles for optional cascade deletions.
 *
 * @since Cascade Delete Strategy Implementation
 */

'use client';

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Trash2,
  X,
  Loader2,
  BookOpen,
  FileText,
  Image,
  MessageCircle,
  Users,
  Globe,
  Layers,
  Link2,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { useDeletePreview } from '@/lib/contexts/DeletePreviewContext';
import type {
  CascadeDeleteOptions,
  BookDeletePreview,
  SeriesDeletePreview,
  EpisodeDeletePreview,
  WorldDeletePreview,
  RelatedEntity,
} from '@/types/delete-preview.types';
import { cn } from '@/lib/utils';
import { Button } from '@/components/design-system';

// =============================================================================
// Sub-Components
// =============================================================================

interface DeleteItemProps {
  icon: React.ReactNode;
  label: string;
  count?: number;
  description?: string;
  variant?: 'cascade' | 'optional';
  checked?: boolean;
  onToggle?: () => void;
}

const DeleteItem: React.FC<DeleteItemProps> = ({
  icon,
  label,
  count,
  description,
  variant = 'cascade',
  checked,
  onToggle,
}) => {
  const isCascade = variant === 'cascade';

  return (
    <div
      className={cn(
        'flex items-center gap-3 px-3 py-2 rounded-lg',
        isCascade ? 'bg-red-500/10' : 'bg-highlight hover:bg-highlight-hover',
        !isCascade && onToggle && 'cursor-pointer'
      )}
      onClick={!isCascade && onToggle ? onToggle : undefined}
    >
      {/* Checkbox for optional items */}
      {!isCascade && (
        <input
          type="checkbox"
          checked={checked ?? false}
          onChange={onToggle}
          className="w-4 h-4 rounded border-border text-red-500 focus:ring-red-500"
          onClick={(e) => e.stopPropagation()}
        />
      )}

      {/* Icon */}
      <div
        className={cn(
          'w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0',
          isCascade
            ? 'bg-red-500/20 text-red-500'
            : 'bg-amber-500/20 text-amber-500'
        )}
      >
        {icon}
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-text-primary truncate">
            {label}
          </span>
          {count !== undefined && (
            <span className="text-xs text-text-muted">({count})</span>
          )}
        </div>
        {description && (
          <p className="text-xs text-text-muted truncate">{description}</p>
        )}
      </div>

      {/* Status indicator */}
      {isCascade && (
        <span className="text-xs font-medium text-red-500 whitespace-nowrap">
          wird gelöscht
        </span>
      )}
    </div>
  );
};

interface CollapsibleSectionProps {
  title: string;
  count: number;
  children: React.ReactNode;
  defaultOpen?: boolean;
}

const CollapsibleSection: React.FC<CollapsibleSectionProps> = ({
  title,
  count,
  children,
  defaultOpen = true,
}) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  return (
    <div className="border border-border rounded-lg overflow-hidden">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between px-4 py-3 bg-highlight hover:bg-highlight-hover transition-colors"
      >
        <div className="flex items-center gap-2">
          {isOpen ? (
            <ChevronDown className="w-4 h-4 text-text-muted" />
          ) : (
            <ChevronRight className="w-4 h-4 text-text-muted" />
          )}
          <span className="text-sm font-medium text-text-primary">{title}</span>
          <span className="text-xs text-text-muted">({count})</span>
        </div>
      </button>
      {isOpen && <div className="p-3 space-y-2 bg-panel">{children}</div>}
    </div>
  );
};

// =============================================================================
// Preview Renderers
// =============================================================================

interface BookPreviewProps {
  preview: BookDeletePreview;
  options: CascadeDeleteOptions;
  onOptionsChange: (options: CascadeDeleteOptions) => void;
}

const BookPreview: React.FC<BookPreviewProps> = ({
  preview,
  options,
  onOptionsChange,
}) => {
  const { t } = useTranslation();
  const { willDelete, canDelete } = preview;

  const cascadeItemCount =
    willDelete.sections +
    willDelete.whiteboardSessions +
    willDelete.exportJobs;

  return (
    <div className="space-y-4">
      {/* Always deleted items */}
      {cascadeItemCount > 0 && (
        <CollapsibleSection
          title={t('deletePreview.willDelete', 'Wird gelöscht')}
          count={cascadeItemCount}
        >
          {willDelete.sections > 0 && (
            <DeleteItem
              icon={<FileText className="w-4 h-4" />}
              label={t('deletePreview.sections', 'Sections')}
              count={willDelete.sections}
            />
          )}
          {willDelete.whiteboardSessions > 0 && (
            <DeleteItem
              icon={<MessageCircle className="w-4 h-4" />}
              label={t('deletePreview.whiteboardSessions', 'Whiteboard Sessions')}
              count={willDelete.whiteboardSessions}
            />
          )}
          {willDelete.exportJobs > 0 && (
            <DeleteItem
              icon={<FileText className="w-4 h-4" />}
              label={t('deletePreview.exportJobs', 'Export Jobs')}
              count={willDelete.exportJobs}
            />
          )}
        </CollapsibleSection>
      )}

      {/* Optional cascade items */}
      {(canDelete.episode || canDelete.emptySeries || canDelete.emptyWorld) && (
        <CollapsibleSection
          title={t('deletePreview.canDelete', 'Optional löschen')}
          count={
            (canDelete.episode ? 1 : 0) +
            (canDelete.emptySeries ? 1 : 0) +
            (canDelete.emptyWorld ? 1 : 0)
          }
        >
          {canDelete.episode && (
            <DeleteItem
              icon={<Layers className="w-4 h-4" />}
              label={`Episode: ${canDelete.episode.title}`}
              description={canDelete.episode.description}
              variant="optional"
              checked={options.deleteEpisode}
              onToggle={() =>
                onOptionsChange({
                  ...options,
                  deleteEpisode: !options.deleteEpisode,
                })
              }
            />
          )}
          {canDelete.emptySeries && (
            <DeleteItem
              icon={<Layers className="w-4 h-4" />}
              label={`Series: ${canDelete.emptySeries.title}`}
              description={canDelete.emptySeries.description}
              variant="optional"
              checked={options.deleteEmptySeries}
              onToggle={() =>
                onOptionsChange({
                  ...options,
                  deleteEmptySeries: !options.deleteEmptySeries,
                })
              }
            />
          )}
          {canDelete.emptyWorld && (
            <DeleteItem
              icon={<Globe className="w-4 h-4" />}
              label={`World: ${canDelete.emptyWorld.title}`}
              description={canDelete.emptyWorld.description}
              variant="optional"
              checked={options.deleteEmptyWorld}
              onToggle={() =>
                onOptionsChange({
                  ...options,
                  deleteEmptyWorld: !options.deleteEmptyWorld,
                })
              }
            />
          )}
        </CollapsibleSection>
      )}
    </div>
  );
};

interface SeriesPreviewProps {
  preview: SeriesDeletePreview;
  options: CascadeDeleteOptions;
  onOptionsChange: (options: CascadeDeleteOptions) => void;
}

const SeriesPreview: React.FC<SeriesPreviewProps> = ({
  preview,
  options,
  onOptionsChange,
}) => {
  const { t } = useTranslation();
  const { willDelete, canDelete } = preview;

  return (
    <div className="space-y-4">
      {/* Always deleted items */}
      {willDelete.episodes > 0 && (
        <CollapsibleSection
          title={t('deletePreview.willDelete', 'Wird gelöscht')}
          count={willDelete.episodes}
        >
          <DeleteItem
            icon={<Layers className="w-4 h-4" />}
            label={t('deletePreview.episodes', 'Episodes')}
            count={willDelete.episodes}
          />
        </CollapsibleSection>
      )}

      {/* Optional cascade items */}
      {(canDelete.books.length > 0 || canDelete.emptyWorld) && (
        <CollapsibleSection
          title={t('deletePreview.canDelete', 'Optional löschen')}
          count={canDelete.books.length + (canDelete.emptyWorld ? 1 : 0)}
        >
          {canDelete.books.length > 0 && (
            <DeleteItem
              icon={<BookOpen className="w-4 h-4" />}
              label={t('deletePreview.linkedBooks', 'Verknüpfte Bücher')}
              count={canDelete.books.length}
              description={canDelete.books.map((b) => b.title).join(', ')}
              variant="optional"
              checked={options.deleteBooks}
              onToggle={() =>
                onOptionsChange({
                  ...options,
                  deleteBooks: !options.deleteBooks,
                })
              }
            />
          )}
          {canDelete.emptyWorld && (
            <DeleteItem
              icon={<Globe className="w-4 h-4" />}
              label={`World: ${canDelete.emptyWorld.title}`}
              description={canDelete.emptyWorld.description}
              variant="optional"
              checked={options.deleteEmptyWorld}
              onToggle={() =>
                onOptionsChange({
                  ...options,
                  deleteEmptyWorld: !options.deleteEmptyWorld,
                })
              }
            />
          )}
        </CollapsibleSection>
      )}
    </div>
  );
};

interface EpisodePreviewProps {
  preview: EpisodeDeletePreview;
  options: CascadeDeleteOptions;
  onOptionsChange: (options: CascadeDeleteOptions) => void;
}

const EpisodePreview: React.FC<EpisodePreviewProps> = ({
  preview,
  options,
  onOptionsChange,
}) => {
  const { t } = useTranslation();
  const { canDelete } = preview;

  return (
    <div className="space-y-4">
      {/* Optional cascade items */}
      {(canDelete.book || canDelete.emptySeries) && (
        <CollapsibleSection
          title={t('deletePreview.canDelete', 'Optional löschen')}
          count={(canDelete.book ? 1 : 0) + (canDelete.emptySeries ? 1 : 0)}
        >
          {canDelete.book && (
            <DeleteItem
              icon={<BookOpen className="w-4 h-4" />}
              label={`Buch: ${canDelete.book.title}`}
              description={canDelete.book.description}
              variant="optional"
              checked={options.deleteBook}
              onToggle={() =>
                onOptionsChange({
                  ...options,
                  deleteBook: !options.deleteBook,
                })
              }
            />
          )}
          {canDelete.emptySeries && (
            <DeleteItem
              icon={<Layers className="w-4 h-4" />}
              label={`Series: ${canDelete.emptySeries.title}`}
              description={canDelete.emptySeries.description}
              variant="optional"
              checked={options.deleteEmptySeries}
              onToggle={() =>
                onOptionsChange({
                  ...options,
                  deleteEmptySeries: !options.deleteEmptySeries,
                })
              }
            />
          )}
        </CollapsibleSection>
      )}

      {/* Info when there are no optional items */}
      {!canDelete.book && !canDelete.emptySeries && (
        <p className="text-sm text-text-muted text-center py-4">
          {t('deletePreview.noRelatedItems', 'Keine verknüpften Elemente.')}
        </p>
      )}
    </div>
  );
};

interface WorldPreviewProps {
  preview: WorldDeletePreview;
  options: CascadeDeleteOptions;
  onOptionsChange: (options: CascadeDeleteOptions) => void;
}

const WorldPreview: React.FC<WorldPreviewProps> = ({
  preview,
  options,
  onOptionsChange,
}) => {
  const { t } = useTranslation();
  const { willDelete, canDelete } = preview;

  const cascadeItemCount =
    willDelete.series + willDelete.episodes + willDelete.entities;

  return (
    <div className="space-y-4">
      {/* Always deleted items */}
      {cascadeItemCount > 0 && (
        <CollapsibleSection
          title={t('deletePreview.willDelete', 'Wird gelöscht')}
          count={cascadeItemCount}
        >
          {willDelete.series > 0 && (
            <DeleteItem
              icon={<Layers className="w-4 h-4" />}
              label={t('deletePreview.series', 'Series')}
              count={willDelete.series}
            />
          )}
          {willDelete.episodes > 0 && (
            <DeleteItem
              icon={<Layers className="w-4 h-4" />}
              label={t('deletePreview.episodes', 'Episodes')}
              count={willDelete.episodes}
            />
          )}
          {willDelete.entities > 0 && (
            <DeleteItem
              icon={<Users className="w-4 h-4" />}
              label={t('deletePreview.entities', 'Entities (Characters, etc.)')}
              count={willDelete.entities}
            />
          )}
        </CollapsibleSection>
      )}

      {/* Optional cascade items */}
      {canDelete.books.length > 0 && (
        <CollapsibleSection
          title={t('deletePreview.canDelete', 'Optional löschen')}
          count={canDelete.books.length}
        >
          <DeleteItem
            icon={<BookOpen className="w-4 h-4" />}
            label={t('deletePreview.linkedBooks', 'Verknüpfte Bücher')}
            count={canDelete.books.length}
            description={canDelete.books.map((b) => b.title).join(', ')}
            variant="optional"
            checked={options.deleteWorldBooks}
            onToggle={() =>
              onOptionsChange({
                ...options,
                deleteWorldBooks: !options.deleteWorldBooks,
              })
            }
          />
        </CollapsibleSection>
      )}
    </div>
  );
};

// =============================================================================
// Main Dialog Component
// =============================================================================

export const DeletePreviewDialog: React.FC = () => {
  const { t } = useTranslation();
  const { state, closeDialog, confirmDelete } = useDeletePreview();
  const [cascadeOptions, setCascadeOptions] = useState<CascadeDeleteOptions>({});

  // Reset options when dialog opens
  useEffect(() => {
    if (state.visible) {
      setCascadeOptions({});
    }
  }, [state.visible]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!state.visible) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeDialog();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [state.visible, closeDialog]);

  if (!state.visible) return null;

  // SSR safety
  if (typeof document === 'undefined') return null;

  const { config, previewData, isLoading, error } = state;

  // Get entity type label
  const getEntityTypeLabel = () => {
    switch (config?.entityType) {
      case 'book':
        return t('deletePreview.entityTypes.book', 'Buch');
      case 'series':
        return t('deletePreview.entityTypes.series', 'Series');
      case 'episode':
        return t('deletePreview.entityTypes.episode', 'Episode');
      case 'world':
        return t('deletePreview.entityTypes.world', 'World');
      default:
        return 'Element';
    }
  };

  return createPortal(
    <div
      role="alertdialog"
      aria-modal="true"
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-[9999] animate-in fade-in duration-200"
      onClick={closeDialog}
    >
      <div
        className="bg-panel rounded-xl shadow-2xl max-w-lg w-full mx-4 overflow-hidden animate-in zoom-in-95 duration-200 max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-red-500/10 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5 text-red-500" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-text-primary">
                {getEntityTypeLabel()} {t('deletePreview.title', 'löschen')}
              </h2>
              <p className="text-sm text-text-muted truncate max-w-[300px]">
                {config?.entityTitle}
              </p>
            </div>
          </div>
          <button
            onClick={closeDialog}
            className="p-2 rounded-lg hover:bg-highlight-hover transition-colors"
          >
            <X className="w-5 h-5 text-text-muted" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {isLoading && (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="w-8 h-8 animate-spin text-text-muted" />
            </div>
          )}

          {error && (
            <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-4 text-center">
              <p className="text-sm text-red-500">{error}</p>
            </div>
          )}

          {previewData && !isLoading && (
            <>
              {previewData.type === 'book' && (
                <BookPreview
                  preview={previewData.preview}
                  options={cascadeOptions}
                  onOptionsChange={setCascadeOptions}
                />
              )}
              {previewData.type === 'series' && (
                <SeriesPreview
                  preview={previewData.preview}
                  options={cascadeOptions}
                  onOptionsChange={setCascadeOptions}
                />
              )}
              {previewData.type === 'episode' && (
                <EpisodePreview
                  preview={previewData.preview}
                  options={cascadeOptions}
                  onOptionsChange={setCascadeOptions}
                />
              )}
              {previewData.type === 'world' && (
                <WorldPreview
                  preview={previewData.preview}
                  options={cascadeOptions}
                  onOptionsChange={setCascadeOptions}
                />
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex gap-3 p-6 border-t border-border bg-highlight">
          <Button
            variant="secondary"
            size="lg"
            onClick={closeDialog}
            className="flex-1"
          >
            {t('common.cancel', 'Abbrechen')}
          </Button>
          <Button
            variant="danger"
            size="lg"
            onClick={() => confirmDelete(cascadeOptions)}
            disabled={isLoading || !!error}
            className="flex-1"
          >
            <Trash2 className="w-4 h-4" />
            <span>{t('deletePreview.confirmDelete', 'Endgültig löschen')}</span>
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default DeletePreviewDialog;
