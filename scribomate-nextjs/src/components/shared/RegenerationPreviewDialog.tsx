/**
 * RegenerationPreviewDialog
 *
 * Modal that gates the Whiteboard "Story neu erstellen" pipeline. Three
 * render branches:
 *
 *   - Loading: spinner while the dependency check is in flight
 *   - Blocked: red banner listing entities still used elsewhere; only
 *     action is "Verstanden" (resolves the parent Promise to 'blocked')
 *   - Preview: counts of what will be deleted/reset; buttons are
 *     "Abbrechen" + "Bereinigen & Story neu erstellen"
 *
 * The world-image hint is rendered inline in the Preview branch when any
 * orphan entity has `hasWorldImage === true`, since those world-globally
 * edited records are about to be deleted along with the orphan entity row.
 *
 * @since Whiteboard Story Regeneration
 */

'use client';

import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  X,
  Loader2,
  RefreshCw,
  Trash2,
  Users,
  FileText,
  Image as ImageIcon,
  Info,
} from 'lucide-react';
import { Button } from '@/components/design-system';
import { useRegenerationPreviewInternal } from '@/lib/contexts/RegenerationPreviewContext';

export const RegenerationPreviewDialog: React.FC = () => {
  const { t } = useTranslation();
  const { state, confirm, cancel, dismissBlocked } = useRegenerationPreviewInternal();

  // ESC closes the dialog. Map to either dismissBlocked or cancel based on
  // the state — for the user, ESC always means "I'm done with this dialog".
  useEffect(() => {
    if (!state.visible) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (state.isCleaning) return; // Don't allow escape mid-cleanup
      if (state.check && !state.check.canCleanup) {
        dismissBlocked();
      } else {
        cancel();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [state.visible, state.isCleaning, state.check, cancel, dismissBlocked]);

  if (!state.visible || typeof document === 'undefined') return null;

  const isBlocked = !!state.check && !state.check.canCleanup;
  const handleHeaderClose = () => {
    if (state.isCleaning) return;
    if (isBlocked) dismissBlocked();
    else cancel();
  };

  return createPortal(
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="regeneration-preview-title"
      className="fixed inset-0 bg-black/50 dark:bg-black/70 backdrop-blur-sm z-[9999] flex items-center justify-center p-4 animate-in fade-in duration-200"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !state.isCleaning) {
          handleHeaderClose();
        }
      }}
    >
      <div
        className="bg-panel rounded-xl shadow-2xl w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={
                'w-10 h-10 rounded-full flex items-center justify-center shrink-0 ' +
                (isBlocked ? 'bg-red-500/10' : 'bg-amber-500/10')
              }
            >
              {isBlocked ? (
                <AlertTriangle className="w-5 h-5 text-red-500" />
              ) : (
                <RefreshCw className="w-5 h-5 text-amber-500" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="regeneration-preview-title"
                className="text-lg font-semibold text-text-primary"
              >
                {isBlocked
                  ? t(
                      'whiteboard.regenerate.blockedTitle',
                      'Regenerate aktuell nicht möglich'
                    )
                  : t('whiteboard.regenerate.previewTitle', 'Story neu erstellen?')}
              </h2>
              <p className="text-xs text-text-muted truncate">
                {isBlocked
                  ? t(
                      'whiteboard.regenerate.blockedSubtitle',
                      'Einige Charaktere werden noch in anderen Inhalten verwendet.'
                    )
                  : t(
                      'whiteboard.regenerate.previewSubtitle',
                      'Vorherige Daten werden verworfen, dann startet die neue Story-Erstellung.'
                    )}
              </p>
            </div>
          </div>
          <button
            onClick={handleHeaderClose}
            disabled={state.isCleaning}
            className="p-2 rounded-lg hover:bg-highlight-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
            aria-label={t('common.close', 'Schließen')}
          >
            <X className="w-5 h-5 text-text-muted" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {state.isLoading && (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="w-8 h-8 animate-spin text-text-muted" />
            </div>
          )}

          {state.error && (
            <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-4 text-sm text-red-500">
              {state.error}
            </div>
          )}

          {state.check && !state.isLoading && (
            isBlocked ? <BlockedView check={state.check} /> : <PreviewView check={state.check} />
          )}
        </div>

        {/* Footer */}
        <div className="flex gap-3 p-6 border-t border-border bg-highlight">
          {isBlocked ? (
            <Button
              variant="primary"
              size="lg"
              onClick={dismissBlocked}
              className="flex-1"
            >
              {t('common.understood', 'Verstanden')}
            </Button>
          ) : (
            <>
              <Button
                variant="secondary"
                size="lg"
                onClick={cancel}
                disabled={state.isCleaning}
                className="flex-1"
              >
                {t('common.cancel', 'Abbrechen')}
              </Button>
              <Button
                variant="cta"
                size="lg"
                onClick={confirm}
                disabled={state.isLoading || state.isCleaning || !state.check}
                className="flex-1"
              >
                {state.isCleaning ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4" />
                )}
                <span>
                  {t(
                    'whiteboard.regenerate.confirmButton',
                    'Bereinigen & Story neu erstellen'
                  )}
                </span>
              </Button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

// ============================================================================
// Blocked branch
// ============================================================================

const BlockedView: React.FC<{
  check: NonNullable<ReturnType<typeof useRegenerationPreviewInternal>['state']['check']>;
}> = ({ check }) => {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-4">
        <p className="text-sm text-text-primary">
          {t(
            'whiteboard.regenerate.blockedExplanation',
            'Folgende Charaktere können nicht entfernt werden, weil sie noch in anderen Büchern oder Serien verwendet werden:'
          )}
        </p>
      </div>

      <ul className="space-y-2">
        {check.blockedBy.map((b, idx) => (
          <li
            key={idx}
            className="flex items-start gap-3 px-3 py-2 rounded-lg bg-highlight border border-border"
          >
            <Users className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium text-text-primary">{b.entityName}</div>
              <div className="text-xs text-text-muted">{b.usage}</div>
            </div>
          </li>
        ))}
      </ul>

      <div className="text-xs text-text-muted bg-highlight/50 rounded-lg p-3 leading-relaxed">
        {t(
          'whiteboard.regenerate.blockedHint',
          'Hinweis: Tieferer Cleanup (manuelles Entkoppeln einzelner Charaktere) ist noch nicht implementiert. Entferne die Charaktere zunächst aus den anderen Büchern/Serien, dann kannst du die Story neu erstellen.'
        )}
      </div>
    </div>
  );
};

// ============================================================================
// Preview branch
// ============================================================================

const PreviewView: React.FC<{
  check: NonNullable<ReturnType<typeof useRegenerationPreviewInternal>['state']['check']>;
}> = ({ check }) => {
  const { t } = useTranslation();
  const hasWorldImageEntities = check.entities.some((e) => e.isOrphan && e.hasWorldImage);

  const Item: React.FC<{
    icon: React.ReactNode;
    label: string;
    count: number;
    intent?: 'delete' | 'reset';
  }> = ({ icon, label, count, intent = 'delete' }) => (
    <div className="flex items-center gap-3 px-3 py-2 rounded-lg bg-highlight">
      <div
        className={
          'w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ' +
          (intent === 'delete' ? 'bg-red-500/15 text-red-500' : 'bg-amber-500/15 text-amber-500')
        }
      >
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium text-text-primary">{label}</div>
      </div>
      <span className="text-sm font-medium text-text-muted whitespace-nowrap">{count}</span>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="text-sm text-text-secondary leading-relaxed">
        {t(
          'whiteboard.regenerate.previewExplanation',
          'Die folgenden Inhalte werden gelöscht bzw. zurückgesetzt, bevor die neue Story erstellt wird:'
        )}
      </div>

      <div className="space-y-2">
        <Item
          icon={<Users className="w-4 h-4" />}
          label={t('whiteboard.regenerate.charactersUnlinked', 'Charakter-Verknüpfungen')}
          count={check.willDelete.bookEntityPivots}
        />
        {check.willDelete.orphanEntities > 0 && (
          <Item
            icon={<Trash2 className="w-4 h-4" />}
            label={t('whiteboard.regenerate.charactersDeleted', 'Charaktere (aus Welt entfernt)')}
            count={check.willDelete.orphanEntities}
          />
        )}
        <Item
          icon={<FileText className="w-4 h-4" />}
          label={t('whiteboard.regenerate.sectionsDeleted', 'Kapitel')}
          count={check.willDelete.bookSections}
        />
        {check.willReset.illustrationCharacters > 0 && (
          <Item
            icon={<RefreshCw className="w-4 h-4" />}
            label={t(
              'whiteboard.regenerate.illustrationCharactersReset',
              'Charakter-Bild-Slots'
            )}
            count={check.willReset.illustrationCharacters}
            intent="reset"
          />
        )}
        {check.willReset.illustrationSections > 0 && (
          <Item
            icon={<RefreshCw className="w-4 h-4" />}
            label={t(
              'whiteboard.regenerate.illustrationSectionsReset',
              'Kapitel-Bild-Slots'
            )}
            count={check.willReset.illustrationSections}
            intent="reset"
          />
        )}
      </div>

      {check.willDelete.ttiImagesEstimate > 0 && (
        <div className="flex items-start gap-3 px-3 py-2 rounded-lg bg-highlight/50 border border-border">
          <ImageIcon className="w-4 h-4 text-text-muted shrink-0 mt-0.5" />
          <p className="text-xs text-text-muted leading-relaxed">
            {t(
              'whiteboard.regenerate.gdriveImagesNote',
              'Hinweis: Bereits generierte Bilder bleiben in deinem Google Drive erhalten ({{count}} Stück) — sie werden nur aus dem Buch entfernt.',
              { count: check.willDelete.ttiImagesEstimate }
            )}
          </p>
        </div>
      )}

      {hasWorldImageEntities && (
        <div className="flex items-start gap-3 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/20">
          <Info className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <p className="text-xs text-text-secondary leading-relaxed">
            {t(
              'whiteboard.regenerate.worldImageWarning',
              'Manche Charaktere haben weltweit gepflegte Bild-Daten — diese werden mit dem Charakter-Datensatz mitgelöscht.'
            )}
          </p>
        </div>
      )}
    </div>
  );
};

export default RegenerationPreviewDialog;
