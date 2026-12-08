'use client';

/**
 * ConceptDetailDialog Component
 *
 * Displays the full WhiteboardStoryConcept with edit-pens on each named
 * entity (book title, main character, supporting characters, setting).
 * Clicking a pen opens a rename dialog that calls the
 * `PATCH /api/whiteboard/books/[bookId]/rename-entity` endpoint, which
 * replaces the name in the concept and all generated sections of the
 * book's main locale.
 *
 * NOTE: Renames are scoped to the main locale by design. Translations
 * in other locales and already-rendered TTS audio keep the old name
 * until explicitly re-generated. Code path intentionally does NOT
 * touch `cnt_books.translations` or `cnt_book_sections.translations`.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, BookOpen, User, Users, MapPin, Palette, List, Pencil, Loader2, Sparkles, Target, AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/design-system/Button';
import type { WhiteboardStoryConcept } from '@/shared/types/whiteboard-story.types';
import type { RenameEntityType } from '@/usecases/ai-usecases/whiteboard/rename-entity.usecase';
import { useBookCharacters } from '@/lib/hooks/useBookCharacters';
import { useJobPipeline } from '@/lib/hooks/jobs';
import { apiClient } from '@/lib/services/api.client';
import { useToast } from '@/lib/hooks/useToast';
import { InlineEditTitle } from '@/components/design-system/InlineEditTitle';

interface ConceptDetailDialogProps {
  visible: boolean;
  concept: WhiteboardStoryConcept;
  onClose: () => void;
  /** Book ID — required for rename. When absent, edit-pens are hidden. */
  bookId?: string;
  bookLanguage?: 'de' | 'en';
  /** Called on successful rename so the parent re-fetches book_data + sections. */
  onRenamed?: () => Promise<void> | void;
  /**
   * Called once each time the dialog opens. Used to refresh the concept from
   * book_data so the rename oldName matches what's actually persisted —
   * without it, a stale concept (e.g. after a re-run of the story-only
   * pipeline) makes every rename fail with `oldName mismatch`.
   */
  onReload?: () => Promise<void> | void;
}

interface RenameTarget {
  entityType: RenameEntityType;
  oldName: string;
  label: string;
  targetIndex?: number;
}

export function ConceptDetailDialog({
  visible,
  concept,
  onClose,
  bookId,
  onRenamed,
  onReload,
}: ConceptDetailDialogProps) {
  const { t } = useTranslation();
  const [renameTarget, setRenameTarget] = useState<RenameTarget | null>(null);

  // Refresh the concept from book_data on every open — keeps the rename
  // oldName in sync with what the server has. Without this, an in-between
  // story-only pipeline run (which overwrites whiteboardStoryConfig.concept)
  // leaves the dialog showing stale names → 409 oldName mismatch.
  useEffect(() => {
    if (!visible || !onReload) return;
    void onReload();
  }, [visible, onReload]);
  // R39: characters come from cnt_entities via the canonical hook.
  // Falls back to the concept-embedded characters when the hook hasn't
  // populated yet (first paint) or when a book without entity data is
  // opened (shouldn't happen post-R37 backfill, but defensive).
  const { characters: entityCharacters, refetch: refetchCharacters } = useBookCharacters(bookId ?? null);
  const resolvedMainCharacter = entityCharacters && entityCharacters.length > 0
    ? (entityCharacters.find((c) => c.isProtagonist) ?? entityCharacters[0])
    : null;
  const resolvedSupportingCharacters = entityCharacters && entityCharacters.length > 0
    ? entityCharacters.filter((c) => c !== resolvedMainCharacter)
    : null;

  useEffect(() => {
    if (!visible) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !renameTarget) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visible, onClose, renameTarget]);

  const canRename = !!bookId;
  const toast = useToast();

  const handleSaveSectionTitle = useCallback(async (sectionIndex: number, newTitle: string) => {
    if (!bookId) return;
    try {
      await apiClient.patch(`/api/books/${bookId}/sections/rename-title`, {
        sectionIndex,
        newTitle,
      });
      await onRenamed?.();
      window.dispatchEvent(new CustomEvent('section-title-renamed', { detail: { bookId } }));
    } catch {
      toast.error(t('common.saveFailed', 'Speichern fehlgeschlagen'));
      throw new Error('save failed');
    }
  }, [bookId, onRenamed, toast, t]);

  if (!visible || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="concept-detail-title"
      className="fixed inset-0 bg-black/50 dark:bg-black/70 backdrop-blur-sm z-[9999] flex items-center justify-center p-4 animate-in fade-in duration-200"
      onMouseDown={(e) => {
        // Only close when the mousedown *started* on the backdrop — otherwise a
        // text-selection drag that ends outside the panel would close the modal.
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="bg-panel rounded-xl shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-border bg-highlight/50">
          <div className="flex items-center gap-2.5 min-w-0">
            <BookOpen className="w-5 h-5 text-accent-violet shrink-0" />
            <h2
              id="concept-detail-title"
              className="text-base font-semibold text-text-primary truncate"
            >
              {concept.title}
            </h2>
            {canRename && (
              <EditPen
                onClick={() =>
                  setRenameTarget({
                    entityType: 'bookTitle',
                    oldName: concept.title,
                    label: t('whiteboard.story.concept.bookTitle', 'Buchtitel'),
                  })
                }
                aria-label={t('whiteboard.story.rename.editTitle', 'Titel umbenennen')}
              />
            )}
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-highlight-hover transition-colors shrink-0"
            aria-label={t('common.close', 'Close')}
          >
            <X className="w-5 h-5 text-text-muted" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Premise */}
          <Section icon={BookOpen} label={t('whiteboard.story.concept.premise', 'Premise')}>
            <p className="text-sm text-text-secondary leading-relaxed">{concept.plot?.premise}</p>
          </Section>

          {/* Genre — Phase A */}
          {concept.genre && (
            <Section icon={Sparkles} label={t('whiteboard.story.concept.genre', 'Genre')}>
              <div className="space-y-1">
                <div className="text-sm font-medium text-text-primary">{concept.genre.name}</div>
                <p className="text-sm text-text-secondary leading-relaxed">{concept.genre.description}</p>
              </div>
            </Section>
          )}

          {/* Plot Key Moments — Phase A */}
          {concept.plot?.keyMoments && concept.plot.keyMoments.length > 0 && (
            <Section icon={Target} label={t('whiteboard.story.concept.plotKeyMoments', 'Pflicht-Handlungselemente')}>
              <ul className="space-y-1.5 list-disc pl-5">
                {concept.plot.keyMoments.map((moment, i) => (
                  <li key={i} className="text-sm text-text-secondary leading-relaxed">
                    {moment}
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {/* Main Character — R39: prefer entity-sourced data, fall back to concept */}
          {(() => {
            const mainName = resolvedMainCharacter?.name ?? concept.mainCharacter?.name;
            const mainDescription = resolvedMainCharacter?.description ?? concept.mainCharacter?.description;
            const mainTraits = resolvedMainCharacter?.traits ?? concept.mainCharacter?.traits ?? [];
            const mainSpeakingStyle = resolvedMainCharacter?.speakingStyle ?? concept.mainCharacter?.speakingStyle;
            if (!mainName) return null;
            return (
              <Section icon={User} label={t('whiteboard.story.concept.mainCharacter', 'Hauptfigur')}>
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5">
                    <div className="text-sm font-medium text-text-primary">{mainName}</div>
                    {canRename && (
                      <EditPen
                        onClick={() =>
                          setRenameTarget({
                            entityType: 'mainCharacter',
                            oldName: mainName,
                            label: t('whiteboard.story.concept.mainCharacter', 'Hauptfigur'),
                          })
                        }
                        aria-label={t('whiteboard.story.rename.editMainCharacter', 'Hauptfigur umbenennen')}
                      />
                    )}
                  </div>
                  {mainDescription && (
                    <p className="text-sm text-text-secondary leading-relaxed">{mainDescription}</p>
                  )}
                  {mainTraits.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {mainTraits.map((trait, i) => (
                        <span
                          key={i}
                          className="px-2 py-0.5 text-xs rounded-full bg-accent-violet/10 text-accent-violet border border-accent-violet/20"
                        >
                          {trait}
                        </span>
                      ))}
                    </div>
                  )}
                  {mainSpeakingStyle && (
                    <p className="text-xs text-text-muted leading-relaxed pt-0.5">
                      <span className="font-medium">{t('whiteboard.story.concept.speakingStyle', 'Sprechstil')}:</span>{' '}
                      {mainSpeakingStyle}
                    </p>
                  )}
                </div>
              </Section>
            );
          })()}

          {/* Supporting Characters — R39 + Schema-Split: surface description + traits
              from cnt_entities.{description, data.persona.traits}, same shape as
              the Main-Character block above. CharacterDetail.traits is populated
              by loadBookCharacterDetails from data.persona.traits. Phase A: also
              surfaces speakingStyle from data.persona.speakingStyle. */}
          {(() => {
            const supporting = resolvedSupportingCharacters
              ?? concept.supportingCharacters?.map((c, i) => ({
                name: c.name,
                description: c.description,
                role: c.role,
                traits: c.traits,
                speakingStyle: c.speakingStyle,
                _legacyIndex: i,
              }));
            if (!supporting || supporting.length === 0) return null;
            return (
              <Section icon={Users} label={t('whiteboard.story.concept.supportingCharacters', 'Nebenfiguren')}>
                <div className="space-y-3">
                  {supporting.map((char, i) => {
                    const legacyIndex = (char as { _legacyIndex?: number })._legacyIndex;
                    const charDescription = (char as { description?: string }).description;
                    const charRole = (char as { role?: string }).role;
                    const charTraits = (char as { traits?: string[] }).traits ?? [];
                    const charSpeakingStyle = (char as { speakingStyle?: string }).speakingStyle;
                    return (
                      <div key={char.name + i} className="space-y-1.5">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-medium text-text-primary">{char.name}</span>
                          {canRename && (
                            <EditPen
                              onClick={() =>
                                setRenameTarget({
                                  entityType: 'supportingCharacter',
                                  oldName: char.name,
                                  label: t('whiteboard.story.concept.supportingCharacters', 'Nebenfigur'),
                                  ...(legacyIndex !== undefined ? { targetIndex: legacyIndex } : { targetIndex: i }),
                                })
                              }
                              aria-label={t('whiteboard.story.rename.editSupportingCharacter', 'Nebenfigur umbenennen')}
                            />
                          )}
                          {charRole && (
                            <span className="text-xs text-text-muted italic">— {charRole}</span>
                          )}
                        </div>
                        {charDescription && (
                          <p className="text-sm text-text-secondary leading-relaxed">{charDescription}</p>
                        )}
                        {charTraits.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {charTraits.map((trait, ti) => (
                              <span
                                key={ti}
                                className="px-2 py-0.5 text-xs rounded-full bg-accent-violet/10 text-accent-violet border border-accent-violet/20"
                              >
                                {trait}
                              </span>
                            ))}
                          </div>
                        )}
                        {charSpeakingStyle && (
                          <p className="text-xs text-text-muted leading-relaxed pt-0.5">
                            <span className="font-medium">{t('whiteboard.story.concept.speakingStyle', 'Sprechstil')}:</span>{' '}
                            {charSpeakingStyle}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </Section>
            );
          })()}

          {/* Setting */}
          <Section icon={MapPin} label={t('whiteboard.story.concept.setting', 'Setting')}>
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <div className="text-sm font-medium text-text-primary">{concept.setting.name}</div>
                {canRename && (
                  <EditPen
                    onClick={() =>
                      setRenameTarget({
                        entityType: 'setting',
                        oldName: concept.setting.name,
                        label: t('whiteboard.story.concept.setting', 'Setting'),
                      })
                    }
                    aria-label={t('whiteboard.story.rename.editSetting', 'Setting umbenennen')}
                  />
                )}
              </div>
              <p className="text-sm text-text-secondary leading-relaxed">
                {concept.setting.description}
              </p>
              <p className="text-sm text-text-muted italic">{concept.setting.atmosphere}</p>
            </div>
          </Section>

          {/* Narrative Style — Phase A (replaces standalone Tone, now part of narrativeStyle) */}
          {concept.narrativeStyle && (
            <Section icon={Palette} label={t('whiteboard.story.concept.narrativeStyle', 'Erzählstil')}>
              <dl className="space-y-2 text-sm">
                <div>
                  <dt className="text-xs text-text-muted">{t('whiteboard.story.concept.narrativeStyleTone', 'Ton')}</dt>
                  <dd className="text-text-secondary">{concept.narrativeStyle.tone}</dd>
                </div>
                <div>
                  <dt className="text-xs text-text-muted">{t('whiteboard.story.concept.narrativeStylePerspective', 'Perspektive')}</dt>
                  <dd className="text-text-secondary">{concept.narrativeStyle.perspective}</dd>
                </div>
                <div>
                  <dt className="text-xs text-text-muted">{t('whiteboard.story.concept.narrativeStyleTechnique', 'Erzähltechnik')}</dt>
                  <dd className="text-text-secondary">{concept.narrativeStyle.narrativeTechnique}</dd>
                </div>
                <div>
                  <dt className="text-xs text-text-muted">{t('whiteboard.story.concept.narrativeStyleTemporal', 'Zeitliche Struktur')}</dt>
                  <dd className="text-text-secondary">{concept.narrativeStyle.temporalStructure}</dd>
                </div>
                <div>
                  <dt className="text-xs text-text-muted">{t('whiteboard.story.concept.narrativeStyleTense', 'Zeitform')}</dt>
                  <dd className="text-text-secondary">{concept.narrativeStyle.tense}</dd>
                </div>
                <div>
                  <dt className="text-xs text-text-muted">{t('whiteboard.story.concept.narrativeStyleLinguistic', 'Sprachgefühl')}</dt>
                  <dd className="text-text-secondary">{concept.narrativeStyle.linguisticStyle}</dd>
                </div>
                <div>
                  <dt className="text-xs text-text-muted">{t('whiteboard.story.concept.narrativeStyleComplexity', 'Satzbau')}</dt>
                  <dd className="text-text-secondary">{concept.narrativeStyle.sentenceComplexity}</dd>
                </div>
              </dl>
            </Section>
          )}

          {/* Writing Guidance — Phase A */}
          {concept.writingGuidance && (
            <Section icon={AlertTriangle} label={t('whiteboard.story.concept.writingGuidance', 'Schreibrichtlinien')}>
              <dl className="space-y-2 text-sm">
                <div>
                  <dt className="text-xs text-text-muted">{t('whiteboard.story.concept.writingGuidanceDensity', 'Beschreibungsdichte')}</dt>
                  <dd className="text-text-secondary">{concept.writingGuidance.descriptionDensity}</dd>
                </div>
                <div>
                  <dt className="text-xs text-text-muted">{t('whiteboard.story.concept.writingGuidanceAvoidances', 'Vermeiden')}</dt>
                  <dd className="text-text-secondary">{concept.writingGuidance.avoidances}</dd>
                </div>
              </dl>
            </Section>
          )}

          {/* Sections */}
          <Section icon={List} label={t('whiteboard.story.concept.sections', 'Kapitel-Übersicht')}>
            <div className="space-y-3">
              {concept.sections.map((section) => (
                <div key={section.index} className="flex gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-accent-violet/20 text-accent-violet flex items-center justify-center text-xs font-medium shrink-0 mt-0.5">
                    {section.index + 1}
                  </span>
                  <div className="min-w-0">
                    {canRename ? (
                      <InlineEditTitle
                        value={section.title}
                        onSave={(newTitle) => handleSaveSectionTitle(section.index, newTitle)}
                        className="text-sm font-medium text-text-primary"
                        inputClassName="text-sm font-medium w-full"
                      />
                    ) : (
                      <div className="text-sm font-medium text-text-primary">{section.title}</div>
                    )}
                    <p className="text-sm text-text-muted leading-relaxed mt-0.5">
                      {section.outline}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </Section>
        </div>
      </div>

      {renameTarget && bookId && (
        <RenameEntityInlineDialog
          bookId={bookId}
          target={renameTarget}
          onClose={() => setRenameTarget(null)}
          onSuccess={async () => {
            setRenameTarget(null);
            await Promise.all([
              onRenamed?.() ?? Promise.resolve(),
              refetchCharacters(),
            ]);
          }}
        />
      )}
    </div>,
    document.body,
  );
}

/** Small edit pen icon button. */
function EditPen({ onClick, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        onClick?.(e);
      }}
      className="p-1 rounded-md text-text-muted hover:text-accent-violet hover:bg-highlight-hover transition-colors shrink-0"
      {...props}
    >
      <Pencil className="w-3.5 h-3.5" />
    </button>
  );
}

/** Inline rename dialog (modal-in-modal). */
function RenameEntityInlineDialog({
  bookId,
  target,
  onClose,
  onSuccess,
}: {
  bookId: string;
  target: RenameTarget;
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
}) {
  const { t } = useTranslation();
  const runPipeline = useJobPipeline();
  const [newName, setNewName] = useState(target.oldName);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = useCallback(async () => {
    const trimmed = newName.trim();
    if (!trimmed || trimmed === target.oldName) return;
    setSubmitting(true);
    setError(null);
    const r = await runPipeline(
      '/api/whiteboard/rename-entity/initiate',
      {
        bookId,
        entityType: target.entityType,
        oldName: target.oldName,
        newName: trimmed,
        ...(target.targetIndex !== undefined ? { targetIndex: target.targetIndex } : {}),
      },
      'ConceptDetailDialog.renameEntity',
    );
    setSubmitting(false);

    if (!r.ok) {
      if (r.reason === 'error') setError(r.message || 'Unknown error');
      // For insufficient-credits, central toast is shown; leave inline error empty.
      return;
    }
    await onSuccess();
  }, [newName, target, bookId, onSuccess, runPipeline]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[10000] flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="bg-panel rounded-xl shadow-2xl w-full max-w-md p-5 space-y-4"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div>
          <h3 className="text-base font-semibold text-text-primary">
            {t('whiteboard.story.rename.title', '{{label}} umbenennen', { label: target.label })}
          </h3>
          <p className="text-xs text-text-muted mt-1">
            {t(
              'whiteboard.story.rename.warning',
              'Der Name wird in Konzept und allen Kapiteln der Hauptsprache konsistent ersetzt. Übersetzungen und Vertonungen bleiben unverändert.',
            )}
          </p>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-text-secondary block">
            {t('whiteboard.story.rename.oldNameLabel', 'Aktueller Name')}
          </label>
          <div className="text-sm text-text-muted px-3 py-2 bg-highlight/50 rounded-md border border-border">
            {target.oldName}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-text-secondary block" htmlFor="rename-new-name">
            {t('whiteboard.story.rename.newNameLabel', 'Neuer Name')}
          </label>
          <input
            id="rename-new-name"
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            disabled={submitting}
            autoFocus
            className="w-full px-3 py-2 text-sm bg-surface border border-border rounded-md text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-violet/40"
          />
        </div>

        {error && (
          <div className="text-xs text-red-500 bg-red-500/10 border border-red-500/20 rounded-md px-3 py-2">
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={onClose}
            disabled={submitting}
          >
            {t('common.cancel', 'Abbrechen')}
          </Button>
          <Button
            variant="cta"
            size="sm"
            onClick={submit}
            disabled={submitting || !newName.trim() || newName.trim() === target.oldName}
          >
            {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />}
            {t('whiteboard.story.rename.submit', 'Umbenennen')}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Reusable section wrapper with icon + label header */
function Section({
  icon: Icon,
  label,
  children,
}: {
  icon: React.ElementType;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-border bg-surface/30 overflow-hidden">
      <div className="flex items-center gap-2 px-3.5 py-2 border-b border-border/50 bg-highlight/30">
        <Icon className="w-3.5 h-3.5 text-text-muted" />
        <span className="text-xs font-medium text-text-secondary uppercase tracking-wide">
          {label}
        </span>
      </div>
      <div className="px-3.5 py-3">{children}</div>
    </div>
  );
}
