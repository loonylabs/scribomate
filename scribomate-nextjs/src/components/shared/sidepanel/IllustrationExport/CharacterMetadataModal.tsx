/**
 * CharacterMetadataModal - View and edit character metadata
 *
 * Schema split (persona / visual domains): two-tab layout
 *   - Identity-Header (gender, species) — always visible at the top
 *   - Tab "Persönlichkeit" (personality) — Persona-Domain (traits, speakingStyle,
 *     description). Read-only display + Re-Init-button hook.
 *   - Tab "Aussehen" (appearance) — Visual-Domain (visualDescription, age, appearance,
 *     bodyType, heightCategory, clothing, distinctiveFeatures, active
 *     variant). Inline edit via existing onUpdateDetails / onUpdateBookOverride
 *     / onUpdateVariant paths.
 *
 * Tabs map 1:1 onto the schema-split sub-objects: "Persönlichkeit" reads
 * `data.persona.*` + entity-root description, "Aussehen" reads `data.visual.*`.
 *
 * Re-Init buttons (`onReinitPersona`, `onReinitVisual`) are optional
 * parent-supplied callbacks. When omitted, the buttons are hidden — the
 * parent decides whether to expose the destructive re-generate flow.
 *
 * Override layers (entity / book-override / variant): see
 * docs/CHARACTER-DATA-MODEL.md.
 */

'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import {
  X,
  User,
  Palette,
  Shirt,
  Sparkles,
  Ruler,
  PersonStanding,
  Pencil,
  Check,
  AlertTriangle,
  ExternalLink,
  Info,
} from 'lucide-react';
import { RichTooltip } from '@/components/shared/RichTooltip';
import type { CharacterWithStatus } from '@/lib/hooks/illustration/useCharacterIllustrations';
import type { CharacterVisualDetails, HeightCategory } from '@/shared/types/tti.character.types';

type CharacterGender = 'male' | 'female' | 'nonbinary' | 'unknown';

interface CharacterMetadataModalProps {
  isOpen: boolean;
  onClose: () => void;
  character: CharacterWithStatus;
  /**
   * Callback to persist changes. If undefined, modal is read-only.
   *
   * `gender` and `species` are entity-base fields and are routed via
   * the hook to `PATCH /api/books/[bookId]/characters/[entityId]/base`.
   * `details` and `visualDescription` go to the illustration overlay (and
   * the hook mirrors `details` into entity-base during dual-write).
   */
  onUpdateDetails?: (updates: {
    details?: Partial<CharacterVisualDetails>;
    visualDescription?: string;
    gender?: CharacterGender;
    species?: string;
  }) => Promise<void>;
  /**
   * Write a book-scoped override to `cnt_book_entities.overrides` instead
   * of the global entity. Passing a field as `null` or empty string clears the
   * override for that key. When not provided, the book-override mode is hidden
   * from the user.
   */
  onUpdateBookOverride?: (patch: Record<string, unknown>) => Promise<void>;
  /**
   * Write to the active variant's `details` (`cnt_book_entities.variants[i]
   * .details`). Invoked when `character.activeVariantId` is set AND the edited
   * field is variant-scoped (age, appearance, clothing, distinctiveFeatures,
   * bodyType, heightCategory, personality). Gender and species remain book-
   * scoped even with a variant active — they are character identity, not
   * variant-specific.
   */
  onUpdateVariant?: (variantId: string, patch: {
    details?: Partial<CharacterVisualDetails>;
    visualDescriptionPrompt?: string;
    visualDescriptionPromptEnglish?: string;
  }) => Promise<void>;
  /**
   * When set, the review banner shows a confirm button that calls this handler.
   * Use when the modal was opened automatically before generation (review-before-generate flow).
   */
  onConfirmReview?: () => void;
  /**
   * Schema split: re-run the Persona-extract pipeline (writes data.persona.*
   * + entity-root description). When omitted, the "Persönlichkeit"-tab Re-Init
   * button is hidden. Parent must handle Pipeline-Job tracking.
   */
  onReinitPersona?: () => Promise<void> | void;
  /**
   * Schema split: re-run the Visual-extract pipeline (writes data.visual.*).
   * When omitted, the "Aussehen"-tab Re-Init button is hidden.
   */
  onReinitVisual?: () => Promise<void> | void;
  /**
   * Book language — used to resolve the locale-specific voicePhrase for
   * display and edit. Defaults to 'de' when omitted.
   */
  bookLanguage?: string;
  /**
   * Save an updated voicePhrase string for the current book locale.
   * Writes to `cnt_entities.voice_config.voicePhrase[locale]` via the
   * entity voice-config route. When omitted, the field is shown read-only.
   */
  onUpdateVoicePhrase?: (phrase: string) => Promise<void>;
}

const HEIGHT_CATEGORIES: { value: HeightCategory; label: string }[] = [
  { value: 'very-short', label: 'Very Short' },
  { value: 'short', label: 'Short' },
  { value: 'average', label: 'Average' },
  { value: 'tall', label: 'Tall' },
  { value: 'very-tall', label: 'Very Tall' },
];

const HEIGHT_CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  HEIGHT_CATEGORIES.map(h => [h.value, h.label])
);

const GENDER_OPTIONS: { value: CharacterGender; label: string }[] = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'nonbinary', label: 'Non-binary' },
  { value: 'unknown', label: 'Unknown' },
];

const GENDER_LABELS: Record<CharacterGender, string> = {
  male: 'Male',
  female: 'Female',
  nonbinary: 'Non-binary',
  unknown: 'Unknown',
};

/** A single detail field — read-only display with optional edit trigger and review warning */
function DetailRow({
  icon,
  label,
  value,
  canEdit,
  onEdit,
  onClearOverride,
  overrideSource,
  showWarning,
  warningTooltip,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  canEdit?: boolean;
  onEdit?: () => void;
  /** If provided, field has an active override and a clear-button is shown
   *  that reverts the field to the next-lower layer. */
  onClearOverride?: () => void;
  /** Which layer currently supplies this field's value. Drives both the
   *  badge copy and the clear-button tooltip so the user can tell a
   *  book-override from a variant-scoped override at a glance. */
  overrideSource?: 'book-override' | 'variant-override';
  showWarning?: boolean;
  warningTooltip?: string;
}) {
  const isOverridden = !!overrideSource;
  const badgeText = overrideSource === 'variant-override'
    ? 'nur in dieser Variante'
    : 'nur in diesem Buch';
  const clearTitle = overrideSource === 'variant-override'
    ? 'Variant-Override entfernen (Book-Override bzw. Base wird wieder wirksam)'
    : 'Book-Override entfernen (Base aus World-Editor wird wieder wirksam)';
  return (
    <div className="flex items-start gap-2 group">
      <span className="text-text-muted mt-0.5 flex-shrink-0">{icon}</span>
      <div className="min-w-0 flex-1">
        <dt className="text-[10px] font-medium text-text-muted uppercase tracking-wide flex items-center gap-1.5">
          <span>{label}</span>
          {isOverridden && (
            <span className={`text-[9px] font-normal normal-case tracking-normal px-1.5 py-0.5 rounded ${
              overrideSource === 'variant-override'
                ? 'bg-amber-500/15 text-amber-500 dark:text-amber-400'
                : 'bg-violet-500/15 text-violet-500 dark:text-violet-400'
            }`}>
              {badgeText}
            </span>
          )}
        </dt>
        <dd className="text-xs text-text-secondary mt-0.5 break-words">{value}</dd>
      </div>
      {showWarning && (
        <RichTooltip content={warningTooltip || 'Review this field for the current outfit'} size="compact">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-500 flex-shrink-0 mt-0.5 cursor-default" />
        </RichTooltip>
      )}
      {isOverridden && onClearOverride && (
        <button
          onClick={onClearOverride}
          title={clearTitle}
          className="p-0.5 rounded hover:bg-highlight text-text-muted hover:text-text-primary transition-colors lg:opacity-0 lg:group-hover:opacity-100 flex-shrink-0 mt-0.5"
        >
          <X className="w-3 h-3" />
        </button>
      )}
      {canEdit && onEdit && (
        <button
          onClick={onEdit}
          className="p-0.5 rounded hover:bg-highlight text-text-muted hover:text-text-primary transition-colors lg:opacity-0 lg:group-hover:opacity-100 flex-shrink-0 mt-0.5"
        >
          <Pencil className="w-3 h-3" />
        </button>
      )}
    </div>
  );
}

export function CharacterMetadataModal({
  isOpen,
  onClose,
  character,
  onUpdateDetails,
  onUpdateBookOverride,
  onUpdateVariant,
  onConfirmReview,
  onReinitPersona,
  onReinitVisual,
  bookLanguage = 'de',
  onUpdateVoicePhrase,
}: CharacterMetadataModalProps) {
  const { t } = useTranslation();
  const mouseDownOnBackdropRef = useRef(false);

  // Edit state
  const [editingField, setEditingField] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const editInputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  // Schema-split tabs: "Persönlichkeit" (persona-domain) | "Aussehen" (visual-domain)
  const [activeTab, setActiveTab] = useState<'personality' | 'visual'>('personality');
  const [isReinitting, setIsReinitting] = useState<'persona' | 'visual' | null>(null);

  // In the book-context modal every field edit writes a Book-Override —
  // never the world-global entity base. For base edits the user jumps to the
  // World-Editor via the deep-link at the bottom of the modal.
  const canEdit = !!onUpdateBookOverride;
  // `visualDescription` is illustration-side, not an entity field, so it
  // still routes through onUpdateDetails (the overlay PATCH path).
  const canEditVisualDescription = !!onUpdateDetails;

  // Fields whose canonical home is `variant.details` when a variant is
  // active. Gender, species, and personality are character identity (not
  // variant-specific) and stay book-scoped even with a variant active.
  // Personality is prose that describes the character's nature; traits is
  // a structured tag list — different domains, both live at entity-level.
  const VARIANT_SCOPED_FIELDS = new Set([
    'age',
    'appearance',
    'clothing',
    'distinctiveFeatures',
    'bodyType',
    'heightCategory',
  ]);
  const hasActiveVariant = !!character.activeVariantId;
  const isVariantScopedField = (field: string) =>
    hasActiveVariant && VARIANT_SCOPED_FIELDS.has(field);

  // Provenance map from the hook — which fields are currently overridden in
  // THIS book (vs. inherited from the world-global entity). Also
  // distinguishes variant-override from book-override.
  const sourceMap = character._source ?? {};
  const overrideSource = (key: string): 'book-override' | 'variant-override' | undefined => {
    const source = sourceMap[key];
    if (source === 'book-override' || source === 'variant-override') return source;
    return undefined;
  };
  const isOverridden = (key: string): boolean => !!overrideSource(key);

  // Resolve active variant details. The hook's flattened `details` /
  // `visualDescription` already merge entity + active variant, so we read
  // those directly; activeVariant is only needed for the review-gate flag.
  const activeVariant = character.activeVariantId
    ? character.variants?.find((v) => v.id === character.activeVariantId)
    : undefined;
  const activeRender = character.activeVariantId
    ? character.variantRenders?.[character.activeVariantId]
    : character.defaultRender;
  const details: CharacterVisualDetails | undefined = character.details;
  const visualDescription = character.visualDescription;

  // Variant renders require an explicit user confirmation before the first
  // TTI call (review-before-generate). Default render is implicitly reviewed.
  const needsReview =
    !!activeVariant && activeRender?.detailsReviewed === false;

  // Start editing a field
  const handleStartEdit = (field: string, currentValue: string) => {
    setEditingField(field);
    setEditDraft(currentValue);
    setTimeout(() => editInputRef.current?.focus(), 0);
  };

  // Save edited field. Routing rules:
  //   - visualDescription → overlay (illustration PATCH path)
  //   - gender / species → always book-override (character identity, not
  //     variant-specific)
  //   - age / appearance / clothing / … WITH active variant → variant.details
  //   - age / appearance / clothing / … WITHOUT active variant → book-override
  //     (falls through to default render)
  // World-global changes happen in the World-Editor via the link at the
  // bottom of the modal.
  const handleSave = async () => {
    if (!editingField) return;
    const trimmed = editDraft.trim();
    setIsSaving(true);
    try {
      if (editingField === 'visualDescription') {
        // visualDescription is the user-editable prompt seed,
        // not the LLM-cached render text. Route writes to L3 (variant) when
        // a variant is active, else L2 (book-override). L4 render.visual-
        // Description is read-only now — it gets rebuilt on next TTI-gen.
        const value: unknown = trimmed === '' ? null : trimmed;
        if (hasActiveVariant && onUpdateVariant && character.activeVariantId) {
          await onUpdateVariant(character.activeVariantId, {
            visualDescriptionPrompt: trimmed === '' ? undefined : trimmed,
          });
        } else if (onUpdateBookOverride) {
          await onUpdateBookOverride({ visualDescriptionPrompt: value });
        }
      } else if (editingField === 'gender') {
        if (!onUpdateBookOverride) return;
        const validGenders: CharacterGender[] = ['male', 'female', 'nonbinary', 'unknown'];
        const normalised = trimmed as CharacterGender;
        const genderValue = trimmed === ''
          ? null
          : (validGenders.includes(normalised) ? normalised : 'unknown');
        await onUpdateBookOverride({ gender: genderValue });
      } else if (editingField === 'species') {
        if (!onUpdateBookOverride) return;
        await onUpdateBookOverride({ species: trimmed === '' ? null : trimmed });
      } else if (editingField === 'persona-description') {
        // Schema-split: Story-Domain prose seed (entity-root description).
        // Saved as a book-override on the description field; the loader
        // resolves overrides.description first, then falls back to
        // entity-root. Empty input clears the override.
        if (!onUpdateBookOverride) return;
        const value = trimmed === '' ? null : trimmed;
        await onUpdateBookOverride({ description: value });
      } else if (editingField === 'persona-traits') {
        // Schema-split persona-domain edit. Traits are a tag list; the
        // editor uses comma-separated input, so split + trim + drop empties.
        if (!onUpdateBookOverride) return;
        const parsed = trimmed
          .split(',')
          .map((s) => s.trim())
          .filter((s) => s.length > 0);
        const value = parsed.length === 0 ? null : parsed;
        await onUpdateBookOverride({ persona: { traits: value } });
      } else if (editingField === 'persona-speakingStyle') {
        // Schema-split persona-domain edit (1-line vocal hint).
        if (!onUpdateBookOverride) return;
        const value = trimmed === '' ? null : trimmed;
        await onUpdateBookOverride({ persona: { speakingStyle: value } });
      } else if (editingField === 'persona-voicePhrase') {
        // Entity-level voice config — not a book-override, goes to
        // cnt_entities.voice_config.voicePhrase[locale] via the hook.
        if (!onUpdateVoicePhrase) return;
        await onUpdateVoicePhrase(trimmed);
      } else if (isVariantScopedField(editingField) && onUpdateVariant && character.activeVariantId) {
        // Variant-scoped detail edit: write to variant.details.
        const value: unknown = trimmed === '' ? null : trimmed;
        await onUpdateVariant(character.activeVariantId, {
          details: { [editingField]: value } as Partial<CharacterVisualDetails>,
        });
      } else {
        // Default-render scope: book-override.
        if (!onUpdateBookOverride) return;
        const value: unknown = trimmed === '' ? null : trimmed;
        await onUpdateBookOverride({ [editingField]: value });
      }
      setEditingField(null);
    } finally {
      setIsSaving(false);
    }
  };

  // Clear an override. Mirrors the handleSave scope decision: variant-scoped
  // fields clear on the active variant; gender/species clear on the book-
  // override; default-scope fields clear on the book-override.
  const handleClearOverride = async (key: string) => {
    setIsSaving(true);
    try {
      if (isVariantScopedField(key) && onUpdateVariant && character.activeVariantId) {
        await onUpdateVariant(character.activeVariantId, {
          details: { [key]: null } as Partial<CharacterVisualDetails>,
        });
      } else if (onUpdateBookOverride) {
        await onUpdateBookOverride({ [key]: null });
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancelEdit = () => {
    setEditingField(null);
  };

  // Handle escape key + body scroll lock
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editingField) {
          handleCancelEdit();
        } else {
          onClose();
        }
      }
    };

    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [isOpen, onClose, editingField]);

  if (!isOpen) return null;
  if (typeof document === 'undefined') return null;

  // Field definitions for the structured details section.
  // Schema split: 'personality' is REMOVED here — it lived in the legacy
  // pre-split details shape and the hook still synthesises it from
  // `data.persona.traits` for backwards compatibility, but Persona is its
  // own tab now ("Persönlichkeit"). Showing the same traits twice (once as
  // pills in the persona-tab, once as comma-joined prose under
  // "PERSÖNLICHKEIT" in the visual-tab) was confusing — keep it strictly
  // single-source.
  const detailFields: {
    key: keyof CharacterVisualDetails;
    icon: React.ReactNode;
    label: string;
    multiline?: boolean;
  }[] = [
    { key: 'age', icon: <User className="w-3.5 h-3.5" />, label: t('illustration.characterAge', 'Age') },
    { key: 'appearance', icon: <Palette className="w-3.5 h-3.5" />, label: t('illustration.characterAppearance', 'Appearance'), multiline: true },
    { key: 'bodyType', icon: <PersonStanding className="w-3.5 h-3.5" />, label: t('illustration.characterBodyType', 'Body Type') },
    { key: 'heightCategory', icon: <Ruler className="w-3.5 h-3.5" />, label: t('illustration.characterHeight', 'Height') },
    { key: 'clothing', icon: <Shirt className="w-3.5 h-3.5" />, label: t('illustration.characterClothing', 'Clothing'), multiline: true },
    { key: 'distinctiveFeatures', icon: <Sparkles className="w-3.5 h-3.5" />, label: t('illustration.characterFeatures', 'Features'), multiline: true },
  ];

  // Inline edit form for a field
  const renderEditForm = (field: string, multiline?: boolean) => {
    if (field === 'heightCategory') {
      return (
        <div className="space-y-1.5">
          <select
            value={editDraft}
            onChange={(e) => setEditDraft(e.target.value)}
            className="w-full text-xs bg-surface border border-border rounded-md px-2 py-1.5 text-text-primary focus:outline-none focus:ring-1 focus:ring-violet-500"
          >
            <option value="">—</option>
            {HEIGHT_CATEGORIES.map((h) => (
              <option key={h.value} value={h.value}>{h.label}</option>
            ))}
          </select>
          {renderEditButtons()}
        </div>
      );
    }
    if (field === 'gender') {
      return (
        <div className="space-y-1.5">
          <select
            value={editDraft}
            onChange={(e) => setEditDraft(e.target.value)}
            className="w-full text-xs bg-surface border border-border rounded-md px-2 py-1.5 text-text-primary focus:outline-none focus:ring-1 focus:ring-violet-500"
          >
            <option value="">—</option>
            {GENDER_OPTIONS.map((g) => (
              <option key={g.value} value={g.value}>{g.label}</option>
            ))}
          </select>
          {renderEditButtons()}
        </div>
      );
    }
    return (
      <div className="space-y-1.5">
        {multiline ? (
          <textarea
            ref={editInputRef as React.RefObject<HTMLTextAreaElement>}
            value={editDraft}
            onChange={(e) => setEditDraft(e.target.value)}
            rows={2}
            className="w-full text-xs bg-surface border border-border rounded-md p-2 text-text-primary resize-none focus:outline-none focus:ring-1 focus:ring-violet-500"
          />
        ) : (
          <input
            ref={editInputRef as React.RefObject<HTMLInputElement>}
            type="text"
            value={editDraft}
            onChange={(e) => setEditDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleSave(); }}
            className="w-full text-xs bg-surface border border-border rounded-md px-2 py-1.5 text-text-primary focus:outline-none focus:ring-1 focus:ring-violet-500"
          />
        )}
        {renderEditButtons()}
      </div>
    );
  };

  const renderEditButtons = () => (
    <div className="flex justify-end gap-1.5">
      <button
        onClick={handleCancelEdit}
        disabled={isSaving}
        className="px-2 py-1 text-xs rounded text-text-secondary hover:bg-highlight transition-colors disabled:opacity-50"
      >
        {t('common.cancel', 'Cancel')}
      </button>
      <button
        onClick={handleSave}
        disabled={isSaving}
        className="flex items-center gap-1 px-2 py-1 text-xs rounded bg-violet-500 text-white hover:bg-violet-600 transition-colors disabled:opacity-50"
      >
        {isSaving
          ? <span className="w-3 h-3 border border-white border-t-transparent rounded-full animate-spin" />
          : <Check className="w-3 h-3" />
        }
        {t('common.save', 'Save')}
      </button>
    </div>
  );

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="character-metadata-modal-title"
      className="fixed inset-0 bg-black/70 flex items-center justify-center z-[9999]
                 animate-in fade-in duration-200"
      onMouseDown={(e) => {
        mouseDownOnBackdropRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && mouseDownOnBackdropRef.current) onClose();
      }}
    >
      <div
        className="bg-panel rounded-xl shadow-2xl max-w-2xl w-full mx-4 overflow-hidden
                   animate-in zoom-in-95 duration-200 max-h-[85vh] flex flex-col"
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border flex-shrink-0">
          <h2
            id="character-metadata-modal-title"
            className="text-lg font-semibold text-text-primary truncate pr-4"
          >
            {character.name}
          </h2>
          <button
            onClick={onClose}
            className="p-1 rounded-md hover:bg-highlight transition-colors flex-shrink-0"
            aria-label={t('common.close', 'Close')}
          >
            <X className="w-5 h-5 text-text-secondary" />
          </button>
        </div>

        {/* Scope-wide info banner — every edit here is a Book-Override.
            World-global edits happen in the World-Editor (link at the
            bottom). Keeps the mental model simple: no silent writes to the
            shared entity from a book context. */}
        {canEdit && (
          <div className="px-4 pt-3 pb-2 border-b border-border flex-shrink-0">
            <span className="text-[10px] text-text-muted italic">
              {hasActiveVariant && activeVariant
                ? t(
                    'illustration.modalVariantHint',
                    'Details (Alter, Aussehen, Kleidung, …) gelten nur für die aktive Variante „{{name}}". Geschlecht und Spezies gelten für alle Varianten in diesem Buch.',
                    { name: activeVariant.name },
                  )
                : t(
                    'illustration.modalOverrideHint',
                    'Änderungen hier gelten nur in diesem Buch. Für weltweite Änderungen: World-Editor öffnen (unten).',
                  )}
            </span>
          </div>
        )}

        {/* Review warning banner — shown when outfit details haven't been confirmed yet */}
        {needsReview && (
          <div className="flex flex-col gap-2.5 mx-4 mt-3 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-xs flex-shrink-0">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>
                {t(
                  'illustration.outfitDetailsReviewHint',
                  'These details were copied from the base character. Review and adjust them for this outfit, then confirm.'
                )}
              </span>
            </div>
            {onConfirmReview && (
              <button
                onClick={onConfirmReview}
                className="self-end px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-500 hover:bg-amber-600 text-white transition-colors"
              >
                {t('illustration.outfitDetailsConfirm', 'Looks good — generate image')}
              </button>
            )}
          </div>
        )}

        {/* Body */}
        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          {/* Character Identity — Gender + Species live on cnt_entities.data,
              shared across every book that references this character. */}
          <div className="space-y-1">
            <h3 className="text-xs font-medium text-text-muted uppercase tracking-wider">
              {t('illustration.details.characterIdentity', 'Character Identity')}
            </h3>
            <p className="text-[10px] text-text-muted mb-1.5 italic">
              {t(
                'illustration.details.characterIdentityScope',
                'Gilt global für alle Bücher mit diesem Character',
              )}
            </p>
            <dl className="space-y-2.5 pt-1">
              {/* Gender row */}
              {editingField === 'gender' ? (
                <div className="flex items-start gap-2">
                  <span className="text-text-muted mt-0.5 flex-shrink-0">
                    <User className="w-3.5 h-3.5" />
                  </span>
                  <div className="flex-1 min-w-0">
                    <dt className="text-[10px] font-medium text-text-muted uppercase tracking-wide mb-1">
                      {t('illustration.characterGender', 'Gender')}
                    </dt>
                    {renderEditForm('gender')}
                  </div>
                </div>
              ) : character.gender ? (
                <DetailRow
                  icon={<User className="w-3.5 h-3.5" />}
                  label={t('illustration.characterGender', 'Gender')}
                  value={GENDER_LABELS[character.gender as CharacterGender] ?? character.gender}
                  canEdit={canEdit}
                  onEdit={() => handleStartEdit('gender', character.gender ?? '')}
                  overrideSource={overrideSource('gender')}
                  onClearOverride={() => handleClearOverride('gender')}
                />
              ) : canEdit ? (
                <div className="flex items-start gap-2 group">
                  <span className="text-text-muted mt-0.5 flex-shrink-0 opacity-40">
                    <User className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <dt className="text-[10px] font-medium text-text-muted uppercase tracking-wide">
                      {t('illustration.characterGender', 'Gender')}
                    </dt>
                    <button
                      onClick={() => handleStartEdit('gender', '')}
                      className="text-[10px] text-violet-500 hover:text-violet-600 mt-0.5"
                    >
                      + {t('common.set', 'Set')}
                    </button>
                  </div>
                </div>
              ) : null}

              {/* Species row */}
              {editingField === 'species' ? (
                <div className="flex items-start gap-2">
                  <span className="text-text-muted mt-0.5 flex-shrink-0">
                    <Sparkles className="w-3.5 h-3.5" />
                  </span>
                  <div className="flex-1 min-w-0">
                    <dt className="text-[10px] font-medium text-text-muted uppercase tracking-wide mb-1">
                      {t('illustration.characterSpecies', 'Species')}
                    </dt>
                    {renderEditForm('species')}
                  </div>
                </div>
              ) : character.species ? (
                <DetailRow
                  icon={<Sparkles className="w-3.5 h-3.5" />}
                  label={t('illustration.characterSpecies', 'Species')}
                  value={character.species}
                  canEdit={canEdit}
                  onEdit={() => handleStartEdit('species', character.species ?? '')}
                  overrideSource={overrideSource('species')}
                  onClearOverride={() => handleClearOverride('species')}
                />
              ) : canEdit ? (
                <div className="flex items-start gap-2 group">
                  <span className="text-text-muted mt-0.5 flex-shrink-0 opacity-40">
                    <Sparkles className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <dt className="text-[10px] font-medium text-text-muted uppercase tracking-wide">
                      {t('illustration.characterSpecies', 'Species')}
                    </dt>
                    <button
                      onClick={() => handleStartEdit('species', '')}
                      className="text-[10px] text-violet-500 hover:text-violet-600 mt-0.5"
                    >
                      + {t('common.add', 'Add')}
                    </button>
                  </div>
                </div>
              ) : null}
            </dl>
          </div>

          {/* Schema-split tabs: "Persönlichkeit" (personality) | "Aussehen" (appearance) */}
          <div className="flex rounded-xl bg-highlight/50 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('personality')}
              className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold uppercase tracking-widest transition-all ${
                activeTab === 'personality'
                  ? 'bg-violet-500/20 text-violet-600 dark:text-violet-400'
                  : 'text-text-muted hover:text-text-secondary'
              }`}
            >
              {t('illustration.tabs.personality', 'Persönlichkeit')}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('visual')}
              className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold uppercase tracking-widest transition-all ${
                activeTab === 'visual'
                  ? 'bg-violet-500/20 text-violet-600 dark:text-violet-400'
                  : 'text-text-muted hover:text-text-secondary'
              }`}
            >
              {t('illustration.tabs.visual', 'Aussehen')}
            </button>
          </div>

          {/* Personality tab: data.persona.* + entity-root description.
              Description is Story-Domain prose owned by the Persona-extract
              pipeline (entity-root, world-global) — editable only via the
              World-Editor link in the footer, not here. Traits + speakingStyle
              edit via book-override (book-scoped). */}
          {activeTab === 'personality' && (
            <div className="space-y-3">
              {/* Description — editable as book-override. The world-global
                  base lives on cnt_entities.description; the WorldEditor
                  link in the footer is the entry point for that. Editing
                  here writes overrides.description (book-scoped). */}
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 group">
                  <h3 className="text-xs font-medium text-text-muted uppercase tracking-wider flex-1">
                    {t('illustration.details.description', 'Beschreibung')}
                  </h3>
                  {canEdit && editingField !== 'persona-description' && (
                    <button
                      onClick={() => handleStartEdit('persona-description', character.description ?? '')}
                      className="p-0.5 rounded hover:bg-highlight text-text-muted hover:text-text-primary transition-colors lg:opacity-0 lg:group-hover:opacity-100"
                      title={t('illustration.editDescription', 'Beschreibung bearbeiten')}
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  )}
                </div>
                {editingField === 'persona-description' ? (
                  <div className="space-y-1.5">
                    <textarea
                      ref={editInputRef as React.RefObject<HTMLTextAreaElement>}
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      rows={3}
                      placeholder={t(
                        'illustration.descriptionPlaceholder',
                        '1-3 Sätze Story-Domain-Beschreibung (in Buchsprache).',
                      )}
                      className="w-full text-xs bg-surface border border-border rounded-md p-2 text-text-primary resize-none focus:outline-none focus:ring-1 focus:ring-violet-500"
                    />
                    {renderEditButtons()}
                  </div>
                ) : character.description ? (
                  <p className="text-sm text-text-secondary leading-relaxed">{character.description}</p>
                ) : (
                  <p className="text-xs text-text-muted italic">
                    {t('illustration.noDescription', 'Noch keine Beschreibung vorhanden.')}
                  </p>
                )}
              </div>

              {/* Traits — editable via book-override (comma-separated) */}
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 group">
                  <h3 className="text-xs font-medium text-text-muted uppercase tracking-wider flex-1">
                    {t('illustration.details.traits', 'Eigenschaften')}
                  </h3>
                  {canEdit && editingField !== 'persona-traits' && (
                    <button
                      onClick={() =>
                        handleStartEdit('persona-traits', (character.traits ?? []).join(', '))
                      }
                      className="p-0.5 rounded hover:bg-highlight text-text-muted hover:text-text-primary transition-colors lg:opacity-0 lg:group-hover:opacity-100"
                      title={t('illustration.editTraits', 'Eigenschaften bearbeiten')}
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  )}
                </div>
                {editingField === 'persona-traits' ? (
                  <div className="space-y-1.5">
                    <TagsEditor
                      value={editDraft}
                      onChange={setEditDraft}
                      placeholder={t(
                        'illustration.traitsTagPlaceholder',
                        'Tag eingeben + Enter',
                      )}
                    />
                    {renderEditButtons()}
                  </div>
                ) : character.traits && character.traits.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {character.traits.map((trait, idx) => (
                      <span
                        key={`${trait}-${idx}`}
                        className="px-2 py-0.5 rounded-md bg-highlight/50 text-xs text-text-secondary"
                      >
                        {trait}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-text-muted italic">
                    {t('illustration.noTraits', 'Noch keine Eigenschaften vorhanden.')}
                  </p>
                )}
              </div>

              {/* SpeakingStyle — editable via book-override */}
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 group">
                  <h3 className="text-xs font-medium text-text-muted uppercase tracking-wider flex-1">
                    {t('illustration.details.speakingStyle', 'Sprechstil')}
                  </h3>
                  {canEdit && editingField !== 'persona-speakingStyle' && (
                    <button
                      onClick={() =>
                        handleStartEdit('persona-speakingStyle', character.speakingStyle ?? '')
                      }
                      className="p-0.5 rounded hover:bg-highlight text-text-muted hover:text-text-primary transition-colors lg:opacity-0 lg:group-hover:opacity-100"
                      title={t('illustration.editSpeakingStyle', 'Sprechstil bearbeiten')}
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  )}
                </div>
                {editingField === 'persona-speakingStyle' ? (
                  <div className="space-y-1.5">
                    <textarea
                      ref={editInputRef as React.RefObject<HTMLTextAreaElement>}
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      rows={2}
                      placeholder={t(
                        'illustration.speakingStylePlaceholder',
                        'z.B.: lebhaft, spitzbübisch',
                      )}
                      className="w-full text-xs bg-surface border border-border rounded-md p-2 text-text-primary resize-none focus:outline-none focus:ring-1 focus:ring-violet-500"
                    />
                    {renderEditButtons()}
                  </div>
                ) : character.speakingStyle ? (
                  <p className="text-sm text-text-secondary leading-relaxed">{character.speakingStyle}</p>
                ) : (
                  <p className="text-xs text-text-muted italic">
                    {t('illustration.noSpeakingStyle', 'Noch kein Sprechstil vorhanden.')}
                  </p>
                )}
              </div>

              {/* Voice Phrase — entity-level TTS anchor, locale-specific.
                  Editable only when onUpdateVoicePhrase is provided (entity-
                  write, NOT a book-override). Read-only display otherwise. */}
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 group">
                  <h3 className="text-xs font-medium text-text-muted uppercase tracking-wider flex-1">
                    {t('illustration.details.voicePhrase', 'Voice-Phrase')}
                  </h3>
                  <RichTooltip
                    content={t(
                      'illustration.voicePhraseTooltip',
                      'Basis für den TTS-Style-Prompt im Multi-Voice-Editor — z.​B. „Lies das als kleine, neugierige Katze:". Wird beim ersten Dialog-Parse automatisch generiert und kann hier manuell angepasst werden.',
                    )}
                    size="compact"
                  >
                    <span className="p-0.5 rounded text-text-muted cursor-default">
                      <Info className="w-3 h-3" />
                    </span>
                  </RichTooltip>
                  {onUpdateVoicePhrase && editingField !== 'persona-voicePhrase' && (
                    <button
                      onClick={() =>
                        handleStartEdit(
                          'persona-voicePhrase',
                          character.voiceConfig?.voicePhrase?.[bookLanguage as 'de' | 'en'] ?? '',
                        )
                      }
                      className="p-0.5 rounded hover:bg-highlight text-text-muted hover:text-text-primary transition-colors lg:opacity-0 lg:group-hover:opacity-100"
                      title={t('illustration.editVoicePhrase', 'Voice-Phrase bearbeiten')}
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  )}
                </div>
                {editingField === 'persona-voicePhrase' ? (
                  <div className="space-y-1.5">
                    <input
                      ref={editInputRef as React.RefObject<HTMLInputElement>}
                      type="text"
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      placeholder={t(
                        'illustration.voicePhrasePlaceholder',
                        'z.B.: kleine, neugierige Katze',
                      )}
                      className="w-full text-xs bg-surface border border-border rounded-md p-2 text-text-primary focus:outline-none focus:ring-1 focus:ring-violet-500"
                    />
                    {renderEditButtons()}
                  </div>
                ) : character.voiceConfig?.voicePhrase?.[bookLanguage as 'de' | 'en'] ? (
                  <div className="flex items-center gap-1.5">
                    <p className="text-sm text-text-secondary font-mono">
                      &ldquo;{character.voiceConfig.voicePhrase[bookLanguage as 'de' | 'en']}&rdquo;
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-text-muted italic">
                    {t('illustration.noVoicePhrase', 'Noch keine Voice-Phrase generiert.')}
                  </p>
                )}
              </div>

              {/* Re-Init-Button */}
              {onReinitPersona && (
                <div className="pt-2 border-t border-border">
                  <button
                    type="button"
                    onClick={async () => {
                      if (isReinitting) return;
                      const ok = window.confirm(
                        t(
                          'illustration.reinitPersonaWarning',
                          'Manuelle Persona-Edits werden überschrieben. Wirklich neu generieren?',
                        ),
                      );
                      if (!ok) return;
                      setIsReinitting('persona');
                      try {
                        await onReinitPersona();
                      } finally {
                        setIsReinitting(null);
                      }
                    }}
                    disabled={isReinitting !== null}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-500 hover:bg-violet-600 text-white text-xs font-medium transition-colors disabled:opacity-50"
                  >
                    {isReinitting === 'persona' ? (
                      <span className="w-3 h-3 border border-white border-t-transparent rounded-full animate-spin" />
                    ) : null}
                    {t('illustration.reinitPersonaBtn', 'Persönlichkeit neu generieren')}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Appearance tab: existing visual UI */}
          {activeTab === 'visual' && <>

          {/* Visual Description (Prompt) */}
          <div className="space-y-1 group">
            <div className="flex items-center gap-1.5">
              <h3 className="text-xs font-medium text-text-muted uppercase tracking-wider flex-1">
                {t('illustration.details.visualDescription', 'Visual Description')}
              </h3>
              {needsReview && (
                <RichTooltip
                  content={t('illustration.outfitFieldNeedsReview', 'Review this field for the current outfit')}
                  size="compact"
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500 flex-shrink-0 cursor-default" />
                </RichTooltip>
              )}
              {canEdit && editingField !== 'visualDescription' && (
                <button
                  onClick={() => handleStartEdit('visualDescription', visualDescription || '')}
                  className="p-0.5 rounded hover:bg-highlight text-text-muted hover:text-text-primary transition-colors lg:opacity-0 lg:group-hover:opacity-100"
                >
                  <Pencil className="w-3 h-3" />
                </button>
              )}
            </div>
            {editingField === 'visualDescription' ? (
              renderEditForm('visualDescription', true)
            ) : visualDescription ? (
              <p className="text-sm text-text-secondary leading-relaxed">
                {visualDescription}
              </p>
            ) : (
              <p className="text-xs text-text-muted italic">
                {t('illustration.noVisualDescription', 'No visual description yet.')}
              </p>
            )}
          </div>

          {/* Structured Details */}
          <div className="space-y-1">
            <h3 className="text-xs font-medium text-text-muted uppercase tracking-wider">
              {t('illustration.details.baseMetadata', 'Base Metadata')}
            </h3>
            <dl className="space-y-2.5 pt-1">
              {detailFields.map((field) => {
                const rawValue = details?.[field.key] as string | undefined;
                const displayValue = field.key === 'heightCategory'
                  ? (rawValue ? HEIGHT_CATEGORY_LABELS[rawValue] || rawValue : undefined)
                  : rawValue;

                if (editingField === field.key) {
                  return (
                    <div key={field.key} className="flex items-start gap-2">
                      <span className="text-text-muted mt-0.5 flex-shrink-0">{field.icon}</span>
                      <div className="flex-1 min-w-0">
                        <dt className="text-[10px] font-medium text-text-muted uppercase tracking-wide mb-1">
                          {field.label}
                        </dt>
                        {renderEditForm(field.key, field.multiline)}
                      </div>
                    </div>
                  );
                }

                if (displayValue) {
                  return (
                    <DetailRow
                      key={field.key}
                      icon={field.icon}
                      label={field.label}
                      value={displayValue}
                      canEdit={canEdit}
                      onEdit={() => handleStartEdit(field.key, rawValue || '')}
                      overrideSource={overrideSource(field.key === 'personality' ? 'traits' : field.key)}
                      onClearOverride={() => handleClearOverride(field.key === 'personality' ? 'traits' : field.key)}
                      showWarning={needsReview}
                      warningTooltip={t('illustration.outfitFieldNeedsReview', 'Review this field for the current outfit')}
                    />
                  );
                }

                // Show empty-state row with add button when editable
                if (canEdit) {
                  return (
                    <div key={field.key} className="flex items-start gap-2 group">
                      <span className="text-text-muted mt-0.5 flex-shrink-0 opacity-40">{field.icon}</span>
                      <div className="min-w-0 flex-1">
                        <dt className="text-[10px] font-medium text-text-muted uppercase tracking-wide">
                          {field.label}
                        </dt>
                        <button
                          onClick={() => handleStartEdit(field.key, '')}
                          className="text-[10px] text-violet-500 hover:text-violet-600 mt-0.5"
                        >
                          + {t('common.add', 'Add')}
                        </button>
                      </div>
                    </div>
                  );
                }

                return null;
              })}
            </dl>
          </div>

          {/* Active Variant Info (variants replace outfits) */}
          {activeVariant && (
            <div className="space-y-1">
              <h3 className="text-xs font-medium text-text-muted uppercase tracking-wider">
                {t('illustration.activeOutfit', 'Active Variant')}
              </h3>
              <div className="bg-highlight/30 rounded-md p-2">
                <span className="text-xs font-medium text-text-primary">
                  {activeVariant.name}
                </span>
                {activeVariant.visualDescriptionPrompt && (
                  <p className="text-xs text-text-secondary mt-0.5">
                    {activeVariant.visualDescriptionPrompt}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Re-Init-Button (Visual) */}
          {onReinitVisual && (
            <div className="pt-2 border-t border-border">
              <button
                type="button"
                onClick={async () => {
                  if (isReinitting) return;
                  const ok = window.confirm(
                    t(
                      'illustration.reinitVisualWarning',
                      'Manuelle Visual-Edits werden überschrieben. Wirklich neu generieren?',
                    ),
                  );
                  if (!ok) return;
                  setIsReinitting('visual');
                  try {
                    await onReinitVisual();
                  } finally {
                    setIsReinitting(null);
                  }
                }}
                disabled={isReinitting !== null}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-500 hover:bg-violet-600 text-white text-xs font-medium transition-colors disabled:opacity-50"
              >
                {isReinitting === 'visual' ? (
                  <span className="w-3 h-3 border border-white border-t-transparent rounded-full animate-spin" />
                ) : null}
                {t('illustration.reinitVisualBtn', 'Aussehen neu generieren')}
              </button>
            </div>
          )}
          </>}
        </div>

        {/* World-Editor deep-link for world-global edits. Rendered as
            a footer so it is always visible regardless of scroll position. */}
        {character.entityWorldId && (
          <div className="border-t border-border px-4 py-2.5 flex-shrink-0">
            <a
              href={`/world-editor?worldId=${character.entityWorldId}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs text-violet-500 hover:text-violet-600 transition-colors"
            >
              <ExternalLink className="w-3 h-3" />
              {t('illustration.openInWorldEditor', 'Im World-Editor bearbeiten (weltweit)')}
            </a>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

/**
 * Inline tag editor — pill-style chips with X-buttons + a free-text input
 * that adds a new tag on Enter / comma. The persisted format on the wire
 * is comma-separated (the surrounding handleSave parses with split(',') and
 * trims), so this component exposes the same string contract via
 * `value` / `onChange` and only deals with the UX layer.
 *
 * Why not store an array directly: the modal's editDraft is a single
 * string used for every editable field. Coupling this UI to that field
 * keeps the surrounding state machine unchanged.
 */
function TagsEditor({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
}) {
  const tags = value
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  const [draft, setDraft] = React.useState('');

  const commit = (next: string[]) => {
    onChange(next.join(', '));
  };

  const addTag = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    if (tags.includes(trimmed)) {
      setDraft('');
      return;
    }
    commit([...tags, trimmed]);
    setDraft('');
  };

  const removeTag = (idx: number) => {
    commit(tags.filter((_, i) => i !== idx));
  };

  return (
    <div className="bg-surface border border-border rounded-md p-1.5 focus-within:ring-1 focus-within:ring-violet-500">
      <div className="flex flex-wrap gap-1.5 items-center">
        {tags.map((tag, idx) => (
          <span
            key={`${tag}-${idx}`}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-violet-500/15 text-xs text-violet-600 dark:text-violet-400"
          >
            {tag}
            <button
              type="button"
              onClick={() => removeTag(idx)}
              className="text-violet-500/70 hover:text-violet-700 dark:hover:text-violet-300 transition-colors"
              aria-label={`Tag "${tag}" entfernen`}
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              addTag();
            } else if (e.key === 'Backspace' && draft === '' && tags.length > 0) {
              // Quick-remove last tag with Backspace on empty input.
              commit(tags.slice(0, -1));
            }
          }}
          onBlur={addTag}
          placeholder={tags.length === 0 ? placeholder : ''}
          className="flex-1 min-w-[80px] text-xs bg-transparent text-text-primary px-1 py-0.5 focus:outline-none"
        />
      </div>
    </div>
  );
}
