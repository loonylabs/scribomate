/**
 * AIVideoSettings Component
 *
 * Settings panel for AI video generation including model and duration selection.
 *
 * @since TTV Integration v1.0
 */

'use client';

import { useTranslation } from 'react-i18next';
import { Clock, Cpu, Coins } from 'lucide-react';
import type { VeoModel, VideoDuration } from '@/lib/ttv/types';
import { formatTTVCostEstimate } from '@/lib/ttv/ttvQuota';

interface AIVideoSettingsProps {
  model: VeoModel;
  onModelChange: (model: VeoModel) => void;
  duration: VideoDuration;
  onDurationChange: (duration: VideoDuration) => void;
  disabled?: boolean;
}

const MODEL_OPTIONS: { value: VeoModel; label: string; description: string }[] = [
  {
    value: 'veo-3.0-fast-generate-001',
    label: 'Veo 3 Fast',
    description: 'Recommended - fast + affordable',
  },
  {
    value: 'veo-2.0-generate-001',
    label: 'Veo 2',
    description: 'Stable, reliable',
  },
  {
    value: 'veo-3.0-generate-001',
    label: 'Veo 3',
    description: 'Native audio support',
  },
  {
    value: 'veo-3.1-generate-001',
    label: 'Veo 3.1',
    description: '4K support',
  },
];

const DURATION_OPTIONS: VideoDuration[] = [4, 5, 6, 7, 8];

export function AIVideoSettings({
  model,
  onModelChange,
  duration,
  onDurationChange,
  disabled = false,
}: AIVideoSettingsProps) {
  const { t } = useTranslation();

  return (
    <div className="space-y-4">
      {/* Model Selection */}
      <div>
        <label className="flex items-center gap-1.5 text-sm text-text-secondary mb-2">
          <Cpu className="h-3.5 w-3.5" />
          {t('export.videoModel', 'Model')}
        </label>
        <select
          value={model}
          onChange={(e) => onModelChange(e.target.value as VeoModel)}
          disabled={disabled}
          className={`w-full px-3 py-2 rounded-lg border border-border bg-panel text-text-primary text-sm ${
            disabled ? 'opacity-50 cursor-not-allowed' : ''
          }`}
        >
          {MODEL_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label} - {opt.description}
            </option>
          ))}
        </select>
      </div>

      {/* Duration Selection */}
      <div>
        <label className="flex items-center gap-1.5 text-sm text-text-secondary mb-2">
          <Clock className="h-3.5 w-3.5" />
          {t('export.videoDuration', 'Duration')}
        </label>
        <div className="flex gap-1">
          {DURATION_OPTIONS.map((d) => (
            <button
              key={d}
              onClick={() => onDurationChange(d)}
              disabled={disabled}
              className={`flex-1 px-2 py-1.5 text-sm rounded transition-colors ${
                duration === d
                  ? 'bg-violet-500 text-white'
                  : 'bg-panel border border-border text-text-secondary hover:bg-highlight-hover'
              } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              {d}s
            </button>
          ))}
        </div>
      </div>

      {/* Cost Estimate */}
      <div className="flex items-center gap-1.5 text-sm text-text-muted">
        <Coins className="h-3.5 w-3.5" />
        <span>
          {t('export.estimatedCost', 'Est. cost per video')}: {formatTTVCostEstimate(duration)}
        </span>
      </div>
    </div>
  );
}
