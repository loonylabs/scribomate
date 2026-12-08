/**
 * Adventure Mode — Mini-Game Types
 *
 * Discriminated union of all skill/logic/wit mini-games that can replace
 * d6 dice rolls on DAREs (Interactable.dare, playerSelf.dares, CombatBeat).
 *
 * Three content classes:
 *   - A (Pure Code Random): pendulum-strike, button-mash,
 *     imperius-resist, sword-parry, lockbox-dial, valve-pressure,
 *     rune-trace, stealth-step, pipe-routing, crank-pump
 *   - B (Code Random + LLM Narrative-Hook): simon-says, number-cracker,
 *     wire-fix, frequency-scan, circuit-switches, wordle-cipher,
 *     whisper-listen
 *   - C (LLM Content): deduction, insult-duel, voodoo-recipe, spell-duel,
 *     swipe-judgement, sequence-puzzle, liar-detector, reigns-decision,
 *     mind-meld, code-wheel, stress-meter, contradiction-spotter
 *
 * Class A/B configs are skeleton-light (only kind + difficulty + optional hook);
 * Class C configs carry LLM-generated content (distractors, exchanges, recipes).
 */

import type { LocaleString, DareDifficulty } from './adventure.types';

// ============================================================================
// MiniGameKind union — kebab-case IDs (matches UseCase-ID convention)
// ============================================================================

export type MiniGameKind =
  // Wave 1
  | 'simon-says'
  | 'pendulum-strike'
  | 'number-cracker'
  | 'wire-fix'
  | 'deduction'
  // Wave 2
  | 'frequency-scan'
  | 'button-mash'
  // Wave 3
  | 'insult-duel'
  | 'voodoo-recipe'
  // Extension wave 2a (Class A — code random)
  | 'imperius-resist'
  | 'sword-parry'
  | 'lockbox-dial'
  | 'valve-pressure'
  | 'rune-trace'
  | 'stealth-step'
  | 'pipe-routing'
  | 'crank-pump'
  // Extension wave 2a (Class B — code random + hook)
  | 'circuit-switches'
  | 'wordle-cipher'
  | 'whisper-listen'
  // Extension wave 2a (Class C — LLM content)
  | 'spell-duel'
  | 'swipe-judgement'
  | 'sequence-puzzle'
  | 'liar-detector'
  | 'reigns-decision'
  | 'mind-meld'
  | 'code-wheel'
  | 'stress-meter'
  | 'contradiction-spotter';

export type MiniGameContentClass = 'A' | 'B' | 'C';

// ============================================================================
// Per-game config types
// ============================================================================

/**
 * Base shape shared by all games. Class A/B games use ONLY these fields
 * (plus their `kind` discriminator). Class B may add `narrativeHook`. Class C
 * extends with game-specific LLM content.
 */
interface BaseMiniGameConfig {
  kind: MiniGameKind;
  difficulty: DareDifficulty;
  /**
   * Optional thematic intro text shown above the game (Class B/C only —
   * Class A games are too action-paced to read intro text).
   * Subject to inline-marker sanitization in skeletonPostProcessor.
   */
  narrativeHook?: LocaleString;
}

// --- Class A: Pure Code Random ---

export interface PendulumStrikeConfig extends BaseMiniGameConfig {
  kind: 'pendulum-strike';
}

export interface ButtonMashConfig extends BaseMiniGameConfig {
  kind: 'button-mash';
  // Mechanic: Hold-and-Release with Power-Meter. Multiple rounds per difficulty
  // (easy=1, medium=2, hard=3). Implementation in engine.ts.
}

export interface ImperiusResistConfig extends BaseMiniGameConfig {
  kind: 'imperius-resist';
  // Anti-Simon: buttons light up to be tapped, but "trap signals" must
  // be NOT tapped. Signal counts 6/8/10 with 2/3/4 traps by difficulty.
}

export interface SwordParryConfig extends BaseMiniGameConfig {
  kind: 'sword-parry';
  // Direction-counter: opponent telegraphs swing direction, player swipes
  // opposite to parry. 3/4/5 swings with 1.2s/0.9s/0.6s wind-up.
}

export interface LockboxDialConfig extends BaseMiniGameConfig {
  kind: 'lockbox-dial';
  // Classic combination lock: 3 number positions in sequence on a 0-40 dial,
  // tolerance ±3/±2/±1, 3/2/1 tries per position.
}

export interface ValvePressureConfig extends BaseMiniGameConfig {
  kind: 'valve-pressure';
  // Math optimization: reach target value with limited +X/-Y/+Z button clicks.
  // 5/7/9 max clicks by difficulty.
}

export interface RuneTraceConfig extends BaseMiniGameConfig {
  kind: 'rune-trace';
  // Touch-path tracing along a glyph waypoint sequence. 4/6/8 waypoints.
}

export interface StealthStepConfig extends BaseMiniGameConfig {
  kind: 'stealth-step';
  // Anti-mash rhythm: tap steady, NOT too fast (loud) and NOT too slow (caught).
  // 6/8/10 steps in target BPM band.
}

export interface PipeRoutingConfig extends BaseMiniGameConfig {
  kind: 'pipe-routing';
  // 4x4 grid with rotatable pipe segments. Connect Start↔End before timer.
  // 25s/18s/12s by difficulty.
}

export interface CrankPumpConfig extends BaseMiniGameConfig {
  kind: 'crank-pump';
  // Sustained rhythm: energy bar decays, gentle taps keep it in target band.
  // Hold band for 5s/8s/12s by difficulty.
}

// --- Class B: Code Random + optional narrative hook ---

export interface SimonSaysConfig extends BaseMiniGameConfig {
  kind: 'simon-says';
}

export interface NumberCrackerConfig extends BaseMiniGameConfig {
  kind: 'number-cracker';
}

export interface WireFixConfig extends BaseMiniGameConfig {
  kind: 'wire-fix';
}

export interface FrequencyScanConfig extends BaseMiniGameConfig {
  kind: 'frequency-scan';
}

export interface CircuitSwitchesConfig extends BaseMiniGameConfig {
  kind: 'circuit-switches';
  // 5-7 toggle switches; target pattern code-generated. Hint shown in
  // narrativeHook (e.g. "outside-in", "mirror image").
}

export interface WordleCipherConfig extends BaseMiniGameConfig {
  kind: 'wordle-cipher';
  // 5-letter word guess with green/yellow/gray feedback. Words from
  // locale-specific dictionary; tries 6/5/4 by difficulty.
}

export interface WhisperListenConfig extends BaseMiniGameConfig {
  kind: 'whisper-listen';
  // Visual-frequency-pattern game (audio-free, asset-free). Engine shows
  // a "waveform" pattern; player picks the matching one out of 3-4.
}

// --- Class C: LLM Content ---

/**
 * Player must select the correct clue text among 3 candidates.
 * One candidate is the actually-known fact from skeleton.knowledgeFacts;
 * the other two are LLM-generated plausible-but-wrong distractors.
 */
export interface DeductionConfig extends BaseMiniGameConfig {
  kind: 'deduction';
  /** Existing KnowledgeFact.id from the skeleton — must be already gained. */
  correctFactId: string;
  /** Two plausible-but-wrong alternative texts generated by build-LLM. */
  distractorTexts: [LocaleString, LocaleString];
}

/**
 * Insult sword-fighting (Monkey Island style). Player counters opponent's
 * insults with the correct comeback under time pressure. Length per
 * difficulty: easy=3, medium=5, hard=7 exchanges (build-LLM-enforced via
 * skeletonPostProcessor).
 */
export interface InsultDuelConfig extends BaseMiniGameConfig {
  kind: 'insult-duel';
  exchanges: Array<{
    insult: LocaleString;
    correctCounter: LocaleString;
    distractors: [LocaleString, LocaleString, LocaleString];
  }>;
}

/**
 * Voodoo recipe. Player picks 3 specific items from a list of candidates
 * to fulfill a cryptic recipe. The 3 correct items must be reachable
 * (collectable) by the player by the time this beat is reached (build-LLM
 * uses a reachability filter — see buildActionsHelpers.ts).
 */
export interface VoodooRecipeConfig extends BaseMiniGameConfig {
  kind: 'voodoo-recipe';
  /** Cryptic, narrative recipe description (e.g. "something that stinks, something that glows, something from a dead man"). */
  recipeDescription: LocaleString;
  /** Exactly 3 Item.id values from skeleton.items, reachable-by-this-beat. */
  correctItemIds: [string, string, string];
}

/**
 * Wizard duel. Multi-round counter-spell pick under time pressure.
 * Length: easy=3, medium=5, hard=7 exchanges (build-LLM-enforced).
 */
export interface SpellDuelConfig extends BaseMiniGameConfig {
  kind: 'spell-duel';
  exchanges: Array<{
    attack: LocaleString;
    correctCounter: LocaleString;
    distractors: [LocaleString, LocaleString, LocaleString];
  }>;
}

/**
 * Tinder-style swipe by a golden rule. Player swipes statements left/right
 * by a logic rule given in the rulePrompt. 6/8/10 statements by difficulty.
 */
export interface SwipeJudgementConfig extends BaseMiniGameConfig {
  kind: 'swipe-judgement';
  /** Golden rule shown to the player ("whoever ate sweets is lying"). */
  rulePrompt: LocaleString;
  /** 6-10 statements with truth flag (matches rule = true). */
  statements: Array<{
    text: LocaleString;
    /** True = matches the rule (= swipe right). False = doesn't (= swipe left). */
    matchesRule: boolean;
  }>;
}

/**
 * Drag-Sort: player arranges 4-6 events/actions in their correct logical
 * or chronological order. Build-LLM provides canonical order.
 */
export interface SequencePuzzleConfig extends BaseMiniGameConfig {
  kind: 'sequence-puzzle';
  /** Short prompt explaining what to order ("save the hamster"). */
  prompt: LocaleString;
  /** Items in CANONICAL order. Engine shuffles for display. 4/5/6 items by difficulty. */
  steps: Array<{ id: string; text: LocaleString }>;
}

/**
 * Multi-NPC dialogue: 4 NPC statements, one of them is the liar.
 * Build-LLM provides texts + liar index.
 */
export interface LiarDetectorConfig extends BaseMiniGameConfig {
  kind: 'liar-detector';
  /** Short scene prompt ("who stole the piece of cake?"). */
  prompt: LocaleString;
  /** 4 NPC statements; exactly one has isLiar=true. */
  npcs: [
    { name: LocaleString; statement: LocaleString; isLiar: boolean },
    { name: LocaleString; statement: LocaleString; isLiar: boolean },
    { name: LocaleString; statement: LocaleString; isLiar: boolean },
    { name: LocaleString; statement: LocaleString; isLiar: boolean },
  ];
}

/**
 * Reigns-style swipe decisions with stakes. 3-5 swipe choices each with
 * left/right options; one option per decision is "correct" thematically
 * (yields positive outcome). success threshold: all correct, partial: ≥half.
 */
export interface ReignsDecisionConfig extends BaseMiniGameConfig {
  kind: 'reigns-decision';
  /** Each decision: NPC asks, swipe left = leftChoice, swipe right = rightChoice. */
  decisions: Array<{
    question: LocaleString;
    leftChoice: LocaleString;
    rightChoice: LocaleString;
    /** Which side is the "correct"/positive choice. */
    correctSide: 'left' | 'right';
    /** Short outcome text shown after the swipe. */
    outcomeText: LocaleString;
  }>;
}

/**
 * Mind-Meld: NPC thinks of a target; 3 hints are revealed sequentially.
 * Earlier-correct guess = more points. Player picks from 4 candidates.
 */
export interface MindMeldConfig extends BaseMiniGameConfig {
  kind: 'mind-meld';
  /** Short setup prompt. */
  prompt: LocaleString;
  /** 3 progressive hints (vague → specific). */
  hints: [LocaleString, LocaleString, LocaleString];
  /** 4 candidate answers; correctIndex is correct. */
  candidates: [LocaleString, LocaleString, LocaleString, LocaleString];
  correctIndex: 0 | 1 | 2 | 3;
}

/**
 * Code-Wheel: 3 rotating rings with symbols. Player rotates to match
 * cryptic hint lyric provided by Build-LLM. 6/8/10 symbols per ring by difficulty.
 */
export interface CodeWheelConfig extends BaseMiniGameConfig {
  kind: 'code-wheel';
  /** Cryptic hint lyric ("when the sun yields to the mountain"). */
  hintLyric: LocaleString;
  /** Per-ring symbol set + correct index for each. */
  rings: [
    { symbols: LocaleString[]; correctIndex: number },
    { symbols: LocaleString[]; correctIndex: number },
    { symbols: LocaleString[]; correctIndex: number },
  ];
}

/**
 * Stress-Meter: NPC monologue scrolls, stress visualization fluctuates.
 * Player taps "JETZT!" ("NOW!") when stress peaks (= lie detected). 2-3 peaks per round.
 */
export interface StressMeterConfig extends BaseMiniGameConfig {
  kind: 'stress-meter';
  /** NPC name. */
  npcName: LocaleString;
  /** NPC monologue sentences in scroll order. */
  sentences: LocaleString[];
  /** Indices into `sentences` that are lies (where stress peaks). easy=2/medium=3/hard=4 peaks. */
  liarIndices: number[];
}

/**
 * Contradiction-Spotter: NPC makes a claim, player drags the contradicting
 * fact from their available knowledge facts onto the NPC's claim.
 */
export interface ContradictionSpotterConfig extends BaseMiniGameConfig {
  kind: 'contradiction-spotter';
  /** NPC's claim. */
  npcClaim: LocaleString;
  /** Existing KnowledgeFact.id that contradicts the claim. */
  contradictingFactId: string;
  /** 2-3 distractor fact ids (also from skeleton.knowledgeFacts) that DON'T contradict. */
  distractorFactIds: string[];
}

// ============================================================================
// MiniGameConfig — Discriminated Union of all games
// ============================================================================

export type MiniGameConfig =
  // Class A
  | PendulumStrikeConfig
  | ButtonMashConfig
  | ImperiusResistConfig
  | SwordParryConfig
  | LockboxDialConfig
  | ValvePressureConfig
  | RuneTraceConfig
  | StealthStepConfig
  | PipeRoutingConfig
  | CrankPumpConfig
  // Class B
  | SimonSaysConfig
  | NumberCrackerConfig
  | WireFixConfig
  | FrequencyScanConfig
  | CircuitSwitchesConfig
  | WordleCipherConfig
  | WhisperListenConfig
  // Class C
  | DeductionConfig
  | InsultDuelConfig
  | VoodooRecipeConfig
  | SpellDuelConfig
  | SwipeJudgementConfig
  | SequencePuzzleConfig
  | LiarDetectorConfig
  | ReignsDecisionConfig
  | MindMeldConfig
  | CodeWheelConfig
  | StressMeterConfig
  | ContradictionSpotterConfig;

// ============================================================================
// MiniGameResult — engine output, matches RollLevel triple exactly so the
// existing DARE outcome-branches (onSuccess / onPartial / onFail) can be
// reused without changes.
// ============================================================================

/**
 * `cancel` is distinct from `fail`: the player explicitly bailed out of
 * the modal before committing to a real attempt. The shell short-circuits
 * cancel results — no server roundtrip, no turn appended — so the player
 * lands back in the chat with the pre-game retry marker still clickable.
 */
export type MiniGameOutcome = 'success' | 'partial' | 'fail' | 'cancel';

export interface MiniGameResult {
  outcome: MiniGameOutcome;
  /** Per-game telemetry — engines emit what they have. */
  metadata?: {
    timeUsedMs?: number;
    streakAchieved?: number;
    triesUsed?: number;
    correctInputs?: number;
    totalInputs?: number;
  };
}

// ============================================================================
// RecoveryConfig — only for kind:'dice' DAREs (max 1 per adventure).
// When the dice roll fails, the engine emits a recoveryActivated event
// listing the Interactable.ids to unlock in the current beat. Player must
// complete (or interact with) these to advance.
// ============================================================================

import type { BeatCompletionTrigger } from './adventure.types';

export interface RecoveryConfig {
  /** 2-4 Interactable.id's in the same beat, gated until recovery activates. */
  activatesInteractableIds: string[];
  /**
   * Optional additional completion criterion appended to the beat's existing
   * completion trigger when recovery is active. Typically requires player to
   * interact with all activated recovery-interactables.
   */
  augmentedCompletion?: BeatCompletionTrigger;
}
