/**
 * AdventureGameShell — Full-screen in-game layout.
 *
 * Top-level client component for /adventure/[adventureId]. Composes:
 *   - Header (book title, restart, TTS toggle placeholder)
 *   - Avatar badge row (NPCs in current location)
 *   - SceneText area (LLM narration log)
 *   - VerbBar (6 verb buttons) + target picker
 *   - Side panel: Inventory + Knowledge tabs (desktop sidebar / mobile bottom drawer)
 */
'use client';

import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  MessageCircle,
  Hand,
  Gift,
  Wrench,
  Dice5,
  RotateCcw,
  Backpack,
  Brain,
  Loader2,
  AlertCircle,
  Lock,
  Map as MapIcon,
  MapPin,
  Mic,
  MicOff,
} from 'lucide-react';
import { useAdventureSession } from '@/lib/hooks/adventure/useAdventureSession';
import { useAdventureSfx } from '@/lib/hooks/adventure/useAdventureSfx';
import { useAdventureMusic } from '@/lib/hooks/adventure/useAdventureMusic';
import { useAudioPreferences } from '@/lib/hooks/adventure/useAudioPreferences';
import { useAdventureMapLayout } from '@/lib/hooks/adventure/useAdventureMapLayout';
import { DiceOverlay } from '@/components/adventure/DiceOverlay';
import { TravelOverlay } from '@/components/adventure/TravelOverlay';
import { AdventureAvatar } from '@/components/adventure/AdventureAvatar';
import { AdventureIntroSequence } from '@/components/adventure/AdventureIntroSequence';
import { InteractiveNarration } from '@/components/adventure/InteractiveNarration';
import { AtelierBottomSheet } from '@/components/adventure/AtelierBottomSheet';
import {
  LinedPaperBG,
  NpcChip,
  LocationPill,
  WegeBar,
  VerbStampTray,
  type VerbStampEntry,
  type WegeBarEntry,
} from '@/design-system/atelier';
import { AudioControlsPopover } from '@/components/adventure/AudioControlsPopover';
import { HintLampButton } from '@/components/adventure/HintLampButton';
import { TabButton, InventoryList, KnowledgeList } from '@/components/adventure/AdventurePanelLists';
import { MiniGameOverlay, type MiniGameContext } from '@/components/adventure/minigames/MiniGameOverlay';
import { getMinigameConfigByContextId } from '@/lib/services/adventure/minigames/getMinigameConfigByContextId';
import type { MinigameMarkerContextType } from '@/lib/services/adventure/inlineMentions';
import { MINIGAME_REGISTRY } from '@/lib/services/adventure/minigames/pool';
import { bookTypeToAgeBucket } from '@/lib/services/adventure/musicRegistry';
import type {
  Verb,
  AdventureLocation,
  AdventureNPC,
  AdventureItem,
  KnowledgeFact,
  TurnEvent,
  MiniGameConfig,
  MiniGameResult,
  LocaleString,
} from '@/shared/types/adventure.types';
import { PLAYER_SELF_TARGET_ID, isNoTargetVerb } from '@/shared/types/adventure.types';

const VERB_META: Record<Verb, { icon: React.ComponentType<{ className?: string }>; key: string; defaultLabel: string }> = {
  LOOK:  { icon: Eye,           key: 'adventure.game.verbs.look',  defaultLabel: 'Schau an' },
  TALK:  { icon: MessageCircle, key: 'adventure.game.verbs.talk',  defaultLabel: 'Sprich mit' },
  TAKE:  { icon: Hand,          key: 'adventure.game.verbs.take',  defaultLabel: 'Nimm' },
  GIVE:  { icon: Gift,          key: 'adventure.game.verbs.give',  defaultLabel: 'Gib' },
  USE:   { icon: Wrench,        key: 'adventure.game.verbs.use',   defaultLabel: 'Nutze' },
  DARE:  { icon: Dice5,         key: 'adventure.game.verbs.dare',  defaultLabel: 'Wage es' },
};

const VERBS: Verb[] = ['LOOK', 'TALK', 'TAKE', 'GIVE', 'USE', 'DARE'];

export function AdventureGameShell({ adventureId }: { adventureId: string }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const uiLocale: 'de' | 'en' = i18n.language?.startsWith('en') ? 'en' : 'de';
  const {
    isLoading,
    error,
    adventure,
    session,
    bookType,
    isProcessing,
    lastTurnEvents,
    takeAction,
    takeMoveAction,
    restart,
    consumeTravelAnimatedTo,
  } = useAdventureSession(adventureId);

  // Shared audio prefs (localStorage-backed) — drives both SFX volume/mute
  // and music volume/mute via the AudioControlsPopover.
  const audioPrefs = useAudioPreferences();
  const sfx = useAdventureSfx(audioPrefs.prefs);
  const adventureGenre = adventure?.skeleton?.adventureGenre ?? null;
  const musicAgeBucket = useMemo(() => bookTypeToAgeBucket(bookType), [bookType]);
  const music = useAdventureMusic({
    genre: adventureGenre,
    ageBucket: musicAgeBucket,
    prefs: audioPrefs.prefs,
  });
  const musicFadeInTriggeredRef = useRef(false);

  const [activeTab, setActiveTab] = useState<'inventory' | 'knowledge'>('inventory');
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [selectedVerb, setSelectedVerb] = useState<Verb | null>(null);
  // `introComplete` gates verb-bar + avatars + pills until the AdventureIntroSequence
  // animation finishes. Auto-true when no intro is going to render (resume case
  // with turnLog entries, or legacy skeleton without intro).
  const [introComplete, setIntroComplete] = useState(false);
  const [diceState, setDiceState] = useState<{
    open: boolean;
    raw: number;
    level: 'fail' | 'partial' | 'success';
  }>({ open: false, raw: 0, level: 'partial' });
  const [travelState, setTravelState] = useState<{
    open: boolean;
    fromId: string;
    toId: string;
  } | null>(null);
  // Mini-Game overlay state — set when a DARE on Interactable / playerSelf /
  // Combat-Beat has kind:'minigame'. Player plays in the overlay; on resolve
  // we call takeAction with the outcome.
  const [miniGameOverlay, setMiniGameOverlay] = useState<{
    config: MiniGameConfig;
    pendingAction: { verb: Verb; targetId?: string; secondaryTargetId?: string };
  } | null>(null);
  const processedEventBatchRef = useRef<TurnEvent[] | null>(null);
  const sceneEndRef = useRef<HTMLDivElement | null>(null);
  const previousLocationIdRef = useRef<string | null>(null);

  // Pre-compute map layout in the background so the first travel is instant.
  // Cache lives at module level (`useAdventureMapLayout`); subsequent mounts
  // reuse the same promise.
  useAdventureMapLayout(adventureId, adventure?.skeleton ?? null);

  // React to new turn events: open dice overlay, play SFX, fade music out on
  // adventure end + play win/fail sting.
  useEffect(() => {
    if (!lastTurnEvents.length) return;
    if (processedEventBatchRef.current === lastTurnEvents) return;
    processedEventBatchRef.current = lastTurnEvents;

    for (const e of lastTurnEvents) {
      if (e.type === 'rollResult') {
        setDiceState({ open: true, raw: e.result, level: e.level });
        sfx.play('dice');
      } else if (e.type === 'sfx') {
        sfx.play(e.key);
      } else if (e.type === 'inventoryAdd') {
        sfx.play('item_pickup');
      } else if (e.type === 'adventureEnded') {
        music.fadeOut();
        sfx.play(e.outcome === 'won' ? 'success' : 'failure');
      }
    }
  }, [lastTurnEvents, sfx, music]);

  // First-mount music fade-in. Triggered once the skeleton (and thus the
  // adventureGenre) is available — useAdventureMusic has by then resolved
  // and started the BGM `<audio>` element at volume 0.
  useEffect(() => {
    if (musicFadeInTriggeredRef.current) return;
    if (!adventureGenre || !music.isReady) return;
    musicFadeInTriggeredRef.current = true;
    music.fadeIn();
  }, [adventureGenre, music]);

  const skeleton = adventure?.skeleton ?? null;
  const state = session?.state ?? null;

  const currentLocation = useMemo<AdventureLocation | null>(() => {
    if (!skeleton || !state) return null;
    return skeleton.locations.find((l) => l.id === state.currentLocationId) ?? null;
  }, [skeleton, state]);

  const npcsInLocation = useMemo<AdventureNPC[]>(() => {
    if (!skeleton || !currentLocation) return [];
    return skeleton.npcs.filter((n) => currentLocation.npcIds.includes(n.id));
  }, [skeleton, currentLocation]);

  // Connection-Bar targets: direct neighbors + jump-to-visited locations.
  // Each entry knows whether it's locked behind a beat-gate so the UI
  // can render the lock state without separate lookups.
  const connectionTargets = useMemo(() => {
    if (!skeleton || !currentLocation || !state) return [];
    const visited = new Set(state.visitedLocations ?? []);
    const direct = new Set(currentLocation.connectionIds);
    const candidateIds = new Set<string>([
      ...currentLocation.connectionIds,
      ...visited,
    ]);
    candidateIds.delete(currentLocation.id);
    return Array.from(candidateIds)
      .map((id) => skeleton.locations.find((l) => l.id === id))
      .filter((l): l is AdventureLocation => !!l)
      .map((l) => ({
        location: l,
        isDirect: direct.has(l.id),
        isVisited: visited.has(l.id),
        isLocked: !!l.requiredBeatId && l.requiredBeatId > state.currentBeatId,
      }))
      .sort((a, b) => Number(b.isDirect) - Number(a.isDirect));
  }, [skeleton, currentLocation, state]);

  const inventory = useMemo<AdventureItem[]>(() => {
    if (!skeleton || !state) return [];
    return skeleton.items.filter((i) => state.inventory.includes(i.id));
  }, [skeleton, state]);

  // Auto-scroll the scene area to the end whenever a new turn-log entry
  // arrives or while a turn is in flight (so the processing indicator
  // stays visible).
  useEffect(() => {
    sceneEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [state?.turnLog.length, isProcessing]);

  // Detect OS-level reduced-motion preference once on mount. Travel-Overlay
  // is exactly the kind of motion (animated character travelling across the
  // map) that can trigger motion-sickness for affected users — when set,
  // skip the overlay and let the location change instantly.
  const prefersReducedMotion = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  // Trigger Travel-Overlay when currentLocationId changes. Sequenced behind
  // DiceOverlay (a DARE turn can emit both rollResult + locationChange in
  // the same event batch — without sequencing the two modals would stack).
  // `previousLocationIdRef` is updated only once we actually decide whether
  // to show / skip the overlay, so the source-id survives a paused window
  // while dice is open.
  useEffect(() => {
    const current = state?.currentLocationId;
    if (!current) return;
    if (diceState.open) return; // wait — effect re-runs when dice closes

    // Map-handoff: if the sibling Map route just played the same A→B
    // animation, skip ours. Read-and-clear so the flag never affects a
    // later legitimate transition. Done BEFORE the previous-id check so
    // we also accept the consume on first-mount (previous=null) — the
    // flag is the single source of truth for "Map already handled this".
    const handedOff = consumeTravelAnimatedTo();
    if (handedOff === current) {
      previousLocationIdRef.current = current;
      return;
    }

    const previous = previousLocationIdRef.current;
    if (!previous || previous === current) {
      previousLocationIdRef.current = current;
      return;
    }
    previousLocationIdRef.current = current;
    if (prefersReducedMotion) return;
    setTravelState({ open: true, fromId: previous, toId: current });
  }, [
    state?.currentLocationId,
    prefersReducedMotion,
    diceState.open,
    consumeTravelAnimatedTo,
  ]);

  // Auto-resolve introComplete when no intro will render: turnLog has entries
  // (resume mid-game) OR skeleton has no intro field (legacy build / soft-fail).
  // Effect runs whenever the session loads or transitions out of empty-state.
  useEffect(() => {
    if (!session || !adventure?.skeleton) return;
    const turnLogLength = session.state.turnLog.length;
    const hasIntro = !!adventure.skeleton.intro;
    if (turnLogLength > 0 || !hasIntro) {
      setIntroComplete(true);
    }
  }, [session, adventure?.skeleton]);

  // Stable callback for AdventureIntroSequence — inline arrows would create
  // a new reference on every parent re-render and (despite the child's
  // ref-stabilised effect) keep the prop churning. Stable identity also
  // satisfies React DevTools' "why-did-you-render" checks.
  const handleIntroComplete = useCallback(() => {
    setIntroComplete(true);
  }, []);

  // Lock pills, verbs and NPC/item clicks while travel animation is playing
  // OR while the intro sequence is animating in. `!introComplete` keeps the
  // verb bar disabled during the first ~3 seconds after fresh start.
  const interactionLocked = isProcessing || !!travelState?.open || !introComplete;

  // Pick one spinner line per processing spin. Memoised on `isProcessing`
  // so the line stays stable for the whole spin and only re-rolls when
  // a new turn begins (false → true transition triggers a fresh pick).
  const spinnerLine = useMemo(() => {
    if (!isProcessing) return '';
    const pool = t('adventure.game.thinking_pool', {
      returnObjects: true,
    }) as unknown;
    const list = Array.isArray(pool) && pool.length > 0
      ? (pool as string[])
      : ['Die Geschichte überlegt …'];
    return list[Math.floor(Math.random() * list.length)];
  }, [isProcessing, t]);

  // Mini-Game context (resolveFactText / resolveItemName / resolveVoodooDistractors)
  // — skeleton-backed lookups for Class C games (deduction, voodoo-recipe).
  const miniGameContext: MiniGameContext = useMemo(() => {
    const factById = new Map<string, LocaleString>();
    state?.knowledgeGained.forEach((k) => factById.set(k.id, k.summary));
    const itemById = new Map<string, LocaleString>();
    skeleton?.items.forEach((i) => itemById.set(i.id, i.name));

    return {
      resolveFactText: (id) => factById.get(id) ?? null,
      resolveItemName: (id) => itemById.get(id) ?? null,
      resolveVoodooDistractorItemIds: (correctIds, count) => {
        if (!skeleton) return [];
        const correctSet = new Set(correctIds);
        const pool = skeleton.items
          .map((i) => i.id)
          .filter((id) => !correctSet.has(id));
        // Stable: take first N from the pool (production deterministic enough).
        // build-LLM picks from reachable-by-this-beat already, so the full
        // skeleton.items list is a reasonable upper bound here.
        return pool.slice(0, count);
      },
    };
  }, [skeleton, state?.knowledgeGained]);

  // Dispatch a player action — forwards to takeAction. Minigame DAREs no
  // longer pre-detect here: the server emits a pre-game narration with
  // a `[[minigame:<type>:<id>|…]]` inline-marker on the first DARE, and
  // the modal opens locally only after the player clicks the marker
  // (see handleMinigameMarkerClick).
  const dispatchAction = (verb: Verb, targetId?: string, secondaryTargetId?: string) => {
    void takeAction(verb, targetId, secondaryTargetId);
  };

  // Player clicked a minigame inline-marker in the narration. Resolves
  // the config locally from the skeleton + opens the overlay. Music
  // duck happens here (not in dispatchAction) — the player is committing
  // to the minigame at this point, not yet at the verb-pick step.
  const handleMinigameMarkerClick = (
    contextType: MinigameMarkerContextType,
    contextId: string,
  ) => {
    if (!skeleton) return;
    const match = getMinigameConfigByContextId(skeleton, contextType, contextId);
    if (!match) return; // stale marker (e.g. dare removed) — graceful no-op
    const skill = MINIGAME_REGISTRY[match.minigame.kind]?.skillType;
    if (skill) {
      music.duckAndPlayMinigame(skill);
    }
    setMiniGameOverlay({
      config: match.minigame,
      pendingAction: { verb: 'DARE', targetId: match.resolvedTargetId },
    });
  };

  const handleMiniGameResolve = (result: MiniGameResult) => {
    const overlay = miniGameOverlay;
    setMiniGameOverlay(null);
    if (!overlay) return;
    music.endMinigame();
    // Cancel = player bailed before committing to a real attempt. No server
    // roundtrip, no turn appended — the pre-game retry marker from the
    // previous turn stays clickable, so the chat doesn't grow on each bail.
    if (result.outcome === 'cancel') return;
    const { verb, targetId, secondaryTargetId } = overlay.pendingAction;
    void takeAction(verb, targetId, secondaryTargetId, result.outcome);
  };

  // When the user picks an NPC after selecting a verb, dispatch the action
  // with the NPC as targetId. Reset the verb selection so a follow-up click
  // doesn't accidentally dispatch a second time.
  const handleTargetNpc = (npcId: string) => {
    if (!selectedVerb) return;
    dispatchAction(selectedVerb, npcId);
    setSelectedVerb(null);
  };

  // Player clicks their own avatar — dispatch with the well-known sentinel
  // so turnEngine.resolveTarget routes through the Self branch (LOOK/TALK/
  // DARE/USE handled in code, TAKE/GIVE blocked).
  const handleTargetSelf = () => {
    if (!selectedVerb) return;
    dispatchAction(selectedVerb, PLAYER_SELF_TARGET_ID);
    setSelectedVerb(null);
  };

  const handleTargetItem = (itemId: string) => {
    if (!selectedVerb) return;
    if (selectedVerb !== 'TAKE' && selectedVerb !== 'USE' && selectedVerb !== 'GIVE') {
      // For verbs that don't take an item as target, just clear selection.
      setSelectedVerb(null);
      return;
    }
    dispatchAction(selectedVerb, itemId);
    setSelectedVerb(null);
  };

  // Player-Self avatar — only render when the skeleton ships a playerSelf
  // block. TAKE / GIVE are nonsensical on self → render
  // disabled when one of those verbs is currently selected.
  const playerSelfData = skeleton?.playerSelf;
  const selfTargetDisabled =
    selectedVerb === 'TAKE' || selectedVerb === 'GIVE';

  const knowledge = useMemo<KnowledgeFact[]>(() => {
    return state?.knowledgeGained ?? [];
  }, [state]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-panel">
        <Loader2 className="h-8 w-8 animate-spin text-violet-500" />
      </div>
    );
  }

  if (error || !adventure || !session) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-panel p-8 text-center">
        <AlertCircle className="h-10 w-10 text-red-500 mb-3" />
        <h1 className="text-lg font-semibold text-text-primary mb-2">
          {t('adventure.errors.session_load_failed', 'Spielstand konnte nicht geladen werden.')}
        </h1>
        <p className="text-sm text-text-secondary mb-4">{error ?? 'Unknown error'}</p>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 rounded-md bg-violet-500 text-white px-3 py-1.5 text-sm font-medium hover:bg-violet-600 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          {t('common.back', 'Zurück')}
        </Link>
      </div>
    );
  }

  // Now skeleton + state guaranteed (guard explicit so TS narrows)
  if (!state || !skeleton) {
    return null;
  }
  const title = adventure.title?.de ?? adventure.title?.en ?? 'Adventure';

  // Verb click handler (same logic as the mock/old variant — a double tap
  // dispatches no-target verbs or routes TALK to self).
  const handleVerbClick = (verb: Verb) => {
    if (selectedVerb === verb) {
      if (verb === 'TALK') {
        dispatchAction(verb, PLAYER_SELF_TARGET_ID);
        setSelectedVerb(null);
      } else if (isNoTargetVerb(verb)) {
        dispatchAction(verb);
        setSelectedVerb(null);
      }
    } else {
      setSelectedVerb(verb);
    }
  };

  // Verb stamp entries — initial + label from i18n.
  const verbStampEntries: VerbStampEntry[] = VERBS.map((verb) => {
    const meta = VERB_META[verb];
    const label = t(meta.key, meta.defaultLabel);
    const initial = label.trim().charAt(0).toUpperCase() || verb.charAt(0);
    return {
      id: verb,
      initial,
      label,
      active: selectedVerb === verb,
      disabled: interactionLocked,
      onClick: () => handleVerbClick(verb),
      ariaLabel: label,
    };
  });

  const verbBarContent = <VerbStampTray verbs={verbStampEntries} />;

  return (
    <div
      className="h-[100dvh] overflow-hidden flex flex-col relative"
      style={{ background: '#f3e8c7' }}
    >
      {/* Atelier paper background — amber ruled lines, burgundy margin line,
          punched holes on the left edge. Sits beneath everything. Desktop gets
          the same paper for now (the sidebar stays functional; there is no
          dedicated desktop mock). */}
      <LinedPaperBG topOffset={48} />

      {/* Header */}
      <header
        className="flex items-center gap-1 px-2 py-1.5 z-10 flex-shrink-0 relative"
        style={{
          background: 'transparent',
        }}
      >
        <button
          type="button"
          onClick={() => {
            // `document.referrer` doesn't update on Next.js SPA navigation
            // (Link → router.push uses history.pushState only). The previous
            // referrer-startsWith check almost always failed for users who
            // entered via the Whiteboard → ExportSheet → Adventure flow and
            // sent them to /dashboard instead of back. history.length > 1 is
            // enough here: direct URL hits land at length=1, in-app nav has
            // a stack entry to pop back to.
            if (typeof window !== 'undefined' && window.history.length > 1) {
              router.back();
            } else {
              router.push('/dashboard');
            }
          }}
          className="flex-shrink-0 rounded p-1.5 hover:bg-highlight-hover transition-colors"
          aria-label={t('common.back', 'Zurück')}
        >
          <ArrowLeft className="h-5 w-5" style={{ color: 'var(--color-violet-ink)' }} />
        </button>
        <h1
          className="flex-1 min-w-0 truncate px-1"
          style={{
            fontFamily: 'Lora, Georgia, serif',
            fontStyle: 'italic',
            fontWeight: 500,
            fontSize: 17,
            color: 'var(--color-text-primary)',
          }}
        >
          {title}
        </h1>
        <HintLampButton
          skeleton={adventure?.skeleton ?? null}
          state={session?.state ?? null}
        />
        <Link
          href={`/adventure/${adventureId}/map`}
          className="flex-shrink-0 rounded p-1.5 text-text-muted hover:bg-highlight-hover transition-colors"
          aria-label={t('adventure.game.open_map', 'Karte öffnen')}
        >
          <MapIcon className="h-5 w-5" />
        </Link>
        <AudioControlsPopover />
        <button
          type="button"
          onClick={() => setTtsEnabled((v) => !v)}
          className={`flex-shrink-0 rounded p-1.5 transition-colors ${
            ttsEnabled ? 'text-violet-500 bg-violet-500/10' : 'text-text-muted hover:bg-highlight-hover'
          }`}
          aria-label={t('adventure.game.tts_toggle', 'Vorlesen')}
        >
          {ttsEnabled ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
        </button>
        <button
          type="button"
          onClick={restart}
          disabled={isProcessing}
          className="flex-shrink-0 rounded p-1.5 text-text-muted hover:bg-highlight-hover transition-colors disabled:opacity-40"
          aria-label={t('adventure.game.restart_button', 'Neustart')}
        >
          <RotateCcw className="h-5 w-5" />
        </button>
      </header>

      {/* Recovery banner — visible while the player needs to interact with
          the activated recovery interactables in the current beat (triggered
          by a fail on the single dice-DARE per adventure). Auto-clears when
          activeRecoveryInteractableIds is empty / state advances. */}
      {state?.activeRecoveryInteractableIds && state.activeRecoveryInteractableIds.length > 0 && (
        <div className="bg-amber-500/20 border-y border-amber-500/50 px-4 py-2 text-center text-sm font-medium text-amber-200 animate-pulse relative z-[1]">
          ⚠️ {t('adventure.minigames.common.recoveryBanner')}
        </div>
      )}

      {/* Avatar badges + Scene area + Side panel */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 relative z-[1]">
        <main className="flex-1 flex flex-col min-h-0">
          {/* Sticky top group on mobile: avatar row + location pills stay
              pinned below the header while the chat scrolls. Desktop falls
              back to `lg:static` because the whole game fits in 100vh
              without page-scroll. `top-12` = 48px = header height. */}
          <div
            className="sticky top-12 z-20 lg:static"
            style={{ background: 'transparent' }}
          >
          {/* NPC chip row (Atelier) — player self first (when skeleton.playerSelf
              exists), then the NPCs at the current location. Self is clickable for
              LOOK/TALK/DARE/USE; TAKE/GIVE render disabled. */}
          {(playerSelfData || npcsInLocation.length > 0) && (
            <div
              className="flex items-center gap-1.5 overflow-x-auto py-2"
              style={{
                paddingLeft: 56,
                paddingRight: 16,
              }}
            >
              {selectedVerb && (
                <span
                  className="shrink-0 pr-2"
                  style={{
                    fontFamily: 'Lora, Georgia, serif',
                    fontStyle: 'italic',
                    fontSize: 11.5,
                    color: 'var(--color-violet-ink)',
                  }}
                >
                  {t('adventure.game.pick_target', 'Wähle ein Ziel:')}
                </span>
              )}
              {playerSelfData && (
                <NpcChip
                  key="player-self"
                  id={PLAYER_SELF_TARGET_ID}
                  name={
                    (playerSelfData.name?.[uiLocale] ??
                      playerSelfData.name?.de ??
                      playerSelfData.name?.en ??
                      'Du') + ` (${t('adventure.game.you_label', 'Du')})`
                  }
                  isSelf
                  onClick={
                    selectedVerb && !selfTargetDisabled ? handleTargetSelf : undefined
                  }
                  disabled={interactionLocked || selfTargetDisabled}
                />
              )}
              {npcsInLocation.map((npc) => (
                <NpcChip
                  key={npc.id}
                  id={npc.id}
                  name={npc.name?.[uiLocale] ?? npc.name?.de ?? npc.name?.en ?? npc.id}
                  onClick={
                    selectedVerb ? () => handleTargetNpc(npc.id) : undefined
                  }
                  disabled={interactionLocked}
                />
              ))}
            </div>
          )}

          </div>

          {/* Scene text */}
          <div
            className="flex-1 overflow-y-auto space-y-3"
            style={{
              paddingLeft: 56,
              paddingRight: 20,
              paddingTop: 12,
              paddingBottom: 16,
            }}
          >
            {/* Location header — hidden while the intro animation plays
                (intro handles its own setting in the opening block). */}
            {currentLocation && (state.turnLog.length > 0 || !skeleton.intro || introComplete) && (
              <div className="text-sm text-text-secondary italic">
                {currentLocation.description?.de ?? currentLocation.description?.en ?? ''}
              </div>
            )}
            {/* Intro stays pinned above the turn-log once it's been animated
                — players keep the narrative framing as reference. The child
                renders the static (non-animated) form when `instant` is true.
                Legacy fallback (no skeleton.intro) only shows on the empty
                state, because the beat-summary is not meant to persist. */}
            {skeleton.intro ? (
              <AdventureIntroSequence
                intro={skeleton.intro}
                locale={uiLocale}
                onComplete={handleIntroComplete}
                instant={introComplete}
              />
            ) : state.turnLog.length === 0 ? (
              <div className="text-text-primary whitespace-pre-wrap">
                {(() => {
                  const beat = skeleton?.beats.find((b) => b.id === state.currentBeatId);
                  return beat
                    ? beat.summary?.de ?? beat.summary?.en ?? ''
                    : '';
                })()}
              </div>
            ) : null}
            {state.turnLog.length > 0 && (
              state.turnLog.map((entry, i) => (
                <InteractiveNarration
                  key={i}
                  text={entry.narrationSnippet}
                  newlyUnlockedLocations={entry.newlyUnlockedLocations}
                  skeleton={skeleton}
                  locale={uiLocale}
                  turnLocationId={entry.locationId}
                  currentLocationId={state.currentLocationId}
                  selectedVerb={selectedVerb}
                  disabled={interactionLocked}
                  onEntityClick={(entityId) => {
                    if (!selectedVerb) return;
                    dispatchAction(selectedVerb, entityId);
                    setSelectedVerb(null);
                  }}
                  onLocationHintClick={(locationId) => {
                    void takeMoveAction(locationId);
                  }}
                  onMinigameMarkerClick={handleMinigameMarkerClick}
                />
              ))
            )}
            {isProcessing && (
              <div className="flex items-center gap-2 text-text-muted italic">
                <Loader2 className="h-4 w-4 animate-spin text-violet-500" />
                <span>{spinnerLine}</span>
              </div>
            )}
            <div ref={sceneEndRef} />
          </div>

          {/* Location pill + "Wege" (paths) bar — positioned at the BOTTOM as in
              the mock, directly above the verb tray. `borderTop: dotted` separates
              it from the narration. */}
          {currentLocation && (
            <div
              className="flex items-baseline gap-2 overflow-x-auto py-2 flex-wrap flex-shrink-0"
              style={{
                paddingLeft: 56,
                paddingRight: 16,
              }}
            >
              {(() => {
                const currentName =
                  currentLocation.name?.[uiLocale] ??
                  currentLocation.name?.de ??
                  currentLocation.name?.en ??
                  currentLocation.id;
                const noTargetActive = isNoTargetVerb(selectedVerb);
                if (noTargetActive) {
                  const actionKey =
                    selectedVerb === 'LOOK'
                      ? 'adventure.game.look_around_here'
                      : 'adventure.game.dare_here';
                  const actionFallback =
                    selectedVerb === 'LOOK' ? 'Sieh dich hier um' : 'Wage es hier';
                  const actionLabel = t(actionKey, actionFallback);
                  return (
                    <LocationPill
                      name={currentName}
                      pulse
                      actionLabel={actionLabel}
                      onClick={() => {
                        if (!selectedVerb) return;
                        dispatchAction(selectedVerb);
                        setSelectedVerb(null);
                      }}
                      disabled={interactionLocked}
                    />
                  );
                }
                return <LocationPill name={currentName} />;
              })()}
              {connectionTargets.length > 0 && !isNoTargetVerb(selectedVerb) && (
                <WegeBar
                  label={t('adventure.game.go_to', 'Wege:')}
                  entries={connectionTargets.map<WegeBarEntry>(
                    ({ location, isLocked, isVisited, isDirect }) => {
                      const name =
                        location.name?.[uiLocale] ??
                        location.name?.de ??
                        location.name?.en ??
                        location.id;
                      return {
                        id: location.id,
                        name,
                        locked: isLocked,
                        isVisited,
                        isDirect,
                        lockedHint: isLocked
                          ? t(
                              'adventure.game.location_locked',
                              'Erst nach Beat {{n}} verfügbar',
                              { n: location.requiredBeatId },
                            )
                          : isVisited && !isDirect
                            ? t('adventure.game.jump_to_known', 'Bekannter Ort — Sprung')
                            : name,
                        onClick: () => takeMoveAction(location.id),
                        disabled: interactionLocked,
                      };
                    },
                  )}
                />
              )}
            </div>
          )}

          {/* Verb stamp tray (desktop only — mobile renders it separately below,
              directly above the Atelier sheet). */}
          <div className="hidden lg:block px-3 pb-3 pt-2">{verbBarContent}</div>
        </main>

        {/* Side panel — desktop only (mobile uses AdventureBottomPanel below) */}
        <aside className="hidden lg:block lg:border-l border-border bg-panel lg:w-80 flex-shrink-0">
          <div className="flex border-b border-border">
            <TabButton
              active={activeTab === 'inventory'}
              onClick={() => setActiveTab('inventory')}
              icon={<Backpack className="h-4 w-4" />}
              label={t('adventure.game.panels.inventory', 'Inventar')}
              count={inventory.length}
            />
            <TabButton
              active={activeTab === 'knowledge'}
              onClick={() => setActiveTab('knowledge')}
              icon={<Brain className="h-4 w-4" />}
              label={t('adventure.game.panels.knowledge', 'Was du weißt')}
              count={knowledge.length}
            />
          </div>
          <div className="p-3 max-h-[calc(100vh-160px)] overflow-y-auto">
            {activeTab === 'inventory' ? (
              <InventoryList
                items={inventory}
                onPickItem={selectedVerb ? handleTargetItem : undefined}
                disabled={interactionLocked}
              />
            ) : (
              <KnowledgeList facts={knowledge} />
            )}
          </div>
        </aside>
      </div>

      {/* Mobile-only verb stamp tray — directly above the Atelier sheet. */}
      <div className="lg:hidden flex-shrink-0 px-3 pb-2 pt-1.5 relative z-[1]">
        {verbBarContent}
      </div>

      {/* Mobile bottom sheet — collapsible Atelier-Sheet with tabs and
          item/knowledge list. Sibling of the flex-1 area so it can shrink the
          chat area via the outer flex-col when expanded (Push-behavior). */}
      <AtelierBottomSheet
        activeTab={activeTab}
        onTabChange={setActiveTab}
        inventory={inventory}
        knowledge={knowledge}
        selectedVerb={selectedVerb}
        interactionLocked={interactionLocked}
        onPickItem={handleTargetItem}
      />

      {/* Dice overlay (full-screen modal during DARE/COMBAT) */}
      <DiceOverlay
        open={diceState.open}
        raw={diceState.raw}
        level={diceState.level}
        onComplete={() => setDiceState((s) => ({ ...s, open: false }))}
      />

      {/* Travel overlay — player pin animated on the parchment map along
          edgePath from the source location to the destination, with a footprint
          trail. Triggered by the useEffect above (currentLocationId delta). */}
      {travelState && skeleton && state && (
        <TravelOverlay
          open={travelState.open}
          fromLocationId={travelState.fromId}
          toLocationId={travelState.toId}
          adventureId={adventureId}
          skeleton={skeleton}
          state={state}
          locale={uiLocale}
          sfx={sfx}
          onComplete={() => setTravelState(null)}
        />
      )}

      {/* Mini-Game overlay — opens when a DARE with kind:'minigame' is
          dispatched. Player plays the game; resolution forwards the
          outcome to takeAction via handleMiniGameResolve. */}
      {miniGameOverlay && (
        <MiniGameOverlay
          config={miniGameOverlay.config}
          onResolve={handleMiniGameResolve}
          context={miniGameContext}
        />
      )}
    </div>
  );
}

