'use client';

/**
 * MiniGameOverlay
 *
 * Modal overlay that hosts the active mini-game. Two-phase lifecycle:
 *   - 'intro'   → MiniGameIntroScreen (title + how-to-play + start button)
 *   - 'playing' → MiniGameRenderer dispatches to the kind-specific game
 *
 * Emits the player's final result via `onResolve`. Sibling to DiceOverlay
 * (which still handles the rare dice-DARE moments).
 *
 * Supports 30 mini-games as of Welle 2a (10 original + 20 new).
 */

import { useMemo, useState } from 'react';
import { MiniGameIntroScreen } from './MiniGameIntroScreen';
import { stripMentionMarkers } from '@/lib/services/adventure/inlineMentions';
import { SimonSaysGame } from './SimonSaysGame';
import { PendulumStrikeGame } from './PendulumStrikeGame';
import { NumberCrackerGame } from './NumberCrackerGame';
import { WireFixGame } from './WireFixGame';
import { DeductionGame } from './DeductionGame';
import { FrequencyScanGame } from './FrequencyScanGame';
import { ButtonMashGame } from './ButtonMashGame';
import { InsultDuelGame } from './InsultDuelGame';
import { VoodooRecipeGame } from './VoodooRecipeGame';
import { ImperiusResistGame } from './ImperiusResistGame';
import { SwordParryGame } from './SwordParryGame';
import { LockboxDialGame } from './LockboxDialGame';
import { ValvePressureGame } from './ValvePressureGame';
import { RuneTraceGame } from './RuneTraceGame';
import { StealthStepGame } from './StealthStepGame';
import { PipeRoutingGame } from './PipeRoutingGame';
import { CrankPumpGame } from './CrankPumpGame';
import { CircuitSwitchesGame } from './CircuitSwitchesGame';
import { WordleCipherGame } from './WordleCipherGame';
import { WhisperListenGame } from './WhisperListenGame';
import { SpellDuelGame } from './SpellDuelGame';
import { SwipeJudgementGame } from './SwipeJudgementGame';
import { SequencePuzzleGame } from './SequencePuzzleGame';
import { LiarDetectorGame } from './LiarDetectorGame';
import { ReignsDecisionGame } from './ReignsDecisionGame';
import { MindMeldGame } from './MindMeldGame';
import { CodeWheelGame } from './CodeWheelGame';
import { StressMeterGame } from './StressMeterGame';
import { ContradictionSpotterGame } from './ContradictionSpotterGame';
import { getDifficultyParams as getVoodooParams } from '@/lib/services/adventure/minigames/voodoo-recipe/engine';
import type { MiniGameConfig, MiniGameResult } from '@/shared/types/adventure.minigames.types';
import type { LocaleString } from '@/shared/types/adventure.types';

/**
 * Skeleton-aware lookups needed by Class C games (deduction, voodoo-recipe,
 * contradiction-spotter). Sandbox supplies mock implementations; production
 * AdventureGameShell wires these against the live skeleton.
 */
export interface MiniGameContext {
  /** Resolve a KnowledgeFact id to its display text. Used by 'deduction'. */
  resolveFactText?: (factId: string) => LocaleString | null;
  /** Resolve an Item id to its display name. Used by 'voodoo-recipe'. */
  resolveItemName?: (itemId: string) => LocaleString | null;
  /**
   * Provide distractor item ids for 'voodoo-recipe'. Implementation picks
   * `count` items from skeleton (production: reachable items in current
   * beat minus the correct trio; sandbox: mock pool). Caller deduplicates
   * + filters identity against correctItemIds.
   */
  resolveVoodooDistractorItemIds?: (correctItemIds: readonly string[], count: number) => string[];
  /**
   * Resolve fact options for 'contradiction-spotter'. The contradicting fact
   * id + distractor ids → resolved fact text array.
   */
  resolveContradictionFacts?: (
    contradictingFactId: string,
    distractorFactIds: string[],
  ) => Array<{ id: string; text: LocaleString }>;
}

interface Props {
  config: MiniGameConfig;
  onResolve: (result: MiniGameResult) => void;
  /** Required when a Class C game (deduction, voodoo-recipe, contradiction-spotter) needs skeleton lookups. */
  context?: MiniGameContext;
}

export function MiniGameOverlay({ config, onResolve, context }: Props) {
  const [phase, setPhase] = useState<'intro' | 'playing'>('intro');

  // narrativeHook arrives with `[[id|displayText]]` inline markers from the
  // LLM build pipeline (build-dares pass). The mini-game modal has no
  // skeleton lookup and no hotspot semantics — markers would render as raw
  // markup. Collapse them to display text once, centrally, so all ~30
  // kind-specific game components stay marker-free.
  const sanitisedConfig = useMemo(() => sanitiseConfigHook(config), [config]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm animate-fade-in"
      role="dialog"
      aria-modal="true"
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-auto rounded-2xl bg-panel border border-border shadow-2xl">
        {phase === 'intro' ? (
          <MiniGameIntroScreen kind={config.kind} onStart={() => setPhase('playing')} />
        ) : (
          <MiniGameRenderer config={sanitisedConfig} onResolve={onResolve} context={context} />
        )}
      </div>
    </div>
  );
}

function sanitiseConfigHook(config: MiniGameConfig): MiniGameConfig {
  if (!config.narrativeHook) return config;
  const { de, en } = config.narrativeHook;
  const cleaned: LocaleString = {};
  if (de !== undefined) cleaned.de = stripMentionMarkers(de);
  if (en !== undefined) cleaned.en = stripMentionMarkers(en);
  return { ...config, narrativeHook: cleaned };
}

function MiniGameRenderer({ config, onResolve, context }: Props) {
  switch (config.kind) {
    case 'simon-says':
      return <SimonSaysGame difficulty={config.difficulty} narrativeHook={config.narrativeHook} onResolve={onResolve} />;
    case 'pendulum-strike':
      return <PendulumStrikeGame difficulty={config.difficulty} narrativeHook={config.narrativeHook} onResolve={onResolve} />;
    case 'number-cracker':
      return <NumberCrackerGame difficulty={config.difficulty} narrativeHook={config.narrativeHook} onResolve={onResolve} />;
    case 'wire-fix':
      return <WireFixGame difficulty={config.difficulty} narrativeHook={config.narrativeHook} onResolve={onResolve} />;
    case 'deduction': {
      const correctFactText = context?.resolveFactText?.(config.correctFactId);
      if (!correctFactText) {
        return <NotImplementedStub kind={`deduction (missing fact: ${config.correctFactId})`} onResolve={onResolve} />;
      }
      return (
        <DeductionGame
          difficulty={config.difficulty}
          correctFactText={correctFactText}
          distractorTexts={config.distractorTexts}
          narrativeHook={config.narrativeHook}
          onResolve={onResolve}
        />
      );
    }
    case 'frequency-scan':
      return <FrequencyScanGame difficulty={config.difficulty} narrativeHook={config.narrativeHook} onResolve={onResolve} />;
    case 'button-mash':
      return <ButtonMashGame difficulty={config.difficulty} narrativeHook={config.narrativeHook} onResolve={onResolve} />;
    case 'insult-duel':
      return (
        <InsultDuelGame
          difficulty={config.difficulty}
          exchanges={config.exchanges}
          narrativeHook={config.narrativeHook}
          onResolve={onResolve}
        />
      );
    case 'voodoo-recipe': {
      const resolveItemName = context?.resolveItemName;
      const resolveDistractors = context?.resolveVoodooDistractorItemIds;
      if (!resolveItemName || !resolveDistractors) {
        return (
          <NotImplementedStub
            kind="voodoo-recipe (missing context.resolveItemName + .resolveVoodooDistractorItemIds)"
            onResolve={onResolve}
          />
        );
      }
      const candidateCount = getVoodooParams(config.difficulty).candidateCount;
      const distractorCount = Math.max(0, candidateCount - 3);
      const distractorItemIds = resolveDistractors(config.correctItemIds, distractorCount);
      return (
        <VoodooRecipeGame
          difficulty={config.difficulty}
          recipeDescription={config.recipeDescription}
          correctItemIds={config.correctItemIds}
          distractorItemIds={distractorItemIds}
          resolveItemName={resolveItemName}
          narrativeHook={config.narrativeHook}
          onResolve={onResolve}
        />
      );
    }
    // Welle 2a — Class A
    case 'imperius-resist':
      return <ImperiusResistGame difficulty={config.difficulty} narrativeHook={config.narrativeHook} onResolve={onResolve} />;
    case 'sword-parry':
      return <SwordParryGame difficulty={config.difficulty} narrativeHook={config.narrativeHook} onResolve={onResolve} />;
    case 'lockbox-dial':
      return <LockboxDialGame difficulty={config.difficulty} narrativeHook={config.narrativeHook} onResolve={onResolve} />;
    case 'valve-pressure':
      return <ValvePressureGame difficulty={config.difficulty} narrativeHook={config.narrativeHook} onResolve={onResolve} />;
    case 'rune-trace':
      return <RuneTraceGame difficulty={config.difficulty} narrativeHook={config.narrativeHook} onResolve={onResolve} />;
    case 'stealth-step':
      return <StealthStepGame difficulty={config.difficulty} narrativeHook={config.narrativeHook} onResolve={onResolve} />;
    case 'pipe-routing':
      return <PipeRoutingGame difficulty={config.difficulty} narrativeHook={config.narrativeHook} onResolve={onResolve} />;
    case 'crank-pump':
      return <CrankPumpGame difficulty={config.difficulty} narrativeHook={config.narrativeHook} onResolve={onResolve} />;
    // Welle 2a — Class B
    case 'circuit-switches':
      return <CircuitSwitchesGame difficulty={config.difficulty} narrativeHook={config.narrativeHook} onResolve={onResolve} />;
    case 'wordle-cipher':
      return <WordleCipherGame difficulty={config.difficulty} narrativeHook={config.narrativeHook} onResolve={onResolve} />;
    case 'whisper-listen':
      return <WhisperListenGame difficulty={config.difficulty} narrativeHook={config.narrativeHook} onResolve={onResolve} />;
    // Welle 2a — Class C
    case 'spell-duel':
      return (
        <SpellDuelGame
          difficulty={config.difficulty}
          exchanges={config.exchanges}
          narrativeHook={config.narrativeHook}
          onResolve={onResolve}
        />
      );
    case 'swipe-judgement':
      return (
        <SwipeJudgementGame
          difficulty={config.difficulty}
          rulePrompt={config.rulePrompt}
          statements={config.statements}
          narrativeHook={config.narrativeHook}
          onResolve={onResolve}
        />
      );
    case 'sequence-puzzle':
      return (
        <SequencePuzzleGame
          difficulty={config.difficulty}
          prompt={config.prompt}
          steps={config.steps}
          narrativeHook={config.narrativeHook}
          onResolve={onResolve}
        />
      );
    case 'liar-detector':
      return (
        <LiarDetectorGame
          difficulty={config.difficulty}
          prompt={config.prompt}
          npcs={config.npcs}
          narrativeHook={config.narrativeHook}
          onResolve={onResolve}
        />
      );
    case 'reigns-decision':
      return (
        <ReignsDecisionGame
          difficulty={config.difficulty}
          decisions={config.decisions}
          narrativeHook={config.narrativeHook}
          onResolve={onResolve}
        />
      );
    case 'mind-meld':
      return (
        <MindMeldGame
          difficulty={config.difficulty}
          prompt={config.prompt}
          hints={config.hints}
          candidates={config.candidates}
          correctIndex={config.correctIndex}
          narrativeHook={config.narrativeHook}
          onResolve={onResolve}
        />
      );
    case 'code-wheel':
      return (
        <CodeWheelGame
          difficulty={config.difficulty}
          hintLyric={config.hintLyric}
          rings={config.rings}
          narrativeHook={config.narrativeHook}
          onResolve={onResolve}
        />
      );
    case 'stress-meter':
      return (
        <StressMeterGame
          difficulty={config.difficulty}
          npcName={config.npcName}
          sentences={config.sentences}
          liarIndices={config.liarIndices}
          narrativeHook={config.narrativeHook}
          onResolve={onResolve}
        />
      );
    case 'contradiction-spotter': {
      const factOptions = context?.resolveContradictionFacts?.(
        config.contradictingFactId,
        config.distractorFactIds,
      );
      if (!factOptions || factOptions.length === 0) {
        return (
          <NotImplementedStub
            kind={`contradiction-spotter (missing context.resolveContradictionFacts)`}
            onResolve={onResolve}
          />
        );
      }
      return (
        <ContradictionSpotterGame
          difficulty={config.difficulty}
          npcClaim={config.npcClaim}
          factOptions={factOptions}
          contradictingFactId={config.contradictingFactId}
          narrativeHook={config.narrativeHook}
          onResolve={onResolve}
        />
      );
    }
    default: {
      // Exhaustive check
      const _exhaustive: never = config;
      void _exhaustive;
      return null;
    }
  }
}

function NotImplementedStub({
  kind,
  onResolve,
}: {
  kind: string;
  onResolve: (result: MiniGameResult) => void;
}) {
  return (
    <div className="flex flex-col items-center gap-4 p-8 text-center">
      <h2 className="text-xl font-bold text-text-primary">Mini-Game: {kind}</h2>
      <p className="text-sm text-text-muted">
        This mini-game is not yet implemented. It will land in its scheduled wave.
        For now, choose an outcome to continue.
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          className="rounded bg-green-500 px-3 py-2 text-sm font-medium text-white hover:bg-green-600"
          onClick={() => onResolve({ outcome: 'success' })}
        >
          Force success
        </button>
        <button
          type="button"
          className="rounded bg-amber-500 px-3 py-2 text-sm font-medium text-white hover:bg-amber-600"
          onClick={() => onResolve({ outcome: 'partial' })}
        >
          Force partial
        </button>
        <button
          type="button"
          className="rounded bg-red-500 px-3 py-2 text-sm font-medium text-white hover:bg-red-600"
          onClick={() => onResolve({ outcome: 'fail' })}
        >
          Force fail
        </button>
      </div>
    </div>
  );
}
