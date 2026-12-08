'use client';

/**
 * TTSVoiceSelectorV2
 *
 * One-stage voice picker for the consolidated Gemini Flash TTS pipeline (single-voice path).
 * Drops the legacy two-stage Quality/Voice accordion: there is only one model
 * now, so the user picks gender + voice and that's it.
 *
 * Drop-in replacement for `TTSVoiceSelectorSimple` — same props, same persisted
 * state via `useTTSSelection`. The model is pinned to Flash-Lite (Flash only on the admin tab),
 * voice IDs are bare names like `'Aoede'` (matching `GEMINI_VOICES` keys).
 */

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Check, Volume2, Play, Pause, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useTTSSelection } from '@/lib/contexts/TTSSelectionContext';
import {
  GEMINI_VOICES,
  GEMINI_VOICE_NAMES,
  GEMINI_TTS_FLASH_MODEL,
  GEMINI_TTS_LITE_MODEL,
  previewLocaleFor,
  type GeminiVoice,
} from '@/lib/voice/constants';
import { pickerPreviewKey } from '@/lib/voice/voicePreviewKeys';
import { resolveEffectiveNarratorStyle } from '@/lib/voice/stylePromptPresets';
import type { BookType } from '@/shared/config/book-types.config';
import {
  ADMIN_TTS_PROVIDERS,
  type AdminProviderVoice,
} from '@/lib/voice/adminProviderVoices';
import { useUserRole } from '@/lib/hooks/useUserRole';
import { useVoicePreview } from '@/lib/voice/useVoicePreview';
import { cn } from '@/lib/utils';
import { RichTooltip } from '@/components/shared/RichTooltip';
import type { Locale } from '@/lib/ai/schemas/types';

// =============================================================================
// Types
// =============================================================================

interface TTSVoiceSelectorV2Props {
  isOpen: boolean;
  onClose: () => void;
  /** Book language for filtering voice previews */
  bookLanguage?: 'de' | 'en';
  /** Target locale for translation voice selection (overrides bookLanguage) */
  targetLocale?: string;
  /** Callback when a voice is selected in locale mode (instead of global setter) */
  onVoiceSelected?: (modelName: string, voiceId: string) => void;
  /** Direct-mode: pre-selected voice (bypasses context) */
  directVoice?: GeminiVoice;
  /** Direct-mode: called with the chosen voice, bypasses all context/locale logic */
  onDirectSelect?: (voice: GeminiVoice) => void;
  /**
   * Opt-in: show the admin provider tabs even in direct-mode. Used by the
   * single-voice Book-Audio narrator picker, whose synthesis reads the global
   * `useTTSSelection` context (selectedModel/selectedVoice) — so an admin pick
   * sets BOTH there. Multi-voice dialog rows (SpeakerVoiceRow) must NOT set
   * this: their cast path is Gemini-only (Azure/Cartesia can't do dialog).
   */
  allowAdminProviders?: boolean;
  /**
   * Narrator style of the book (single-voice Book-Audio). When given, the picker plays the
   * sample narrated with the children's-book default preset whenever that preset is the
   * style in effect, and the neutral sample otherwise. Omit it (header voice, translations,
   * global picker) → always the neutral sample.
   */
  narratorStyle?: { stylePrompt: string | null; bookType: BookType | null };
}

type GenderFilter = 'all' | 'female' | 'male';

// =============================================================================
// Static config (mirrors V1 visual language for continuity)
// =============================================================================

const GENDER_BADGE_CONFIG: Record<
  'female' | 'male',
  { className: string }
> = {
  female: {
    className: 'bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-300',
  },
  male: {
    className: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300',
  },
};

// =============================================================================
// Sub-components
// =============================================================================

interface GenderToggleProps {
  value: GenderFilter;
  onChange: (value: GenderFilter) => void;
}

const GenderToggle: React.FC<GenderToggleProps> = ({ value, onChange }) => {
  const { t } = useTranslation();
  return (
    <div className="flex rounded-xl bg-highlight/50 p-1 mb-4">
      {(['all', 'female', 'male'] as const).map((opt) => {
        const active = value === opt;
        const label =
          opt === 'all'
            ? t('voice.picker.all')
            : opt === 'female'
              ? <><span className="mr-1">♀</span>{t('voice.picker.femaleShort')}</>
              : <><span className="mr-1">♂</span>{t('voice.picker.maleShort')}</>;
        const activeClass =
          opt === 'all'
            ? 'bg-violet-500/20 text-violet-600 dark:text-violet-400'
            : opt === 'female'
              ? 'bg-pink-500/20 text-pink-600 dark:text-pink-400'
              : 'bg-blue-500/20 text-blue-600 dark:text-blue-400';
        return (
          <button
            key={opt}
            onClick={() => onChange(opt)}
            className={cn(
              'flex-1 py-2 px-3 rounded-lg text-xs font-bold uppercase tracking-widest transition-all whitespace-nowrap',
              active ? activeClass : 'text-text-muted hover:text-text-secondary',
            )}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
};

interface VoiceCardProps {
  voice: GeminiVoice;
  isSelected: boolean;
  /** Storage key of the sample this card plays (neutral, or the default-style sample). */
  previewKey: string;
  playingKey: string | null;
  loadingKey: string | null;
  onSelect: () => void;
  onPlay: (key: string) => void;
}

const VoiceCard: React.FC<VoiceCardProps> = ({
  voice,
  isSelected,
  previewKey,
  playingKey,
  loadingKey,
  onSelect,
  onPlay,
}) => {
  const { t } = useTranslation();
  const meta = GEMINI_VOICES[voice];
  const gender = meta.gender as 'female' | 'male';
  const genderConfig = GENDER_BADGE_CONFIG[gender];
  const character = meta.character;
  const genderLabel = t(`voice.gender.${gender}`);
  const adjective = t(`voice.character.${character}`, { defaultValue: character });
  const isPlaying = playingKey === previewKey;
  const isLoading = loadingKey === previewKey;

  const handlePlayClick = (e: React.MouseEvent | React.KeyboardEvent) => {
    e.stopPropagation();
    onPlay(previewKey);
  };

  return (
    <button
      onClick={onSelect}
      className={cn(
        'w-full text-left p-3 rounded-xl transition-all duration-300 relative border',
        isSelected
          ? 'border-violet-500/30 bg-violet-500/[0.02] shadow-lg ring-1 ring-violet-500/10'
          : 'border-border/40 bg-panel hover:border-violet-500/30',
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <RichTooltip content={t('voice.picker.playPreview')} size="compact">
          <div
            role="button"
            tabIndex={0}
            onClick={handlePlayClick}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handlePlayClick(e);
              }
            }}
            className={cn(
              'flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center transition-all duration-200',
              'hover:scale-110 active:scale-95 cursor-pointer',
              isPlaying
                ? 'bg-cta text-cta-foreground shadow-lg shadow-cta/20'
                : isLoading
                  ? 'bg-highlight text-text-muted'
                  : 'bg-highlight hover:bg-cta/20 text-text-secondary hover:text-cta',
            )}
          >
            {isLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : isPlaying ? (
              <Pause className="w-4 h-4" strokeWidth={2.5} />
            ) : (
              <Play className="w-4 h-4 ml-0.5" strokeWidth={2.5} />
            )}
          </div>
        </RichTooltip>

        <div className="flex-1 min-w-0">
          <h4 className="font-serif font-bold text-text-primary truncate text-sm tracking-tight">
            {voice}
          </h4>
          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
            <span
              className={cn(
                'text-[7px] px-1.5 py-0.5 rounded-full font-bold uppercase tracking-widest',
                genderConfig.className,
              )}
            >
              {genderLabel}
            </span>
            <span className="text-[7px] px-1.5 py-0.5 rounded-full font-bold uppercase tracking-widest bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300">
              {adjective}
            </span>
          </div>
        </div>

        <div
          className={cn(
            'flex-shrink-0 w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all duration-300',
            isSelected
              ? 'bg-violet-600 border-violet-600 shadow-lg shadow-violet-500/20'
              : 'border-border bg-highlight',
          )}
        >
          {isSelected && <Check className="w-3 h-3 text-white" strokeWidth={3} />}
        </div>
      </div>
    </button>
  );
};

// =============================================================================
// Admin provider voice card (no audio preview — these providers have no
// pre-rendered preview files; admin/test-only).
// =============================================================================

interface AdminVoiceCardProps {
  voice: AdminProviderVoice;
  isSelected: boolean;
  onSelect: () => void;
}

const AdminVoiceCard: React.FC<AdminVoiceCardProps> = ({ voice, isSelected, onSelect }) => {
  const gender = voice.gender === 'neutral' ? 'female' : voice.gender;
  const genderConfig = GENDER_BADGE_CONFIG[gender];
  const langLabel = voice.language === 'multi' ? 'MULTI' : voice.language.toUpperCase();
  return (
    <button
      onClick={onSelect}
      className={cn(
        'w-full text-left p-3 rounded-xl transition-all duration-300 relative border',
        isSelected
          ? 'border-violet-500/30 bg-violet-500/[0.02] shadow-lg ring-1 ring-violet-500/10'
          : 'border-border/40 bg-panel hover:border-violet-500/30',
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex-1 min-w-0">
          <h4 className="font-serif font-bold text-text-primary truncate text-sm tracking-tight">
            {voice.name}
          </h4>
          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
            <span className={cn('text-[7px] px-1.5 py-0.5 rounded-full font-bold uppercase tracking-widest', genderConfig.className)}>
              {voice.gender}
            </span>
            <span className="text-[7px] px-1.5 py-0.5 rounded-full font-bold uppercase tracking-widest bg-highlight text-text-secondary">
              {langLabel}
            </span>
            {voice.description && (
              <span className="text-[7px] px-1.5 py-0.5 rounded-full font-bold uppercase tracking-widest bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300">
                {voice.description}
              </span>
            )}
          </div>
        </div>
        <div
          className={cn(
            'flex-shrink-0 w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all duration-300',
            isSelected ? 'bg-violet-600 border-violet-600 shadow-lg shadow-violet-500/20' : 'border-border bg-highlight',
          )}
        >
          {isSelected && <Check className="w-3 h-3 text-white" strokeWidth={3} />}
        </div>
      </div>
    </button>
  );
};

// =============================================================================
// Main Component
// =============================================================================

export const TTSVoiceSelectorV2: React.FC<TTSVoiceSelectorV2Props> = ({
  isOpen,
  onClose,
  bookLanguage = 'de',
  targetLocale,
  onVoiceSelected,
  directVoice,
  onDirectSelect,
  allowAdminProviders = false,
  narratorStyle,
}) => {
  const { t } = useTranslation();

  const {
    selectedVoice: globalSelectedVoice,
    setSelectedModel,
    setSelectedVoice,
    getVoiceForLocale,
    setVoiceForLocale,
  } = useTTSSelection();

  const { isAdmin } = useUserRole();

  const isDirectMode = !!onDirectSelect;
  const isLocaleMode = !isDirectMode && !!targetLocale && !!onVoiceSelected;
  const localeSelection = targetLocale ? getVoiceForLocale(targetLocale) : null;
  const [localVoice, setLocalVoice] = useState<string>(localeSelection?.voiceId ?? '');
  const [genderFilter, setGenderFilter] = useState<GenderFilter>('all');
  const [mounted, setMounted] = useState(false);

  // Admin provider tabs: 'standard' = the default Gemini voice grid, otherwise
  // a provider modelName from ADMIN_TTS_PROVIDERS. Shown in global/locale mode,
  // and in direct-mode only when the caller opts in (single-voice Book-Audio).
  const showAdminTabs = isAdmin && (!isDirectMode || allowAdminProviders);
  const [activeTab, setActiveTab] = useState<string>('standard');
  // Gemini model of the voice grid: Flash-Lite for everyone ('standard'), Flash only on the
  // admin-only 'flash' tab (cfg_models: required_role admin; also enforced by validateModelAccess).
  const geminiModel = showAdminTabs && activeTab === 'flash' ? GEMINI_TTS_FLASH_MODEL : GEMINI_TTS_LITE_MODEL;
  const isGeminiTab = activeTab === 'standard' || activeTab === 'flash';

  // Voice previews — locale used for preview file lookup.
  const previewLocale: Locale = previewLocaleFor((targetLocale ?? bookLanguage).startsWith('en') ? 'en' : 'de');
  // Style in effect for the narrator (same resolution the export uses), if the caller has one.
  const effectiveNarratorStyle = narratorStyle
    ? resolveEffectiveNarratorStyle(narratorStyle.stylePrompt, narratorStyle.bookType, bookLanguage)
    : undefined;
  const { playingKey, loadingKey, play, stop } = useVoicePreview();

  useEffect(() => setMounted(true), []);

  // Refresh local selection when the modal (re-)opens in locale mode.
  useEffect(() => {
    if (isOpen && isLocaleMode) {
      const sel = targetLocale ? getVoiceForLocale(targetLocale) : null;
      setLocalVoice(sel?.voiceId ?? '');
    }
  }, [isOpen, isLocaleMode, targetLocale, getVoiceForLocale]);

  // Stop any running preview when the modal closes.
  useEffect(() => {
    if (!isOpen) stop();
  }, [isOpen, stop]);

  const selectedVoice = isDirectMode ? (directVoice ?? '') : isLocaleMode ? localVoice : globalSelectedVoice;

  const filteredVoices = useMemo(() => {
    if (genderFilter === 'all') return GEMINI_VOICE_NAMES;
    return GEMINI_VOICE_NAMES.filter((v) => GEMINI_VOICES[v].gender === genderFilter);
  }, [genderFilter]);

  const handleVoiceSelect = (voice: GeminiVoice) => {
    if (isDirectMode && onDirectSelect) {
      // When admin providers are enabled (Book-Audio), the synthesis reads the
      // global context's selectedModel — so a Gemini pick must re-pin the model
      // to Gemini, otherwise switching back from an admin voice leaves the model
      // stuck on the previous provider.
      if (allowAdminProviders) setSelectedModel(geminiModel);
      onDirectSelect(voice);
    } else if (isLocaleMode && onVoiceSelected) {
      setVoiceForLocale(targetLocale!, geminiModel, voice);
      onVoiceSelected(geminiModel, voice);
    } else {
      // Pin the model so legacy persistence stays consistent.
      setSelectedModel(geminiModel);
      setSelectedVoice(voice);
    }
    onClose();
  };

  // Admin provider voice selection — sets both model + voice in the global
  // context (the provider model carries the routing prefix; the voice id is
  // passed verbatim as ttsVoice). In direct-mode (Book-Audio) the synthesis
  // reads the same global context, so the else-branch is correct there too —
  // the Gemini-only onDirectSelect callback is intentionally NOT invoked.
  const handleAdminVoiceSelect = (modelName: string, voiceId: string) => {
    if (isLocaleMode && onVoiceSelected) {
      setVoiceForLocale(targetLocale!, modelName, voiceId);
      onVoiceSelected(modelName, voiceId);
    } else {
      setSelectedModel(modelName);
      setSelectedVoice(voiceId);
    }
    onClose();
  };

  if (!isOpen || !mounted) return null;

  const modalContent = (
    <>
      <div
        className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[10000]"
        onClick={onClose}
      />
      <div className="fixed inset-0 z-[10001] flex items-center justify-center p-6 animate-scale-in">
        <div className="bg-panel rounded-[2.5rem] shadow-2xl max-w-md w-full max-h-[90vh] overflow-hidden flex flex-col border border-border/40">
          {/* Header */}
          <div className="sticky top-0 bg-panel border-b border-border/40 px-8 py-6">
            <div className="flex justify-between items-center">
              <div>
                <h2 className="text-2xl font-serif font-bold text-text-primary tracking-tight">
                  {t('voice.picker.selectVoice')}
                </h2>
                <div className="mt-2">
                  <span className="inline-flex items-center gap-1.5 text-[9px] px-2 py-1 rounded-full font-bold uppercase tracking-widest bg-cyan-100 text-cyan-700 dark:bg-cyan-900/30 dark:text-cyan-300">
                    <Volume2 className="w-3 h-3" />
                    {t(geminiModel === GEMINI_TTS_FLASH_MODEL ? 'voice.picker.modelLabelFlash' : 'voice.picker.modelLabel')}
                  </span>
                </div>
              </div>
              <button
                onClick={onClose}
                className="text-text-muted hover:text-text-primary p-2 rounded-full hover:bg-highlight transition-all"
                aria-label={t('voice.picker.close')}
              >
                <X className="w-5 h-5" strokeWidth={1.5} />
              </button>
            </div>
          </div>

          {/* Admin provider tabs — only for admins, not in direct (outfit) mode */}
          {showAdminTabs && (
            <div className="px-6 pt-3 flex gap-1.5 flex-wrap border-b border-border/40 pb-3">
              {[{ key: 'standard', label: 'Flash-Lite', eu: true }, { key: 'flash', label: 'Flash', eu: true }, ...ADMIN_TTS_PROVIDERS.map((p) => ({ key: p.modelName, label: p.label, eu: p.euResident }))].map((tab) => {
                const active = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    onClick={() => setActiveTab(tab.key)}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-bold tracking-tight transition-all flex items-center gap-1.5',
                      active ? 'bg-violet-500/20 text-violet-600 dark:text-violet-400' : 'text-text-muted hover:text-text-secondary',
                    )}
                  >
                    {tab.label}
                    {!tab.eu && (
                      <span className="text-[7px] px-1 py-0.5 rounded-full font-bold uppercase tracking-widest bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">
                        non-EU
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Content */}
          <div className="px-6 py-4 overflow-y-auto flex-1">
            {isGeminiTab ? (
              <>
                <GenderToggle value={genderFilter} onChange={setGenderFilter} />

                {filteredVoices.length === 0 ? (
                  <div className="text-center py-6 border-2 border-dashed border-border/20 rounded-xl bg-highlight/30">
                    <p className="text-text-secondary font-light italic text-sm">
                      {t('voice.picker.noVoicesForGender')}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[60vh] overflow-y-auto">
                    {filteredVoices.map((voice) => (
                      <VoiceCard
                        key={voice}
                        voice={voice}
                        isSelected={selectedVoice === voice}
                        previewKey={pickerPreviewKey(voice, previewLocale, effectiveNarratorStyle, geminiModel)}
                        playingKey={playingKey}
                        loadingKey={loadingKey}
                        onSelect={() => handleVoiceSelect(voice)}
                        onPlay={play}
                      />
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-2 max-h-[60vh] overflow-y-auto">
                {ADMIN_TTS_PROVIDERS.find((p) => p.modelName === activeTab)?.voices.map((v) => (
                  <AdminVoiceCard
                    key={v.id}
                    voice={v}
                    isSelected={selectedVoice === v.id}
                    onSelect={() => handleAdminVoiceSelect(activeTab, v.id)}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="border-t border-border/40 px-8 py-4 bg-highlight/50">
            <p className="text-[10px] text-text-muted text-center">
              {isLocaleMode
                ? t('voice.picker.translationVoices', { locale: (targetLocale ?? '').toUpperCase() })
                : t('voice.picker.voicesAvailable', { count: GEMINI_VOICE_NAMES.length })}
            </p>
          </div>
        </div>
      </div>
    </>
  );

  return createPortal(modalContent, document.body);
};
