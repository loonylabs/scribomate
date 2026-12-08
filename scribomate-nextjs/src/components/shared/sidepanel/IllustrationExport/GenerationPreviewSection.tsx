/**
 * GenerationPreviewSection — expandable "Generation Details" block inside
 * the TTIModelSelectorModal.
 *
 * Shows EVERYTHING that feeds the image generation (directly or via prompt
 * preprocessing): the prompt status (cached value or pending), plus the full
 * input block (character/moment metadata, visual description, details,
 * scene location, camera, mood, etc.). Reference images render above the
 * model cards (see TTIModelSelectorModal).
 *
 * @since Generation Preview Feature
 */

'use client';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, ChevronDown, ChevronRight, Eye, Loader2, RefreshCw, Pencil, Palette, PenTool, Image } from 'lucide-react';
import type {
  GenerationPreviewResponse,
  GenerationPreviewPromptStatus,
  GenerationPreviewCharacterDetails,
  GenerationPreviewSceneElement,
  GenerationPreviewSceneLocation,
  CharacterGenerateInputs,
  MomentGenerateInputs,
} from '@/lib/api/schemas/illustration.schemas';

interface Props {
  data: GenerationPreviewResponse | null;
  isLoading: boolean;
  error: string | null;
  onExpand: () => void;
  onRegeneratePrompt?: () => Promise<{ success: boolean }>;
  onRefresh?: () => Promise<void>;
  /** Opens the MomentMetadataModal so the user can tweak moment fields that feed the prompt. */
  onEditMomentDetails?: () => void;
  /** Which reference mode was selected in MomentRefImageModal */
  momentRefMode?: 'mood' | 'style' | 'scene';
  /** Number of reference images selected */
  momentRefCount?: number;
}

const REF_MODE_CONFIG = {
  mood: { label: 'illustration.refMode.mood', fallback: 'Stimmung', icon: Palette, color: 'text-orange-600 dark:text-orange-400 bg-orange-500/15' },
  style: { label: 'illustration.refMode.style', fallback: 'Stil', icon: PenTool, color: 'text-amber-600 dark:text-amber-400 bg-amber-500/15' },
  scene: { label: 'illustration.refMode.scene', fallback: 'Szene', icon: Image, color: 'text-violet-600 dark:text-violet-400 bg-violet-500/15' },
} as const;

export function GenerationPreviewSection({
  data,
  isLoading,
  error,
  onExpand,
  onRegeneratePrompt,
  onRefresh,
  onEditMomentDetails,
  momentRefMode,
  momentRefCount,
}: Props) {
  const { t } = useTranslation();
  const [isExpanded, setIsExpanded] = useState(false);

  const handleToggle = () => {
    const next = !isExpanded;
    setIsExpanded(next);
    if (next) onExpand();
  };

  return (
    <div className="mt-4 border-t border-border pt-3">
      <button
        type="button"
        onClick={handleToggle}
        className="flex items-center gap-2 w-full text-left hover:bg-highlight-hover rounded-md p-1 transition-colors"
      >
        {isExpanded ? (
          <ChevronDown className="w-4 h-4 text-text-muted" />
        ) : (
          <ChevronRight className="w-4 h-4 text-text-muted" />
        )}
        <span className="text-xs font-medium text-text-secondary uppercase tracking-wide">
          {t('illustration.preview.sectionTitle', 'Generation Details')}
        </span>
      </button>

      {isExpanded && (
        <div className="mt-3 space-y-3">
          {momentRefMode && momentRefCount && momentRefCount > 0 && (() => {
            const cfg = REF_MODE_CONFIG[momentRefMode];
            const ModeIcon = cfg.icon;
            return (
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-text-muted">{t('illustration.refModeChipLabel', 'Referenz:')}</span>
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${cfg.color}`}>
                  <ModeIcon className="w-3 h-3" />
                  {t(cfg.label, cfg.fallback)}
                </span>
                <span className="text-[11px] text-text-muted">
                  {momentRefCount === 1
                    ? t('illustration.refModeChipCount1', '1 Bild')
                    : t('illustration.refModeChipCountN', '{{count}} Bilder', { count: momentRefCount })}
                </span>
              </div>
            );
          })()}
          {isLoading && <PreviewLoadingState label={t('illustration.preview.loadingLabel', 'Loading preview...')} />}
          {error && (
            <PreviewErrorState
              label={t('illustration.preview.errorLabel', 'Failed to load preview')}
              message={error}
              retryLabel={t('illustration.preview.retry', 'Retry')}
              onRetry={onExpand}
            />
          )}
          {!isLoading && !error && data && (
            <PreviewContent
              data={data}
              onRegeneratePrompt={
                onRegeneratePrompt
                  ? async () => {
                      const res = await onRegeneratePrompt();
                      if (res.success && onRefresh) await onRefresh();
                    }
                  : undefined
              }
              onEditMomentDetails={onEditMomentDetails}
            />
          )}
        </div>
      )}
    </div>
  );
}

// =============================================================================
// States
// =============================================================================

function PreviewLoadingState({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2 text-xs text-text-muted">
      <Loader2 className="w-3 h-3 animate-spin" />
      <span>{label}</span>
    </div>
  );
}

function PreviewErrorState({
  label,
  message,
  retryLabel,
  onRetry,
}: {
  label: string;
  message: string;
  retryLabel: string;
  onRetry: () => void;
}) {
  return (
    <div className="text-xs text-danger bg-danger/10 rounded-lg p-3 flex items-start gap-2">
      <AlertCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="font-medium">{label}</p>
        <p className="text-text-muted mt-0.5 break-words">{message}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-1 underline hover:no-underline text-text-secondary"
        >
          {retryLabel}
        </button>
      </div>
    </div>
  );
}

// =============================================================================
// Content
// =============================================================================

function PreviewContent({
  data,
  onRegeneratePrompt,
  onEditMomentDetails,
}: {
  data: GenerationPreviewResponse;
  onRegeneratePrompt?: () => Promise<void>;
  onEditMomentDetails?: () => void;
}) {
  switch (data.useCase) {
    case 'character-generate':
      return (
        <GeneratePreview
          prompt={data.prompt}
          finalPrompt={data.finalPrompt}
          inputsBlock={<CharacterInputsBlock inputs={data.inputs} />}
          onRegeneratePrompt={onRegeneratePrompt}
        />
      );
    case 'moment-generate':
      return (
        <GeneratePreview
          prompt={data.prompt}
          finalPrompt={null}
          inputsBlock={<MomentInputsBlock inputs={data.inputs} />}
          onRegeneratePrompt={onRegeneratePrompt}
          onEditMomentDetails={onEditMomentDetails}
        />
      );
    case 'character-variant':
      return (
        <CharacterVariantPreview
          variationPrompt={data.variationPrompt}
          finalPrompt={data.finalPrompt}
          context={data.context}
        />
      );
    case 'moment-variant':
      return (
        <MomentVariantPreview
          variationPrompt={data.variationPrompt}
          finalPrompt={data.finalPrompt}
          context={data.context}
        />
      );
  }
}

const VARIANT_HINT_KEY = 'illustration.preview.variantSourceHint';
const VARIANT_HINT_FALLBACK =
  'The source image is the visual truth — structured details are not passed to the model.';

function CharacterVariantPreview({
  variationPrompt,
  finalPrompt,
  context,
}: {
  variationPrompt: string;
  finalPrompt: string;
  context: { characterName: string; variantName?: string };
}) {
  const { t } = useTranslation();
  const entries: KeyValueEntry[] = [
    { label: t('illustration.preview.character', 'Character'), value: context.characterName },
  ];
  if (context.variantName) {
    entries.push({
      label: t('illustration.preview.outfitLabel', 'Variant'),
      value: context.variantName,
    });
  }
  return (
    <VariantPreview
      variationPrompt={variationPrompt}
      finalPrompt={finalPrompt}
      contextBlock={<VariantContextBlock entries={entries} hint={t(VARIANT_HINT_KEY, VARIANT_HINT_FALLBACK)} />}
    />
  );
}

function MomentVariantPreview({
  variationPrompt,
  finalPrompt,
  context,
}: {
  variationPrompt: string;
  finalPrompt: string;
  context: { momentTitle: string };
}) {
  const { t } = useTranslation();
  return (
    <VariantPreview
      variationPrompt={variationPrompt}
      finalPrompt={finalPrompt}
      contextBlock={
        <VariantContextBlock
          entries={[
            { label: t('illustration.preview.momentTitle', 'Title'), value: context.momentTitle },
          ]}
          hint={t(VARIANT_HINT_KEY, VARIANT_HINT_FALLBACK)}
        />
      }
    />
  );
}

// =============================================================================
// Generate renderers
// =============================================================================

function GeneratePreview({
  prompt,
  finalPrompt,
  inputsBlock,
  onRegeneratePrompt,
  onEditMomentDetails,
}: {
  prompt: GenerationPreviewPromptStatus;
  /**
   * Only differs from the cached prompt when an identity-reference wrapper is
   * applied at generate time. Null = no wrapper or no cached base prompt yet.
   */
  finalPrompt: string | null;
  inputsBlock: React.ReactNode;
  onRegeneratePrompt?: () => Promise<void>;
  onEditMomentDetails?: () => void;
}) {
  const { t } = useTranslation();
  const [isRegenerating, setIsRegenerating] = useState(false);

  const handleRegenerate = async () => {
    if (!onRegeneratePrompt || isRegenerating) return;
    setIsRegenerating(true);
    try {
      await onRegeneratePrompt();
    } finally {
      setIsRegenerating(false);
    }
  };

  const cached = prompt.status === 'cached';
  // Only show the wrapped final prompt when it actually differs from the cached
  // base — avoids a redundant duplicate block when no identity ref is active.
  const showFinalPrompt = cached && !!finalPrompt && finalPrompt !== prompt.value;

  return (
    <div className="space-y-4">
      {/* Inputs: everything that feeds the prompt/generation */}
      {inputsBlock}

      {/* Prompt: cached value (shown if already generated) or pending notice */}
      <div>
        <h4 className="text-[11px] font-semibold text-text-secondary uppercase tracking-wide mb-1">
          {cached
            ? t('illustration.preview.promptCached', 'Cached Prompt')
            : t('illustration.preview.promptPendingLabel', 'Prompt (not yet generated)')}
        </h4>
        {cached ? (
          <pre className="text-xs whitespace-pre-wrap break-words bg-surface border border-border rounded-md p-2 text-text-primary max-h-48 overflow-y-auto">
            {prompt.value}
          </pre>
        ) : (
          <p className="text-xs text-text-muted italic">
            {t(
              'illustration.preview.promptPendingHint',
              'Will be generated from the inputs above on generation. Click "Preview Prompt" to generate it now.'
            )}
          </p>
        )}

        {showFinalPrompt && (
          <div className="mt-3">
            <h4 className="text-[11px] font-semibold text-text-secondary uppercase tracking-wide mb-1">
              {t('illustration.preview.finalPrompt', 'Final Prompt Sent to Model')}
            </h4>
            <pre className="text-xs whitespace-pre-wrap break-words bg-surface border border-border rounded-md p-2 text-text-primary max-h-48 overflow-y-auto">
              {finalPrompt}
            </pre>
          </div>
        )}

        <div className="mt-2 flex flex-wrap gap-2">
          {onRegeneratePrompt && (
            <button
              type="button"
              onClick={handleRegenerate}
              disabled={isRegenerating}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border border-violet-400/50 bg-violet-50/40 hover:bg-violet-100/60 dark:bg-violet-900/20 dark:hover:bg-violet-900/40 text-violet-700 dark:text-violet-300 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
            >
              {isRegenerating ? (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" />
                  {t('illustration.preview.regenerating', 'Regenerating...')}
                </>
              ) : cached ? (
                <>
                  <RefreshCw className="w-3 h-3" />
                  {t('illustration.preview.regeneratePrompt', 'Regenerate Prompt')}
                </>
              ) : (
                <>
                  <Eye className="w-3 h-3" />
                  {t('illustration.preview.previewPrompt', 'Preview Prompt')}
                </>
              )}
            </button>
          )}
          {onEditMomentDetails && (
            <button
              type="button"
              onClick={onEditMomentDetails}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border border-border bg-surface hover:bg-highlight-hover text-text-primary transition-colors"
              title={t('illustration.preview.editMomentDetailsTooltip', 'Open moment details to edit description, mood, visual elements or camera perspective — then regenerate the prompt')}
            >
              <Pencil className="w-3 h-3" />
              {t('illustration.preview.editMomentDetails', 'Edit Moment Details')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function CharacterInputsBlock({ inputs }: { inputs: CharacterGenerateInputs }) {
  const { t } = useTranslation();
  return (
    <SectionBlock label={t('illustration.preview.inputsLabel', 'Inputs')}>
      <KeyValue label={t('illustration.preview.character', 'Character')} value={inputs.characterName} />
      <KeyValue label={t('illustration.preview.outfitLabel', 'Variant')} value={inputs.variantName} />
      {!inputs.detailsReviewed && (
        <div className="text-[10px] text-amber-600 dark:text-amber-400 col-span-2">
          · {t('illustration.preview.detailsNotReviewed', 'Details not reviewed yet')}
        </div>
      )}
      <KeyValue
        label={t('illustration.preview.visualDescription', 'Visual Description')}
        value={inputs.visualDescription || '—'}
        multiline
      />
      {inputs.details && <DetailsRows details={inputs.details} />}
    </SectionBlock>
  );
}

function MomentInputsBlock({ inputs }: { inputs: MomentGenerateInputs }) {
  const { t } = useTranslation();
  return (
    <SectionBlock label={t('illustration.preview.inputsLabel', 'Inputs')}>
      <KeyValue label={t('illustration.preview.momentLabel', 'Moment')} value={inputs.momentTitle} />
      <KeyValue
        label={t('illustration.preview.visualDescription', 'Description')}
        value={inputs.momentDescription}
        multiline
      />
      {inputs.mood && <KeyValue label={t('illustration.preview.moodLabel', 'Mood')} value={inputs.mood} />}
      {inputs.cameraPerspective && (
        <KeyValue
          label={t('illustration.preview.cameraLabel', 'Camera')}
          value={inputs.cameraPerspective}
        />
      )}
      {inputs.characterNames.length > 0 && (
        <KeyValue
          label={t('illustration.preview.charactersInScene', 'Characters')}
          value={inputs.characterNames.join(', ')}
        />
      )}
      {inputs.visualElements && inputs.visualElements.length > 0 && (
        <KeyValue
          label={t('illustration.preview.visualElementsLabel', 'Visual Elements')}
          value={inputs.visualElements.join(', ')}
          multiline
        />
      )}
      {inputs.sceneLocation && <SceneLocationBlock location={inputs.sceneLocation} />}
      {inputs.sceneElements && inputs.sceneElements.length > 0 && (
        <SceneElementsBlock
          label={t('illustration.preview.sceneElementsLabel', 'Scene Elements')}
          elements={inputs.sceneElements}
        />
      )}
    </SectionBlock>
  );
}

// =============================================================================
// Variant renderers
// =============================================================================

function VariantPreview({
  variationPrompt,
  finalPrompt,
  contextBlock,
}: {
  variationPrompt: string;
  finalPrompt: string;
  contextBlock?: React.ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-3">
      {contextBlock}
      <div>
        <h4 className="text-[11px] font-semibold text-text-secondary uppercase tracking-wide mb-1">
          {t('illustration.preview.userPrompt', 'Your Instruction')}
        </h4>
        <blockquote className="text-xs italic text-text-primary border-l-2 border-border pl-2">
          {variationPrompt}
        </blockquote>
      </div>
      <div>
        <h4 className="text-[11px] font-semibold text-text-secondary uppercase tracking-wide mb-1">
          {t('illustration.preview.finalPrompt', 'Final Prompt Sent to Model')}
        </h4>
        <pre className="text-xs whitespace-pre-wrap break-words bg-surface border border-border rounded-md p-2 text-text-primary max-h-48 overflow-y-auto">
          {finalPrompt}
        </pre>
      </div>
    </div>
  );
}

// =============================================================================
// Reusable pieces
// =============================================================================

interface KeyValueEntry {
  label: string;
  value: string;
  multiline?: boolean;
}

/**
 * Minimal orientation block for variant use cases.
 * Renders a short key/value list + a hint explaining that the source image
 * (not the listed context) is what actually feeds the TTI.
 */
function VariantContextBlock({
  entries,
  hint,
}: {
  entries: KeyValueEntry[];
  hint: string;
}) {
  const { t } = useTranslation();
  return (
    <div>
      <h4 className="text-[11px] font-semibold text-text-secondary uppercase tracking-wide mb-1">
        {t('illustration.preview.contextLabel', 'Context')}
      </h4>
      <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-xs mb-2">
        {entries.map((entry) => (
          <KeyValue
            key={entry.label}
            label={entry.label}
            value={entry.value}
            multiline={entry.multiline}
          />
        ))}
      </dl>
      <p className="text-[10px] text-text-muted italic">{hint}</p>
    </div>
  );
}

function SectionBlock({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="text-[11px] font-semibold text-text-secondary uppercase tracking-wide mb-1">
        {label}
      </h4>
      <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-xs">{children}</dl>
    </div>
  );
}

function KeyValue({
  label,
  value,
  multiline,
}: {
  label: string;
  value: string;
  multiline?: boolean;
}) {
  return (
    <>
      <dt className="text-text-muted whitespace-nowrap">{label}</dt>
      <dd className={`text-text-primary ${multiline ? 'whitespace-pre-wrap' : ''}`}>{value}</dd>
    </>
  );
}

function DetailsRows({ details }: { details: GenerationPreviewCharacterDetails }) {
  const entries = Object.entries(details).filter(([, v]) => v && String(v).trim());
  if (entries.length === 0) return null;
  return (
    <>
      {entries.map(([key, value]) => (
        <React.Fragment key={key}>
          <dt className="text-text-muted capitalize">{key}</dt>
          <dd className="text-text-primary">{String(value)}</dd>
        </React.Fragment>
      ))}
    </>
  );
}

function SceneLocationBlock({ location }: { location: GenerationPreviewSceneLocation }) {
  const { t } = useTranslation();
  return (
    <>
      <dt className="text-text-muted whitespace-nowrap">
        {t('illustration.preview.sceneLocationLabel', 'Location')}
      </dt>
      <dd className="text-text-primary">
        <div className="font-medium">{location.name}</div>
        {location.description && (
          <div className="text-text-secondary whitespace-pre-wrap text-[11px]">
            {location.description}
          </div>
        )}
        {location.persistentElements && location.persistentElements.length > 0 && (
          <ul className="mt-1 list-disc list-inside text-[11px] text-text-secondary">
            {location.persistentElements.map((el, i) => (
              <li key={`${el.name}-${i}`}>
                <span className="font-medium text-text-primary">{el.name}</span>
                {el.visualDescription ? ` — ${el.visualDescription}` : ''}
              </li>
            ))}
          </ul>
        )}
      </dd>
    </>
  );
}

function SceneElementsBlock({
  label,
  elements,
}: {
  label: string;
  elements: GenerationPreviewSceneElement[];
}) {
  return (
    <>
      <dt className="text-text-muted whitespace-nowrap">{label}</dt>
      <dd className="text-text-primary">
        <ul className="list-disc list-inside text-[11px]">
          {elements.map((el, i) => (
            <li key={`${el.name}-${i}`}>
              <span className="font-medium">{el.name}</span>
              {el.category ? ` (${el.category})` : ''}
              {el.visualDescription ? ` — ${el.visualDescription}` : ''}
            </li>
          ))}
        </ul>
      </dd>
    </>
  );
}
