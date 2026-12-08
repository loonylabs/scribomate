'use client';

/**
 * Multi-Voice — Single speaker row for voice assignment lists (ElevenLabs v3).
 *
 * Displays a speaker name + currently assigned ElevenLabs voice + an inline
 * voice picker (`<select>` over the ElevenLabs catalog) + a preview play button
 * for the assigned voice (sample in the `tts-voice-previews` bucket, keyed by
 * `elevenLabsPreviewKey`).
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Trash2, Sparkles, User, BookOpen, Globe, Library, Wand2 } from 'lucide-react';
import {
  ELEVENLABS_VOICES,
  ELEVENLABS_VOICE_BY_ID,
  resolveVoiceDisplayName,
  elevenLabsPreviewKey,
} from '@/lib/voice/adminProviderVoices';
import { VoicePreviewButton } from '@/components/shared/VoicePreview/VoicePreviewButton';
import type { Locale } from '@/lib/ai/schemas/types';
import type { VoiceId, VoiceResolutionSource } from '@/lib/voice/types';

interface Props {
  speakerName: string;
  voice: VoiceId | null;
  /** Retained for API compatibility; ElevenLabs voices are multilingual. */
  locale: Locale;
  /** Called when the user picks a different voice. */
  onChange: (voice: VoiceId) => void;
  /** Optional delete handler (used in ad-hoc registry). */
  onDelete?: () => void;
  /** If true, hides the change/delete controls. */
  readOnly?: boolean;
  /** Aliases / alternative names detected by the casting UseCase. */
  aliases?: string[];
  /** LLM's rationale for the voice choice — shown as a tooltip. */
  reasoning?: string;
  /** 'cast' = LLM-generated, 'manual' = user-edited. Drives the origin badge. */
  source?: 'cast' | 'manual';
  /** Where the cascade resolver found this voice. Drives the provenance badge. */
  resolverSource?: VoiceResolutionSource;
}

const RESOLVER_SOURCE_VISUAL: Record<
  VoiceResolutionSource,
  { icon: React.ComponentType<{ className?: string }>; className: string }
> = {
  entity:   { icon: User,     className: 'bg-accent-violet/10 text-accent-violet border-accent-violet/20' },
  adhoc:    { icon: BookOpen, className: 'bg-accent-mint/10 text-accent-mint border-accent-mint/20' },
  world:    { icon: Globe,    className: 'bg-accent-amber/10 text-accent-amber border-accent-amber/20' },
  series:   { icon: Library,  className: 'bg-accent-amber/10 text-accent-amber border-accent-amber/20' },
  narrator: { icon: Sparkles, className: 'bg-highlight-hover text-text-secondary border-border' },
  fallback: { icon: Wand2,    className: 'bg-highlight-hover text-text-muted border-border' },
};

export const SpeakerVoiceRow: React.FC<Props> = ({
  speakerName,
  voice,
  onChange,
  onDelete,
  readOnly = false,
  aliases,
  reasoning,
  source,
  resolverSource,
}) => {
  const { t } = useTranslation();
  const description = voice ? ELEVENLABS_VOICE_BY_ID[voice]?.description ?? '' : '';

  return (
    <div
      className="flex items-center gap-3 p-3 bg-surface border border-border rounded-lg"
      title={reasoning}
    >
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-text-primary font-medium truncate">{speakerName}</span>
          {resolverSource && <ResolverSourceBadge source={resolverSource} t={t} />}
          {source === 'cast' && (
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-accent-violet/10 text-accent-violet border border-accent-violet/20"
              title={t('voice.speakerRow.castBadgeTooltip')}
            >
              <Sparkles className="h-3 w-3" /> {t('voice.speakerRow.castBadge')}
            </span>
          )}
          {source === 'manual' && (
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-highlight-hover text-text-secondary border border-border"
              title={t('voice.speakerRow.manualBadgeTooltip')}
            >
              <User className="h-3 w-3" /> {t('voice.speakerRow.manualBadge')}
            </span>
          )}
        </div>
        {voice ? (
          <div className="text-text-secondary text-sm">
            {resolveVoiceDisplayName(voice)}
            {description && <span className="text-text-muted"> · {description}</span>}
          </div>
        ) : (
          <div className="text-red-500 text-sm">{t('voice.speakerRow.notAssigned')}</div>
        )}
        {aliases && aliases.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            {aliases.map((a) => (
              <span
                key={a}
                className="inline-block px-1.5 py-0.5 rounded text-[10px] bg-highlight-hover text-text-muted border border-border"
              >
                {a}
              </span>
            ))}
          </div>
        )}
      </div>
      {voice && (
        <VoicePreviewButton
          previewKey={elevenLabsPreviewKey(voice)}
          size="sm"
          aria-label={t('voice.picker.playPreview')}
        />
      )}
      {!readOnly && (
        <select
          value={voice ?? ''}
          onChange={(e) => { if (e.target.value) onChange(e.target.value); }}
          aria-label={voice ? t('voice.speakerRow.change') : t('voice.speakerRow.assign')}
          className="px-2 py-1.5 rounded-md border border-border bg-surface text-text-primary text-sm max-w-[10rem] focus:outline-none focus:ring-2 focus:ring-primary/50"
        >
          {!voice && <option value="">{t('voice.speakerRow.assign')}</option>}
          {ELEVENLABS_VOICES.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}{v.description ? ` — ${v.description}` : ''} ({v.gender})
            </option>
          ))}
        </select>
      )}
      {onDelete && !readOnly && (
        <button
          type="button"
          onClick={onDelete}
          aria-label={t('voice.speakerRow.deleteTooltip')}
          className="p-1.5 rounded-md hover:bg-highlight-hover text-text-muted hover:text-red-500"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      )}
    </div>
  );
};

const ResolverSourceBadge: React.FC<{
  source: VoiceResolutionSource;
  t: ReturnType<typeof useTranslation>['t'];
}> = ({ source, t }) => {
  const visual = RESOLVER_SOURCE_VISUAL[source];
  const Icon = visual.icon;
  return (
    <span
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] border ${visual.className}`}
      title={t(`voice.resolverSource.${source}.tooltip`)}
    >
      <Icon className="h-3 w-3" /> {t(`voice.resolverSource.${source}.label`)}
    </span>
  );
};
