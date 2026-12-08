'use client';

/**
 * BookPipelineConfigModal
 *
 * Config modal opened before starting the AI Book Pipeline.
 * Adapts to three modes via the `initialMode` prop:
 * - 'full': all options + all 4 model selectors (Dialog + Concept + Sections)
 * - 'dialog-only': conversation options + 2 model selectors (Dialog only)
 * - 'story-only': section options + 2 model selectors (Concept + Sections only)
 *
 * Step 1: Mode-specific configuration (concept textarea + relevant advanced options).
 * Step 2: Per-usecase model selection (filtered by mode).
 * Portal-based overlay following BookManagementDialog pattern.
 *
 * @since Pipeline Split v1.1 — Standalone Book Pipeline trigger
 * @modified Autopilot Modes v2.0 — dialog-only / story-only / full modes
 */

import React, { useState, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { X, ChevronDown, ChevronLeft, FileText } from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import { ModelSelectorButton } from '@/components/shared/ModelSelectorButton';
import { NumberStepper } from '@/components/shared/NumberStepper';
import { useModelSelection, type UseCase } from '@/lib/contexts/ModelSelectionContext';
import type { SimpleTier } from '@/shared/types/model-config.types';
import { useUserRole } from '@/lib/hooks/useUserRole';
import { cn } from '@/lib/utils';
import { getSectionCountEstimate, SECTION_DENSITY_CONFIG } from '@/lib/config/whiteboard-story/word-count.config';
import { MIN_SECTION_COUNT, MAX_SECTION_COUNT, DEFAULT_SECTION_COUNT } from '@/shared/types/whiteboard-story.types';

export type PipelineMode = 'full' | 'dialog-only' | 'story-only';

/** Per-usecase override sent to the backend */
interface UseCaseOverrideConfig {
  model?: string;
  temperaturePreset?: string;
  reasoningEffort?: string;
}

export interface BookPipelineStartConfig {
  pipelineMode: PipelineMode;
  concept: string;
  sectionCount: number;
  conversationRounds: number;
  targetReadinessScore?: number;
  sectionDensity: 'nano' | 'micro' | 'minimal' | 'compact' | 'standard' | 'detailed' | 'rich';
  /** Dialog density 0-100 (percentage of dialog vs. narration). Undefined = no explicit guidance. */
  dialogDensity?: number;
  useCaseOverrides?: Record<string, UseCaseOverrideConfig>;
}

export interface PlotManagementData {
  genre?: string;
  audience?: string;
  description?: string;
  notes?: string;
}

interface BookPipelineConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStart: (config: BookPipelineStartConfig) => void;
  isStarting?: boolean;
  defaultConcept?: string;
  plotManagement?: PlotManagementData;
  /** Which pipeline mode this modal is configured for (cannot be changed inside modal) */
  initialMode?: PipelineMode;
  /** Pre-fill section count (e.g. from a previously generated story to support regenerate) */
  initialSectionCount?: number;
  /** Pre-fill section density (e.g. from a previously generated story to support regenerate) */
  initialSectionDensity?: BookPipelineStartConfig['sectionDensity'];
  /** Pre-fill dialog density (e.g. from a previously generated story to support regenerate) */
  initialDialogDensity?: number;
}

/**
 * Quick model presets — applied to all relevant use cases at once.
 * Each preset returns a TIER, the actual model name is resolved at apply
 * time from `availableModels` (DB-loaded by ModelSelectionContext).
 */
const MODEL_PRESETS = [
  {
    id: 'cheap' as const,
    labelDe: 'Super Günstig',
    labelEn: 'Super Cheap',
    getConfig: (_ucId: UseCase) => ({
      tier: 'superBudget' as SimpleTier,
      reasoning: 'none' as const,
    }),
  },
  {
    id: 'middle' as const,
    labelDe: 'Mittel',
    labelEn: 'Middle',
    getConfig: (_ucId: UseCase) => ({
      tier: 'allround' as SimpleTier,
      reasoning: 'low' as const,
    }),
  },
  {
    id: 'premium' as const,
    labelDe: 'Premium',
    labelEn: 'Premium',
    getConfig: (ucId: UseCase) => ({
      tier: (ucId === 'agent-conversation-reflection' || ucId === 'whiteboard-chat')
        ? 'allround' as SimpleTier
        : 'premium' as SimpleTier,
      reasoning: 'low' as const,
    }),
  },
];

/** All 4 pipeline use cases */
const ALL_USE_CASES: Array<{
  id: UseCase;
  modes: PipelineMode[];
  labelDe: string;
  labelEn: string;
  descDe: string;
  descEn: string;
}> = [
  {
    id: 'agent-conversation-reflection',
    modes: ['full', 'dialog-only'],
    labelDe: 'Gesprächsanalyse',
    labelEn: 'Conversation Analysis',
    descDe: 'Leicht — JSON-Analyse der Konversation',
    descEn: 'Light — JSON analysis of conversation',
  },
  {
    id: 'whiteboard-chat',
    modes: ['full', 'dialog-only'],
    labelDe: 'Brainstorming',
    labelEn: 'Brainstorming',
    descDe: 'Mittel — Kreatives Brainstorming',
    descEn: 'Medium — Creative brainstorming',
  },
  {
    id: 'generate-whiteboard-story-concept',
    modes: ['full', 'story-only'],
    labelDe: 'Story-Konzept',
    labelEn: 'Story Concept',
    descDe: 'Mittel — Konzept aus Konversation extrahieren',
    descEn: 'Medium — Extract concept from conversation',
  },
  {
    id: 'generate-whiteboard-story-section',
    modes: ['full', 'story-only'],
    labelDe: 'Kapitel schreiben',
    labelEn: 'Write Chapters',
    descDe: 'Schwer — Kreatives Schreiben',
    descEn: 'Heavy — Creative writing',
  },
];

/** Compose a structured text from available plotManagement fields */
function composePlotText(pm: PlotManagementData, isDE: boolean): string {
  const lines: string[] = [];
  if (pm.genre) lines.push(`${isDE ? 'Genre' : 'Genre'}: ${pm.genre}`);
  if (pm.audience) lines.push(`${isDE ? 'Zielgruppe' : 'Target audience'}: ${pm.audience}`);
  if (pm.description) lines.push(`${isDE ? 'Kurzbeschreibung' : 'Description'}: ${pm.description}`);
  if (pm.notes) lines.push(`${isDE ? 'Notizen' : 'Notes'}: ${pm.notes}`);
  return lines.join('\n');
}

/** Get label list of available plotManagement fields */
function getAvailableFieldLabels(pm: PlotManagementData, isDE: boolean): string[] {
  const labels: string[] = [];
  if (pm.genre) labels.push(isDE ? 'Genre' : 'Genre');
  if (pm.audience) labels.push(isDE ? 'Zielgruppe' : 'Audience');
  if (pm.description) labels.push(isDE ? 'Beschreibung' : 'Description');
  if (pm.notes) labels.push(isDE ? 'Notizen' : 'Notes');
  return labels;
}

/** Modal title per mode */
function getModalTitle(mode: PipelineMode, isDE: boolean): string {
  if (mode === 'dialog-only') return isDE ? 'AI Dialog' : 'AI Dialog';
  if (mode === 'story-only') return isDE ? 'Story erstellen' : 'Create Story';
  return 'AI Auto-Pilot';
}

export function BookPipelineConfigModal({
  isOpen,
  onClose,
  onStart,
  isStarting = false,
  defaultConcept = '',
  plotManagement,
  initialMode = 'full',
  initialSectionCount,
  initialSectionDensity,
  initialDialogDensity,
}: BookPipelineConfigModalProps) {
  const { t, i18n } = useTranslation();
  const isDE = i18n.language === 'de';
  const { isAdmin } = useUserRole();
  const { availableModels, getSelectedModel, getTemperaturePreset, getReasoningEffort, setSelectedModel, setReasoningEffort } = useModelSelection();

  const [concept, setConcept] = useState(defaultConcept);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [sectionCount, setSectionCount] = useState<number>(initialSectionCount ?? DEFAULT_SECTION_COUNT);
  const [conversationRounds, setConversationRounds] = useState(4);
  const [targetReadinessScore, setTargetReadinessScore] = useState<number | ''>('');
  const [sectionDensity, setSectionDensity] = useState<BookPipelineStartConfig['sectionDensity']>(initialSectionDensity ?? 'micro');
  const [dialogDensity, setDialogDensity] = useState<number>(initialDialogDensity ?? 40);
  const [plotBannerDismissed, setPlotBannerDismissed] = useState(false);
  const [step, setStep] = useState<'config' | 'models'>('config');
  const backdropMouseDownRef = useRef(false);

  // Use cases relevant for this mode
  const relevantUseCases = useMemo(
    () => ALL_USE_CASES.filter((uc) => uc.modes.includes(initialMode)),
    [initialMode]
  );

  // Determine if plot data is available (at least one field has content)
  const availableLabels = useMemo(
    () => plotManagement ? getAvailableFieldLabels(plotManagement, isDE) : [],
    [plotManagement, isDE]
  );
  const hasPlotData = availableLabels.length > 0;

  // Reset form when modal opens
  React.useEffect(() => {
    if (isOpen) {
      setConcept(defaultConcept);
      setPlotBannerDismissed(false);
      setStep('config');
      setShowAdvanced(false);
      if (initialSectionCount !== undefined) setSectionCount(initialSectionCount);
      if (initialSectionDensity !== undefined) setSectionDensity(initialSectionDensity);
      if (initialDialogDensity !== undefined) setDialogDensity(initialDialogDensity);
    }
  }, [isOpen, defaultConcept, initialSectionCount, initialSectionDensity, initialDialogDensity]);

  // Load plotManagement data into concept textarea
  const handleLoadPlotData = () => {
    if (!plotManagement) return;
    const composed = composePlotText(plotManagement, isDE);
    setConcept(composed);
    setPlotBannerDismissed(true);
  };

  // Compute live estimates (only relevant for modes that write sections)
  const estimate = useMemo(
    () => getSectionCountEstimate('childrens_book', sectionCount, sectionDensity),
    [sectionCount, sectionDensity]
  );

  const handleStart = () => {
    const overrides: Record<string, UseCaseOverrideConfig> = {};
    for (const uc of relevantUseCases) {
      const model = getSelectedModel(uc.id);
      const tempPreset = getTemperaturePreset(uc.id);
      const reasoning = getReasoningEffort(uc.id);

      const entry: UseCaseOverrideConfig = {};
      if (model) entry.model = model;
      if (tempPreset) entry.temperaturePreset = tempPreset;
      if (reasoning) entry.reasoningEffort = reasoning;

      if (Object.keys(entry).length > 0) {
        overrides[uc.id] = entry;
      }
    }

    onStart({
      pipelineMode: initialMode,
      concept,
      sectionCount,
      conversationRounds,
      ...(targetReadinessScore !== '' && { targetReadinessScore }),
      sectionDensity,
      dialogDensity,
      ...(Object.keys(overrides).length > 0 && { useCaseOverrides: overrides }),
    });
  };

  // story-only doesn't need a concept (uses existing session conversation)
  const isValid = initialMode === 'story-only'
    ? true
    : concept.trim().length >= 10;

  const showConversationOptions = initialMode === 'full' || initialMode === 'dialog-only';
  const showSectionOptions = initialMode === 'full' || initialMode === 'story-only';

  // Mode-specific label for the primary "start" CTA (shared between the admin
  // model-step footer and the non-admin single-step footer).
  const startLabel = isStarting
    ? (isDE ? 'Starte...' : 'Starting...')
    : initialMode === 'dialog-only'
      ? (isDE ? 'Dialog starten' : 'Start Dialog')
      : initialMode === 'story-only'
        ? (isDE ? 'Story erstellen' : 'Create Story')
        : (isDE ? 'Auto-Pilot starten' : 'Start Auto-Pilot');

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200"
      onMouseDown={(e) => {
        backdropMouseDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && backdropMouseDownRef.current) {
          onClose();
        }
        backdropMouseDownRef.current = false;
      }}
    >
      <div
        className="relative w-full max-w-4xl max-h-[90vh] bg-panel rounded-2xl shadow-2xl flex flex-col animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-serif font-bold text-text-primary">
              {getModalTitle(initialMode, isDE)}
            </h2>
            {/* Step indicator only for admins — non-admins have a single config
                step (model selection is locked to the use-case defaults). */}
            {isAdmin && (
              <span className="text-xs text-text-muted">
                {step === 'config'
                  ? (isDE ? 'Schritt 1/2 — Konfiguration' : 'Step 1/2 — Configuration')
                  : (isDE ? 'Schritt 2/2 — Modellwahl' : 'Step 2/2 — Model Selection')}
              </span>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-highlight transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-5 overflow-y-auto">
          {step === 'config' ? (
            <>
              {/* ===== STEP 1: CONFIG ===== */}

              {/* Plot Data Banner (only for modes that use concept input) */}
              {initialMode !== 'story-only' && hasPlotData && !plotBannerDismissed && (
                <div className="flex items-start gap-3 p-3 rounded-xl border border-violet-500/30 bg-violet-500/10">
                  <FileText size={16} className="mt-0.5 shrink-0 text-violet-400" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-text-primary font-medium">
                      {isDE ? 'Plot-Daten vorhanden' : 'Plot data available'}
                    </p>
                    <p className="text-xs text-text-muted mt-0.5">
                      {availableLabels.join(', ')}
                    </p>
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handleLoadPlotData}
                  >
                    {isDE ? 'Laden' : 'Load'}
                  </Button>
                </div>
              )}

              {/* story-only info banner */}
              {initialMode === 'story-only' && (
                <div className="flex items-start gap-3 p-3 rounded-xl border border-mint-500/30 bg-mint-500/10">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-text-primary font-medium">
                      {isDE ? 'Bestehende Konversation wird verwendet' : 'Using existing conversation'}
                    </p>
                    <p className="text-xs text-text-muted mt-0.5">
                      {isDE
                        ? 'Das Brainstorming deines Whiteboards wird als Grundlage für die Story genutzt.'
                        : 'Your whiteboard brainstorming session will be used as the foundation for the story.'}
                    </p>
                  </div>
                </div>
              )}

              {/* Concept Textarea (not needed for story-only) */}
              {initialMode !== 'story-only' && (
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-2">
                    {isDE ? 'Deine Buchidee' : 'Your book idea'} *
                  </label>
                  <textarea
                    value={concept}
                    onChange={(e) => setConcept(e.target.value)}
                    placeholder={isDE
                      ? 'Beschreibe deine Buchidee in ein paar Sätzen...'
                      : 'Describe your book idea in a few sentences...'
                    }
                    rows={8}
                    className={cn(
                      'w-full rounded-xl border border-border bg-highlight px-4 py-3 text-sm text-text-primary',
                      'placeholder:text-text-muted resize-y',
                      'focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary/50',
                      'transition-colors'
                    )}
                  />
                  {concept.length > 0 && concept.trim().length < 10 && (
                    <p className="mt-1 text-xs text-red-500">
                      {isDE ? 'Mindestens 10 Zeichen erforderlich' : 'At least 10 characters required'}
                    </p>
                  )}
                </div>
              )}

              {/* Always-visible: Anzahl Kapitel + Text-Dichte */}
              {showSectionOptions && (
                <div className="space-y-3">
                  {/* Section Count */}
                  <NumberStepper
                    label={isDE ? 'Anzahl Kapitel' : 'Number of Chapters'}
                    value={sectionCount}
                    onChange={setSectionCount}
                    min={MIN_SECTION_COUNT}
                    max={MAX_SECTION_COUNT}
                    decreaseAriaLabel={isDE ? 'Kapitel verringern' : 'Decrease chapters'}
                    increaseAriaLabel={isDE ? 'Kapitel erhöhen' : 'Increase chapters'}
                    hint={isDE ? `${MIN_SECTION_COUNT}-${MAX_SECTION_COUNT} Kapitel` : `${MIN_SECTION_COUNT}-${MAX_SECTION_COUNT} chapters`}
                  />

                  {/* Section Density */}
                  <div className="flex items-center justify-between">
                    <label className="text-sm text-text-secondary">
                      {isDE ? 'Text-Dichte' : 'Text Density'}
                    </label>
                    <select
                      value={sectionDensity}
                      onChange={(e) => setSectionDensity(e.target.value as BookPipelineStartConfig['sectionDensity'])}
                      className="bg-panel border border-border rounded-lg px-3 py-1 text-sm text-text-primary"
                    >
                      {(Object.entries(SECTION_DENSITY_CONFIG) as [keyof typeof SECTION_DENSITY_CONFIG, typeof SECTION_DENSITY_CONFIG[keyof typeof SECTION_DENSITY_CONFIG]][]).map(([key, cfg]) => {
                        if (cfg.adminOnly && !isAdmin) return null;
                        const label = t(cfg.labelKey);
                        const wordUnit = isDE ? 'W.' : 'w.';
                        return (
                          <option key={key} value={key}>{label} ({cfg.wordsPerSection} {wordUnit})</option>
                        );
                      })}
                    </select>
                  </div>
                </div>
              )}

              {/* Advanced Options (collapsible) */}
              <div>
                <button
                  onClick={() => setShowAdvanced(!showAdvanced)}
                  className="flex items-center gap-2 text-sm font-medium text-text-secondary hover:text-text-primary transition-colors"
                >
                  <ChevronDown
                    size={14}
                    className={cn('transition-transform duration-200', showAdvanced && 'rotate-180')}
                  />
                  {isDE ? 'Erweiterte Optionen' : 'Advanced Options'}
                </button>

                {showAdvanced && (
                  <div className="mt-3 space-y-3 pl-1">
                    {/* Brainstorming Rounds — only for modes that run conversation */}
                    {showConversationOptions && (
                      <NumberStepper
                        label={isDE ? 'Brainstorming-Runden' : 'Brainstorming Rounds'}
                        value={conversationRounds}
                        onChange={setConversationRounds}
                        min={2}
                        max={20}
                        decreaseAriaLabel={isDE ? 'Runden verringern' : 'Decrease rounds'}
                        increaseAriaLabel={isDE ? 'Runden erhöhen' : 'Increase rounds'}
                        hint={isDE
                          ? 'Anzahl der KI-Brainstorming-Nachrichten (2-20)'
                          : 'Number of AI brainstorming messages (2-20)'}
                      />
                    )}

                    {/* Target Readiness Score — only for modes that run conversation, admins only */}
                    {showConversationOptions && isAdmin && (
                      <div>
                        <div className="flex items-center justify-between">
                          <label className="text-sm text-text-secondary">
                            {isDE ? 'Ziel-Readiness (%)' : 'Target Readiness (%)'}
                          </label>
                          <input
                            type="number"
                            min={50}
                            max={90}
                            value={targetReadinessScore}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw === '') { setTargetReadinessScore(''); return; }
                              const v = parseInt(raw, 10);
                              if (!isNaN(v)) setTargetReadinessScore(Math.min(90, Math.max(50, v)));
                            }}
                            placeholder={isDE ? 'Optional' : 'Optional'}
                            className="w-20 bg-panel border border-border rounded-lg px-3 py-1 text-sm text-text-primary text-right"
                          />
                        </div>
                        <p className="text-xs text-text-muted mt-1">
                          {isDE
                            ? 'Optional (50-90). Agent stoppt früher wenn dieser Score erreicht wird.'
                            : 'Optional (50-90). Agent stops early when this score is reached.'}
                        </p>
                      </div>
                    )}

                    {/* Dialog Density — only for modes that write sections */}
                    {showSectionOptions && (
                      <div>
                        <div className="flex items-center justify-between">
                          <label className="text-sm text-text-secondary">
                            {isDE ? 'Dialogdichte' : 'Dialog Density'}
                          </label>
                          <div className="flex items-center gap-2">
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={5}
                              value={dialogDensity}
                              onChange={(e) => setDialogDensity(parseInt(e.target.value, 10))}
                              className="w-40 accent-violet-500"
                            />
                            <span className="w-12 text-right text-sm font-medium text-text-primary tabular-nums">
                              {dialogDensity}%
                            </span>
                          </div>
                        </div>
                        <p className="text-xs text-text-muted mt-1">
                          {isDE
                            ? 'Anteil von Dialogen vs. beschreibender Erzählung (0% = reine Erzählung, 100% = vorwiegend Dialog)'
                            : 'Ratio of dialogue vs. narrative description (0% = pure narration, 100% = mostly dialogue)'}
                        </p>
                      </div>
                    )}

                    {/* Story Estimate Preview — only when sections are involved */}
                    {showSectionOptions && (
                      <div className="mt-1 p-3 rounded-lg bg-panel border border-border text-sm space-y-1">
                        <p className="text-xs font-medium text-text-muted mb-1.5">
                          {isDE ? 'Geschätzte Werte' : 'Estimates'}
                        </p>
                        <div className="flex justify-between text-text-secondary">
                          <span>{isDE ? 'Wörter/Section' : 'Words/Section'}</span>
                          <span className="font-medium text-text-primary">~{estimate.wordsPerSection}</span>
                        </div>
                        <div className="flex justify-between text-text-secondary">
                          <span>{isDE ? 'Sections' : 'Sections'}</span>
                          <span className="font-medium text-text-primary">{estimate.sectionCount}</span>
                        </div>
                        <div className="flex justify-between text-text-secondary">
                          <span>{isDE ? 'Gesamt' : 'Total'}</span>
                          <span className="font-medium text-text-primary">
                            ~{estimate.totalWords.toLocaleString()} {isDE ? 'Wörter' : 'Words'}
                          </span>
                        </div>
                        <div className="flex justify-between text-text-secondary">
                          <span>{isDE ? 'Lesezeit' : 'Reading Time'}</span>
                          <span className="font-medium text-text-primary">{estimate.readingTime}</span>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              {/* ===== STEP 2: MODEL SELECTION ===== */}
              <p className="text-sm text-text-secondary">
                {isDE
                  ? 'Wähle für jeden Schritt ein KI-Modell. Die Voreinstellungen kommen aus deinen letzten Einstellungen.'
                  : 'Choose an AI model for each step. Defaults are loaded from your last settings.'}
              </p>

              {/* Quick Presets — resolve tier → modelName via availableModels */}
              {(() => {
                const resolveTier = (tier: SimpleTier): string | null => {
                  const m = availableModels.find(
                    (mm) => mm.modelType === 'llm' && mm.tier === tier && mm.active
                  );
                  return m?.modelName ?? null;
                };
                const activePreset = MODEL_PRESETS.find((preset) =>
                  relevantUseCases.every((uc) => {
                    const expected = resolveTier(preset.getConfig(uc.id).tier);
                    return expected !== null && getSelectedModel(uc.id) === expected;
                  })
                );
                const applyPreset = (preset: typeof MODEL_PRESETS[number]) => {
                  for (const uc of relevantUseCases) {
                    const cfg = preset.getConfig(uc.id);
                    const modelName = resolveTier(cfg.tier);
                    if (modelName) setSelectedModel(uc.id, modelName);
                    setReasoningEffort(uc.id, cfg.reasoning);
                  }
                };
                return (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-text-muted shrink-0">
                      {isDE ? 'Preset:' : 'Preset:'}
                    </span>
                    {MODEL_PRESETS.filter((p) => isAdmin || p.id !== 'cheap').map((preset) => (
                      <button
                        key={preset.id}
                        onClick={() => applyPreset(preset)}
                        className={cn(
                          'px-3 py-1 rounded-full text-xs font-medium border transition-colors',
                          activePreset?.id === preset.id
                            ? 'bg-mint-500/20 border-mint-500/50 text-mint-600 dark:text-mint-400'
                            : 'border-border text-text-secondary hover:bg-highlight-hover hover:text-text-primary'
                        )}
                      >
                        {isDE ? preset.labelDe : preset.labelEn}
                      </button>
                    ))}
                  </div>
                );
              })()}

              <div className="space-y-3">
                {relevantUseCases.map((uc) => (
                  <div
                    key={uc.id}
                    className="flex items-center justify-between gap-4 p-3 rounded-xl border border-border bg-highlight"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-text-primary">
                        {isDE ? uc.labelDe : uc.labelEn}
                      </p>
                      <p className="text-xs text-text-muted mt-0.5">
                        {isDE ? uc.descDe : uc.descEn}
                      </p>
                    </div>
                    <ModelSelectorButton
                      useCase={uc.id}
                      variant="inline"
                      compact
                    />
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-border">
          {step === 'config' ? (
            isAdmin ? (
              <Button
                variant="cta"
                size="lg"
                onClick={() => setStep('models')}
                disabled={!isValid}
                className="w-full"
              >
                {isDE ? 'Weiter' : 'Next'}
              </Button>
            ) : (
              // Non-admin: single step → start directly with use-case defaults.
              <Button
                variant="cta"
                size="lg"
                onClick={handleStart}
                disabled={!isValid || isStarting}
                className="w-full"
              >
                {startLabel}
              </Button>
            )
          ) : (
            <div className="flex items-center gap-3">
              <Button
                variant="nav"
                size="lg"
                onClick={() => setStep('config')}
              >
                <ChevronLeft size={16} className="mr-1" />
                {isDE ? 'Zurück' : 'Back'}
              </Button>
              <Button
                variant="cta"
                size="lg"
                onClick={handleStart}
                disabled={isStarting}
                className="flex-1"
              >
                {startLabel}
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
