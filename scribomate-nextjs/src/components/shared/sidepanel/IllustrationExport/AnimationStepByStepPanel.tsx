/**
 * AnimationStepByStepPanel - Step-by-step animation variant generation
 *
 * Displays interpolated prompts as horizontal cards (prompt left, image right).
 * User generates images one at a time, can review quality, and regenerate
 * before proceeding — critical because each image serves as reference for the next.
 *
 * @since Animation Variant Step Mode
 */

'use client';

import React, { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Loader2,
  AlertCircle,
  Check,
  RefreshCw,
  Play,
  ImageIcon,
  ChevronRight,
} from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import { cn } from '@/lib/utils';
import { GDriveImage } from '@/components/shared/GDriveImage';

// =============================================================================
// Types
// =============================================================================

export interface StepResult {
  storagePath: string;
  signedUrl: string;
  jobId: string;
}

export interface AnimationStepByStepPanelProps {
  /** All interpolated prompts (in order) */
  prompts: string[];
  /** Callback to update a prompt before generation */
  onUpdatePrompt: (index: number, value: string) => void;
  /** Callback to generate a single step — returns the result */
  onGenerateStep: (prompt: string, sourceStoragePath: string) => Promise<StepResult>;
  /** Storage path of the original source image (step 0 reference) */
  sourceImageStoragePath: string;
  /** URL of the original source image for display */
  sourceImageUrl: string;
  /** Called when all steps are done */
  onComplete: () => void;
  /** Aspect ratio for image display */
  aspectRatio?: string;
}

type StepStatus = 'pending' | 'generating' | 'done' | 'error';

interface StepState {
  status: StepStatus;
  result: StepResult | null;
  error: string | null;
}

// =============================================================================
// Component
// =============================================================================

export function AnimationStepByStepPanel({
  prompts,
  onUpdatePrompt,
  onGenerateStep,
  sourceImageStoragePath,
  sourceImageUrl,
  onComplete,
  aspectRatio = '16:9',
}: AnimationStepByStepPanelProps) {
  const { t } = useTranslation();

  // Step states: one per prompt
  const [steps, setSteps] = useState<StepState[]>(
    () => prompts.map(() => ({ status: 'pending', result: null, error: null }))
  );

  // Which step is currently active (next to generate)
  const activeStep = steps.findIndex((s) => s.status !== 'done');
  const allDone = steps.every((s) => s.status === 'done');
  const isAnyGenerating = steps.some((s) => s.status === 'generating');

  const getAspectRatioClass = (ratio: string) => {
    switch (ratio) {
      case '16:9': return 'aspect-video';
      case '9:16': return 'aspect-[9/16]';
      case '4:3': return 'aspect-[4/3]';
      case '3:4': return 'aspect-[3/4]';
      case '1:1':
      default: return 'aspect-square';
    }
  };

  const ratioClass = getAspectRatioClass(aspectRatio);

  // Get the source image for a given step (previous step's result or original)
  const getSourceForStep = useCallback((stepIndex: number): string => {
    if (stepIndex === 0) return sourceImageStoragePath;
    const prevStep = steps[stepIndex - 1];
    return prevStep?.result?.storagePath || sourceImageStoragePath;
  }, [steps, sourceImageStoragePath]);

  // Generate a single step
  const handleGenerate = useCallback(async (stepIndex: number) => {
    const prompt = prompts[stepIndex];
    const sourcePath = getSourceForStep(stepIndex);

    // Mark as generating
    setSteps((prev) => {
      const next = [...prev];
      next[stepIndex] = { status: 'generating', result: null, error: null };
      return next;
    });

    try {
      const result = await onGenerateStep(prompt, sourcePath);

      setSteps((prev) => {
        const next = [...prev];
        next[stepIndex] = { status: 'done', result, error: null };
        return next;
      });
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Generation failed';
      setSteps((prev) => {
        const next = [...prev];
        next[stepIndex] = { status: 'error', result: null, error: errorMessage };
        return next;
      });
    }
  }, [prompts, getSourceForStep, onGenerateStep]);

  // Regenerate a completed step (resets all subsequent steps since the chain changed)
  const handleRegenerate = useCallback(async (stepIndex: number) => {
    // Reset this step and all subsequent steps (chain dependency)
    setSteps((prev) => {
      const next = [...prev];
      for (let i = stepIndex; i < next.length; i++) {
        next[i] = { status: 'pending', result: null, error: null };
      }
      next[stepIndex] = { status: 'generating', result: null, error: null };
      return next;
    });

    const prompt = prompts[stepIndex];
    const sourcePath = getSourceForStep(stepIndex);

    try {
      const result = await onGenerateStep(prompt, sourcePath);

      setSteps((prev) => {
        const next = [...prev];
        next[stepIndex] = { status: 'done', result, error: null };
        return next;
      });
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Regeneration failed';
      setSteps((prev) => {
        const next = [...prev];
        next[stepIndex] = { status: 'error', result: null, error: errorMessage };
        return next;
      });
    }
  }, [prompts, getSourceForStep, onGenerateStep]);

  return (
    <div className="space-y-3">
      {/* Source image reference (step 0) */}
      <div className="flex items-center gap-3 rounded-lg border border-border bg-surface/30 p-3">
        <div className={cn('w-28 flex-shrink-0 rounded-lg overflow-hidden border border-primary/30', ratioClass)}>
          <GDriveImage src={sourceImageUrl} alt="Source" className="w-full h-full object-cover" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <div className="w-5 h-5 bg-primary rounded-full flex items-center justify-center flex-shrink-0">
              <Check className="w-3 h-3 text-white" />
            </div>
            <span className="text-sm font-medium text-text-primary">
              {t('illustration.sourceImage', 'Source Image')}
            </span>
          </div>
          <p className="text-xs text-text-muted">
            {t('illustration.sourceImageHint', 'Reference starting point for the animation chain')}
          </p>
        </div>
      </div>

      {/* Step cards */}
      {prompts.map((prompt, index) => {
        const step = steps[index];
        const isActive = index === activeStep;
        const canGenerate = isActive && step.status !== 'generating';
        const canRegenerate = step.status === 'done' && !isAnyGenerating;
        const isLast = index === prompts.length - 1;
        const isPending = step.status === 'pending' && !isActive;

        return (
          <div
            key={index}
            className={cn(
              'rounded-lg border p-3 transition-all',
              isActive && step.status !== 'generating'
                ? 'border-primary/50 bg-primary/5'
                : step.status === 'done'
                  ? 'border-mint-500/30 bg-mint-500/5'
                  : step.status === 'error'
                    ? 'border-red-500/30 bg-red-500/5'
                    : step.status === 'generating'
                      ? 'border-primary/30 bg-primary/5'
                      : 'border-border bg-surface/20 opacity-60',
            )}
          >
            {/* Step header */}
            <div className="flex items-center gap-2 mb-2">
              <StepBadge index={index} status={step.status} isActive={isActive} />
              <span className="text-xs font-medium text-text-secondary">
                {t('illustration.imageN', 'Image {{n}}', { n: index + 1 })}
                {isLast && (
                  <span className="ml-1 text-primary">
                    ({t('illustration.endImage', 'end')})
                  </span>
                )}
              </span>
              {step.status === 'generating' && (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-primary ml-auto" />
              )}
            </div>

            {/* Card content: prompt left, image right */}
            <div className="flex gap-3">
              {/* Prompt (left) */}
              <div className="flex-1 min-w-0">
                <textarea
                  value={prompt}
                  onChange={(e) => onUpdatePrompt(index, e.target.value)}
                  className={cn(
                    'w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary',
                    'placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/30',
                    'focus:border-primary resize-none',
                  )}
                  rows={3}
                  maxLength={2000}
                  disabled={step.status === 'generating' || isPending}
                />
                <div className="flex items-center justify-between mt-1.5">
                  <p className="text-[10px] text-text-muted">{prompt.length}/2000</p>

                  {/* Action buttons */}
                  <div className="flex gap-1.5">
                    {(canGenerate || step.status === 'error') && (
                      <Button
                        variant="cta"
                        size="sm"
                        onClick={() => handleGenerate(index)}
                        disabled={!prompt.trim()}
                      >
                        <Play className="w-3.5 h-3.5 mr-1" />
                        {t('illustration.generate', 'Generate')}
                      </Button>
                    )}
                    {canRegenerate && (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => handleRegenerate(index)}
                        title={t('illustration.regenerateWarning', 'Regenerating resets all subsequent steps')}
                      >
                        <RefreshCw className="w-3.5 h-3.5 mr-1" />
                        {t('illustration.regenerate', 'Regenerate')}
                      </Button>
                    )}
                  </div>
                </div>
              </div>

              {/* Image preview (right) */}
              <div className={cn('w-44 flex-shrink-0 rounded-lg overflow-hidden border', ratioClass,
                step.status === 'done' ? 'border-mint-500/30' : 'border-border',
              )}>
                {step.status === 'done' && step.result?.signedUrl ? (
                  <GDriveImage
                    src={step.result.signedUrl}
                    alt={`Step ${index + 1}`}
                    className="w-full h-full object-cover"
                  />
                ) : step.status === 'generating' ? (
                  <div className="w-full h-full flex flex-col items-center justify-center bg-surface/50 gap-2">
                    <Loader2 className="w-6 h-6 animate-spin text-primary" />
                    <span className="text-[10px] text-text-muted">
                      {t('illustration.generating', 'Generating...')}
                    </span>
                  </div>
                ) : step.status === 'error' ? (
                  <div className="w-full h-full flex flex-col items-center justify-center bg-red-500/5 gap-1 p-2">
                    <AlertCircle className="w-5 h-5 text-red-500" />
                    <span className="text-[10px] text-red-500 text-center">{step.error}</span>
                  </div>
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center bg-surface/30 gap-1">
                    <ImageIcon className="w-5 h-5 text-text-muted" />
                    <span className="text-[10px] text-text-muted">
                      {t('illustration.awaitingGeneration', 'Awaiting')}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Error message below card */}
            {step.status === 'error' && step.error && (
              <div className="flex items-start gap-2 text-xs text-red-500 mt-2">
                <AlertCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
                <span>{step.error}</span>
              </div>
            )}
          </div>
        );
      })}

      {/* Chain flow indicator */}
      {!allDone && !isAnyGenerating && activeStep > 0 && (
        <div className="flex items-center gap-2 text-xs text-text-muted px-1">
          <ChevronRight className="w-3.5 h-3.5" />
          <span>
            {t(
              'illustration.stepByStepChainHint',
              'Image {{n}} will use the result of Image {{prev}} as reference',
              { n: activeStep + 1, prev: activeStep }
            )}
          </span>
        </div>
      )}

      {/* Done button */}
      {allDone && (
        <div className="pt-2">
          <Button variant="cta" className="w-full" onClick={onComplete}>
            <Check className="w-4 h-4 mr-2" />
            {t('illustration.animationStepsDone', 'All Steps Complete — Done')}
          </Button>
        </div>
      )}
    </div>
  );
}

// =============================================================================
// Step Badge
// =============================================================================

function StepBadge({ index, status, isActive }: { index: number; status: StepStatus; isActive: boolean }) {
  if (status === 'done') {
    return (
      <div className="w-5 h-5 bg-mint-500 rounded-full flex items-center justify-center flex-shrink-0">
        <Check className="w-3 h-3 text-white" />
      </div>
    );
  }

  if (status === 'generating') {
    return (
      <div className="w-5 h-5 bg-primary rounded-full flex items-center justify-center flex-shrink-0">
        <Loader2 className="w-3 h-3 text-white animate-spin" />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="w-5 h-5 bg-red-500 rounded-full flex items-center justify-center flex-shrink-0">
        <AlertCircle className="w-3 h-3 text-white" />
      </div>
    );
  }

  return (
    <div className={cn(
      'w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 text-[10px] font-bold',
      isActive
        ? 'bg-primary/20 text-primary border border-primary/40'
        : 'bg-surface border border-border text-text-muted',
    )}>
      {index + 1}
    </div>
  );
}

export default AnimationStepByStepPanel;
