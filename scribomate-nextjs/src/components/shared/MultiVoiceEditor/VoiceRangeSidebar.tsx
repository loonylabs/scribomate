'use client';

/**
 * Multi-Voice — Context-sensitive sidebar for the range-based editor.
 *
 * Three states rendered in priority order:
 *   1. Pending text selection → Quick-Assign speaker buttons
 *   2. A range selected → Range detail panel (speaker, audio tags, delete)
 *   3. Default → Speakers list, coverage, generate
 *
 * No style-prompt controls — expressiveness for ElevenLabs v3 comes from the
 * per-turn inline audio tags emitted by the parser; the only per-range tweak
 * the editor exposes is the audio-tag set + speaker re-assignment.
 */

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { GDriveAudio } from '@/components/shared/GDriveAudio';
import type { MediaRef } from '@/lib/storage/mediaRef.types';
import { Plus, Loader2, Trash2, AlertTriangle, Play, RefreshCw } from 'lucide-react';
import { Button } from '@/components/design-system';
import { SpeakerVoiceRow } from '@/components/shared/VoicePicker';
import { cn } from '@/lib/utils/cn';
import { INLINE_AUDIO_TAGS, type InlineAudioTag } from '@/lib/voice/constants';
import { getSpeakerColor, type CoverageInfo } from '@/lib/voice/ranges';
import type { VoiceRange, VoiceAssignmentSpeaker, VoiceId } from '@/lib/voice/types';
import type { Locale } from '@/lib/ai/schemas/types';
import type { PendingSelection } from './VoiceRangeTextPanel';
import { useConfirmDialog } from '@/lib/contexts/ConfirmDialogContext';

interface Props {
  text: string;
  locale: Locale;
  speakers: VoiceAssignmentSpeaker[];
  ranges: VoiceRange[];
  selectedRangeId: string | null;
  pendingSelection: PendingSelection | null;
  coverage: CoverageInfo;
  isGenerating: boolean;
  genError: string | null;
  audioMediaRef: MediaRef | null;
  saveState: 'idle' | 'saving' | 'saved' | 'error';
  canGenerate: boolean;
  /** Estimated credits for the next generate run. `null` when unavailable. */
  estimatedCredits: number | null;
  // Handlers
  onSpeakerVoiceChange: (speakerName: string, voice: VoiceId) => void;
  onAddSpeaker: (name: string) => void;
  onRemoveSpeaker: (name: string) => void;
  onAssignPending: (speakerName: string) => void;
  onClearPending: () => void;
  onUpdateRange: (id: string, patch: Partial<Omit<VoiceRange, 'id' | 'startOffset' | 'endOffset'>>) => void;
  onDeleteRange: (id: string) => void;
  onSelectRange: (id: string | null) => void;
  onGenerate: () => void;
  onReparse: () => void;
  isReparsing: boolean;
}

export const VoiceRangeSidebar: React.FC<Props> = ({
  text, locale, speakers, ranges, selectedRangeId, pendingSelection,
  coverage, isGenerating, genError, audioMediaRef,
  saveState, canGenerate, estimatedCredits,
  onSpeakerVoiceChange,
  onAddSpeaker, onRemoveSpeaker, onAssignPending, onClearPending,
  onUpdateRange, onDeleteRange, onSelectRange, onGenerate,
  onReparse, isReparsing,
}) => {
  let content: React.ReactNode;
  if (pendingSelection) {
    content = (
      <PendingSelectionPanel
        selection={pendingSelection}
        speakers={speakers}
        onAssign={onAssignPending}
        onClear={onClearPending}
        onAddSpeaker={onAddSpeaker}
      />
    );
  } else {
    const selectedRange = selectedRangeId
      ? ranges.find((r) => r.id === selectedRangeId) ?? null
      : null;
    if (selectedRange) {
      content = (
        <RangeDetailPanel
          range={selectedRange}
          speakers={speakers}
          onUpdate={(patch) => onUpdateRange(selectedRange.id, patch)}
          onDelete={() => { onDeleteRange(selectedRange.id); onSelectRange(null); }}
          onClose={() => onSelectRange(null)}
        />
      );
    } else {
      content = (
        <DefaultSidebar
          text={text}
          locale={locale}
          speakers={speakers}
          coverage={coverage}
          onSpeakerVoiceChange={onSpeakerVoiceChange}
          onAddSpeaker={onAddSpeaker}
          onRemoveSpeaker={onRemoveSpeaker}
          onReparse={onReparse}
          isReparsing={isReparsing}
        />
      );
    }
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex-1 min-h-0 overflow-auto">
        {content}
      </div>
      {/* Persistent generate bar — stays mounted across panel switches so audio keeps playing */}
      <div className="border-t border-border p-4 space-y-2 bg-panel shrink-0">
        <div className="flex items-center justify-between text-xs">
          <SaveIndicator state={saveState} />
        </div>
        {genError && (
          <div className="flex items-start gap-2 p-2 rounded-md bg-red-500/10 text-red-500 text-xs">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{genError}</span>
          </div>
        )}
        {audioMediaRef && (
          <GDriveAudio mediaRef={audioMediaRef} controls className="w-full" />
        )}
        <GenerateButton
          isGenerating={isGenerating}
          canGenerate={canGenerate}
          hasExistingAudio={audioMediaRef != null}
          estimatedCredits={estimatedCredits}
          onGenerate={onGenerate}
        />
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Pending Selection Panel — quick speaker assignment
// ---------------------------------------------------------------------------

const PendingSelectionPanel: React.FC<{
  selection: PendingSelection;
  speakers: VoiceAssignmentSpeaker[];
  onAssign: (speakerName: string) => void;
  onClear: () => void;
  onAddSpeaker: (name: string) => void;
}> = ({ selection, speakers, onAssign, onClear, onAddSpeaker }) => {
  const { t } = useTranslation();
  const [addingNew, setAddingNew] = useState(false);
  const [newName, setNewName] = useState('');
  const charCount = selection.endOffset - selection.startOffset;

  return (
    <div className="p-4 space-y-4 h-full overflow-auto">
      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-text-muted mb-2">
          {t('voice.sidebar.selectedText')}
        </h3>
        <div className="p-3 rounded-lg border border-border bg-surface text-text-primary text-sm italic max-h-32 overflow-auto">
          &ldquo;{selection.text.length > 200 ? selection.text.slice(0, 200) + '…' : selection.text}&rdquo;
        </div>
        <div className="text-xs text-text-muted mt-1">
          {t('voice.sidebar.characters', { count: charCount })}
        </div>
      </div>

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-text-muted mb-2">
          {t('voice.sidebar.whoOwns')}
        </h3>
        <div className="space-y-1.5">
          {speakers.map((s) => (
            <button
              key={s.speaker}
              type="button"
              onClick={() => onAssign(s.speaker)}
              className={cn(
                'w-full text-left p-3 rounded-lg border border-border bg-surface',
                'hover:bg-highlight-hover hover:border-accent-violet transition-colors',
                'flex items-center gap-2',
              )}
            >
              <SpeakerDot name={s.speaker} allNames={speakers.map((x) => x.speaker)} />
              <span className="text-text-primary font-medium flex-1">{s.speaker}</span>
            </button>
          ))}
        </div>

        {addingNew ? (
          <div className="flex items-center gap-2 mt-2">
            <input
              type="text"
              value={newName}
              autoFocus
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const trimmed = newName.trim();
                  if (trimmed.length > 0) {
                    onAddSpeaker(trimmed);
                    onAssign(trimmed);
                    setAddingNew(false);
                    setNewName('');
                  }
                }
                if (e.key === 'Escape') { setAddingNew(false); setNewName(''); }
              }}
              placeholder={t('voice.sidebar.speakerNamePlaceholderShort')}
              className="flex-1 px-3 py-2 rounded-md border border-border bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
            />
            <Button variant="secondary" size="sm" onClick={() => { setAddingNew(false); setNewName(''); }}>
              {t('voice.sidebar.cancel')}
            </Button>
          </div>
        ) : (
          <Button variant="secondary" size="sm" onClick={() => setAddingNew(true)} className="mt-2 w-full">
            <Plus className="h-4 w-4 mr-1" /> {t('voice.sidebar.newSpeaker')}
          </Button>
        )}
      </div>

      <Button variant="ghost" size="sm" onClick={onClear} className="w-full">
        {t('voice.sidebar.discardSelection')}
      </Button>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Range Detail Panel — edit speaker + audio tags
// ---------------------------------------------------------------------------

const RangeDetailPanel: React.FC<{
  range: VoiceRange;
  speakers: VoiceAssignmentSpeaker[];
  onUpdate: (patch: Partial<Omit<VoiceRange, 'id' | 'startOffset' | 'endOffset'>>) => void;
  onDelete: () => void;
  onClose: () => void;
}> = ({ range, speakers, onUpdate, onDelete, onClose }) => {
  const { t } = useTranslation();

  const toggleTag = (tag: InlineAudioTag) => {
    const current = range.tags ?? [];
    const next = current.includes(tag)
      ? current.filter((x) => x !== tag)
      : [...current, tag];
    onUpdate({ tags: next });
  };

  return (
    <div className="p-4 space-y-4 h-full overflow-auto">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
          {t('voice.sidebar.rangeTitle')}
        </h3>
        <button
          type="button"
          onClick={onClose}
          className="text-xs text-text-muted hover:text-text-primary"
        >
          {t('voice.sidebar.rangeClose')}
        </button>
      </div>

      <div>
        <label className="text-xs font-semibold uppercase tracking-wide text-text-muted mb-1 block">
          {t('voice.sidebar.speaker')}
        </label>
        <select
          value={range.speaker}
          onChange={(e) => onUpdate({ speaker: e.target.value })}
          className="w-full px-3 py-2 rounded-md border border-border bg-surface text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/50"
        >
          {speakers.map((s) => (
            <option key={s.speaker} value={s.speaker}>
              {s.speaker}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="text-xs font-semibold uppercase tracking-wide text-text-muted mb-1 block">
          {t('voice.sidebar.audioEffects')}
        </label>
        <div className="flex flex-wrap gap-1">
          {INLINE_AUDIO_TAGS.map((tag) => {
            const active = range.tags?.includes(tag) ?? false;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => toggleTag(tag)}
                className={cn(
                  'text-xs px-2 py-1 rounded-md border transition-colors',
                  active
                    ? 'bg-accent-mint/20 border-accent-mint/40 text-accent-mint'
                    : 'bg-surface border-border text-text-secondary hover:bg-highlight-hover',
                )}
              >
                [{tag}]
              </button>
            );
          })}
        </div>
        <p className="text-xs text-text-muted mt-1">
          {t('voice.sidebar.audioEffectsHelp')}
        </p>
      </div>

      <div className="pt-2 border-t border-border">
        <Button variant="danger" size="sm" onClick={onDelete} className="w-full">
          <Trash2 className="h-4 w-4 mr-1" /> {t('voice.sidebar.removeAssignment')}
        </Button>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Default Sidebar — speakers, coverage, generate
// ---------------------------------------------------------------------------

const DefaultSidebar: React.FC<{
  text: string;
  locale: Locale;
  speakers: VoiceAssignmentSpeaker[];
  coverage: CoverageInfo;
  onSpeakerVoiceChange: (speakerName: string, voice: VoiceId) => void;
  onAddSpeaker: (name: string) => void;
  onRemoveSpeaker: (name: string) => void;
  onReparse: () => void;
  isReparsing: boolean;
}> = ({
  locale, speakers, coverage,
  onSpeakerVoiceChange,
  onAddSpeaker, onRemoveSpeaker, onReparse, isReparsing,
}) => {
  const { t } = useTranslation();
  const [addingNew, setAddingNew] = useState(false);
  const [newName, setNewName] = useState('');

  return (
    <div className="p-4 space-y-6">
        {/* Speakers */}
        <section>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-text-muted mb-2">
            {t('voice.sidebar.speakersAndVoices')}
          </h3>
          <div className="space-y-2">
            {speakers.map((s) => (
              <div key={s.speaker} className="flex items-center gap-2">
                <SpeakerDot name={s.speaker} allNames={speakers.map((x) => x.speaker)} />
                <div className="flex-1 min-w-0">
                  <SpeakerVoiceRow
                    speakerName={s.speaker}
                    voice={s.voice}
                    locale={locale}
                    onChange={(v) => onSpeakerVoiceChange(s.speaker, v)}
                    onDelete={s.speaker !== 'Narrator' ? () => onRemoveSpeaker(s.speaker) : undefined}
                    resolverSource={s.source}
                  />
                </div>
              </div>
            ))}
          </div>
          {addingNew ? (
            <div className="flex items-center gap-2 mt-2">
              <input
                type="text"
                value={newName}
                autoFocus
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const trimmed = newName.trim();
                    if (trimmed.length > 0) {
                      onAddSpeaker(trimmed);
                      setAddingNew(false);
                      setNewName('');
                    }
                  }
                  if (e.key === 'Escape') { setAddingNew(false); setNewName(''); }
                }}
                placeholder={t('voice.sidebar.speakerNamePlaceholderShort')}
                className="flex-1 px-3 py-2 rounded-md border border-border bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
              />
              <Button variant="secondary" size="sm" onClick={() => { setAddingNew(false); setNewName(''); }}>
                ×
              </Button>
            </div>
          ) : (
            <Button variant="secondary" size="sm" onClick={() => setAddingNew(true)} className="mt-2">
              <Plus className="h-4 w-4 mr-1" /> {t('voice.sidebar.addSpeaker')}
            </Button>
          )}
        </section>

        {/* Coverage */}
        <section>
          <div className="flex items-center justify-between mb-1">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
              {t('voice.sidebar.coverage')}
            </h3>
            <span className={cn(
              'text-xs font-semibold',
              coverage.coverage >= 0.99 ? 'text-accent-mint' : 'text-amber-500',
            )}>
              {Math.round(coverage.coverage * 100)}%
            </span>
          </div>
          <div className="h-1.5 bg-surface rounded-full overflow-hidden">
            <div
              className={cn(
                'h-full transition-all',
                coverage.coverage >= 0.99 ? 'bg-accent-mint' : 'bg-amber-500',
              )}
              style={{ width: `${coverage.coverage * 100}%` }}
            />
          </div>
          {coverage.gaps.length > 0 && (
            <p className="text-xs text-text-muted mt-1">
              {t('voice.sidebar.coverageGaps', { count: coverage.gaps.length })}
            </p>
          )}
        </section>

        {/* Re-parse — destructive, overwrites current assignments */}
        <ReparseButton isReparsing={isReparsing} onReparse={onReparse} />
    </div>
  );
};

const SaveIndicator: React.FC<{ state: 'idle' | 'saving' | 'saved' | 'error' }> = ({ state }) => {
  const { t } = useTranslation();
  if (state === 'idle') return <span />;
  if (state === 'saving') return <span className="text-text-muted">{t('voice.saveIndicator.saving')}</span>;
  if (state === 'saved') return <span className="text-accent-mint">{t('voice.saveIndicator.saved')}</span>;
  return <span className="text-red-500">{t('voice.saveIndicator.error')}</span>;
};

const SpeakerDot: React.FC<{ name: string; allNames: string[] }> = ({ name, allNames }) => {
  const color = getSpeakerColor(name, allNames);
  return (
    <span className={cn('inline-block h-3 w-3 rounded-full border shrink-0', color.bg, color.border)} />
  );
};

const GenerateButton: React.FC<{
  isGenerating: boolean;
  canGenerate: boolean;
  hasExistingAudio: boolean;
  estimatedCredits: number | null;
  onGenerate: () => void;
}> = ({ isGenerating, canGenerate, hasExistingAudio, estimatedCredits, onGenerate }) => {
  const { t, i18n } = useTranslation();
  const { confirmAsync } = useConfirmDialog();

  const handleClick = async () => {
    const ok = await confirmAsync({
      title: hasExistingAudio
        ? t('voice.sidebar.generateConfirmTitleExisting')
        : t('voice.sidebar.generateConfirmTitleNew'),
      message: hasExistingAudio
        ? t('voice.sidebar.generateConfirmMessageExisting')
        : t('voice.sidebar.generateConfirmMessageNew'),
      confirmText: hasExistingAudio
        ? t('voice.sidebar.generateConfirmButtonExisting')
        : t('voice.sidebar.generateConfirmButtonNew'),
      cancelText: t('voice.sidebar.cancel'),
      destructive: hasExistingAudio,
      icon: 'Play',
    });
    if (ok) onGenerate();
  };

  const costLabel = estimatedCredits != null
    ? ` (~${estimatedCredits.toLocaleString(i18n.language)} ${t('common.credits')})`
    : '';

  return (
    <Button
      variant="cta"
      size="md"
      onClick={handleClick}
      disabled={!canGenerate || isGenerating}
      fullWidth
    >
      {isGenerating ? (
        <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> {t('voice.sidebar.generatingButton')}</>
      ) : (
        <><Play className="h-4 w-4 mr-2" /> {t('voice.sidebar.generateButton')}{costLabel}</>
      )}
    </Button>
  );
};

const ReparseButton: React.FC<{ isReparsing: boolean; onReparse: () => void }> = ({
  isReparsing, onReparse,
}) => {
  const { t } = useTranslation();
  const { confirmAsync } = useConfirmDialog();

  const handleClick = async () => {
    const ok = await confirmAsync({
      title: t('voice.sidebar.reparseTitle'),
      message: t('voice.sidebar.reparseMessage'),
      confirmText: t('voice.sidebar.reparseConfirm'),
      cancelText: t('voice.sidebar.cancel'),
      destructive: true,
      icon: 'RefreshCw',
    });
    if (ok) onReparse();
  };

  return (
    <section>
      <button
        type="button"
        onClick={handleClick}
        disabled={isReparsing}
        className={cn(
          'w-full flex items-center justify-center gap-2 px-3 py-2 rounded-md',
          'text-xs text-text-muted hover:text-text-primary hover:bg-highlight-hover',
          'border border-border transition-colors',
          'disabled:opacity-50 disabled:cursor-wait',
        )}
      >
        {isReparsing ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <RefreshCw className="h-3.5 w-3.5" />
        )}
        {isReparsing ? t('voice.sidebar.reparseRunning') : t('voice.sidebar.reparseButton')}
      </button>
      <p className="text-xs text-text-muted mt-1">
        {t('voice.sidebar.reparseHelp')}
      </p>
    </section>
  );
};
