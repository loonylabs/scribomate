'use client';

/**
 * Multi-Voice — Range-based editor (Text-first UX), ElevenLabs v3.
 *
 * Users see the section text as flowing prose with colored highlights per
 * speaker. Interaction is selection-based: select text → assign a speaker;
 * click an existing range → edit its speaker / audio tags.
 *
 * Segments + turns (the synthesis-facing shape) are derived from the flat
 * `VoiceRange[]` on save via `rangesToAssignments()`. Expressiveness comes from
 * inline ElevenLabs v3 audio tags emitted by the parser (per-turn `ttsText`) —
 * there is no per-segment style prompt anymore.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Loader2, Sparkles, Users, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/design-system';
import { cn } from '@/lib/utils/cn';
import { useIsMobile } from '@/lib/hooks/useIsMobile';
import { VoiceRangeTextPanel, type PendingSelection } from './VoiceRangeTextPanel';
import { VoiceRangeSidebar } from './VoiceRangeSidebar';
import {
  assignmentsToRanges,
  computeCoverage,
  estimateBillingCharacters,
  rangesToAssignments,
  addOrReplaceRange,
  removeRange,
  updateRange,
} from '@/lib/voice/ranges';
import { computeContentHash } from '@/lib/voice-assignment/voiceAssignment.hash';
import { formatPreflightErrors } from '@/lib/voice/preflightMessages';
import type {
  VoiceAssignmentsV2,
  VoiceAssignmentSpeaker,
  VoiceRange,
  VoiceId,
} from '@/lib/voice/types';
import type { PreflightError } from '@/lib/voice/preflightValidator';
import { ELEVENLABS_VOICE_IDS } from '@/lib/voice/adminProviderVoices';
import { DIALOG_TTS_MODEL } from '@/lib/voice/constants';
import type { Locale } from '@/lib/ai/schemas/types';
import { logger } from '@/lib/logging';
import { useToast } from '@/lib/hooks/useToast';
import { postViaJobPipeline } from '@/lib/services/runLLMJob';
import { useInsufficientCreditsToast } from '@/lib/hooks/useInsufficientCreditsToast';
import { InsufficientCreditsError } from '@/lib/api/parseApiError';
import { mediaRefFromProxyUrl } from '@/lib/storage/mediaRefFromProxyUrl';
import { CACHE_POLICIES } from '@/lib/storage/cachePolicy.config';
import type { MediaRef } from '@/lib/storage/mediaRef.types';
import { useTTSSelection } from '@/lib/contexts/TTSSelectionContext';

import { apiFetch } from '@/lib/api/apiFetch';

interface Props {
  sectionId: string;
  bookId: string;
  locale: Locale;
  /** Section draft content — offsets are computed against this string. */
  sectionText: string;
}

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export const MultiVoiceEditorCore: React.FC<Props> = ({
  sectionId, bookId, locale, sectionText,
}) => {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [hasAssignments, setHasAssignments] = useState(false);
  /** Count of adhocSpeakers in cnt_books.voice_config. Zero means casting has not run yet. */
  const [castingCount, setCastingCount] = useState<number>(0);
  const [casting, setCasting] = useState(false);

  const [speakers, setSpeakers] = useState<VoiceAssignmentSpeaker[]>([]);
  const [ranges, setRanges] = useState<VoiceRange[]>([]);
  const [selectedRangeId, setSelectedRangeId] = useState<string | null>(null);
  const [pendingSelection, setPendingSelection] = useState<PendingSelection | null>(null);

  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [isGenerating, setIsGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [lastAudioUrl, setLastAudioUrl] = useState<string | null>(null);
  const [lastMasteredFileId, setLastMasteredFileId] = useState<string | null>(null);
  const [savedContentHash, setSavedContentHash] = useState<string | null>(null);

  // Mobile state
  const isMobile = useIsMobile();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const mobileContextOpen = isMobile && !!selectedRangeId;

  // Mobile: when a sheet opens, ensure the selected element is visible above it.
  useEffect(() => {
    if (!isMobile) return;
    const SHEET_HEIGHT_PX = mobileContextOpen ? window.innerHeight * 0.5 : 0;
    if (SHEET_HEIGHT_PX === 0) return;

    const el = selectedRangeId
      ? mainRef.current?.querySelector(`[data-range-id="${selectedRangeId}"]`)
      : mainRef.current?.querySelector('[data-pending="true"]');
    if (!el || !mainRef.current) return;

    const container = mainRef.current;
    const elRect = el.getBoundingClientRect();
    const visibleBottom = window.innerHeight - SHEET_HEIGHT_PX - 16;
    if (elRect.bottom <= visibleBottom) return;

    container.scrollBy({ top: elRect.bottom - visibleBottom, behavior: 'smooth' });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mobileContextOpen, selectedRangeId]);

  const saveTimer = useRef<NodeJS.Timeout | null>(null);
  const pendingSaveDataRef = useRef<{
    speakers: VoiceAssignmentSpeaker[];
    ranges: VoiceRange[];
  } | null>(null);
  const toast = useToast();
  const notifyCredits = useInsufficientCreditsToast();

  // ESC while a range is selected → close the sidepanel, not the whole modal.
  useEffect(() => {
    if (!selectedRangeId) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        setSelectedRangeId(null);
      }
    };
    document.addEventListener('keydown', handler, true);
    return () => document.removeEventListener('keydown', handler, true);
  }, [selectedRangeId]);

  // ---- Initial load -------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // Load section-level assignments + book-level voice_config in parallel.
        // voice_config drives the casting gate (empty adhocSpeakers → user
        // must run Cast Characters before parsing).
        const [assignRes, voiceCfgRes] = await Promise.all([
          apiFetch(`/api/voice-assignments/${sectionId}?locale=${locale}`),
          apiFetch(`/api/voice-config/book/${bookId}`),
        ]);

        if (!assignRes.ok) throw new Error(`HTTP ${assignRes.status}`);
        const assignJson = await assignRes.json();
        const v2: VoiceAssignmentsV2 | null = assignJson?.data?.voiceAssignments ?? null;
        const ttsAudioFallbackUrl: string | null = assignJson?.data?.ttsAudioFallbackUrl ?? null;
        const masteredFileId: string | null = assignJson?.data?.masteredFileId ?? null;

        let adhocCount = 0;
        if (voiceCfgRes.ok) {
          const cfgJson = await voiceCfgRes.json();
          const cfg = cfgJson?.data as { adhocSpeakers?: unknown[] } | null;
          adhocCount = Array.isArray(cfg?.adhocSpeakers) ? cfg!.adhocSpeakers!.length : 0;
        }

        if (cancelled) return;
        setCastingCount(adhocCount);
        if (v2 && v2.version === 2) {
          setSpeakers(v2.speakers ?? []);
          setRanges(assignmentsToRanges(v2));
          setLastAudioUrl(v2.audioUrl ?? ttsAudioFallbackUrl);
          setLastMasteredFileId(masteredFileId);
          setSavedContentHash(v2.contentHash ?? null);
          setHasAssignments(true);
        } else {
          setHasAssignments(false);
        }
      } catch (e) {
        logger.warn('[MultiVoiceEditorCore] initial load failed', {
          context: 'MultiVoiceEditorCore',
          metadata: { error: e instanceof Error ? e.message : String(e) },
        });
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [sectionId, bookId]);

  // ---- Derived state ------------------------------------------------------
  const coverage = useMemo(() => computeCoverage(ranges, sectionText.length), [ranges, sectionText.length]);
  const contentHash = useMemo(() => computeContentHash(sectionText), [sectionText]);
  const isStale = hasAssignments && savedContentHash !== null && savedContentHash !== contentHash;
  const canGenerate = hasAssignments && ranges.length > 0 && speakers.length > 0;

  // Multi-voice bills on the ElevenLabs dialog model (no MP3 storage surcharge),
  // NOT the single-voice Gemini model the selector context defaults to —
  // otherwise the button under-estimates ~15× (Gemini 0.00002 vs EL 0.0003/char).
  const { estimateCredits } = useTTSSelection();
  const estimatedCredits = useMemo(() => {
    if (!canGenerate) return null;
    return estimateCredits(estimateBillingCharacters(ranges, ''), {
      model: DIALOG_TTS_MODEL,
      applyStorageMultiplier: false,
    });
  }, [canGenerate, ranges, estimateCredits]);

  // ---- Auto-save ----------------------------------------------------------
  const scheduleSave = useCallback(
    (next: { speakers: VoiceAssignmentSpeaker[]; ranges: VoiceRange[] }) => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      pendingSaveDataRef.current = next;
      setSaveState('saving');
      saveTimer.current = setTimeout(async () => {
        try {
          if (next.speakers.length === 0) {
            setSaveState('idle');
            return;
          }
          const assignments = rangesToAssignments({
            ranges: next.ranges,
            text: sectionText,
            speakers: next.speakers,
            sectionStylePrompt: '',
            contentHash,
            audioUrl: lastAudioUrl ?? undefined,
          });
          const res = await apiFetch(`/api/voice-assignments/${sectionId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(assignments),
          });
          if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body?.error || `HTTP ${res.status}`);
          }
          setSavedContentHash(contentHash);
          setSaveState('saved');
          setTimeout(() => setSaveState((s) => (s === 'saved' ? 'idle' : s)), 1500);
        } catch (e) {
          logger.error('[MultiVoiceEditorCore] save failed', {
            context: 'MultiVoiceEditorCore',
            metadata: { error: e instanceof Error ? e.message : String(e) },
          });
          setSaveState('error');
        }
        pendingSaveDataRef.current = null;
      }, 700);
    },
    [sectionId, sectionText, contentHash, lastAudioUrl],
  );

  // Flush any pending debounced save on unmount.
  useEffect(() => {
    return () => {
      const pending = pendingSaveDataRef.current;
      if (!pending || saveTimer.current === null) return;
      clearTimeout(saveTimer.current);
      const assignments = rangesToAssignments({
        ranges: pending.ranges,
        text: sectionText,
        speakers: pending.speakers,
        sectionStylePrompt: '',
        contentHash,
        audioUrl: lastAudioUrl ?? undefined,
      });
      apiFetch(`/api/voice-assignments/${sectionId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(assignments),
      }).catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Convenience wrappers that also trigger save
  const updateRangesAndSave = useCallback((next: VoiceRange[]) => {
    setRanges(next);
    scheduleSave({ speakers, ranges: next });
  }, [scheduleSave, speakers]);

  const updateSpeakersAndSave = useCallback((next: VoiceAssignmentSpeaker[]) => {
    setSpeakers(next);
    scheduleSave({ speakers: next, ranges });
  }, [scheduleSave, ranges]);

  // ---- Cast book characters (pre-step, book-level) ------------------------
  const handleCast = useCallback(async (force = false) => {
    setCasting(true);
    setParseError(null);
    try {
      const { data, quotaInfo } = await postViaJobPipeline<{
        adhocSpeakers?: unknown[];
        added?: number;
      }>(
        '/api/voice-assignments/cast/initiate',
        { bookId, force },
        { context: 'MultiVoiceEditorCore.cast' },
      );
      const adhocSpeakers = data?.adhocSpeakers;
      const added = data?.added;
      setCastingCount(Array.isArray(adhocSpeakers) ? adhocSpeakers.length : 0);
      const message = added != null
        ? t('voice.toasts.castingDone', { count: added })
        : t('voice.toasts.castingDoneFallback');
      if (quotaInfo?.creditsUsed) {
        toast.successWithQuota(message, { creditsUsed: quotaInfo.creditsUsed, creditsRemaining: 0 });
      } else {
        toast.success(message);
      }
    } catch (e) {
      if (e instanceof InsufficientCreditsError) {
        notifyCredits(e);
        return;
      }
      const msg = e instanceof Error ? e.message : '';
      toast.error(t('voice.toasts.castingFailed', { message: msg }));
    } finally {
      setCasting(false);
    }
  }, [bookId, toast, notifyCredits, t]);

  // ---- Parse (initial + re-parse) ----------------------------------------
  const handleParse = useCallback(async () => {
    setParsing(true);
    setParseError(null);
    try {
      const { data, quotaInfo } = await postViaJobPipeline<{ assignments: VoiceAssignmentsV2 }>(
        '/api/voice-assignments/parse/initiate',
        { sectionId },
        { context: 'MultiVoiceEditorCore.parse' },
      );
      const v2 = data.assignments;
      setSpeakers(v2.speakers);
      setRanges(assignmentsToRanges(v2));
      setLastAudioUrl(v2.audioUrl ?? null);
      setSavedContentHash(v2.contentHash);
      setHasAssignments(true);
      if (quotaInfo?.creditsUsed) {
        toast.successWithQuota(t('voice.toasts.dialogParsed'), {
          creditsUsed: quotaInfo.creditsUsed,
          creditsRemaining: 0,
        });
      } else {
        toast.success(t('voice.toasts.dialogParsed'));
      }
    } catch (e) {
      if (e instanceof InsufficientCreditsError) {
        notifyCredits(e);
        return;
      }
      const raw = e instanceof Error ? e.message : 'Parse failed';
      // Synchronous 409 from preValidate (CASTING_REQUIRED).
      if (raw.includes('CASTING_REQUIRED')) {
        toast.error(t('voice.toasts.parseRequiresCasting'));
        setParseError(t('voice.parseError.castingRequired'));
        return;
      }
      // Async UNKNOWN_SPEAKERS bubbles via job-failed with a code-prefixed message.
      const unknownIdx = raw.indexOf('UNKNOWN_SPEAKERS:');
      if (unknownIdx >= 0) {
        let names = '';
        try {
          const payload = JSON.parse(raw.slice(unknownIdx + 'UNKNOWN_SPEAKERS:'.length).trim());
          if (Array.isArray(payload?.unknown)) names = payload.unknown.join(', ');
        } catch {
          // ignore — treat as no names
        }
        toast.error(names
          ? t('voice.toasts.unknownSpeakersWithList', { names })
          : t('voice.toasts.unknownSpeakers', { names: '' }));
        setParseError(names
          ? t('voice.parseError.newCharactersWithList', { names })
          : t('voice.parseError.newCharacters'));
        return;
      }
      setParseError(raw);
    } finally {
      setParsing(false);
    }
  }, [sectionId, toast, notifyCredits, t]);

  // ---- Range operations ---------------------------------------------------
  const handleAssignPending = useCallback((speakerName: string) => {
    if (!pendingSelection) return;
    const newRangeId = crypto.randomUUID();
    const next = addOrReplaceRange(ranges, {
      id: newRangeId,
      startOffset: pendingSelection.startOffset,
      endOffset: pendingSelection.endOffset,
      speaker: speakerName,
    });
    updateRangesAndSave(next);
    setPendingSelection(null);
    if (!isMobile) setSelectedRangeId(newRangeId);
  }, [pendingSelection, ranges, updateRangesAndSave, isMobile]);

  const handleAddSpeaker = useCallback((name: string) => {
    if (speakers.some((s) => s.speaker.toLowerCase() === name.toLowerCase())) return;
    // Fallback voice — prefer an ElevenLabs voice not yet used in this section.
    const used = new Set(speakers.map((s) => s.voice));
    const voice = ELEVENLABS_VOICE_IDS.find((v) => !used.has(v)) ?? ELEVENLABS_VOICE_IDS[0];
    updateSpeakersAndSave([...speakers, { speaker: name, voice }]);
  }, [speakers, updateSpeakersAndSave]);

  const handleRemoveSpeaker = useCallback((name: string) => {
    if (name === 'Narrator') return;
    const newRanges = ranges.filter((r) => r.speaker !== name);
    const newSpeakers = speakers.filter((s) => s.speaker !== name);
    setRanges(newRanges);
    setSpeakers(newSpeakers);
    scheduleSave({ speakers: newSpeakers, ranges: newRanges });
  }, [ranges, speakers, scheduleSave]);

  const handleSpeakerVoiceChange = useCallback((speakerName: string, voice: VoiceId) => {
    const next = speakers.map((s) => (s.speaker === speakerName ? { ...s, voice } : s));
    updateSpeakersAndSave(next);
  }, [speakers, updateSpeakersAndSave]);

  const handleUpdateRange = useCallback(
    (id: string, patch: Partial<Omit<VoiceRange, 'id' | 'startOffset' | 'endOffset'>>) => {
      updateRangesAndSave(updateRange(ranges, id, patch));
    },
    [ranges, updateRangesAndSave],
  );

  const handleDeleteRange = useCallback((id: string) => {
    updateRangesAndSave(removeRange(ranges, id));
  }, [ranges, updateRangesAndSave]);

  // ---- Generate -----------------------------------------------------------
  const handleGenerate = useCallback(async () => {
    if (!canGenerate || isGenerating) return;
    setIsGenerating(true);
    setGenError(null);
    try {
      // Ensure latest state is saved before generating
      if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
      const assignments = rangesToAssignments({
        ranges, text: sectionText, speakers, sectionStylePrompt: '', contentHash,
        audioUrl: lastAudioUrl ?? undefined,
      });
      const saveRes = await apiFetch(`/api/voice-assignments/${sectionId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(assignments),
      });
      if (!saveRes.ok) {
        const body = await saveRes.json().catch(() => ({}));
        // errors.validation() returns an object under `error` — extract a
        // readable message instead of throwing "[object Object]".
        const raw = body?.error;
        const msg =
          typeof raw === 'string' ? raw
          : raw?.message ? String(raw.message)
          : `Save failed (HTTP ${saveRes.status})`;
        throw new Error(msg);
      }
      setSavedContentHash(contentHash);

      const res = await apiFetch('/api/exports/section-audio/dialog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sectionId }),
      });
      const json = await res.json();
      if (!res.ok) {
        if (json?.error === 'PREFLIGHT_FAILED' && Array.isArray(json?.errors)) {
          throw new Error(formatPreflightErrors(t, json.errors as PreflightError[]));
        }
        const raw = json?.error;
        const msg =
          typeof raw === 'string' ? raw
          : raw?.message ? String(raw.message)
          : `HTTP ${res.status}`;
        throw new Error(msg);
      }
      setLastAudioUrl(json.data.audioUrl);
      setLastMasteredFileId(json.data.masteredFileId ?? null);
      const quotaInfo = json.quotaInfo;
      if (quotaInfo) {
        toast.successWithQuota(t('voice.toasts.audioGenerated'), quotaInfo);
      } else {
        toast.success(t('voice.toasts.audioGenerated'));
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Generation failed';
      setGenError(msg);
      toast.error(t('voice.sidebar.audioGenerationFailed', { message: msg }));
    } finally {
      setIsGenerating(false);
    }
  }, [canGenerate, isGenerating, ranges, sectionText, speakers, contentHash, lastAudioUrl, sectionId, toast, t]);

  // ---- Render -------------------------------------------------------------
  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 text-text-muted">
        <Loader2 className="h-5 w-5 animate-spin mr-2" /> {t('voice.editor.loading')}
      </div>
    );
  }

  if (!hasAssignments) {
    return (
      <ParseDialogCTA
        parsing={parsing}
        casting={casting}
        castingCount={castingCount}
        error={parseError}
        onParse={handleParse}
        onCast={() => handleCast(false)}
      />
    );
  }

  const audioMediaRef: MediaRef | null = lastMasteredFileId
    ? { kind: 'gdrive', fileId: lastMasteredFileId, cachePolicy: CACHE_POLICIES['audio-master'] }
    : mediaRefFromProxyUrl(lastAudioUrl, 'section-audio');

  const sidebarProps = {
    text: sectionText,
    locale,
    speakers,
    ranges,
    selectedRangeId,
    pendingSelection,
    coverage,
    isGenerating,
    genError,
    audioMediaRef,
    saveState,
    canGenerate,
    estimatedCredits,
    onSpeakerVoiceChange: handleSpeakerVoiceChange,
    onAddSpeaker: handleAddSpeaker,
    onRemoveSpeaker: handleRemoveSpeaker,
    onAssignPending: handleAssignPending,
    onClearPending: () => { setPendingSelection(null); window.getSelection()?.removeAllRanges(); },
    onUpdateRange: handleUpdateRange,
    onDeleteRange: handleDeleteRange,
    onSelectRange: setSelectedRangeId,
    onGenerate: handleGenerate,
    onReparse: handleParse,
    isReparsing: parsing,
  };

  return (
    <div className="flex flex-col h-full bg-surface">
      {isStale && (
        <div className="flex items-center gap-2 p-3 bg-amber-500/10 border-b border-amber-500/30 text-amber-600 dark:text-amber-400 text-sm">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span className="flex-1">
            {t('voice.stale.warning')}
          </span>
          <Button variant="secondary" size="sm" onClick={handleParse} disabled={parsing}>
            {parsing ? t('voice.stale.reparsing') : t('voice.stale.reparse')}
          </Button>
        </div>
      )}

      {/* Mobile-only toolbar: Sidebar Toggle */}
      {isMobile && (
        <div className="flex items-center justify-end px-4 py-2 border-b border-border bg-panel shrink-0 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium border border-border bg-surface text-text-secondary"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" /> {t('voice.mobile.speakersButton')}
          </button>
        </div>
      )}

      <div className="flex flex-1 overflow-hidden">
        <main
          ref={mainRef}
          className="flex-1 overflow-auto"
          style={isMobile && (mobileContextOpen || mobileSidebarOpen)
            ? { paddingBottom: mobileContextOpen ? '52vh' : '72vh' }
            : undefined}
        >
          <VoiceRangeTextPanel
            text={sectionText}
            ranges={ranges}
            speakers={speakers}
            selectedRangeId={selectedRangeId}
            pendingSelection={pendingSelection}
            onSelectRange={(id) => { setSelectedRangeId(id); setPendingSelection(null); }}
            onTextSelect={(sel) => { setPendingSelection(sel); if (sel) setSelectedRangeId(null); }}
            onAssignPending={handleAssignPending}
            onClearPending={() => setPendingSelection(null)}
            onResizeRanges={updateRangesAndSave}
            editMode={true}
            isMobile={isMobile}
          />
        </main>
        {/* Desktop sidebar — hidden on mobile */}
        <aside className="hidden lg:flex w-96 shrink-0 border-l border-border bg-panel overflow-hidden flex-col">
          <VoiceRangeSidebar {...sidebarProps} />
        </aside>
      </div>

      {/* Mobile: contextual sheet (range detail). */}
      {isMobile && mobileContextOpen && (
        <div className="fixed bottom-0 inset-x-0 z-[9980] flex flex-col rounded-t-xl bg-panel border-t border-border shadow-2xl" style={{ height: '50vh' }}>
          <div className="mx-auto mt-2 mb-1 h-1.5 w-12 rounded-full bg-border shrink-0" />
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
            <VoiceRangeSidebar {...sidebarProps} />
          </div>
        </div>
      )}

      {/* Mobile: permanent sidebar sheet (speakers, generate). */}
      {isMobile && mobileSidebarOpen && (
        <div className="fixed bottom-0 inset-x-0 z-[9980] flex flex-col rounded-t-xl bg-panel border-t border-border shadow-2xl" style={{ height: '70vh' }}>
          <div className="flex items-center px-4 pt-2 pb-1 shrink-0">
            <div className="mx-auto h-1.5 w-12 rounded-full bg-border" />
            <button type="button" onClick={() => setMobileSidebarOpen(false)} className="text-xs text-text-muted hover:text-text-primary px-2 py-1">
              {t('voice.mobile.close')}
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
            <VoiceRangeSidebar
              {...sidebarProps}
              selectedRangeId={null}
              pendingSelection={null}
            />
          </div>
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Empty state — Parse CTA
// ---------------------------------------------------------------------------

interface ParseDialogCTAProps {
  parsing: boolean;
  casting: boolean;
  /** Number of adhocSpeakers already in the book's voice_config. 0 → casting required. */
  castingCount: number;
  error: string | null;
  onParse: () => void;
  onCast: () => void;
}

const ParseDialogCTA: React.FC<ParseDialogCTAProps> = ({
  parsing, casting, castingCount, error, onParse, onCast,
}) => {
  const { t } = useTranslation();
  const hasCasting = castingCount > 0;
  return (
    <div className="flex flex-col items-center justify-center h-full py-16 px-8 text-center">
      <Sparkles className="h-12 w-12 text-accent-violet mb-4" />
      <h3 className="text-text-primary text-lg font-bold mb-2">{t('voice.parseDialogCTA.title')}</h3>
      <p className="text-text-muted max-w-md mb-6">
        {t('voice.parseDialogCTA.description')}
      </p>
      {!hasCasting && (
        <div className="mb-4 max-w-md text-sm text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/30 rounded-md p-3">
          <strong>{t('voice.parseDialogCTA.castWarningStrong')}</strong> {t('voice.parseDialogCTA.castWarningBody')}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button
          variant={hasCasting ? 'secondary' : 'cta'}
          size="md"
          onClick={onCast}
          disabled={casting || parsing}
          title={hasCasting ? t('voice.parseDialogCTA.recastTooltip', { count: castingCount }) : undefined}
        >
          {casting ? (
            <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> {t('voice.parseDialogCTA.castingRunning')}</>
          ) : hasCasting ? (
            <><Users className="h-4 w-4 mr-2" /> {t('voice.parseDialogCTA.recastButton', { count: castingCount })}</>
          ) : (
            <><Users className="h-4 w-4 mr-2" /> {t('voice.parseDialogCTA.castButton')}</>
          )}
        </Button>
        <Button
          variant="cta"
          size="md"
          onClick={onParse}
          disabled={parsing || casting || !hasCasting}
          title={!hasCasting ? t('voice.parseDialogCTA.mustCastFirst') : undefined}
        >
          {parsing ? (
            <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> {t('voice.parseDialogCTA.parseRunning')}</>
          ) : (
            <><Sparkles className="h-4 w-4 mr-2" /> {t('voice.parseDialogCTA.parseButton')}</>
          )}
        </Button>
      </div>
      {error && (
        <div className="mt-4 text-sm text-red-500 max-w-md">
          {error}
        </div>
      )}
    </div>
  );
};
