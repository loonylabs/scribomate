/**
 * Adventure Mode — Canonical TypeScript Types
 *
 * These types define the canonical shape of the AdventureSkeleton
 * (persisted as JSONB in cnt_adventures.skeleton) and the
 * AdventureSessionState (persisted as JSONB in user_adventure_sessions.state).
 *
 * Authoritative source: this file. Database stores JSONB blobs; the
 * shape contract lives here, not in DB constraints.
 */

import type { Locale } from '@/lib/i18n/locale';
// Type-only imports — runtime side of these files only references adventure.types,
// so the import-cycle is safe (TypeScript strips type-only imports at compile-time).
import type { MiniGameConfig, RecoveryConfig, MiniGameKind, MiniGameOutcome } from './adventure.minigames.types';

// Re-export so consumers can import MiniGame types from the central adventure.types module.
export type { MiniGameConfig, RecoveryConfig, MiniGameKind, MiniGameOutcome, MiniGameResult } from './adventure.minigames.types';

/**
 * Locale-keyed string record where AT LEAST ONE locale is present.
 *
 * Adventure outputs are single-locale (only the book's language fills its
 * key); the multi-key shape is kept as the extension point for a future
 * translate-pass (see TODO(translate-v2) in AdventureBuildPipelineOrchestrator).
 * Reading code MUST tolerate either single- or both-key forms via the
 * canonical fallback `obj?.[locale] ?? obj?.de ?? obj?.en`.
 */
export type LocaleString = Partial<Record<Locale, string>>;

// ============================================================================
// Hooks (EXTRACT → BUILD input)
// ============================================================================

/**
 * Adventure-Genre — drives structural Build-Guidance (Beat-Distribution,
 * NPC-Stil, USE-Combo-Logik, Narrations-Stil) across all 5 build passes.
 * Mechanics (verbs, D6, Combat-Counter) stay identical across genres; only
 * how the adventure deploys the mechanics changes.
 *
 * Picked autonomously by the LLM in EXTRACT based on the book's full context
 * (concept.genre, sectionContexts, characters). No user selection, no pool-
 * picker, no age-filter — all 5 genres are age-universal.
 */
export type AdventureGenre =
  | 'comedy'         // Monkey Island — warm-absurd, chuckling, slapstick, no combat
  | 'comedy-snark'   // Diary of a Wimpy Kid, Lemony Snicket, Tiffany Aching — dry-sarcastic, eye-rolling. ONLY from maturity 12-13 / 14+.
  | 'mystery'        // Sherlock Light, Three Investigators — evidence, interrogations
  | 'heroic-quest'   // Classic RPG-lite — quest, insignia, COMBAT climax
  | 'treasure-hunt'  // Goonies, Indy Light — maps, fragments, puzzle paths
  | 'friendship';    // Slice-of-life — NPC relationships, peaceful, no combat

/**
 * Natural-size classification picked autonomously by the EXTRACT-LLM per hook.
 * Drives the deterministic deriveTargets() helper which produces hard build
 * targets (beatCount, minLocations, minChainHotspots, minUseCombos,
 * actionsPerBeat). See src/lib/services/adventure/sizing.ts.
 *
 *   - compact  → ~30 actions, ~15 min (linear story, few locations)
 *   - standard → ~60 actions, ~30 min (standard substance)
 */
export type AdventureSize = 'compact' | 'standard';

/**
 * Plot-relationship between the adventure and the source book.
 *
 *   - 'what-if'     → alternative reality that diverges from the book plot
 *   - 'side-quest'  → fits into an untold gap in the book timeline
 *   - 'after-story' → happens after the book ends; characters may
 *                     reference the book events
 *
 * EXTRACT picks one per hook; PLAY-TURN injects it into the prompt so
 * NPC dialog can remember (or not remember) the book events.
 */
export type AdventureNarrativeFraming =
  | 'what-if'
  | 'side-quest'
  | 'after-story';

/**
 * Output of EXTRACT (rich enough for BUILD to expand into a full Skeleton
 * without re-reading the book). One book yields 1-3 hooks. Persisted in
 * cnt_books.book_data.adventures.hooks[].
 */
export interface AdventureHook {
  /** Stable identifier; survives re-runs of EXTRACT. Slug-like. */
  id: string;

  // Display copy (translated)
  title: LocaleString;
  pitch: LocaleString;     // 2-3 sentences for card
  summary: LocaleString;   // 1-2 paragraphs

  // World anchors (re-use book entities where possible)
  protagonistEntityId: string;       // cnt_book_entities.id of the hero
  mainCharacterEntityIds: string[];  // other NPCs from the book
  keyLocationHints: string[];        // free strings — BUILD invents Locations

  // Quest scaffold (BUILD uses as anchor, not invented)
  winConditionDraft: string;
  failConditionHint?: string;
  centralConflict: string;

  // Adventure-Genre (LLM-picked from 5 structural options — drives BUILD-Guidance)
  adventureGenre: AdventureGenre;
  themes: string[];                  // ['friendship', 'courage', 'mystery']

  /**
   * Natural-size class picked by EXTRACT (compact/standard/epic). Drives
   * deriveTargets() which produces beatCount + minLocations + minChainHotspots
   * + minUseCombos as hard build targets. Replaces former estimatedBeatCount
   * + estimatedDifficulty fields (LLM-guessed numbers without mechanical
   * meaning).
   */
  naturalSize: AdventureSize;

  // Source anchors — which book sections inspired this hook
  sourceSectionIds: string[];

  // ---- Player-character framing (required) ----
  /**
   * 1-2 sentences describing the player character's emotional state /
   * archetype at the start of the adventure. Drives Pass-3 (build-actions)
   * generation of playerSelf.archetype + talkSeeds tonality.
   * Example: "A shy boy who is secretly looking for courage."
   */
  playerArchetype: LocaleString;
  /**
   * Optional 1-2 sentence hint about the inner arc the player character
   * walks through during this adventure. Free text — BUILD uses it to seed
   * Self-DARE outcomes + talkSeeds with plot-relevant knowledge revelations.
   * Stays optional because not every book has a clear inner arc.
   */
  internalArcHint?: string;

  /**
   * Which book character the player INHABITS for this adventure.
   * Usually matches `protagonistEntityId`, but EXTRACT may pick a side
   * character ("You play as Aunt Mara") to multiply replay value.
   * EXTRACT contract: at least one hook per book must use the
   * protagonist as playerEntity.
   */
  playerEntityId: string;

  /**
   * How this adventure relates to the source book plot. Drives
   * PLAY-TURN narration (NPCs in 'after-story' may reference book
   * events; in 'what-if' they're in an alternate reality).
   */
  narrativeFraming: AdventureNarrativeFraming;
}

/**
 * Persisted section context produced by the AdventurePrepPipeline's
 * extract-section-context phase. Lives under
 * `book_data.adventures.sectionContexts`. Replaces the former generic
 * compressed-text approach with purpose-built, mining-ready fields.
 *
 * `sectionHash` (FNV-1a of source content) drives partial cache
 * invalidation: Section-Rewrite → only the changed section is re-extracted.
 */
export interface AdventureSectionCharacter {
  name: string;
  role: string;
  /** 1-3 verbatim dialogue quotes for NPC voice anchoring. */
  voiceSamples: string[];
  speakingStyle?: string;
  actionInSection?: string;
}

export interface AdventureSectionLocation {
  name: string;
  atmosphere?: string;
  /** Smells, sounds, visual details — drives build-map descriptions. */
  sensoryAnchors: string[];
  /** Latent player interactions ("could climb", "door could be opened"). */
  interactionHints: string[];
}

export interface AdventureSectionItem {
  name: string;
  description?: string;
  /** What gameplay role does this item hint at? */
  purpose?: string;
  symbolism?: string;
}

export interface AdventureSectionContext {
  /** cnt_book_sections.id */
  id: string;
  /** Section name (for prompt labels). */
  name?: string;
  /** section_order for stable indexing in prompt blocks. */
  sectionOrder?: number;
  /** ISO 8601 timestamp when extraction ran. */
  extractedAt: string;
  /** FNV-1a hash of source content (cache invalidation). */
  sectionHash: string;

  // — Plot & subtext —
  plotProgression: string;
  innerMotivation?: string;
  startMood: AdventureMood;
  endMood: AdventureMood;
  moodTransitionTrigger?: string;

  // — Characters with voice anchors —
  characters: AdventureSectionCharacter[];

  // — Locations as interactable anchors —
  locations: AdventureSectionLocation[];

  // — Items as game-mechanic anchors —
  items: AdventureSectionItem[];

  // — Adventure-specific mining —
  /** Latent DARE moments ("climbing the rock", "persuading the guard"). */
  diceMomentSeeds: string[];
  combatPotential?: { opponent: string; conflictNature: string };
  /** Facts the player learns here (drives has-knowledge beat triggers). */
  knowledgeFacts: string[];

  // — Themes & turning point —
  themes: string[];
  emotionalTurningPoint?: string;

  // — Cross-section continuity —
  setsUpForNext?: string;
  paysBackFromPrevious?: string;
}

/**
 * Shape of cnt_books.book_data.adventures (top-level field).
 * Populated by the AdventurePrepPipeline (replaces former lazy
 * /api/adventure/extract/initiate route).
 */
export interface BookDataAdventuresField {
  isPlayable: boolean;
  hooks: AdventureHook[];
  extractedAt: string;               // ISO 8601
  extractError?: string;
  /** When EXTRACT was skipped (e.g. age-gate < 8). */
  skippedReason?: 'age-gate';
  /**
   * Structured Adventure-Section-Contexts produced by the Prep
   * pipeline (extract-section-context phase). Optional — older books
   * pre-refactor have no entry. Section-Hash drives partial cache
   * invalidation after Section-Rewrite.
   */
  sectionContexts?: AdventureSectionContext[];
}

// ============================================================================
// Beats — the dramaturgical scaffold
// ============================================================================

/**
 * Beat types, in roughly the order they typically appear in an adventure.
 * Not all types are required per adventure; BUILD picks 3-9 beats from
 * this vocabulary based on the hook and length-bias.
 */
export type BeatType =
  | 'HOOK'         // intro — player learns of the problem
  | 'DISCOVERY'    // first clue / encounter
  | 'OBSTACLE'     // gate-keeping hindrance (often dice-driven)
  | 'HELP'         // NPC help / twist
  | 'COMBAT'       // physical or social showdown
  | 'CLIMAX'       // peak confrontation
  | 'RESOLUTION';  // wrap-up

/**
 * Difficulty for dice-based interactions.
 * Mapped at code level to 3-stage d6 thresholds.
 */
export type DareDifficulty = 'easy' | 'medium' | 'hard';

/**
 * A single dramaturgical beat. The exact shape varies by `type` — see
 * the discriminated-union form below for runtime usage.
 */
export interface AdventureBeatBase {
  id: number;                        // 1, 2, 3, …
  type: BeatType;
  title: LocaleString;
  summary: LocaleString;

  /** Free-text criteria — narrative hint for the LLM prompt only. The engine
   *  does NOT trust the LLM's decision; see `completion` below. */
  completionCriteria: string;

  /**
   * Code-side authoritative predicate. After each turn's events are applied,
   * the engine evaluates this trigger against session state. If satisfied,
   * the beat advances regardless of what the LLM said. Built by build-beats
   * pass; concretized to materialised IDs in build-actions; reachability
   * verified by skeletonValidator.
   */
  completion: BeatCompletionTrigger;

  /**
   * Items the player must hold in inventory before this beat can be attempted.
   * Code enforces this BEFORE the LLM call (zero-cost gate). When missing,
   * `gateMessage` is rendered directly.
   */
  requiredItems?: string[];          // Item.id[]

  /** Knowledge facts the player must have gained — same pre-gate semantics as requiredItems. */
  requiredKnowledge?: string[];      // KnowledgeFact.id[]

  /** Rendered when a gate is hit. No LLM call. */
  gateMessage?: LocaleString;

  /** Default starting location for this beat (may be overridden by previous beat's outcome). */
  startLocationId?: string;
}

export interface CombatBeat extends AdventureBeatBase {
  type: 'COMBAT';
  /** NPC the player fights. Must exist in knownNPCs. */
  opponentNpcId: string;
  /** Number of successful DARE rolls needed to win this beat. */
  requiredSuccesses: number;          // typically 2 (boss: 3)
  /** Max DARE attempts before narrative-loss branch triggers. */
  maxAttempts: number;                // typically 5
  /** Roll difficulty for each attempt (used when combatMinigame is absent — legacy dice path). */
  difficulty: DareDifficulty;
  /**
   * Mini-game played per combat attempt. Same mini-game across all attempts
   * (V1 simplification). If absent, the engine falls back to the legacy
   * pure-d6 dice path using `difficulty`.
   * Outcome (success/partial/fail) determines successDelta in
   * applyCombatRoll — semantic identical to dice-roll levels.
   */
  combatMinigame?: MiniGameConfig;
}

export type AdventureBeat = AdventureBeatBase | CombatBeat;

// ============================================================================
// Beat-completion triggers — engine-side authoritative predicate
// ============================================================================

/**
 * Code-side predicate that determines whether a beat is complete. Evaluated
 * by `triggerEvaluator.ts` after every turn's events are applied. The
 * narrative `completionCriteria` string remains as an LLM-prompt hint, but
 * the engine no longer trusts the LLM's `beatCompleted` decision blindly —
 * the trigger is authoritative.
 *
 * Primitives map directly to AdventureSessionState fields:
 *   - has-item        → state.inventory contains ALL itemIds
 *   - has-knowledge   → state.knowledgeGained contains ALL factIds
 *   - visited-location → state.visitedLocations contains ALL locationIds
 *   - npc-status      → an npcStatusChange event with matching npcId+status
 *                       has been applied (tracked via state read at eval time)
 *   - combat-won      → state.beatProgress[combatBeatId].successes >= required
 *
 * Composites compose recursively:
 *   - all-of: every sub-trigger must hold (vacuous empty list = true)
 *   - any-of: at least one sub-trigger must hold (empty list = false)
 */
export type BeatCompletionTrigger =
  | { kind: 'has-item'; itemIds: string[] }
  | { kind: 'has-knowledge'; factIds: string[] }
  | { kind: 'visited-location'; locationIds: string[] }
  | { kind: 'npc-status'; npcId: string; status: NPCStatus }
  | { kind: 'combat-won'; opponentNpcId: string }
  | { kind: 'all-of'; triggers: BeatCompletionTrigger[] }
  | { kind: 'any-of'; triggers: BeatCompletionTrigger[] };

// ============================================================================
// World entities (canonical, defined in BUILD)
// ============================================================================

export interface AdventureNPC {
  id: string;
  name: LocaleString;
  role: LocaleString;       // "farmer", "witch", "detective inspector"
  /** Optional reference to a cnt_book_entities.id whose avatar we re-use. */
  bookEntityId?: string;
  /** Free hints the LLM uses for dialog style. */
  dialogueHints: LocaleString;
  /** Initial status — may change via npcStatusChange events. */
  initialStatus: NPCStatus;
}

export type NPCStatus = 'friendly' | 'neutral' | 'hostile' | 'defeated' | 'gone';

export type Biome =
  | 'water'
  | 'forest'
  | 'plains'
  | 'mountain'
  | 'urban'
  | 'desert'
  | 'snow'
  | 'sky';

export interface AdventureLocation {
  id: string;
  name: LocaleString;
  description: LocaleString;
  /** NPCs typically found here at start of adventure. */
  npcIds: string[];
  /** Adjacent locations the player can move to. */
  connectionIds: string[];
  /** Pre-scripted interactables in this location. */
  interactables: Interactable[];
  /** Outer geographic context — drives map background color. */
  biome: Biome;
  /** Optional beat-gate — location only enterable from this beat onward. */
  requiredBeatId?: number;
}

/**
 * DareConfig — Discriminated Union for DARE actions.
 *
 * Two modes:
 *   - kind:'minigame' — DARE resolved by a skill/logic/wit mini-game in the
 *     frontend. Outcome (success/partial/fail) routes to onSuccess/Partial/Fail
 *     branches like a dice roll did historically.
 *   - kind:'dice' — Classic d6 roll, max 1 per adventure (the "dramatic moment").
 *     Mandatory `recoveryOnFail` — when the roll fails, 2-4 pre-gated recovery
 *     interactables in the current beat become active ("Schlamassel" recovery,
 *     i.e. getting out of the mess).
 *
 * Legacy skeletons (without `kind`) are no longer valid — skeletonPostProcessor
 * routes them via a load-time legacy adapter or rejects them.
 */
export type DareConfig =
  | {
      kind: 'minigame';
      minigame: MiniGameConfig;
      onSuccess: ActionOutcome;
      onPartial: ActionOutcome;
      onFail: ActionOutcome;
    }
  | {
      kind: 'dice';
      difficulty: DareDifficulty;
      onSuccess: ActionOutcome;
      onPartial: ActionOutcome;
      onFail: ActionOutcome;
      /** Mandatory for dice DAREs — defines the 2-4 recovery-interactables. */
      recoveryOnFail: RecoveryConfig;
    };

/**
 * playerSelf.dares[*] entry — same DareConfig shape plus per-entry id and
 * optional triggerCondition (engine picks the first matching dare).
 */
export type PlayerSelfDareConfig = DareConfig & {
  id: string;
  triggerCondition?: {
    currentBeatId?: number;
    requiredKnowledge?: string[];
  };
};

/**
 * Returns the effective `DareDifficulty` for any DareConfig.
 * For minigames the difficulty lives inside the `minigame` sub-object;
 * for dice it lives at the top level. Consolidates the read-site so
 * call-sites don't have to discriminate.
 */
export function getDareDifficulty(dare: DareConfig): DareDifficulty {
  return dare.kind === 'minigame' ? dare.minigame.difficulty : dare.difficulty;
}

/**
 * A pre-scripted clickable thing in a location (Monkey-Island-style hotspot).
 * Look responses are canned; use combinations are deterministic; dare
 * rolls have branched outcomes — all without invoking the LLM (except
 * when explicitly marked `llmFallback: true`).
 */
export interface Interactable {
  id: string;
  name: LocaleString;

  /**
   * Canned LOOK response. If `llmFallback: true`, LLM gets called with
   * the location/scene context to generate text dynamically (still cached
   * after first call). Otherwise `text` is rendered directly.
   */
  look:
    | { text: LocaleString }
    | { llmFallback: true };

  /**
   * Use this interactable WITH another item. Maps item-id → outcome.
   * E.g. `"key_old": { events: [{ type: 'locationChange', locationId: 'cellar' }] }`
   */
  useCombinations?: Record<string, ActionOutcome>;

  /**
   * DARE this interactable (climb the tree, push the rock).
   * Discriminated by `kind`: 'minigame' uses a skill-based mini-game in the
   * frontend; 'dice' is the classic d6 roll (max 1 per adventure, with
   * mandatory recoveryOnFail).
   */
  dare?: DareConfig;

  /**
   * If true, this interactable disappears after a successful USE or DARE
   * (e.g. a "loose stone" — once pushed, not re-pushable).
   */
  removeAfterUse?: boolean;

  /**
   * Hotspot tier (required). Renamed from `purpose` to `tier`
   * because Item also has a `purpose` field with DIFFERENT allowed values
   * ('critical' | 'optional' | 'reward') — the BUILD-LLM was confusing
   * the two schemas and emitting Interactable values on items.
   *   - 'chain'      = part of the main quest chain
   *   - 'flavor'     = atmospheric LOOK-only hotspot, no useCombinations
   *                    or dare allowed (validator enforces)
   *   - 'easter-egg' = small reactive moment outside the main chain (must
   *                    carry at least 1 useCombinations entry or a dare)
   */
  tier: 'chain' | 'flavor' | 'easter-egg';

  /**
   * Canned gate message used when a verb doesn't match this
   * hotspot's affordances (e.g. TAKE on a stone wall, DARE on the wind).
   * Verb-agnostic, hotspot-specific. Verb-overrides live in `gateOverrides`.
   */
  defaultGateMessage: LocaleString;

  /**
   * Optional verb-specific gate text. Engine picks the
   * override before falling back to `defaultGateMessage`.
   */
  gateOverrides?: {
    TAKE?: LocaleString;
    GIVE?: LocaleString;
    TALK?: LocaleString;
    DARE?: LocaleString;
    USE?: LocaleString;
  };
}

/**
 * Deterministic outcome attached to a canned action (USE-combination, DARE-branch).
 * LLM may add narration around it, but events are authoritative.
 */
export interface ActionOutcome {
  /** Narration override — if absent, LLM generates it. */
  narration?: LocaleString;
  /** Events the engine applies to session state. */
  events: TurnEvent[];
}

export interface AdventureItem {
  id: string;
  name: LocaleString;
  description: LocaleString;
  /** Solvability classification. Only `purpose: critical` is enforced by validator. */
  purpose: 'critical' | 'optional' | 'reward';
  /** Beat this item is required for (set if purpose='critical'). */
  requiredForBeat?: number;
  /** Whether the player can pick this up (some items only USE-in-place). */
  pickupable: boolean;
  /** Initial location of the item, or `'npc:<npcId>'` if held by NPC. */
  initialLocation: string;
}

// ============================================================================
// Player-Self — the player character as a target for LOOK / TALK / DARE / USE
// ============================================================================

/**
 * Sentinel target-id the frontend sends when the player clicks their own
 * avatar. Engine routes this through a dedicated Self-branch instead of
 * looking the id up as an NPC. Kept as a literal string (not derived from
 * hook.protagonistEntityId) so the engine stays self-contained — no hook
 * read needed during turn processing.
 */
export const PLAYER_SELF_TARGET_ID = '__player_self__' as const;

/**
 * Inline-marker for opening a mini-game modal from the narration text.
 * Encoded in the turn-log as `[[minigame:<contextType>:<contextId>|<displayText>]]`
 * and parsed back into this shape by `parseInlineMentions`.
 *
 *   contextType = 'ix'   → contextId is an Interactable.id (skeleton.locations[*].interactables[*].dare)
 *   contextType = 'self' → contextId is a PlayerSelfDareConfig.id (skeleton.playerSelf.dares[*])
 *
 * Combat-beat minigames are intentionally NOT a marker source — the
 * server-side `turnEngine` Section 6 still resolves combat via dice
 * only; if/when combat-minigames go live, a 'beat' contextType can
 * be added.
 */
export type MinigameMarker = {
  contextType: 'ix' | 'self';
  contextId: string;
  /** The text the marker renders as in the narration (e.g. "🎲 Spiel starten", "start game"). */
  displayText: string;
};

/**
 * Player-side state holding canned introspection content. Lives at the
 * top of AdventureSkeleton and is built by Pass 3 (build-actions) from the
 * hook's playerArchetype + internalArcHint plus the world's items/facts.
 *
 * Same building blocks as Interactable (look / useCombinations / dare)
 * plus a new talkSeeds list for internal monologue / memory pulses.
 * Re-using existing pieces keeps the engine + BUILD prompts close to
 * established patterns.
 */
export interface AdventurePlayerSelf {
  /** Display name of the player character. Filled from hook.protagonistEntityId. */
  name: LocaleString;
  /**
   * Optional reference to a cnt_book_entities.id whose avatar we re-use
   * (mirrors AdventureNPC.bookEntityId). Frontend can render the player
   * portrait from the book's character illustration.
   */
  bookEntityId?: string;
  /**
   * Short character archetype (1-2 sentences). Drives the tone of
   * canned look text + talkSeeds responses. Comes from the hook.
   */
  archetype?: LocaleString;
  /** Canned Self-LOOK response — "you look at yourself". Free of LLM cost. */
  look: { text: LocaleString };
  /**
   * Self-USE with an item or knowledge. Map keys can be:
   *   - item-id (e.g. "item_healing_herb")           → USE that item on yourself
   *   - "knowledge:<factId>" (e.g. "knowledge:moms_advice") → trigger when a
   *     specific knowledge has been gained (USE the memory on yourself)
   * Outcome is a standard ActionOutcome with narration + events.
   */
  useCombinations?: Record<string, ActionOutcome>;
  /**
   * Self-DARE entries — multiple possible introspective challenges
   * (e.g. one tied to a specific beat or after gaining certain knowledge).
   * Engine picks the first whose triggerCondition matches, falls through
   * to a generic gate when none does. Discriminated by `kind`: mini-game
   * or dice (max 1 dice per adventure, mandatory recoveryOnFail).
   */
  dares?: PlayerSelfDareConfig[];
  /**
   * Self-TALK entries — internal monologue seeds. Each seed is a canned
   * response; an optional triggerCondition narrows when it fires. The
   * engine picks the first matching seed.
   */
  talkSeeds?: Array<{
    id: string;
    triggerCondition?: {
      currentBeatId?: number;
      requiredKnowledge?: string[];
    };
    response: LocaleString;
    /**
     * Optional knowledge fact emitted as a side-effect when this seed
     * fires. Lets self-talk advance plot-relevant insight (e.g.
     * remembering mom's advice unlocks a beat).
     */
    revealsKnowledge?: KnowledgeFact;
  }>;
}

// ============================================================================
// BookLore — persisted book identity inside the skeleton
// ============================================================================

/**
 * A book character snapshot inside `AdventureSkeleton.bookLore.characters`.
 * Loaded from `cnt_entities.data` at build time and frozen into the skeleton
 * so PLAY-TURN doesn't need DB joins to find character voice / persona.
 */
export interface AdventureBookLoreCharacter {
  /** cnt_entities.id of the underlying world entity. */
  id: string;
  name: LocaleString;
  role?: LocaleString;
  /** From cnt_entities.data.persona.traits. */
  traits?: string[];
  /** From cnt_entities.data.persona.speakingStyle. */
  speakingStyle?: LocaleString;
  /** Optional appearance hint for narration anchoring. */
  appearance?: LocaleString;
  /** Species (e.g. "human", "dragon", "paper construct"). */
  species?: string;
  age?: string;
  gender?: string;
  isProtagonist?: boolean;
}

/**
 * One section-context snapshot inside `AdventureSkeleton.bookLore.sectionContexts`.
 * Copied verbatim from `book_data.adventures.sectionContexts` at build time so
 * the skeleton is self-contained for PLAY-TURN (no DB joins).
 *
 * Re-uses the full `AdventureSectionContext` shape — the skeleton-time
 * snapshot is identical to the prep-time persisted form.
 */
export type AdventureBookLoreSection = AdventureSectionContext;

/**
 * Persisted book identity, materialised in `AdventureSkeleton.bookLore` by
 * `AdventureBuildPipelineOrchestrator.assembleSkeleton` from the
 * AdventureContextBundle. Lives next to beats/npcs/items so PLAY-TURN has
 * full book context without DB joins.
 *
 * Optional fields mirror the source data — not every book has a fully
 * filled `whiteboardStoryConfig.concept` (older Story-Spark books may
 * skip parts), so consumers must handle missing keys gracefully.
 */
export interface AdventureBookLore {
  /** Genre name + description (from concept.genre). */
  genre?: { name?: string; description?: string };
  /** Setting (world anchor) — name + atmosphere + description + visualAesthetic. */
  setting?: {
    name?: string;
    atmosphere?: string;
    description?: string;
    visualAesthetic?: string;
  };
  /** narrativeStyle — tone, tense, perspective, linguisticStyle, … */
  narrativeStyle?: {
    tone?: string;
    tense?: string;
    perspective?: string;
    linguisticStyle?: string;
    sentenceComplexity?: string;
    temporalStructure?: string;
    narrativeTechnique?: string;
  };
  /** writingGuidance — avoidances + descriptionDensity. */
  writingGuidance?: {
    avoidances?: string;
    descriptionDensity?: string;
  };
  /** Plot-level pulse — premise + key moments from concept.plot. */
  plot?: {
    premise?: string;
    keyMoments?: string[];
  };
  /** Themes from the book (concept.themes if available, else hook.themes). */
  themes: string[];
  /** Book characters with full persona (re-use anchor + voice consistency). */
  characters: AdventureBookLoreCharacter[];
  /** Section-context snapshots (verbatim from book_data.adventures.sectionContexts). */
  sectionContexts: AdventureBookLoreSection[];
  /** Optional spark-seed personalization (childName, childAge, derivedPitch). */
  sparkSeed?: {
    childName?: string;
    childAge?: number;
    derivedPitch?: string;
  };
  /**
   * Plot-relationship copied from the hook. PLAY-TURN reads this to decide
   * whether NPCs can remember book events ('after-story') or live in an
   * alternate reality ('what-if').
   */
  narrativeFraming?: AdventureNarrativeFraming;
}

// ============================================================================
// Intro — narrative onboarding shown at adventure start (Pass 7 output)
// ============================================================================

/**
 * Structured 3-block narrative intro generated by the build-intro pass.
 * Rendered as an animated fade-in sequence when the player first opens
 * the adventure (turnLog empty). All blocks are written in the informal
 * 2nd person ("du"), in the book's language only.
 *
 * Optional on AdventureSkeleton — older skeletons (pre-Pass-7) have no
 * intro field and the frontend falls back to rendering location.description
 * + beats[0].summary as before.
 */
export interface AdventureIntro {
  /** World + mood + atmosphere. ~60-100 words. Establishes the setting through the senses. */
  opening: LocaleString;
  /** Player identity with the real character name from the book. ~40-70 words. */
  playerStanza: LocaleString;
  /** Conflict + first hint of an affordance. ~50-80 words. */
  situation: LocaleString;
}

// ============================================================================
// Skeleton (full adventure definition)
// ============================================================================

export interface AdventureSkeleton {
  /** Schema version for forward compatibility. */
  schemaVersion: 1;

  beats: AdventureBeat[];
  npcs: AdventureNPC[];
  locations: AdventureLocation[];
  items: AdventureItem[];

  startBeatId: number;
  startLocationId: string;

  /** Win/Fail conditions (LLM evaluates against current state to advance beats). */
  winCondition: LocaleString;
  failCondition: LocaleString;

  /** Adventure-Genre inherited from the hook. Drives narration + build prompts. */
  adventureGenre: AdventureGenre;
  themes: string[];

  /**
   * Player-character introspection data — required. BUILD-actions emits
   * this on every adventure; the engine routes Self-actions through it.
   */
  playerSelf: AdventurePlayerSelf;

  /**
   * Persisted book identity (genre, setting, narrativeStyle, themes, full
   * character personas, compressed section summaries). Materialised by the
   * Build pipeline so PLAY-TURN sees the full book without DB joins.
   *
   * Optional for backward-compat with skeletons built before the
   * max-context refactor. New builds always emit it.
   */
  bookLore?: AdventureBookLore;

  /**
   * Narrative 3-block onboarding produced by the build-intro pass. Frontend
   * renders this as an animated fade-in sequence on first mount. Optional —
   * soft-fail in the build pipeline leaves it undefined, in which case the
   * frontend falls back to location.description + beats[0].summary.
   */
  intro?: AdventureIntro;

  /**
   * Deterministic walkthrough computed at build time by `computeFullWalkthrough`.
   * Acts as a hard solvability proof — if the engine cannot produce a non-null
   * walkthrough, the build fails. Frontend reads this for offline display in
   * dev tooling; live hints recompute against the current state.
   */
  walkthrough?: HintStep[];
}

// ============================================================================
// Hint / Walkthrough — deterministic next-step suggestion
// ============================================================================

/**
 * Verbs the hint engine can emit. Identical to the player verb set plus an
 * additional 'GO_TO' that represents "move to another location" (technically
 * a separate movement endpoint on the server, not a Verb; semantically still
 * an action the player must take).
 */
export type HintVerb = 'GO_TO' | Verb;

/**
 * Reason WHY the player is currently blocked from completing the next beat.
 * Drives spoiler-stage rendering and (later) LLM pacing-hint injection in
 * the play-turn prompt.
 */
export interface HintBlockReason {
  kind:
    | 'missing-item'
    | 'missing-knowledge'
    | 'missing-npc-status'
    | 'wrong-location'
    | 'combat-pending'
    | 'beat-trigger';
  /** ID of the missing thing (item-id, fact-id, npc-id, location-id, …). */
  targetId: string;
  /** Optional extra context (e.g. required NPC-status when kind='missing-npc-status'). */
  extraInfo?: string;
}

/**
 * Deterministic next-step suggestion produced by `computeNextHint`. Dual-use:
 *   - UI renders `concrete` / `spoiler` as i18n-rendered strings via hintTemplates
 *   - Tests assert on `action` for determinism
 *   - Future LLM pacing-injection consumes `concrete` + `whyBlocked` for
 *     subtle narrative weaving in play-turn prompts.
 */
export interface HintStep {
  /** Machine-readable — for tests, plan comparison, LLM injection. */
  action: {
    verb: HintVerb;
    /** Target ID (locationId, npcId, itemId, interactableId, __player_self__). */
    targetId: string;
    /** Second target for USE A on B. */
    secondaryTargetId?: string;
  };
  /** Human-readable — concrete stage (stage 1, always visible). */
  concrete: LocaleString;
  /** Human-readable — spoiler stage (stage 2, revealed on demand). */
  spoiler: LocaleString;
  /** Why is the player stuck? For the spoiler rationale + LLM injection. */
  whyBlocked: HintBlockReason;
  /** ID of the beat this step is meant to advance. */
  beatId: number;
}

/**
 * One entry in the reverse-index: which action delivers a particular
 * state mutation (item, fact, NPC status, combat win).
 */
export interface ActionSource {
  /** Verb the player must invoke (TAKE / USE / DARE / TALK / GIVE / COMBAT). */
  verb: 'TAKE' | 'USE' | 'DARE' | 'TALK' | 'GIVE' | 'COMBAT-WIN';
  /** Target of the verb (interactableId, npcId, or __player_self__). */
  targetId: string;
  /** For USE: the secondary item-id required. */
  secondaryTargetId?: string;
  /** Where in the skeleton this source originates. */
  source:
    | 'interactable.use'
    | 'interactable.dare'
    | 'player.use'
    | 'player.dare'
    | 'player.talk'
    | 'item.initial'
    | 'combat.win';
  /** For DARE: which outcome branch yields the desired effect. */
  outcomeBranch?: 'success' | 'partial' | 'fail';
  /** For DARE: kind of the underlying dare-config (drives the hint verb-phrase). */
  dareKind?: 'minigame' | 'dice';
  /**
   * Trigger-condition mirror from PlayerSelf entries (dares, talkSeeds).
   * The engine's `pickMatchingTrigger` rejects sources whose
   * `currentBeatId` / `requiredKnowledge` don't match the live state — the
   * solver must mirror that to avoid suggesting actions that the turnEngine
   * would silently reject with "Du sammelst dich, doch dir fehlt der Mut"
   * ("you collect yourself, but you lack the courage").
   */
  triggerCondition?: {
    currentBeatId?: number;
    requiredKnowledge?: string[];
  };
  /** False for DARE (dice-based), true for canned outcomes. */
  isSafe: boolean;
  /** Location where this action must be performed. */
  locationId: string;
  /** Lowest beat at which `locationId` is reachable (undefined = always). */
  beatGate?: number;
}

/**
 * Reverse-Index over the skeleton, used by `computeNextHint` to ask:
 * "Which actions produce Item X / Fact F / NPC-Status S?"
 *
 * Built once per (skeleton, build-time), cached per session. Pure data, no
 * runtime state — safe to memoise.
 */
export interface SkeletonReverseIndex {
  /** itemId → all actions that deliver this item. */
  itemSources: Map<string, ActionSource[]>;
  /** factId → all actions that grant this knowledge-fact. */
  factSources: Map<string, ActionSource[]>;
  /** `${npcId}:${status}` → all actions that set the NPC to that status. */
  npcStatusSources: Map<string, ActionSource[]>;
  /** npcId → locationId (first occurrence wins, mirrors skeletonValidator). */
  npcLocationIndex: Map<string, string>;
  /** factId → human-readable summary of the fact (for hint purpose-clauses). */
  factSummaries: Map<string, LocaleString>;
}

// ============================================================================
// Session state (live game state, persisted in user_adventure_sessions.state)
// ============================================================================

export interface AdventureSessionState {
  schemaVersion: 1;

  // Position
  currentBeatId: number;
  currentLocationId: string;
  /**
   * Locations the player has set foot in, in visit order. Drives "jump to
   * known location" on the map (you can re-visit any location you've seen
   * regardless of direct connection) and First-Visit-LLM-narration vs
   * Code-only-move dispatch.
   */
  visitedLocations: string[];

  // Possessions
  inventory: string[];               // Item.id[]
  knowledgeGained: KnowledgeFact[];

  /**
   * Live NPC status, keyed by npc.id. Initialised from skeleton.npcs[i].initialStatus
   * in createInitialSessionState. Mutated by eventApplier when a
   * npcStatusChange event is applied. Used by triggerEvaluator for
   * `npc-status` predicates.
   */
  npcStatuses: Record<string, NPCStatus>;

  // Beat progress per beat (for COMBAT counters etc.)
  beatProgress: Record<number, BeatProgress>;

  // Stuck-pacing tracker — increments per turn spent in current beat without progress
  stuckTurns: number;

  // Cache — LOOK responses for entities, keyed by entityId.
  // Format: `lookCache['npc_lina']`, `lookCache['interactable_loose_stone']`, …
  lookCache: Record<string, LocaleString>;

  /**
   * Interactables the player has already encountered at a
   * given location (either via inline `[[id|...]]` markers in the LLM
   * narration or by directly clicking them with TAKE/USE/DARE). The
   * "Umsehen" ("look around") reveal (LOOK without a target) instructs the
   * LLM to reveal exactly ONE undiscovered hotspot per click so the world
   * reveals itself progressively rather than dumping every hotspot at
   * once.
   *
   * Keyed by locationId. Initialised to `{}` by createInitialSessionState.
   */
  discoveredInteractables: Record<string, string[]>;

  // Turn log (last N turns kept for LLM context; older summarised)
  turnLog: TurnEntry[];

  // Settings
  ttsEnabled: boolean;
  sfxEnabled: boolean;

  // Current mood (driven by moodChange events, controls background animation)
  currentMood: AdventureMood;

  /**
   * Mini-Game / Recovery — Interactable.id's unlocked by a recoveryActivated
   * event (emitted when the single dice-DARE per adventure fails). The engine
   * filters these out of the "gated" list so the player can interact with the
   * 2-4 recovery hotspots in the current beat to get out of the mess.
   * Initialised to [] by createInitialSessionState. Cleared when the active
   * beat advances.
   */
  activeRecoveryInteractableIds?: string[];
  /**
   * Active recovery's augmented completion criterion — ANDed with the
   * current beat's regular completion trigger. Set when a recoveryActivated
   * event with an augmentedCompletion arrives; cleared on beat advance.
   * Forces the player to actually complete the recovery hotspots before
   * the beat can progress (defense against side-stepping recovery).
   */
  activeRecoveryAugmentedCompletion?: BeatCompletionTrigger;
}

export type AdventureMood = 'peaceful' | 'tense' | 'mysterious' | 'dangerous';

export interface BeatProgress {
  successes: number;                 // count of successful rolls (for COMBAT)
  attempts: number;                  // total attempts at gated rolls
  startedAt: string;                 // ISO timestamp first turn in this beat
}

export interface KnowledgeFact {
  id: string;
  summary: LocaleString;
  gainedAt: string;                  // ISO timestamp
}

export interface TurnEntry {
  turnNumber: number;
  beatId: number;
  verb: Verb;
  targetId?: string;
  /**
   * Narration text (≤ 4000 chars). May contain inline `[[id|displayText]]`
   * mention markers. Frontend parses them into clickable hotspots
   * (only when this turn's `locationId` matches the player's current
   * location; otherwise rendered as plain displayText via the parser).
   */
  narrationSnippet: string;
  events: TurnEvent[];
  timestamp: string;
  /**
   * Location at which this turn happened. Drives the "hotspots in
   * old turns are clickable only when the turn occurred in the player's
   * current location" rule.
   */
  locationId: string;
  /**
   * Locations that became newly reachable through this turn — i.e. their
   * `requiredBeatId` was overcome by the beat-progression this turn caused.
   * Rendered as "Neuer Weg:" ("new path") pills below the narration. Engine-computed,
   * not LLM-emitted. Filtered to locations adjacent to `locationId` via
   * `connectionIds` so pills are never dead-ends.
   */
  newlyUnlockedLocations?: string[];
}

// ============================================================================
// Verbs (the 6-button action set)
// ============================================================================

export type Verb = 'LOOK' | 'TALK' | 'TAKE' | 'GIVE' | 'USE' | 'DARE';

export const VERBS: Verb[] = ['LOOK', 'TALK', 'TAKE', 'GIVE', 'USE', 'DARE'];

/**
 * Verbs that the engine can resolve without an explicit target — `LOOK`
 * means "look around" (current location), `DARE` means a generic
 * "summon courage / leap of faith" attempt. The frontend uses this set
 * to (a) make the current-location pill clickable as a no-target action
 * sink, and (b) hide the travel-pill bar (which would be no-ops anyway).
 */
export const NO_TARGET_VERBS: ReadonlySet<Verb> = new Set<Verb>(['LOOK', 'DARE']);
export const isNoTargetVerb = (verb: Verb | null): verb is Verb =>
  verb !== null && NO_TARGET_VERBS.has(verb);

export interface PlayerAction {
  verb: Verb;
  /** ID of the target entity (NPC, item, interactable, location). */
  targetId?: string;
  /** Optional second target for USE (e.g. USE key ON door). */
  secondaryTargetId?: string;
  /**
   * Mini-Game result, supplied by the frontend when a `kind:'minigame'` DARE
   * was resolved. The engine routes success/partial/fail to the same outcome
   * branches as a dice roll. Absent for non-mini-game actions; defaults to
   * 'fail' if the DARE is a mini-game but the frontend didn't supply a result
   * (defensive — should never happen in normal play).
   */
  minigameResult?: 'success' | 'partial' | 'fail';
}

// ============================================================================
// Turn Events (LLM output → code applies to state)
// ============================================================================

/**
 * Discriminated union — all the things the engine can do per turn.
 * LLM emits these as JSON; code validates and applies. Anything the LLM
 * tries to emit outside this vocabulary is dropped.
 */
export type TurnEvent =
  | NarrationEvent
  | DiceRollRequestEvent
  | DiceRollResultEvent
  | InventoryAddEvent
  | InventoryRemoveEvent
  | KnowledgeGainedEvent
  | NPCStatusChangeEvent
  | LocationChangeEvent
  | BeatCompletedEvent
  | CombatProgressEvent
  | MoodChangeEvent
  | SfxPlayEvent
  | GateBlockedEvent
  | AdventureEndedEvent
  | MiniGameResolvedEvent
  | RecoveryActivatedEvent;

export interface NarrationEvent {
  type: 'narration';
  text: string;                      // free LLM text
}

export interface DiceRollRequestEvent {
  type: 'rollRequired';
  difficulty: DareDifficulty;
  context: string;                   // 'climb_tree', 'persuade_guard', etc.
}

export interface DiceRollResultEvent {
  type: 'rollResult';
  result: number;                    // 1-6
  level: 'fail' | 'partial' | 'success';
  context: string;
}

export interface InventoryAddEvent {
  type: 'inventoryAdd';
  itemId: string;                    // must exist in skeleton.items
}

export interface InventoryRemoveEvent {
  type: 'inventoryRemove';
  itemId: string;
}

export interface KnowledgeGainedEvent {
  type: 'knowledgeGained';
  factId: string;                    // stable string LLM picks
  summary: LocaleString;
}

export interface NPCStatusChangeEvent {
  type: 'npcStatusChange';
  npcId: string;
  status: NPCStatus;
}

export interface LocationChangeEvent {
  type: 'locationChange';
  locationId: string;
}

export interface BeatCompletedEvent {
  type: 'beatCompleted';
  beatId: number;
  /** Optional override of the next beat (defaults to beatId + 1). */
  nextBeatId?: number;
}

export interface CombatProgressEvent {
  type: 'combatProgress';
  beatId: number;
  /** Delta: +1 success, +1 attempt, etc. */
  successDelta?: number;
  attemptDelta?: number;
}

export interface MoodChangeEvent {
  type: 'moodChange';
  mood: AdventureMood;
}

export interface SfxPlayEvent {
  type: 'sfx';
  /** Semantic key — code resolves to bucket path. */
  key: SfxKey;
}

export type SfxKey =
  | 'dice'
  | 'success'
  | 'failure'
  | 'combat_hit'
  | 'item_pickup'
  | 'door_open'
  | 'footsteps'
  | 'magic'
  | 'ambient_forest'
  | 'ambient_cave'
  // Mini-Game generic feedback
  | 'minigame_win'
  | 'minigame_fail'
  | 'minigame_partial'
  | 'minigame_tap'        // generic click feedback (Simon-button, Number-keypad, etc.)
  | 'minigame_correct'    // per-input correct (Simon-step matched, Insult-counter matched)
  | 'minigame_wrong';     // per-input wrong

/**
 * Engine-injected when player tries to do something they can't (e.g. attack
 * dragon without dragon-slayer sword). NOT emitted by LLM — code generates it.
 */
export interface GateBlockedEvent {
  type: 'gateBlocked';
  reason:
    | 'requiredItem'
    | 'requiredKnowledge'
    | 'wrongLocation'
    | 'notPickupable'
    | 'notInInventory'
    | 'unknownTarget';
  message: LocaleString;
}

export interface AdventureEndedEvent {
  type: 'adventureEnded';
  outcome: 'won' | 'abandoned';
  finalNarration: LocaleString;
}

/**
 * Emitted by turnEngine when a mini-game DARE resolved. The actual game
 * outcome (success/partial/fail) came from the frontend via
 * `action.minigameResult`. This event lets the UI know which kind of
 * mini-game was resolved (for end-of-turn SFX / narration / animation).
 */
export interface MiniGameResolvedEvent {
  type: 'minigameResolved';
  kind: MiniGameKind;
  outcome: MiniGameOutcome;
  /** Same target context the DARE was attached to (interactable id, 'self', combat). */
  context: string;
}

/**
 * Emitted by turnEngine when the single dice-DARE per adventure rolled a
 * fail. The listed interactable ids in the current beat are now ungated;
 * the player must complete them to get out of the mess (recovery loop).
 */
export interface RecoveryActivatedEvent {
  type: 'recoveryActivated';
  interactableIds: string[];
  /**
   * Optional augmented completion criterion. The beat's normal completion
   * trigger is ANDed with this — the player must satisfy BOTH the original
   * triggers AND the recovery's augmentation to escape. Comes straight
   * from `dare.recoveryOnFail.augmentedCompletion` on the failed dice DARE.
   */
  augmentedCompletion?: BeatCompletionTrigger;
}

// ============================================================================
// DB row types (re-exported from generated database.types.ts for ergonomics)
// ============================================================================

export type AdventureRow = {
  id: string;
  book_id: string;
  hook_id: string;
  title: LocaleString;
  pitch: LocaleString;
  skeleton: AdventureSkeleton | null;
  build_status: 'pending' | 'building' | 'ready' | 'failed';
  build_job_id: string | null;
  build_error: string | null;
  created_at: string;
  updated_at: string;
};

export type AdventureSessionRow = {
  id: string;
  adventure_id: string;
  user_id: string;
  state: AdventureSessionState;
  status: 'active' | 'won' | 'abandoned';
  restart_count: number;
  started_at: string;
  last_played_at: string;
  completed_at: string | null;
};

// ============================================================================
// Helpers — constants used across the engine
// ============================================================================

/**
 * Adventure-mode maturity classification.
 *
 * Three child age-brackets ('7-8' / '9-11' / '12-13') apply only to
 * BookType.ChildrensBook (driven by `targetAgeGroup`). The '14+' bracket is
 * a blanket classification for every non-ChildrensBook (YoungAdult, Novel)
 * — derived by `deriveAdventureMaturity()` in
 * `src/lib/services/adventure/maturity.ts`.
 *
 * Books with ChildrensBook + targetAgeGroup ∈ {'2-3', '4-6'} are NOT eligible
 * (helper returns null).
 */
export const ADVENTURE_ELIGIBLE_AGE_GROUPS = ['7-8', '9-11', '12-13', '14+'] as const;
export type AdventureEligibleAgeGroup = (typeof ADVENTURE_ELIGIBLE_AGE_GROUPS)[number];

/** Alias — `AdventureMaturity` is the preferred name for new code (the union now also covers non-Children-bookTypes via '14+'). */
export type AdventureMaturity = AdventureEligibleAgeGroup;

export function isAdventureEligibleAgeGroup(
  ageGroup: string | undefined | null,
): ageGroup is AdventureEligibleAgeGroup {
  return ageGroup != null && (ADVENTURE_ELIGIBLE_AGE_GROUPS as readonly string[]).includes(ageGroup);
}

/** Beat-count range per maturity — drives EXTRACT/BUILD prompt constraints. */
export const BEAT_COUNT_RANGE: Record<AdventureEligibleAgeGroup, { min: number; max: number }> = {
  '7-8': { min: 3, max: 5 },
  '9-11': { min: 5, max: 7 },
  '12-13': { min: 6, max: 9 },
  '14+': { min: 7, max: 10 },
};

/** Default initial session state for a new game. */
export function createInitialSessionState(
  skeleton: AdventureSkeleton,
): AdventureSessionState {
  const npcStatuses: Record<string, NPCStatus> = {};
  for (const npc of skeleton.npcs) {
    npcStatuses[npc.id] = npc.initialStatus;
  }
  return {
    schemaVersion: 1,
    currentBeatId: skeleton.startBeatId,
    currentLocationId: skeleton.startLocationId,
    visitedLocations: [skeleton.startLocationId],
    inventory: [],
    knowledgeGained: [],
    npcStatuses,
    beatProgress: {},
    stuckTurns: 0,
    lookCache: {},
    discoveredInteractables: {},
    turnLog: [],
    ttsEnabled: false,
    sfxEnabled: true,
    currentMood: 'peaceful',
  };
}
