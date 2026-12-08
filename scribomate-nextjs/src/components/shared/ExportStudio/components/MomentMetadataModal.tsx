/**
 * MomentMetadataModal - Read-only view of enriched moment metadata
 *
 * Shows scene elements, scene location, reference moments, and existing metadata
 * (mood, characters, description) for a moment.
 * Uses portal pattern (same as MomentPromptEditModal).
 */

'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { X, User, Box, Trees, Sun, Layers, MapPin, Link2, Camera, Sparkles, Trash2, Pin, Check, Pencil, Loader2, RefreshCw, FileText, ChevronDown } from 'lucide-react';
import type { SectionMoment } from '@/shared/types/tti.moment.types';
import type { SceneLocation, MomentRef, LegacyMomentRef, MomentRefElementCategory } from '@/shared/types/tti.scene.types';
import type { ReassignMomentLocationResult } from '@/shared/types/tti.usecase.types';
import { isLegacyMomentRef } from '@/usecases/ai-usecases/illustration/shared/momentMetadataParsers';
import { MomentPinElementsModal } from './MomentPinElementsModal';
import { RichTooltip } from '@/components/shared/RichTooltip';

interface MomentMetadataModalProps {
  isOpen: boolean;
  onClose: () => void;
  moment: SectionMoment;
  /** Resolved scene location (from central locations store) */
  sceneLocation?: SceneLocation;
  characters: Array<{ id: string; name: string }>;
  sections: Array<{ id: string; name: string }>;
  /** All moments grouped by sectionId for ID-based ref lookup */
  allSectionMoments?: Record<string, Array<{ id: string; title: string }>>;
  bookId?: string;
  sectionId?: string;
  onUpdateLocation?: (locationId: string, location: SceneLocation) => Promise<void>;
  bookLanguage?: string;
  /** Reassign location callbacks */
  onReassignLocation?: (sectionId: string, momentId: string) => Promise<ReassignMomentLocationResult | null>;
  onApplyReassignment?: (sectionId: string, momentId: string, reassignment: ReassignMomentLocationResult) => Promise<void>;
  isReassigning?: boolean;
  /** Opens the prompt edit modal (existing MomentPromptEditModal). Shown only when optimizedPrompt exists. */
  onOpenPromptEdit?: () => void;
  /** True while the prompt-edit modal is stacked on top — suppresses this modal's Escape/close handlers. */
  isPromptEditOpen?: boolean;
  /** Partial update of editable moment fields (description, mood, visualElements, cameraPerspective, sceneLocationId). */
  onUpdateMomentFields?: (fields: Partial<Pick<SectionMoment, 'description' | 'mood' | 'visualElements' | 'cameraPerspective' | 'sceneLocationId'>>) => Promise<void>;
  /** All scene locations available for manual reassignment. */
  availableLocations?: Array<{ id: string; name: string }>;
  /** Distinct camera perspectives across all moments for combobox suggestions. */
  availableCameraPerspectives?: string[];
  /** Distinct moods across all moments for combobox suggestions. */
  availableMoods?: string[];
}

const CATEGORY_ICONS: Record<MomentRefElementCategory, React.ReactNode> = {
  character: <User className="w-3.5 h-3.5" />,
  object: <Box className="w-3.5 h-3.5" />,
  environment: <Trees className="w-3.5 h-3.5" />,
  lighting: <Sun className="w-3.5 h-3.5" />,
  texture: <Layers className="w-3.5 h-3.5" />,
};

const CATEGORY_LABELS: Record<MomentRefElementCategory, string> = {
  character: 'Characters',
  object: 'Objects',
  environment: 'Environment',
  lighting: 'Lighting',
  texture: 'Textures',
};

/**
 * Small free-text combobox: input + chevron button that toggles a suggestion list.
 * Filters options by the current input. Clicking an option fills the input.
 */
function SuggestionCombobox({
  value,
  onChange,
  options,
  placeholder,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  options: string[];
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  const normalized = value.trim().toLowerCase();
  // If the current value exactly matches an option (e.g. pre-filled on open),
  // show all options so the user can pick a different one. Only filter when
  // the user is actively typing a partial string.
  const exactMatch = options.some((o) => o.toLowerCase() === normalized);
  const filtered = !normalized || exactMatch
    ? options
    : options.filter((o) => o.toLowerCase().includes(normalized));

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-stretch gap-0">
        <input
          value={value}
          onChange={(e) => { onChange(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          placeholder={placeholder}
          autoFocus={autoFocus}
          className="flex-1 text-xs bg-surface border border-border rounded-l-md px-2 py-1.5 text-text-primary focus:outline-none focus:ring-1 focus:ring-violet-500"
        />
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          disabled={options.length === 0}
          aria-label="Toggle suggestions"
          className="px-2 bg-surface border border-l-0 border-border rounded-r-md text-text-muted hover:text-text-primary hover:bg-highlight transition-colors disabled:opacity-40"
        >
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>
      {open && filtered.length > 0 && (
        <ul
          role="listbox"
          className="absolute z-10 mt-1 w-full max-h-48 overflow-y-auto bg-panel border border-border rounded-md shadow-lg"
        >
          {filtered.map((opt) => (
            <li
              key={opt}
              role="option"
              aria-selected={opt === value}
              onClick={() => { onChange(opt); setOpen(false); }}
              className="text-xs px-2 py-1.5 cursor-pointer hover:bg-highlight text-text-primary"
            >
              {opt}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function MomentMetadataModal({
  isOpen,
  onClose,
  moment,
  sceneLocation,
  characters,
  sections,
  allSectionMoments,
  bookId,
  sectionId,
  onUpdateLocation,
  bookLanguage,
  onReassignLocation,
  onApplyReassignment,
  isReassigning,
  onOpenPromptEdit,
  isPromptEditOpen,
  onUpdateMomentFields,
  availableLocations,
  availableCameraPerspectives,
  availableMoods,
}: MomentMetadataModalProps) {
  const { t } = useTranslation();

  const [isPinModalOpen, setIsPinModalOpen] = useState(false);
  const [reassignSuggestion, setReassignSuggestion] = useState<ReassignMomentLocationResult | null>(null);
  const [isApplying, setIsApplying] = useState(false);
  const [isDeletingElement, setIsDeletingElement] = useState<number | null>(null);
  const [isEditingSpatial, setIsEditingSpatial] = useState(false);
  const [spatialDraft, setSpatialDraft] = useState('');
  const [isSavingSpatial, setIsSavingSpatial] = useState(false);
  const spatialTextareaRef = useRef<HTMLTextAreaElement>(null);
  const mouseDownOnBackdropRef = useRef(false);
  const [editingElementIndex, setEditingElementIndex] = useState<number | null>(null);
  const [elementDraft, setElementDraft] = useState({ name: '', visualDescription: '', position: '' });
  const [isSavingElement, setIsSavingElement] = useState(false);
  const elementNameRef = useRef<HTMLInputElement>(null);

  // Editable moment-field state
  type MomentField = 'description' | 'mood' | 'cameraPerspective' | 'visualElements';
  const [editingField, setEditingField] = useState<MomentField | null>(null);
  const [fieldDraft, setFieldDraft] = useState<string>('');
  const [visualElementsDraft, setVisualElementsDraft] = useState<string[]>([]);
  const [newVisualElement, setNewVisualElement] = useState('');
  const [isSavingField, setIsSavingField] = useState(false);
  const [isSavingLocation, setIsSavingLocation] = useState(false);

  const startEditField = (field: MomentField) => {
    setEditingField(field);
    if (field === 'visualElements') {
      setVisualElementsDraft([...(moment.visualElements ?? [])]);
      setNewVisualElement('');
    } else {
      setFieldDraft((moment[field] as string | undefined) ?? '');
    }
  };

  const cancelEditField = () => {
    setEditingField(null);
    setFieldDraft('');
    setVisualElementsDraft([]);
    setNewVisualElement('');
  };

  const saveEditField = async () => {
    if (!onUpdateMomentFields || !editingField) return;
    setIsSavingField(true);
    try {
      if (editingField === 'visualElements') {
        const cleaned = visualElementsDraft.map((s) => s.trim()).filter(Boolean);
        await onUpdateMomentFields({ visualElements: cleaned });
      } else {
        const trimmed = fieldDraft.trim();
        await onUpdateMomentFields({ [editingField]: trimmed || undefined } as Partial<SectionMoment>);
      }
      setEditingField(null);
    } finally {
      setIsSavingField(false);
    }
  };

  const handleChangeLocation = async (newLocationId: string) => {
    if (!onUpdateMomentFields) return;
    const value = newLocationId || undefined;
    if (value === moment.sceneLocationId) return;
    setIsSavingLocation(true);
    try {
      await onUpdateMomentFields({ sceneLocationId: value });
    } finally {
      setIsSavingLocation(false);
    }
  };

  const handleEditSpatial = () => {
    setSpatialDraft(sceneLocation?.spatialComposition ?? '');
    setIsEditingSpatial(true);
    setTimeout(() => spatialTextareaRef.current?.focus(), 0);
  };

  const handleSaveSpatial = async () => {
    if (!sceneLocation || !onUpdateLocation) return;
    setIsSavingSpatial(true);
    try {
      await onUpdateLocation(sceneLocation.id, { ...sceneLocation, spatialComposition: spatialDraft.trim() || undefined });
      setIsEditingSpatial(false);
    } finally {
      setIsSavingSpatial(false);
    }
  };

  const handleDeletePersistentElement = async (index: number) => {
    if (!sceneLocation || !onUpdateLocation || isDeletingElement !== null) return;
    setIsDeletingElement(index);
    const updated = {
      ...sceneLocation,
      persistentElements: sceneLocation.persistentElements?.filter((_, i) => i !== index) ?? [],
    };
    try {
      await onUpdateLocation(sceneLocation.id, updated);
    } finally {
      setIsDeletingElement(null);
    }
  };

  const handleEditElement = (index: number) => {
    const el = sceneLocation?.persistentElements?.[index];
    if (!el) return;
    setElementDraft({ name: el.name, visualDescription: el.visualDescription, position: el.position ?? '' });
    setEditingElementIndex(index);
    setTimeout(() => elementNameRef.current?.focus(), 0);
  };

  const handleSaveElement = async () => {
    if (!sceneLocation || !onUpdateLocation || editingElementIndex === null) return;
    const trimmedName = elementDraft.name.trim();
    const trimmedDesc = elementDraft.visualDescription.trim();
    if (!trimmedName || !trimmedDesc) return;
    setIsSavingElement(true);
    const updatedElements = [...(sceneLocation.persistentElements ?? [])];
    updatedElements[editingElementIndex] = {
      ...updatedElements[editingElementIndex],
      name: trimmedName,
      visualDescription: trimmedDesc,
      position: elementDraft.position.trim() || undefined,
    };
    try {
      await onUpdateLocation(sceneLocation.id, { ...sceneLocation, persistentElements: updatedElements });
      setEditingElementIndex(null);
    } finally {
      setIsSavingElement(false);
    }
  };

  const handleReassignLocation = async () => {
    if (!onReassignLocation || !sectionId) return;
    const result = await onReassignLocation(sectionId, moment.id);
    if (result) {
      setReassignSuggestion(result);
    }
  };

  const handleApplyReassignment = async () => {
    if (!onApplyReassignment || !sectionId || !reassignSuggestion) return;
    setIsApplying(true);
    try {
      await onApplyReassignment(sectionId, moment.id, reassignSuggestion);
      setReassignSuggestion(null);
    } finally {
      setIsApplying(false);
    }
  };

  // Handle escape key + body scroll lock
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isPinModalOpen && !isPromptEditOpen) {
        if (editingElementIndex !== null) {
          setEditingElementIndex(null);
        } else if (isEditingSpatial) {
          setIsEditingSpatial(false);
        } else if (editingField !== null) {
          cancelEditField();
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
  }, [isOpen, onClose, isPinModalOpen, isPromptEditOpen, editingElementIndex, isEditingSpatial, editingField]);

  if (!isOpen) return null;
  if (typeof document === 'undefined') return null;

  // Group scene elements by category
  const elementsByCategory = (moment.sceneElements || []).reduce(
    (acc, el) => {
      if (!acc[el.category]) acc[el.category] = [];
      acc[el.category]!.push(el);
      return acc;
    },
    {} as Record<string, typeof moment.sceneElements>
  );

  // Resolve character names
  const momentCharacterNames = (moment.characterIds || [])
    .map((id) => characters.find((c) => c.id === id)?.name || id)
    .filter(Boolean);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="metadata-modal-title"
      className="fixed inset-0 bg-black/70 flex items-center justify-center z-[9999]
                 animate-in fade-in duration-200"
      onMouseDown={(e) => { mouseDownOnBackdropRef.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (e.target === e.currentTarget && mouseDownOnBackdropRef.current) onClose(); }}
    >
      <div
        className="bg-panel rounded-xl shadow-2xl max-w-2xl w-full mx-4 overflow-hidden
                   animate-in zoom-in-95 duration-200 max-h-[85vh] flex flex-col"
      >
        {/* Header */}
        <div className="flex items-start gap-2 p-4 border-b border-border flex-shrink-0">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1 min-w-0">
            <h2
              id="metadata-modal-title"
              className="text-lg font-semibold text-text-primary truncate flex-1 min-w-0 sm:pr-2"
            >
              {moment.title}
            </h2>
            <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap sm:flex-shrink-0">
              {onReassignLocation && sectionId && sceneLocation && (
                <button
                  onClick={handleReassignLocation}
                  disabled={isReassigning || !!reassignSuggestion}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500/20 transition-colors text-xs font-medium disabled:opacity-50 whitespace-nowrap"
                  title={t('illustration.reassignLocationTooltip', 'Analyze if this moment needs a different camera position')}
                >
                  {isReassigning
                    ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    : <RefreshCw className="w-3.5 h-3.5" />
                  }
                  {t('illustration.reassignLocation', 'Reassign')}
                </button>
              )}
              {onOpenPromptEdit && moment.optimizedPrompt && (
                <button
                  onClick={onOpenPromptEdit}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-500/10 text-violet-500 hover:bg-violet-500/20 transition-colors text-xs font-medium whitespace-nowrap"
                  title={t('illustration.editPromptTooltip', 'Edit the optimized image prompt directly')}
                >
                  <FileText className="w-3.5 h-3.5" />
                  {t('illustration.editPrompt', 'Edit Prompt')}
                </button>
              )}
              {moment.image?.storagePath && bookId && sectionId && onUpdateLocation && sceneLocation && (
                <button
                  onClick={() => setIsPinModalOpen(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-500/10 text-violet-500 hover:bg-violet-500/20 transition-colors text-xs font-medium whitespace-nowrap"
                  title={t('illustration.discoverElementsTooltip', 'Discover and pin new generated objects to this location')}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {t('illustration.pinElements', 'Pin New Props')}
                </button>
              )}
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md hover:bg-highlight transition-colors flex-shrink-0"
            aria-label={t('common.close', 'Close')}
          >
            <X className="w-5 h-5 text-text-secondary" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          {/* Description */}
          <div className="space-y-1">
            <div className="flex items-center gap-1.5">
              <h3 className="text-xs font-medium text-text-primary uppercase tracking-wider flex-1">
                {t('illustration.sceneDescription', 'Scene Description')}
              </h3>
              {onUpdateMomentFields && editingField !== 'description' && (
                <button
                  onClick={() => startEditField('description')}
                  className="p-0.5 rounded hover:bg-highlight text-text-muted hover:text-text-primary transition-colors"
                  title={t('illustration.editDescription', 'Edit description')}
                >
                  <Pencil className="w-3 h-3" />
                </button>
              )}
            </div>
            {editingField === 'description' ? (
              <div className="space-y-1.5">
                <textarea
                  value={fieldDraft}
                  onChange={(e) => setFieldDraft(e.target.value)}
                  rows={4}
                  autoFocus
                  className="w-full text-sm bg-surface border border-border rounded-md p-2 text-text-primary resize-none focus:outline-none focus:ring-1 focus:ring-violet-500"
                />
                <div className="flex justify-end gap-1.5">
                  <button
                    onClick={cancelEditField}
                    disabled={isSavingField}
                    className="px-2 py-1 text-xs rounded text-text-secondary hover:bg-highlight transition-colors disabled:opacity-50"
                  >
                    {t('common.cancel', 'Cancel')}
                  </button>
                  <button
                    onClick={saveEditField}
                    disabled={isSavingField}
                    className="flex items-center gap-1 px-2 py-1 text-xs rounded bg-violet-500 text-white hover:bg-violet-600 transition-colors disabled:opacity-50"
                  >
                    {isSavingField
                      ? <span className="w-3 h-3 border border-white border-t-transparent rounded-full animate-spin" />
                      : <Check className="w-3 h-3" />
                    }
                    {t('common.save', 'Save')}
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-text-secondary">{moment.description}</p>
            )}
          </div>

          {/* Camera Perspective — editable combobox */}
          <div className="flex items-start gap-1.5 bg-highlight/30 p-2 rounded-md border border-border/50">
            <Camera className="w-4 h-4 text-text-muted mt-0.5 shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-medium text-text-primary block flex-1">
                  {t('illustration.cameraPerspective', 'Camera Perspective')}
                </span>
                {onUpdateMomentFields && editingField !== 'cameraPerspective' && (
                  <button
                    onClick={() => startEditField('cameraPerspective')}
                    className="p-0.5 rounded hover:bg-highlight text-text-muted hover:text-text-primary transition-colors"
                    title={t('illustration.editCameraPerspective', 'Edit camera perspective')}
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                )}
              </div>
              {editingField === 'cameraPerspective' ? (
                <div className="space-y-1.5 mt-1">
                  <SuggestionCombobox
                    value={fieldDraft}
                    onChange={setFieldDraft}
                    options={availableCameraPerspectives ?? []}
                    placeholder={t('illustration.cameraPerspectivePlaceholder', 'e.g. low angle shot, eye-level medium shot')}
                    autoFocus
                  />
                  <div className="flex justify-end gap-1.5">
                    <button
                      onClick={cancelEditField}
                      disabled={isSavingField}
                      className="px-2 py-1 text-xs rounded text-text-secondary hover:bg-highlight transition-colors disabled:opacity-50"
                    >
                      {t('common.cancel', 'Cancel')}
                    </button>
                    <button
                      onClick={saveEditField}
                      disabled={isSavingField}
                      className="flex items-center gap-1 px-2 py-1 text-xs rounded bg-violet-500 text-white hover:bg-violet-600 transition-colors disabled:opacity-50"
                    >
                      {isSavingField
                        ? <span className="w-3 h-3 border border-white border-t-transparent rounded-full animate-spin" />
                        : <Check className="w-3 h-3" />
                      }
                      {t('common.save', 'Save')}
                    </button>
                  </div>
                </div>
              ) : moment.cameraPerspective ? (
                <span className="text-xs text-text-secondary italic">{moment.cameraPerspective}</span>
              ) : (
                <span className="text-xs text-text-muted italic">
                  {t('illustration.noCameraPerspective', 'Not set')}
                </span>
              )}
            </div>
          </div>

          {/* Reassignment Suggestion */}
          {reassignSuggestion && (
            <div className="border border-cyan-500/30 bg-cyan-500/5 rounded-lg p-3 space-y-2">
              <div className="flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                <h3 className="text-sm font-medium text-text-primary">
                  {reassignSuggestion.recommendation === 'keep'
                    ? t('illustration.reassignKeep', 'Current location is correct')
                    : reassignSuggestion.recommendation === 'existing'
                      ? t('illustration.reassignExisting', 'Suggested: existing location')
                      : t('illustration.reassignNew', 'Suggested: new location')
                  }
                </h3>
              </div>

              {/* Reasoning */}
              <p className="text-xs text-text-secondary leading-relaxed italic">
                {reassignSuggestion.reasoning}
              </p>

              {/* Target location details */}
              {reassignSuggestion.recommendation === 'new' && reassignSuggestion.newLocation && (
                <div className="space-y-1 ml-5.5 pl-0.5">
                  <div className="text-xs">
                    <span className="text-text-muted font-mono">{reassignSuggestion.newLocation.id}</span>
                    <span className="text-text-primary font-medium ml-1.5">{reassignSuggestion.newLocation.name}</span>
                  </div>
                  {reassignSuggestion.newLocation.description && (
                    <p className="text-xs text-text-secondary">{reassignSuggestion.newLocation.description}</p>
                  )}
                  {reassignSuggestion.newLocation.spatialComposition && (
                    <p className="text-xs text-text-muted italic">{reassignSuggestion.newLocation.spatialComposition}</p>
                  )}
                </div>
              )}

              {reassignSuggestion.recommendation === 'existing' && reassignSuggestion.locationId && (
                <div className="text-xs ml-5.5 pl-0.5">
                  <span className="text-text-muted">Target:</span>{' '}
                  <span className="text-text-primary font-mono">{reassignSuggestion.locationId}</span>
                </div>
              )}

              {reassignSuggestion.cameraPerspective && (
                <div className="flex items-center gap-1.5 text-xs ml-5.5 pl-0.5">
                  <Camera className="w-3 h-3 text-text-muted" />
                  <span className="text-text-secondary">{reassignSuggestion.cameraPerspective}</span>
                </div>
              )}

              {/* Actions */}
              <div className="flex justify-end gap-1.5 pt-1">
                <button
                  onClick={() => setReassignSuggestion(null)}
                  disabled={isApplying}
                  className="px-2.5 py-1 text-xs rounded text-text-secondary hover:bg-highlight transition-colors disabled:opacity-50"
                >
                  {t('common.cancel', 'Cancel')}
                </button>
                {reassignSuggestion.recommendation !== 'keep' && (
                  <button
                    onClick={handleApplyReassignment}
                    disabled={isApplying}
                    className="flex items-center gap-1 px-2.5 py-1 text-xs rounded bg-cyan-600 text-white hover:bg-cyan-700 transition-colors disabled:opacity-50"
                  >
                    {isApplying
                      ? <Loader2 className="w-3 h-3 animate-spin" />
                      : <Check className="w-3 h-3" />
                    }
                    {t('illustration.applyReassignment', 'Apply')}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Manual Location Switcher */}
          {onUpdateMomentFields && availableLocations && availableLocations.length > 0 && (
            <div className="flex items-center gap-1.5 bg-highlight/30 p-2 rounded-md border border-border/50 min-w-0">
              <MapPin className="w-4 h-4 text-text-muted shrink-0" />
              <span className="text-xs font-medium text-text-primary shrink-0">
                {t('illustration.assignedLocation', 'Assigned Location')}:
              </span>
              <select
                value={moment.sceneLocationId ?? ''}
                onChange={(e) => handleChangeLocation(e.target.value)}
                disabled={isSavingLocation}
                className="flex-1 min-w-0 text-xs bg-surface border border-border rounded px-2 py-1 text-text-primary focus:outline-none focus:ring-1 focus:ring-violet-500 disabled:opacity-50"
              >
                <option value="">{t('illustration.noLocation', '— No location —')}</option>
                {availableLocations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name} ({loc.id})
                  </option>
                ))}
              </select>
              {isSavingLocation && <Loader2 className="w-3.5 h-3.5 animate-spin text-text-muted shrink-0" />}
            </div>
          )}

          {/* Scene Location */}
          {sceneLocation && (
            <div className="space-y-3">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-text-muted" />
                  <h3 className="text-sm font-medium text-text-primary">
                    {sceneLocation.name}
                  </h3>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-highlight text-text-muted font-mono">
                    {sceneLocation.id}
                  </span>
                </div>
                {sceneLocation.description && (
                  <p className="text-xs text-text-secondary ml-5.5 pl-0.5">
                    {sceneLocation.description}
                  </p>
                )}
              </div>

              {/* Spatial Composition */}
              <div className="ml-5.5 pl-0.5 space-y-1">
                <div className="flex items-center gap-1.5">
                  <h4 className="text-xs font-medium text-text-primary uppercase tracking-wider flex-1">
                    {t('illustration.spatialLayout', 'Spatial Layout')}
                  </h4>
                  {onUpdateLocation && !isEditingSpatial && (
                    <button
                      onClick={handleEditSpatial}
                      className="p-0.5 rounded hover:bg-highlight text-text-muted hover:text-text-primary transition-colors"
                      title={t('illustration.editSpatialLayout', 'Edit layout description')}
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  )}
                </div>
                {isEditingSpatial ? (
                  <div className="space-y-1.5">
                    <textarea
                      ref={spatialTextareaRef}
                      value={spatialDraft}
                      onChange={(e) => setSpatialDraft(e.target.value)}
                      rows={3}
                      placeholder={t('illustration.spatialLayoutPlaceholder', 'Describe the spatial arrangement of the room (e.g. front door on north wall, kitchen door on south wall)...')}
                      className="w-full text-xs bg-surface border border-border rounded-md p-2 text-text-primary resize-none focus:outline-none focus:ring-1 focus:ring-violet-500"
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        onClick={() => setIsEditingSpatial(false)}
                        disabled={isSavingSpatial}
                        className="px-2 py-1 text-xs rounded text-text-secondary hover:bg-highlight transition-colors disabled:opacity-50"
                      >
                        {t('common.cancel', 'Cancel')}
                      </button>
                      <button
                        onClick={handleSaveSpatial}
                        disabled={isSavingSpatial}
                        className="flex items-center gap-1 px-2 py-1 text-xs rounded bg-violet-500 text-white hover:bg-violet-600 transition-colors disabled:opacity-50"
                      >
                        {isSavingSpatial
                          ? <span className="w-3 h-3 border border-white border-t-transparent rounded-full animate-spin" />
                          : <Check className="w-3 h-3" />
                        }
                        {t('common.save', 'Save')}
                      </button>
                    </div>
                  </div>
                ) : sceneLocation.spatialComposition ? (
                  <p className="text-xs text-text-secondary italic leading-relaxed">
                    {sceneLocation.spatialComposition}
                  </p>
                ) : (
                  <p className="text-xs text-text-muted italic">
                    {t('illustration.noSpatialLayout', 'No layout description yet. Click edit to add one, or re-extract moments to generate automatically.')}
                  </p>
                )}
              </div>

              {/* Persistent Location Elements */}
              {sceneLocation.persistentElements && sceneLocation.persistentElements.length > 0 && (
                <div className="ml-5.5 pl-0.5 space-y-2">
                  <h4 className="text-xs font-medium text-text-primary uppercase tracking-wider">
                    {t('illustration.persistentElements', 'Persistent Elements')}
                  </h4>
                  <div className="grid gap-2 grid-cols-1 sm:grid-cols-2">
                    {sceneLocation.persistentElements.map((el, i) =>
                      editingElementIndex === i ? (
                        <div key={i} className="flex flex-col gap-1.5 bg-highlight/50 rounded-md p-2 w-full">
                          <div className="flex items-center gap-1.5">
                            <span className="text-text-muted">{CATEGORY_ICONS[el.category]}</span>
                            <input
                              ref={elementNameRef}
                              value={elementDraft.name}
                              onChange={(e) => setElementDraft((d) => ({ ...d, name: e.target.value }))}
                              placeholder={t('illustration.elementName', 'Name')}
                              className="flex-1 text-xs font-medium bg-surface border border-border rounded px-1.5 py-1 text-text-primary focus:outline-none focus:ring-1 focus:ring-violet-500"
                            />
                          </div>
                          <textarea
                            value={elementDraft.visualDescription}
                            onChange={(e) => setElementDraft((d) => ({ ...d, visualDescription: e.target.value }))}
                            placeholder={t('illustration.elementDescription', 'Visual description')}
                            rows={2}
                            className="w-full text-xs bg-surface border border-border rounded px-1.5 py-1 text-text-primary resize-none focus:outline-none focus:ring-1 focus:ring-violet-500"
                          />
                          <div className="flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-text-muted flex-shrink-0" />
                            <input
                              value={elementDraft.position}
                              onChange={(e) => setElementDraft((d) => ({ ...d, position: e.target.value }))}
                              placeholder={t('illustration.elementPosition', 'Position (optional)')}
                              className="flex-1 text-xs bg-surface border border-border rounded px-1.5 py-1 text-text-primary focus:outline-none focus:ring-1 focus:ring-violet-500"
                            />
                          </div>
                          <div className="flex justify-end gap-1.5">
                            <button
                              onClick={() => setEditingElementIndex(null)}
                              disabled={isSavingElement}
                              className="px-2 py-1 text-xs rounded text-text-secondary hover:bg-highlight transition-colors disabled:opacity-50"
                            >
                              {t('common.cancel', 'Cancel')}
                            </button>
                            <button
                              onClick={handleSaveElement}
                              disabled={isSavingElement || !elementDraft.name.trim() || !elementDraft.visualDescription.trim()}
                              className="flex items-center gap-1 px-2 py-1 text-xs rounded bg-violet-500 text-white hover:bg-violet-600 transition-colors disabled:opacity-50"
                            >
                              {isSavingElement
                                ? <span className="w-3 h-3 border border-white border-t-transparent rounded-full animate-spin" />
                                : <Check className="w-3 h-3" />
                              }
                              {t('common.save', 'Save')}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <RichTooltip
                          key={i}
                          position="top"
                          triggerClassName="w-full"
                          className="max-w-60"
                          content={
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5 font-medium text-text-primary">
                                <span className="text-text-muted">{CATEGORY_ICONS[el.category]}</span>
                                {el.name}
                                {el.pinnedByUser && <Pin className="w-2.5 h-2.5 text-violet-500 flex-shrink-0" />}
                              </div>
                              <p className="text-text-secondary leading-relaxed">{el.visualDescription}</p>
                              {el.position && (
                                <p className="flex items-start gap-1 text-text-muted">
                                  <MapPin className="w-3 h-3 flex-shrink-0 mt-0.5" />
                                  {el.position}
                                </p>
                              )}
                            </div>
                          }
                        >
                          <div className="flex flex-col gap-0.5 bg-highlight/50 rounded-md p-2 group relative w-full">
                            <div className="flex items-center gap-1.5 text-xs font-medium text-text-primary pr-8">
                              <span className="text-text-muted">{CATEGORY_ICONS[el.category]}</span>
                              <span className="truncate">{el.name}</span>
                              {el.pinnedByUser && (
                                <Pin className="w-2.5 h-2.5 text-violet-500 flex-shrink-0" />
                              )}
                            </div>
                            <span className="text-[11px] text-text-secondary line-clamp-1">
                              {el.visualDescription}
                            </span>
                            {el.position && (
                              <span className="text-[10px] text-text-muted flex items-center gap-0.5 mt-0.5 truncate">
                                <MapPin className="w-2.5 h-2.5 flex-shrink-0" />
                                {el.position}
                              </span>
                            )}
                            {onUpdateLocation && (
                              <div className="absolute top-1.5 right-1.5 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                                <button
                                  onClick={(e) => { e.stopPropagation(); handleEditElement(i); }}
                                  disabled={isDeletingElement !== null || editingElementIndex !== null}
                                  className="p-0.5 rounded hover:bg-violet-500/20 text-text-muted hover:text-violet-500 disabled:opacity-30"
                                  title={t('illustration.editElement', 'Edit element')}
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                <button
                                  onClick={(e) => { e.stopPropagation(); handleDeletePersistentElement(i); }}
                                  disabled={isDeletingElement !== null || editingElementIndex !== null}
                                  className="p-0.5 rounded hover:bg-red-500/20 text-text-muted hover:text-red-500 disabled:opacity-30"
                                  title={t('illustration.removeElement', 'Remove element')}
                                >
                                  {isDeletingElement === i
                                    ? <span className="w-3 h-3 block border border-current border-t-transparent rounded-full animate-spin" />
                                    : <Trash2 className="w-3 h-3" />
                                  }
                                </button>
                              </div>
                            )}
                          </div>
                        </RichTooltip>
                      )
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Dynamic Scene Elements */}
          {moment.sceneElements && moment.sceneElements.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-medium text-text-primary">
                {t('illustration.dynamicSceneElements', 'Dynamic Scene Elements')}
              </h3>
              {(Object.keys(CATEGORY_LABELS) as MomentRefElementCategory[]).map((cat) => {
                const items = elementsByCategory[cat];
                if (!items || items.length === 0) return null;
                return (
                  <div key={cat} className="space-y-1">
                    <div className="flex items-center gap-1.5 text-text-muted">
                      {CATEGORY_ICONS[cat]}
                      <span className="text-xs font-medium uppercase tracking-wide">
                        {CATEGORY_LABELS[cat]}
                      </span>
                    </div>
                    <div className="ml-5 space-y-0.5">
                      {items!.map((el, i) => (
                        <div key={i} className="text-xs">
                          <span className="text-text-primary font-medium">{el.name}</span>
                          {el.visualDescription && (
                            <span className="text-text-secondary"> — {el.visualDescription}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Reference Moments */}
          {moment.refMoments && moment.refMoments.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <Link2 className="w-4 h-4 text-text-muted" />
                <h3 className="text-sm font-medium text-text-primary">
                  {t('illustration.refMoments', 'Reference Moments')}
                </h3>
              </div>
              <div className="ml-5 space-y-1">
                {moment.refMoments.map((ref, i) => {
                  const typedRef = ref as MomentRef | LegacyMomentRef;
                  let label: string;

                  if (isLegacyMomentRef(typedRef)) {
                    // Legacy index-based format (old persisted data)
                    const sectionName =
                      sections[typedRef.sectionIndex]?.name ||
                      `Section ${typedRef.sectionIndex + 1}`;
                    label = `${sectionName}, Moment ${typedRef.momentIndex + 1}`;
                  } else {
                    // New ID-based format — look up section and moment titles
                    const sectionEntry = sections.find((s) => s.id === typedRef.sectionId);
                    const sectionName = sectionEntry?.name || `Section`;
                    const momentTitle = allSectionMoments?.[typedRef.sectionId]
                      ?.find((m) => m.id === typedRef.momentId)?.title;
                    label = momentTitle
                      ? `${sectionName}: ${momentTitle}`
                      : `${sectionName} (ref)`;
                  }

                  return (
                    <div key={i} className="text-xs text-text-secondary">
                      <span className="text-text-primary font-medium">
                        {label}
                      </span>
                      {ref.reason && <span> — {ref.reason}</span>}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Mood — editable combobox */}
          <div className="space-y-1">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-text-primary uppercase tracking-wider flex-1">
                {t('illustration.mood', 'Mood')}
              </span>
              {onUpdateMomentFields && editingField !== 'mood' && (
                <button
                  onClick={() => startEditField('mood')}
                  className="p-0.5 rounded hover:bg-highlight text-text-muted hover:text-text-primary transition-colors"
                  title={t('illustration.editMood', 'Edit mood')}
                >
                  <Pencil className="w-3 h-3" />
                </button>
              )}
            </div>
            {editingField === 'mood' ? (
              <div className="space-y-1.5">
                <SuggestionCombobox
                  value={fieldDraft}
                  onChange={setFieldDraft}
                  options={availableMoods ?? []}
                  placeholder={t('illustration.moodPlaceholder', 'e.g. tense, serene, ominous')}
                  autoFocus
                />
                <div className="flex justify-end gap-1.5">
                  <button
                    onClick={cancelEditField}
                    disabled={isSavingField}
                    className="px-2 py-1 text-xs rounded text-text-secondary hover:bg-highlight transition-colors disabled:opacity-50"
                  >
                    {t('common.cancel', 'Cancel')}
                  </button>
                  <button
                    onClick={saveEditField}
                    disabled={isSavingField}
                    className="flex items-center gap-1 px-2 py-1 text-xs rounded bg-violet-500 text-white hover:bg-violet-600 transition-colors disabled:opacity-50"
                  >
                    {isSavingField
                      ? <span className="w-3 h-3 border border-white border-t-transparent rounded-full animate-spin" />
                      : <Check className="w-3 h-3" />
                    }
                    {t('common.save', 'Save')}
                  </button>
                </div>
              </div>
            ) : moment.mood ? (
              <span className="text-xs text-text-primary">{moment.mood}</span>
            ) : (
              <span className="text-xs text-text-muted italic">
                {t('illustration.noMood', 'Not set')}
              </span>
            )}
          </div>

          {/* Characters (read-only) */}
          {momentCharacterNames.length > 0 && (
            <div className="text-xs">
              <span className="text-text-muted">
                {t('illustration.characters', 'Characters')}:
              </span>{' '}
              <span className="text-text-primary">{momentCharacterNames.join(', ')}</span>
            </div>
          )}

          {/* Visual Elements — editable tag list */}
          <div className="space-y-1">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-text-primary uppercase tracking-wider flex-1">
                {t('illustration.visualElements', 'Visual Elements')}
              </span>
              {onUpdateMomentFields && editingField !== 'visualElements' && (
                <button
                  onClick={() => startEditField('visualElements')}
                  className="p-0.5 rounded hover:bg-highlight text-text-muted hover:text-text-primary transition-colors"
                  title={t('illustration.editVisualElements', 'Edit visual elements')}
                >
                  <Pencil className="w-3 h-3" />
                </button>
              )}
            </div>
            {editingField === 'visualElements' ? (
              <div className="space-y-1.5">
                <div className="flex flex-wrap gap-1">
                  {visualElementsDraft.map((el, i) => (
                    <span
                      key={i}
                      className="inline-flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded bg-highlight text-text-primary"
                    >
                      {el}
                      <button
                        onClick={() => setVisualElementsDraft((prev) => prev.filter((_, idx) => idx !== i))}
                        className="text-text-muted hover:text-red-500"
                        aria-label={t('common.remove', 'Remove')}
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  <input
                    value={newVisualElement}
                    onChange={(e) => setNewVisualElement(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && newVisualElement.trim()) {
                        e.preventDefault();
                        setVisualElementsDraft((prev) => [...prev, newVisualElement.trim()]);
                        setNewVisualElement('');
                      }
                    }}
                    placeholder={t('illustration.visualElementPlaceholder', 'Add element, press Enter')}
                    autoFocus
                    className="flex-1 text-xs bg-surface border border-border rounded-md px-2 py-1 text-text-primary focus:outline-none focus:ring-1 focus:ring-violet-500"
                  />
                  <button
                    onClick={() => {
                      if (newVisualElement.trim()) {
                        setVisualElementsDraft((prev) => [...prev, newVisualElement.trim()]);
                        setNewVisualElement('');
                      }
                    }}
                    disabled={!newVisualElement.trim()}
                    className="px-2 py-1 text-xs rounded bg-highlight text-text-primary hover:bg-highlight-hover transition-colors disabled:opacity-40"
                  >
                    {t('common.add', 'Add')}
                  </button>
                </div>
                <div className="flex justify-end gap-1.5">
                  <button
                    onClick={cancelEditField}
                    disabled={isSavingField}
                    className="px-2 py-1 text-xs rounded text-text-secondary hover:bg-highlight transition-colors disabled:opacity-50"
                  >
                    {t('common.cancel', 'Cancel')}
                  </button>
                  <button
                    onClick={saveEditField}
                    disabled={isSavingField}
                    className="flex items-center gap-1 px-2 py-1 text-xs rounded bg-violet-500 text-white hover:bg-violet-600 transition-colors disabled:opacity-50"
                  >
                    {isSavingField
                      ? <span className="w-3 h-3 border border-white border-t-transparent rounded-full animate-spin" />
                      : <Check className="w-3 h-3" />
                    }
                    {t('common.save', 'Save')}
                  </button>
                </div>
              </div>
            ) : moment.visualElements && moment.visualElements.length > 0 ? (
              <div className="flex flex-wrap gap-1">
                {moment.visualElements.map((el, i) => (
                  <span
                    key={i}
                    className="text-[10px] px-1.5 py-0.5 rounded bg-highlight text-text-secondary"
                  >
                    {el}
                  </span>
                ))}
              </div>
            ) : (
              <span className="text-xs text-text-muted italic">
                {t('illustration.noVisualElements', 'None')}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Pin Elements Modal */}
      {isPinModalOpen && bookId && sectionId && onUpdateLocation && (
        <MomentPinElementsModal
          isOpen={isPinModalOpen}
          onClose={() => setIsPinModalOpen(false)}
          moment={moment}
          sceneLocation={sceneLocation}
          bookId={bookId}
          sectionId={sectionId}
          onUpdateLocation={onUpdateLocation}
          bookLanguage={bookLanguage}
        />
      )}
    </div>,
    document.body
  );
}
