/**
 * TTVConfirmModal Component
 *
 * Confirmation modal before generating a TTV video from a moment image.
 * Shows: moment thumbnail, duration selector, model selector, cost estimate.
 * Acts as a cost guard since TTV is expensive (~$0.60-$1.20 per video).
 */

'use client';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Clock, Cpu, Coins, Sparkles } from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import type { VeoModel, VideoDuration } from '@/lib/ttv/types';
import { TTV_DEFAULT_MODEL, TTV_DEFAULT_DURATION } from '@/lib/ttv/types';
import { formatTTVCostEstimate } from '@/lib/ttv/ttvQuota';
import { GDriveImage } from '@/components/shared/GDriveImage';

const MODEL_OPTIONS: { value: VeoModel; label: string; description: string }[] = [
  {
    value: 'veo-3.0-fast-generate-001',
    label: 'Veo 3 Fast',
    description: 'Recommended',
  },
  {
    value: 'veo-2.0-generate-001',
    label: 'Veo 2',
    description: 'Stable',
  },
  {
    value: 'veo-3.0-generate-001',
    label: 'Veo 3',
    description: 'Audio support',
  },
  {
    value: 'veo-3.1-generate-001',
    label: 'Veo 3.1',
    description: '4K',
  },
];

const DURATION_OPTIONS: VideoDuration[] = [4, 5, 6, 7, 8];

interface TTVConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (settings: { model: VeoModel; duration: VideoDuration }) => void;
  momentTitle: string;
  momentImageUrl?: string;
  aspectRatio: string;
  isGenerating?: boolean;
}

export function TTVConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  momentTitle,
  momentImageUrl,
  aspectRatio,
  isGenerating = false,
}: TTVConfirmModalProps) {
  const { t } = useTranslation();
  const [model, setModel] = useState<VeoModel>(TTV_DEFAULT_MODEL);
  const [duration, setDuration] = useState<VideoDuration>(TTV_DEFAULT_DURATION);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative bg-panel border border-border rounded-xl shadow-xl w-full max-w-md mx-4 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-violet-500" />
            <h3 className="font-semibold text-text-primary">
              {t('export.generateVideo', 'Generate Video')}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-highlight-hover transition-colors"
          >
            <X className="h-4 w-4 text-text-muted" />
          </button>
        </div>

        {/* Content */}
        <div className="px-5 py-4 space-y-4">
          {/* Moment preview */}
          <div className="flex items-start gap-3">
            {momentImageUrl ? (
              <GDriveImage
                src={momentImageUrl}
                alt={momentTitle}
                className="w-20 h-14 object-cover rounded-lg border border-border flex-shrink-0"
              />
            ) : (
              <div className="w-20 h-14 rounded-lg border border-dashed border-border bg-surface/50 flex items-center justify-center flex-shrink-0">
                <Sparkles className="h-5 w-5 text-text-muted" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-sm font-medium text-text-primary truncate">
                {momentTitle}
              </p>
              <p className="text-xs text-text-muted mt-0.5">
                {t('export.aspectRatio', 'Aspect ratio')}: {aspectRatio}
              </p>
            </div>
          </div>

          {/* Duration */}
          <div>
            <label className="flex items-center gap-1.5 text-sm text-text-secondary mb-2">
              <Clock className="h-3.5 w-3.5" />
              {t('export.videoDuration', 'Duration')}
            </label>
            <div className="flex gap-1">
              {DURATION_OPTIONS.map((d) => (
                <button
                  key={d}
                  onClick={() => setDuration(d)}
                  disabled={isGenerating}
                  className={`flex-1 px-2 py-1.5 text-sm rounded transition-colors ${
                    duration === d
                      ? 'bg-violet-500 text-white'
                      : 'bg-panel border border-border text-text-secondary hover:bg-highlight-hover'
                  } ${isGenerating ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  {d}s
                </button>
              ))}
            </div>
          </div>

          {/* Model */}
          <div>
            <label className="flex items-center gap-1.5 text-sm text-text-secondary mb-2">
              <Cpu className="h-3.5 w-3.5" />
              {t('export.videoModel', 'Model')}
            </label>
            <select
              value={model}
              onChange={(e) => setModel(e.target.value as VeoModel)}
              disabled={isGenerating}
              className={`w-full px-3 py-2 rounded-lg border border-border bg-panel text-text-primary text-sm ${
                isGenerating ? 'opacity-50 cursor-not-allowed' : ''
              }`}
            >
              {MODEL_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label} — {opt.description}
                </option>
              ))}
            </select>
          </div>

          {/* Cost estimate */}
          <div className="flex items-center gap-1.5 px-3 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20">
            <Coins className="h-4 w-4 text-amber-600 dark:text-amber-400 flex-shrink-0" />
            <span className="text-sm font-medium text-amber-700 dark:text-amber-300">
              {t('export.estimatedCost', 'Est. cost per video')}: {formatTTVCostEstimate(duration)}
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-5 py-4 border-t border-border">
          <Button
            variant="secondary"
            size="sm"
            onClick={onClose}
            disabled={isGenerating}
          >
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button
            variant="cta"
            size="sm"
            onClick={() => onConfirm({ model, duration })}
            disabled={isGenerating}
          >
            {isGenerating ? (
              <>
                <Sparkles className="h-4 w-4 mr-1.5 animate-pulse" />
                {t('export.generating', 'Generating...')}
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4 mr-1.5" />
                {t('export.generateVideo', 'Generate Video')}
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
