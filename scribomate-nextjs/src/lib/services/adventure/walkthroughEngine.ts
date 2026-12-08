/**
 * Walkthrough Engine — deterministic next-step computation for the Adventure-Mode hint system.
 *
 * Dual-use:
 *   - Build time: `computeFullWalkthrough(skeleton)` simulates a full play-
 *     through to verify solvability and serialise the canonical path into
 *     `skeleton.walkthrough`.
 *   - Runtime: `computeNextHint(skeleton, state)` answers "what should the
 *     player do right now?" against the live session state — for the
 *     light-bulb hint UI AND for the post-turn stuck-counter recalibration
 *     in `turnEngine.finalize()`.
 *
 * Architectural contract:
 *   - Pure functions; no IO, no logging side-effects (except eventApplier
 *     warnings during full-walkthrough simulation, which is expected).
 *   - Isomorph — same module runs server (turnEngine, build orchestrator)
 *     and client (useAdventureHint hook).
 *   - Reverse-index is data-only; caller is responsible for caching it.
 */

import type {
  ActionOutcome,
  ActionSource,
  AdventureLocation,
  AdventureSessionState,
  AdventureSkeleton,
  BeatCompletionTrigger,
  CombatBeat,
  HintBlockReason,
  HintStep,
  Interactable,
  LocaleString,
  NPCStatus,
  SkeletonReverseIndex,
  TurnEvent,
} from '@/shared/types/adventure.types';
import { PLAYER_SELF_TARGET_ID } from '@/shared/types/adventure.types';
import {
  buildNpcLocationIndex,
  reachableLocations,
  resolveItemLocation,
  type ReachabilityGraph,
} from './skeletonValidator';
import { evaluateTrigger } from './triggerEvaluator';
import {
  isCombatBeat,
  applyBeatCompletion,
  maybeAdvanceBeat,
  nextBeatAfter,
} from './beatProgression';
import { applyEvents } from './eventApplier';
import { renderHintTexts, type HintTextInput } from './hintTemplates';

// ============================================================================
// Section 1 — Reverse-Index
// ============================================================================

/**
 * Build the reverse-index from a skeleton. Pure function; same skeleton
 * always yields an identical (deeply-equal) index. Cache per session.
 */
export function buildReverseIndex(skeleton: AdventureSkeleton): SkeletonReverseIndex {
  const itemSources = new Map<string, ActionSource[]>();
  const factSources = new Map<string, ActionSource[]>();
  const npcStatusSources = new Map<string, ActionSource[]>();
  const factSummaries = new Map<string, LocaleString>();
  const npcLocationIndex = buildNpcLocationIndex(skeleton);

  const pushItem = (id: string, src: ActionSource) =>
    pushInto(itemSources, id, src);
  const pushFact = (id: string, src: ActionSource, summary?: LocaleString) => {
    pushInto(factSources, id, src);
    if (summary && !factSummaries.has(id)) factSummaries.set(id, summary);
  };
  const pushNpc = (npcId: string, status: NPCStatus, src: ActionSource) =>
    pushInto(npcStatusSources, `${npcId}:${status}`, src);

  // ---- Items: initial placement ----
  // Each pickup-able item can be obtained via TAKE at its initial location,
  // or by TALK-ing to the NPC who holds it.
  //
  // TAKE-Reachability gate: the Adventure UI only exposes items as
  // clickable hotspots when a `[[itemId|…]]` marker exists in the
  // narration of the item's location. If the LLM placed an item with
  // `pickupable: true` but forgot to mark it anywhere, the player has no
  // way to grab it — index it as NOT-takeable, so the solver falls
  // through to alternative sources (NPC give, useCombo hand-out).
  // Items handed out by NPCs go through the TALK source instead, which
  // is always reachable (NPCs render as Chips regardless of markers).
  for (const item of skeleton.items) {
    if (!item.pickupable) continue;
    const loc = resolveItemLocation(item, npcLocationIndex);
    if (!loc) continue;
    const raw = item.initialLocation;
    if (raw.startsWith('npc:')) {
      const npcId = raw.slice(4);
      pushItem(item.id, {
        verb: 'TALK',
        targetId: npcId,
        source: 'item.initial',
        isSafe: true,
        locationId: loc,
      });
    } else if (isItemMarkedInLocation(skeleton, item.id, loc)) {
      pushItem(item.id, {
        verb: 'TAKE',
        targetId: item.id,
        source: 'item.initial',
        isSafe: true,
        locationId: loc,
      });
    }
    // No else — item without marker is UI-unreachable via TAKE. If no
    // other source (inventoryAdd via DARE/USE-combo) exists, the
    // solver will return null for any beat depending on this item.
  }

  // ---- Interactable useCombinations + dares ----
  for (const location of skeleton.locations) {
    for (const interactable of location.interactables) {
      // useCombinations: USE <item> on <interactable>
      if (interactable.useCombinations) {
        for (const [itemKey, outcome] of Object.entries(interactable.useCombinations)) {
          indexOutcomeEvents(outcome, {
            verb: 'USE',
            targetId: interactable.id,
            secondaryTargetId: itemKey,
            source: 'interactable.use',
            isSafe: true,
            locationId: location.id,
            beatGate: location.requiredBeatId,
          }, pushItem, pushFact, pushNpc);
        }
      }
      // dare branches: DARE on <interactable>
      if (interactable.dare) {
        const branches: Array<['success' | 'partial' | 'fail', ActionOutcome]> = [
          ['success', interactable.dare.onSuccess],
          ['partial', interactable.dare.onPartial],
          ['fail', interactable.dare.onFail],
        ];
        for (const [branch, outcome] of branches) {
          indexOutcomeEvents(outcome, {
            verb: 'DARE',
            targetId: interactable.id,
            source: 'interactable.dare',
            outcomeBranch: branch,
            dareKind: interactable.dare.kind,
            isSafe: false,
            locationId: location.id,
            beatGate: location.requiredBeatId,
          }, pushItem, pushFact, pushNpc);
        }
      }
    }
  }

  // ---- PlayerSelf branches ----
  const self = skeleton.playerSelf;
  // useCombinations keys can be itemId OR "knowledge:<factId>"
  if (self.useCombinations) {
    for (const [key, outcome] of Object.entries(self.useCombinations)) {
      const secondary = key.startsWith('knowledge:') ? key : key;
      indexOutcomeEvents(outcome, {
        verb: 'USE',
        targetId: PLAYER_SELF_TARGET_ID,
        secondaryTargetId: secondary,
        source: 'player.use',
        isSafe: true,
        // playerSelf actions have no location gate — player can always self-USE
        locationId: '__any__',
      }, pushItem, pushFact, pushNpc);
    }
  }
  // dares
  if (self.dares) {
    for (const dare of self.dares) {
      const branches: Array<['success' | 'partial' | 'fail', ActionOutcome]> = [
        ['success', dare.onSuccess],
        ['partial', dare.onPartial],
        ['fail', dare.onFail],
      ];
      for (const [branch, outcome] of branches) {
        indexOutcomeEvents(outcome, {
          verb: 'DARE',
          targetId: PLAYER_SELF_TARGET_ID,
          source: 'player.dare',
          outcomeBranch: branch,
          dareKind: dare.kind,
          isSafe: false,
          locationId: '__any__',
          triggerCondition: dare.triggerCondition,
        }, pushItem, pushFact, pushNpc);
      }
    }
  }
  // talkSeeds may reveal knowledge as a synthesized side-effect
  if (self.talkSeeds) {
    for (const seed of self.talkSeeds) {
      if (seed.revealsKnowledge) {
        pushFact(seed.revealsKnowledge.id, {
          verb: 'TALK',
          targetId: PLAYER_SELF_TARGET_ID,
          source: 'player.talk',
          isSafe: true,
          locationId: '__any__',
          triggerCondition: seed.triggerCondition,
        }, seed.revealsKnowledge.summary);
      }
    }
  }

  // ---- Combat beats: defeat opponent ----
  for (const beat of skeleton.beats) {
    if (!isCombatBeat(beat)) continue;
    const npcLoc = npcLocationIndex.get(beat.opponentNpcId) ?? '__any__';
    pushNpc(beat.opponentNpcId, 'defeated', {
      verb: 'COMBAT-WIN',
      targetId: beat.opponentNpcId,
      source: 'combat.win',
      isSafe: false,
      locationId: npcLoc,
    });
  }

  return { itemSources, factSources, npcStatusSources, npcLocationIndex, factSummaries };
}

/**
 * Does ANY `interactable.look.text` in `locationId` contain a
 * `[[itemId|…]]` marker that the player can click to pick the item up?
 *
 * IMPORTANT — we deliberately scan ONLY `look.text`, NOT
 * `useCombinations[*].narration` or `dare.*.narration`:
 *
 *   - `useCombinations[item_X].narration` only renders AFTER the player
 *     triggers that combination, which for an item key requires the item
 *     to already be in the inventory. So a marker there is never the
 *     first clickable surface for the initial pickup.
 *   - `dare.*.narration` only renders AFTER the player rolls the DARE.
 *     Same problem — pickup must happen first.
 *   - `location.description` is rendered as PLAIN text (no marker parser
 *     on that surface), so markers there would be visible but not
 *     clickable.
 *
 * The only surface that renders pre-pickup AND parses markers is
 * `interactable.look.text` — that's the one we check. The Adventure UI
 * does not render loose items as their own chips, so if no look.text
 * carries the marker, the player has no way to grab the item.
 */
export function isItemMarkedInLocation(
  skeleton: AdventureSkeleton,
  itemId: string,
  locationId: string,
): boolean {
  const loc = skeleton.locations.find((l) => l.id === locationId);
  if (!loc) return false;
  const re = new RegExp(`\\[\\[${escapeForRegex(itemId)}\\|`);
  for (const ix of loc.interactables) {
    if ('text' in ix.look && containsMarker(ix.look.text, re)) return true;
  }
  return false;
}

function containsMarker(s: LocaleString | undefined, re: RegExp): boolean {
  if (!s) return false;
  for (const v of Object.values(s)) {
    if (typeof v === 'string' && re.test(v)) return true;
  }
  return false;
}

function escapeForRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function pushInto<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) {
    list.push(value);
  } else {
    map.set(key, [value]);
  }
}

/**
 * Walk an ActionOutcome's events and push to the corresponding reverse-index.
 * `source` is the partial ActionSource (verb/target/locationId/etc.) — this
 * helper attaches the source to every relevant event-kind.
 */
function indexOutcomeEvents(
  outcome: ActionOutcome,
  source: ActionSource,
  pushItem: (id: string, src: ActionSource) => void,
  pushFact: (id: string, src: ActionSource, summary?: LocaleString) => void,
  pushNpc: (npcId: string, status: NPCStatus, src: ActionSource) => void,
): void {
  for (const event of outcome.events) {
    switch (event.type) {
      case 'inventoryAdd':
        pushItem(event.itemId, source);
        break;
      case 'knowledgeGained':
        pushFact(event.factId, source, event.summary);
        break;
      case 'npcStatusChange':
        pushNpc(event.npcId, event.status, source);
        break;
      // Other event types (locationChange, mood, sfx, …) are not directly
      // indexed as state-deltas the hint engine plans against.
      default:
        break;
    }
  }
}

// ============================================================================
// Section 2 — computeNextHint
// ============================================================================

const MAX_RECURSION_DEPTH = 10;

/**
 * Compute the next concrete step the player should take to make plan-progress.
 *
 * Returns null when:
 *   - the adventure is won/lost,
 *   - no beat is active (shouldn't happen mid-game),
 *   - no action source can satisfy the next missing sub-trigger.
 */
export function computeNextHint(
  skeleton: AdventureSkeleton,
  state: AdventureSessionState,
  indexParam?: SkeletonReverseIndex,
  depth: number = 0,
): HintStep | null {
  if (depth > MAX_RECURSION_DEPTH) return null;
  const index = indexParam ?? buildReverseIndex(skeleton);

  // Find current beat
  const currentBeat = skeleton.beats.find((b) => b.id === state.currentBeatId);
  if (!currentBeat) return null;

  // Combat beat — short-circuit
  if (isCombatBeat(currentBeat)) {
    const progress = state.beatProgress[currentBeat.id];
    if (progress && progress.attempts >= currentBeat.maxAttempts && progress.successes < currentBeat.requiredSuccesses) {
      return null; // lost
    }
    // Player must be in the opponent's location before DARE-ing.
    const opponentLoc = index.npcLocationIndex.get(currentBeat.opponentNpcId);
    if (opponentLoc && state.currentLocationId !== opponentLoc) {
      const reachable = reachableNow(skeleton, state, state.currentBeatId);
      if (reachable.has(opponentLoc)) {
        return makeLocationHint(opponentLoc, skeleton, state, currentBeat.id);
      }
      // Unreachable opponent location is a build-time deadlock — surface as null.
      return null;
    }
    return makeCombatHint(skeleton, state, currentBeat, index);
  }

  // Non-combat: inspect completion trigger for missing parts
  const missing = collectMissingSubTriggers(currentBeat.completion, state, skeleton);
  if (missing.length === 0) {
    // Trigger already satisfied. Canonical path: the next turn / move call
    // on this state invokes `maybeAdvanceBeat` which advances + persists.
    //
    // Defense-in-depth: if persisted state was somehow desynced (historical
    // bug in a state-mutation surface, debug-tool write, manual SQL fix),
    // returning null here surfaces in the UI as `useAdventureHint.status =
    // 'dead-end'` ⇒ "Adventure nicht lösbar" ("adventure not solvable"). Instead, simulate the advance
    // locally (no persistence) and recurse — the user gets the *correct*
    // next hint, and the persisted state self-heals on the next user
    // action through the canonical advance path.
    //
    // `!adv.endedEvent` guard: when the satisfied beat IS the last beat,
    // adv.state.currentBeatId stays put (applyBeatCompletion returns the
    // state unchanged) — recursing would loop until MAX_RECURSION_DEPTH.
    // The adventure is won; the caller (useAdventureHint) flips status to
    // 'won' via isAdventureWon, no hint needed.
    const adv = maybeAdvanceBeat(state, skeleton);
    if (adv.advanced && !adv.endedEvent) {
      return computeNextHint(skeleton, adv.state, index, depth + 1);
    }
    return null;
  }

  // Pick the best missing sub-trigger to address.
  // Strategy: order by deterministic key (kind then id) so that the same
  // (skeleton, state) always picks the same target.
  const ordered = orderMissingTargets(missing);

  // For each missing target, try to produce a hint. First success wins.
  for (const target of ordered) {
    const hint = hintForMissingTarget(
      target,
      skeleton,
      state,
      index,
      currentBeat.id,
      depth,
    );
    if (hint) return hint;
  }
  return null;
}

/** A single unmet primitive sub-trigger, flattened from composites. */
type MissingTarget =
  | { kind: 'item'; itemId: string }
  | { kind: 'knowledge'; factId: string }
  | { kind: 'location'; locationId: string }
  | { kind: 'npc-status'; npcId: string; status: NPCStatus }
  | { kind: 'combat-won'; opponentNpcId: string };

/**
 * Flatten a (possibly composite) BeatCompletionTrigger into the list of
 * still-unmet primitive parts. For all-of: collect every unmet part. For
 * any-of: take the cheapest single branch (first unmet primitive set).
 */
function collectMissingSubTriggers(
  trigger: BeatCompletionTrigger,
  state: AdventureSessionState,
  skeleton: AdventureSkeleton,
): MissingTarget[] {
  switch (trigger.kind) {
    case 'has-item': {
      const inv = new Set(state.inventory);
      return trigger.itemIds
        .filter((id) => !inv.has(id))
        .map((itemId): MissingTarget => ({ kind: 'item', itemId }));
    }
    case 'has-knowledge': {
      const known = new Set(state.knowledgeGained.map((k) => k.id));
      return trigger.factIds
        .filter((id) => !known.has(id))
        .map((factId): MissingTarget => ({ kind: 'knowledge', factId }));
    }
    case 'visited-location': {
      const visited = new Set(state.visitedLocations);
      return trigger.locationIds
        .filter((id) => !visited.has(id))
        .map((locationId): MissingTarget => ({ kind: 'location', locationId }));
    }
    case 'npc-status': {
      if (state.npcStatuses[trigger.npcId] === trigger.status) return [];
      return [{ kind: 'npc-status', npcId: trigger.npcId, status: trigger.status }];
    }
    case 'combat-won': {
      if (evaluateTrigger(trigger, state, skeleton)) return [];
      return [{ kind: 'combat-won', opponentNpcId: trigger.opponentNpcId }];
    }
    case 'all-of': {
      const out: MissingTarget[] = [];
      for (const sub of trigger.triggers) {
        for (const m of collectMissingSubTriggers(sub, state, skeleton)) {
          out.push(m);
        }
      }
      return out;
    }
    case 'any-of': {
      // Look at each branch; pick the one with the fewest missing primitives.
      const branchResults = trigger.triggers
        .map((sub) => collectMissingSubTriggers(sub, state, skeleton))
        .filter((branch) => branch.length > 0);
      if (branchResults.length === 0) return [];
      branchResults.sort((a, b) => a.length - b.length);
      return branchResults[0];
    }
  }
}

/** Stable sort over missing targets for determinism. */
function orderMissingTargets(missing: MissingTarget[]): MissingTarget[] {
  const kindOrder: Record<MissingTarget['kind'], number> = {
    location: 0,
    item: 1,
    knowledge: 2,
    'npc-status': 3,
    'combat-won': 4,
  };
  return [...missing].sort((a, b) => {
    const ka = kindOrder[a.kind];
    const kb = kindOrder[b.kind];
    if (ka !== kb) return ka - kb;
    return targetIdOf(a).localeCompare(targetIdOf(b));
  });
}

function targetIdOf(t: MissingTarget): string {
  switch (t.kind) {
    case 'item': return t.itemId;
    case 'knowledge': return t.factId;
    case 'location': return t.locationId;
    case 'npc-status': return `${t.npcId}:${t.status}`;
    case 'combat-won': return t.opponentNpcId;
  }
}

/**
 * Produce a hint for one specific missing target. Returns null if no source
 * can satisfy it from the current state.
 */
function hintForMissingTarget(
  target: MissingTarget,
  skeleton: AdventureSkeleton,
  state: AdventureSessionState,
  index: SkeletonReverseIndex,
  beatId: number,
  depth: number,
): HintStep | null {
  // Visited-location: special-case, no reverse-index lookup needed — just
  // tell the player to GO there.
  if (target.kind === 'location') {
    return makeLocationHint(target.locationId, skeleton, state, beatId);
  }

  const sources = sourcesFor(target, index);
  if (sources.length === 0) return null;

  // Filter out sources whose triggerCondition.currentBeatId pins them to
  // another beat — the turnEngine would reject those silently with a
  // generic "kein Mut zum Sprung" ("no courage to leap") fallback. requiredKnowledge is handled
  // per-source inside the loop (rec-resolved like USE-Item-Prereqs).
  const usableSources = sources.filter((s) => isTriggerBeatOk(s, state));
  if (usableSources.length === 0) return null;

  // Filter to actions that are reachable in the current state.
  const reachable = reachableNow(skeleton, state, beatId);
  const ranked = rankSources(usableSources, state, reachable);

  for (const src of ranked) {
    // Combat-Win sources require finishing a combat beat. The combat hint
    // is produced separately when the engine reaches that beat — we cannot
    // shortcut it from here.
    if (src.verb === 'COMBAT-WIN') continue;

    // 0. Resolve triggerCondition.requiredKnowledge first — if the source
    //    needs prior knowledge the player doesn't have, recurse into the
    //    fact hint just like USE-Item-Prereqs below. Same pattern, same
    //    safety net (continue if no sub-hint surfaces).
    if (src.triggerCondition?.requiredKnowledge?.length) {
      const have = new Set(state.knowledgeGained.map((k) => k.id));
      const missingFact = src.triggerCondition.requiredKnowledge.find((k) => !have.has(k));
      if (missingFact) {
        const sub = computeNextHintForFact(skeleton, state, index, missingFact, beatId, depth);
        if (sub) return sub;
        continue;
      }
    }

    // 1. For USE, resolve item/knowledge prerequisite FIRST. The required
    //    item might itself be locally pickupable, which beats traveling to
    //    the action location.
    if (src.verb === 'USE' && src.secondaryTargetId) {
      const key = src.secondaryTargetId;
      if (key.startsWith('knowledge:')) {
        const factId = key.slice('knowledge:'.length);
        const known = state.knowledgeGained.some((k) => k.id === factId);
        if (!known) {
          const sub = computeNextHintForFact(skeleton, state, index, factId, beatId, depth);
          if (sub) return sub;
          continue;
        }
      } else {
        if (!state.inventory.includes(key)) {
          const sub = computeNextHintForItem(skeleton, state, index, key, beatId, depth);
          if (sub) return sub;
          continue;
        }
      }
    }

    // 2. Player must be at src.locationId (or it's __any__ for playerSelf).
    if (src.locationId !== '__any__' && state.currentLocationId !== src.locationId) {
      if (!reachable.has(src.locationId)) continue;
      return makeLocationHint(src.locationId, skeleton, state, beatId);
    }

    // 3. For TALK-to-get-item (item.initial with npc holder), the NPC must
    //    be present. ActionSource.locationId already encodes where the NPC is.
    //    No extra inventory check.

    return renderHint(skeleton, state, src, target, beatId, index);
  }

  return null;
}

function sourcesFor(target: MissingTarget, index: SkeletonReverseIndex): ActionSource[] {
  switch (target.kind) {
    case 'item': return index.itemSources.get(target.itemId) ?? [];
    case 'knowledge': return index.factSources.get(target.factId) ?? [];
    case 'npc-status': return index.npcStatusSources.get(`${target.npcId}:${target.status}`) ?? [];
    case 'combat-won': return index.npcStatusSources.get(`${target.opponentNpcId}:defeated`) ?? [];
    case 'location': return []; // handled by makeLocationHint
  }
}

/**
 * Rank candidate sources from "best" to "worst" given current state.
 *
 * Order (each tier descending):
 *   1. Immediately executable here-and-now (player at right location, has needed item)
 *   2. Safe (canned, isSafe=true) over Dare (isSafe=false)
 *   3. Spatially close (player already at action's location)
 *   4. Lexicographic by target/secondary IDs — final deterministic tiebreaker
 */
function rankSources(
  sources: ActionSource[],
  state: AdventureSessionState,
  reachable: Set<string>,
): ActionSource[] {
  return [...sources].sort((a, b) => {
    // 1. Immediately executable wins.
    const aExec = isImmediatelyExecutable(a, state, reachable);
    const bExec = isImmediatelyExecutable(b, state, reachable);
    if (aExec !== bExec) return aExec ? -1 : 1;
    // 2. Safe wins.
    if (a.isSafe !== b.isSafe) return a.isSafe ? -1 : 1;
    // 3. Same-location bonus.
    const aHere = a.locationId === state.currentLocationId || a.locationId === '__any__';
    const bHere = b.locationId === state.currentLocationId || b.locationId === '__any__';
    if (aHere !== bHere) return aHere ? -1 : 1;
    // 4. Lex tiebreaker for full determinism.
    const aKey = `${a.targetId}|${a.secondaryTargetId ?? ''}`;
    const bKey = `${b.targetId}|${b.secondaryTargetId ?? ''}`;
    return aKey.localeCompare(bKey);
  });
}

function isImmediatelyExecutable(
  src: ActionSource,
  state: AdventureSessionState,
  reachable: Set<string>,
): boolean {
  // triggerCondition gating — mirror of turnEngine's pickMatchingTrigger.
  // currentBeatId mismatches are already filtered out upstream in
  // hintForMissingTarget; this branch covers requiredKnowledge prereqs that
  // are still unresolved and therefore make the source NOT immediately
  // playable (even though it's at __any__).
  if (src.triggerCondition?.requiredKnowledge?.length) {
    const have = new Set(state.knowledgeGained.map((k) => k.id));
    if (!src.triggerCondition.requiredKnowledge.every((k) => have.has(k))) return false;
  }
  if (src.locationId !== '__any__' && src.locationId !== state.currentLocationId) {
    if (!reachable.has(src.locationId)) return false;
    return false; // travel still needed
  }
  if (src.verb === 'USE' && src.secondaryTargetId) {
    const key = src.secondaryTargetId;
    if (key.startsWith('knowledge:')) {
      const factId = key.slice('knowledge:'.length);
      return state.knowledgeGained.some((k) => k.id === factId);
    }
    return state.inventory.includes(key);
  }
  return true;
}

/**
 * Whether `src.triggerCondition.currentBeatId` matches the live state.
 * Sources pinned to a future beat are entirely unreachable from the
 * current turn — filtering them out at the source-list level avoids the
 * "Du sammelst dich" turnEngine fallback that fires when a hint suggests
 * a triggerCondition-locked Self-DARE.
 */
function isTriggerBeatOk(src: ActionSource, state: AdventureSessionState): boolean {
  const tc = src.triggerCondition;
  if (!tc || tc.currentBeatId === undefined) return true;
  return tc.currentBeatId === state.currentBeatId;
}

/** Reachable locations from current position, considering current beat gate. */
function reachableNow(
  skeleton: AdventureSkeleton,
  state: AdventureSessionState,
  beatId: number,
): Set<string> {
  const graph: ReachabilityGraph = {
    locations: skeleton.locations.map((l) => ({
      id: l.id,
      connectionIds: l.connectionIds,
      requiredBeatId: l.requiredBeatId,
    })),
    startLocationId: state.currentLocationId,
  };
  const r = reachableLocations(graph, beatId);
  // Add visited locations (re-visitable jumps) and current location.
  for (const v of state.visitedLocations) r.add(v);
  r.add(state.currentLocationId);
  return r;
}

// ---- Recursive prerequisite resolvers ----

function computeNextHintForItem(
  skeleton: AdventureSkeleton,
  state: AdventureSessionState,
  index: SkeletonReverseIndex,
  itemId: string,
  beatId: number,
  depth: number,
): HintStep | null {
  if (depth > MAX_RECURSION_DEPTH) return null;
  return hintForMissingTarget(
    { kind: 'item', itemId },
    skeleton,
    state,
    index,
    beatId,
    depth + 1,
  );
}

function computeNextHintForFact(
  skeleton: AdventureSkeleton,
  state: AdventureSessionState,
  index: SkeletonReverseIndex,
  factId: string,
  beatId: number,
  depth: number,
): HintStep | null {
  if (depth > MAX_RECURSION_DEPTH) return null;
  return hintForMissingTarget(
    { kind: 'knowledge', factId },
    skeleton,
    state,
    index,
    beatId,
    depth + 1,
  );
}

// ---- Specialized hint constructors ----

function makeLocationHint(
  destinationId: string,
  skeleton: AdventureSkeleton,
  state: AdventureSessionState,
  beatId: number,
): HintStep {
  // Resolve the next-hop on the shortest path from the player's current
  // location to the destination. The hint always names one adjacent step —
  // matches what the engine's locationChange validator accepts (direct
  // connection or visited-jump) AND keeps the spoken hint specific to the
  // player's immediate environment.
  const nextHop = nextHopTowards(skeleton, state, destinationId) ?? destinationId;
  const loc = skeleton.locations.find((l) => l.id === nextHop);
  const texts = renderHintTexts({
    verb: 'GO_TO',
    targets: { locationName: localizedName(loc?.name) },
    blocked: { kind: 'wrong-location', targetName: localizedName(loc?.name) },
  });
  return {
    action: { verb: 'GO_TO', targetId: nextHop },
    concrete: texts.concrete,
    spoiler: texts.spoiler,
    whyBlocked: { kind: 'wrong-location', targetId: nextHop },
    beatId,
  };
}

/**
 * BFS over the symmetric connection graph from `currentLocationId` to
 * `destinationId`, returning the first non-current step (the next-hop).
 *
 * Respects beat-gates: only locations with `requiredBeatId <= currentBeatId`
 * (or undefined) are explored. Returns null when the destination is the
 * current location or no path exists.
 *
 * Visited locations from `state.visitedLocations` are accepted as direct
 * "jump" destinations regardless of connection — mirrors applyEvents'
 * visited-jump allowance.
 */
function nextHopTowards(
  skeleton: AdventureSkeleton,
  state: AdventureSessionState,
  destinationId: string,
): string | null {
  if (destinationId === state.currentLocationId) return null;
  // Visited-jump short-circuit: the engine allows jumping straight to a
  // previously visited location, so the next hop IS the destination.
  if (state.visitedLocations.includes(destinationId)) return destinationId;

  const locById = new Map(skeleton.locations.map((l) => [l.id, l]));
  const isOpen = (loc: AdventureLocation): boolean =>
    loc.requiredBeatId === undefined || loc.requiredBeatId <= state.currentBeatId;

  // Build adjacency map with symmetric edges + visited-jump shortcuts so the
  // graph mirrors applyEvents() acceptance rules.
  const neighbours = new Map<string, Set<string>>();
  for (const loc of skeleton.locations) {
    if (!neighbours.has(loc.id)) neighbours.set(loc.id, new Set());
    for (const c of loc.connectionIds) {
      neighbours.get(loc.id)!.add(c);
      if (!neighbours.has(c)) neighbours.set(c, new Set());
      neighbours.get(c)!.add(loc.id);
    }
  }
  // Player can jump from current location to any visited location.
  for (const v of state.visitedLocations) {
    if (v !== state.currentLocationId) {
      neighbours.get(state.currentLocationId)?.add(v);
    }
  }

  const cameFrom = new Map<string, string>();
  const queue: string[] = [state.currentLocationId];
  const visited = new Set<string>([state.currentLocationId]);
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (id === destinationId) break;
    for (const next of neighbours.get(id) ?? []) {
      if (visited.has(next)) continue;
      const nextLoc = locById.get(next);
      if (!nextLoc || !isOpen(nextLoc)) continue;
      visited.add(next);
      cameFrom.set(next, id);
      queue.push(next);
    }
  }

  if (!cameFrom.has(destinationId)) return null;
  // Walk back from destination to the step right after currentLocationId.
  let cursor = destinationId;
  while (cameFrom.get(cursor) !== state.currentLocationId) {
    const prev = cameFrom.get(cursor);
    if (!prev) return null;
    cursor = prev;
  }
  return cursor;
}

function makeCombatHint(
  skeleton: AdventureSkeleton,
  _state: AdventureSessionState,
  beat: CombatBeat,
  index: SkeletonReverseIndex,
): HintStep {
  const npc = skeleton.npcs.find((n) => n.id === beat.opponentNpcId);
  // No location prefix — by the time computeNextHint reaches makeCombatHint
  // the player is already in the opponent's location (off-arena cases
  // short-circuit to makeLocationHint upstream).
  const texts = renderHintTexts({
    verb: 'DARE',
    targets: { npcName: localizedName(npc?.name), combat: true },
    blocked: { kind: 'combat-pending', targetName: localizedName(npc?.name) },
  });
  return {
    action: { verb: 'DARE', targetId: beat.opponentNpcId },
    concrete: texts.concrete,
    spoiler: texts.spoiler,
    whyBlocked: { kind: 'combat-pending', targetId: beat.opponentNpcId },
    beatId: beat.id,
  };
}

function renderHint(
  skeleton: AdventureSkeleton,
  _state: AdventureSessionState,
  src: ActionSource,
  target: MissingTarget,
  beatId: number,
  index: SkeletonReverseIndex,
): HintStep {
  const blocked = blockReasonFor(target);
  const interactable = src.verb === 'USE' || src.verb === 'DARE'
    ? findInteractable(skeleton, src.targetId)
    : undefined;
  const npc = src.verb === 'TALK' || src.verb === 'GIVE'
    ? skeleton.npcs.find((n) => n.id === src.targetId)
    : undefined;

  // Resolve display names for whichever fields the template needs.
  const itemName = src.secondaryTargetId && !src.secondaryTargetId.startsWith('knowledge:')
    ? localizedName(skeleton.items.find((i) => i.id === src.secondaryTargetId)?.name)
    : undefined;
  const targetItem = src.verb === 'TAKE'
    ? localizedName(skeleton.items.find((i) => i.id === src.targetId)?.name)
    : undefined;
  const interactableName = interactable
    ? localizedName(interactable.name)
    : undefined;
  const npcName = npc ? localizedName(npc.name) : undefined;
  const isSelf = src.targetId === PLAYER_SELF_TARGET_ID;
  // No location prefix — by the time computeNextHint reaches renderHint the
  // player is already at src.locationId (off-location cases short-circuit
  // to makeLocationHint upstream). The prefix would only ever be redundant.
  const purpose = buildPurpose(target, src, skeleton, index);

  const texts = renderHintTexts({
    verb: src.verb,
    isSelf,
    dareKind: src.dareKind,
    targets: {
      itemName,
      targetItem,
      interactableName,
      npcName,
    },
    purpose,
    blocked: {
      kind: blocked.kind,
      targetName: blockedTargetName(blocked, skeleton),
      extraInfo: blocked.extraInfo,
    },
  });

  return {
    action: {
      verb: src.verb === 'COMBAT-WIN' ? 'DARE' : (src.verb as HintStep['action']['verb']),
      targetId: src.targetId,
      secondaryTargetId: src.secondaryTargetId,
    },
    concrete: texts.concrete,
    spoiler: texts.spoiler,
    whyBlocked: blocked,
    beatId,
  };
}

/**
 * Build the purpose-clause input from a MissingTarget. The walkthrough
 * planner already picked the source because it satisfies this target, so
 * the purpose IS the target.
 *
 * Returns undefined for kinds that don't get a purpose-clause:
 *   - location/combat-won → handled by makeLocationHint / makeCombatHint
 *   - missing names (orphan IDs) → safer to omit than to render "…"
 */
function buildPurpose(
  target: MissingTarget,
  src: ActionSource,
  skeleton: AdventureSkeleton,
  index: SkeletonReverseIndex,
): HintTextInput['purpose'] {
  switch (target.kind) {
    case 'item': {
      // TAKE on the very item we're chasing is tautological — the verb IS
      // the fulfilment. Only emit a purpose-clause for indirect deliveries
      // (TALK with NPC who holds the item, USE that triggers inventoryAdd).
      if (src.verb === 'TAKE' && src.targetId === target.itemId) return undefined;
      const name = localizedName(skeleton.items.find((i) => i.id === target.itemId)?.name);
      if (!name) return undefined;
      return { kind: 'item', itemName: name };
    }
    case 'knowledge': {
      const summary = localizedName(index.factSummaries.get(target.factId));
      if (!summary) return undefined;
      return { kind: 'knowledge', summary };
    }
    case 'npc-status': {
      const name = localizedName(skeleton.npcs.find((n) => n.id === target.npcId)?.name);
      if (!name) return undefined;
      return { kind: 'npc-status', npcName: name, status: target.status };
    }
    case 'location':
    case 'combat-won':
      return undefined;
  }
}

function findInteractable(skeleton: AdventureSkeleton, id: string): Interactable | undefined {
  for (const loc of skeleton.locations) {
    const found = loc.interactables.find((i) => i.id === id);
    if (found) return found;
  }
  return undefined;
}

function blockReasonFor(target: MissingTarget): HintBlockReason {
  switch (target.kind) {
    case 'item':
      return { kind: 'missing-item', targetId: target.itemId };
    case 'knowledge':
      return { kind: 'missing-knowledge', targetId: target.factId };
    case 'location':
      return { kind: 'wrong-location', targetId: target.locationId };
    case 'npc-status':
      return {
        kind: 'missing-npc-status',
        targetId: target.npcId,
        extraInfo: target.status,
      };
    case 'combat-won':
      return { kind: 'combat-pending', targetId: target.opponentNpcId };
  }
}

function blockedTargetName(reason: HintBlockReason, skeleton: AdventureSkeleton): string | undefined {
  switch (reason.kind) {
    case 'missing-item':
      return localizedName(skeleton.items.find((i) => i.id === reason.targetId)?.name);
    case 'missing-knowledge':
      return undefined;
    case 'wrong-location':
      return localizedName(skeleton.locations.find((l) => l.id === reason.targetId)?.name);
    case 'missing-npc-status':
    case 'combat-pending':
      return localizedName(skeleton.npcs.find((n) => n.id === reason.targetId)?.name);
    case 'beat-trigger':
      return undefined;
  }
}

function localizedName(s: LocaleString | undefined): string | undefined {
  if (!s) return undefined;
  return s.de ?? s.en ?? Object.values(s).find((v) => typeof v === 'string');
}

// ============================================================================
// Section 3 — computeFullWalkthrough (build-time solvability proof)
// ============================================================================

const MAX_WALKTHROUGH_STEPS = 200;

/**
 * Simulate the canonical solution from the initial session state. Used at
 * build time as a solvability proof — the build orchestrator throws when
 * this returns null.
 *
 * Returns the ordered HintStep[] the player follows on the safe path, or
 * null if the planner gets stuck without reaching the win condition.
 */
export function computeFullWalkthrough(
  skeleton: AdventureSkeleton,
): HintStep[] | null {
  const index = buildReverseIndex(skeleton);
  let state = createSimSessionState(skeleton);
  const steps: HintStep[] = [];
  for (let i = 0; i < MAX_WALKTHROUGH_STEPS; i++) {
    // First, auto-advance any beat whose completion-trigger is already satisfied
    // at the current state. Common case: a HOOK beat with `visited-location:
    // [startLocationId]` is satisfied at session-init because createInitialSessionState
    // seeds `visitedLocations` with the start location. Without this auto-advance
    // computeNextHint() would return null for the satisfied beat, leaving the
    // walkthrough loop incorrectly flagging it as "stuck".
    state = autoAdvanceSatisfiedBeats(state, skeleton);
    if (isAdventureWon(state, skeleton)) return steps;

    const hint = computeNextHint(skeleton, state, index);
    if (!hint) {
      // True stuck: current beat unsatisfied AND no action source resolves it.
      return null;
    }
    steps.push(hint);
    // Simulate the step's effect on state.
    const sim = simulateHintStep(hint, skeleton, state, index);
    if (!sim) return null;
    state = sim;
    // Adventure won via simulated step?
    if (isAdventureWon(state, skeleton)) return steps;
  }
  return null;
}

/**
 * Walk forward through beats while the current beat's completion-trigger is
 * already satisfied. Used at the top of each walkthrough-iteration so that
 * `computeNextHint`'s "missing parts" inspection always operates on the next
 * un-cleared beat.
 */
function autoAdvanceSatisfiedBeats(
  state: AdventureSessionState,
  skeleton: AdventureSkeleton,
): AdventureSessionState {
  let s = state;
  // Guard against pathological infinite loops — bounded by beat count.
  for (let safety = 0; safety < skeleton.beats.length + 1; safety++) {
    const currentBeat = skeleton.beats.find((b) => b.id === s.currentBeatId);
    if (!currentBeat) return s;
    if (isCombatBeat(currentBeat)) return s; // combat needs explicit attempts
    if (!evaluateTrigger(currentBeat.completion, s, skeleton)) return s;
    const next = nextBeatAfter(s.currentBeatId, skeleton);
    if (!next) return s; // already at last beat — win check happens in caller
    s = applyBeatCompletion(s, skeleton);
  }
  return s;
}

export function isAdventureWon(state: AdventureSessionState, skeleton: AdventureSkeleton): boolean {
  const lastBeat = [...skeleton.beats].sort((a, b) => a.id - b.id).slice(-1)[0];
  if (!lastBeat) return false;
  if (state.currentBeatId !== lastBeat.id) return false;
  return evaluateTrigger(lastBeat.completion, state, skeleton);
}

/**
 * Did the player fail a combat beat by exhausting all attempts before
 * reaching the required success count? Used by the hint UI to distinguish
 * an unsolvable-from-here state ("lost") from a still-actionable state.
 */
export function isAdventureLost(
  state: AdventureSessionState,
  skeleton: AdventureSkeleton,
): boolean {
  const currentBeat = skeleton.beats.find((b) => b.id === state.currentBeatId);
  if (!currentBeat || !isCombatBeat(currentBeat)) return false;
  const progress = state.beatProgress[currentBeat.id];
  if (!progress) return false;
  return (
    progress.attempts >= currentBeat.maxAttempts &&
    progress.successes < currentBeat.requiredSuccesses
  );
}

/** Build a fresh AdventureSessionState for the walkthrough simulator. */
function createSimSessionState(skeleton: AdventureSkeleton): AdventureSessionState {
  const npcStatuses: Record<string, NPCStatus> = {};
  for (const npc of skeleton.npcs) npcStatuses[npc.id] = npc.initialStatus;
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
    sfxEnabled: false,
    currentMood: 'peaceful',
  };
}

/**
 * Simulate the effect of a HintStep on session state. We assume the safe
 * path: success branches for DARE, full canned outcomes for USE / TAKE.
 * Combat: increment success counter; once requiredSuccesses reached →
 * NPC=defeated + beat advance.
 */
function simulateHintStep(
  hint: HintStep,
  skeleton: AdventureSkeleton,
  state: AdventureSessionState,
  index: SkeletonReverseIndex,
): AdventureSessionState | null {
  const events: TurnEvent[] = [];
  switch (hint.action.verb) {
    case 'GO_TO': {
      events.push({ type: 'locationChange', locationId: hint.action.targetId });
      break;
    }
    case 'LOOK': {
      // LOOK has no state effect by default — only narration.
      return advanceIfTriggerSatisfied(state, skeleton);
    }
    case 'TAKE': {
      events.push({ type: 'inventoryAdd', itemId: hint.action.targetId });
      break;
    }
    case 'TALK': {
      // If TALK is the way to obtain an item (item.initial with npc holder),
      // grant the item. Else, evaluate revealsKnowledge from talkSeeds.
      const grantedItem = skeleton.items.find(
        (i) =>
          i.initialLocation === `npc:${hint.action.targetId}` &&
          !state.inventory.includes(i.id),
      );
      if (grantedItem) {
        events.push({ type: 'inventoryAdd', itemId: grantedItem.id });
      }
      if (hint.action.targetId === PLAYER_SELF_TARGET_ID) {
        for (const seed of skeleton.playerSelf.talkSeeds ?? []) {
          if (seed.revealsKnowledge) {
            events.push({
              type: 'knowledgeGained',
              factId: seed.revealsKnowledge.id,
              summary: seed.revealsKnowledge.summary,
            });
            break; // first matching seed
          }
        }
      }
      break;
    }
    case 'GIVE': {
      // GIVE is rare in canned form — best-effort no-op for simulation.
      break;
    }
    case 'USE': {
      const outcome = lookupUseOutcome(skeleton, hint.action.targetId, hint.action.secondaryTargetId);
      if (outcome) events.push(...outcome.events);
      break;
    }
    case 'DARE': {
      // Combat detection: if currentBeat is COMBAT and target = opponentNpcId
      const currentBeat = skeleton.beats.find((b) => b.id === state.currentBeatId);
      if (currentBeat && isCombatBeat(currentBeat) && currentBeat.opponentNpcId === hint.action.targetId) {
        return simulateCombatSuccess(state, skeleton, currentBeat);
      }
      // Regular DARE on interactable / playerSelf — take the onSuccess branch.
      const outcome = lookupDareSuccess(skeleton, hint.action.targetId);
      if (outcome) events.push(...outcome.events);
      break;
    }
  }
  const result = applyEvents(state, skeleton, events);
  let next = result.newState;
  // Side: after canned events, check whether the current beat's trigger
  // is now satisfied — if so advance.
  next = advanceIfTriggerSatisfied(next, skeleton);
  void index;
  return next;
}

function lookupUseOutcome(
  skeleton: AdventureSkeleton,
  targetId: string,
  secondaryId: string | undefined,
): ActionOutcome | null {
  if (!secondaryId) return null;
  if (targetId === PLAYER_SELF_TARGET_ID) {
    return skeleton.playerSelf.useCombinations?.[secondaryId] ?? null;
  }
  for (const loc of skeleton.locations) {
    const ix = loc.interactables.find((i) => i.id === targetId);
    if (ix?.useCombinations?.[secondaryId]) return ix.useCombinations[secondaryId];
  }
  return null;
}

function lookupDareSuccess(
  skeleton: AdventureSkeleton,
  targetId: string,
): ActionOutcome | null {
  if (targetId === PLAYER_SELF_TARGET_ID) {
    return skeleton.playerSelf.dares?.[0]?.onSuccess ?? null;
  }
  for (const loc of skeleton.locations) {
    const ix = loc.interactables.find((i) => i.id === targetId);
    if (ix?.dare?.onSuccess) return ix.dare.onSuccess;
  }
  return null;
}

function simulateCombatSuccess(
  state: AdventureSessionState,
  skeleton: AdventureSkeleton,
  beat: CombatBeat,
): AdventureSessionState {
  const prog = state.beatProgress[beat.id] ?? { successes: 0, attempts: 0, startedAt: new Date().toISOString() };
  const successes = prog.successes + 1;
  const newProg = { ...prog, successes, attempts: prog.attempts + 1 };
  let next: AdventureSessionState = {
    ...state,
    beatProgress: { ...state.beatProgress, [beat.id]: newProg },
  };
  if (successes >= beat.requiredSuccesses) {
    next = {
      ...next,
      npcStatuses: { ...next.npcStatuses, [beat.opponentNpcId]: 'defeated' },
    };
    next = advanceIfTriggerSatisfied(next, skeleton);
  }
  return next;
}

function advanceIfTriggerSatisfied(
  state: AdventureSessionState,
  skeleton: AdventureSkeleton,
): AdventureSessionState {
  const currentBeat = skeleton.beats.find((b) => b.id === state.currentBeatId);
  if (!currentBeat) return state;
  if (!evaluateTrigger(currentBeat.completion, state, skeleton)) return state;
  // Advance
  const next = nextBeatAfter(state.currentBeatId, skeleton);
  if (!next) {
    // Last beat — mark adventure won implicitly (caller checks isAdventureWon).
    return state;
  }
  return applyBeatCompletion(state, skeleton);
}

// ============================================================================
// Section 4 — Plan-progress helpers (used by turnEngine for stuck-reset)
// ============================================================================

/**
 * Compare two plan positions and the applied event-set to decide whether
 * the player made meaningful plan-progress this turn.
 *
 * Heuristic used by `turnEngine.finalize()` to decide stuckTurns reset.
 */
export function planMovedForward(
  planBefore: HintStep | null,
  planAfter: HintStep | null,
  appliedEvents: ReadonlyArray<TurnEvent>,
): boolean {
  // Adventure freshly completed via this turn → progress.
  if (planBefore && !planAfter) return true;
  // From nothing to something (rare): not progress.
  if (!planBefore) return false;
  // Plan-target genuinely changed (different action, different secondary, or different beat).
  const sameAction =
    planAfter &&
    planBefore.action.verb === planAfter.action.verb &&
    planBefore.action.targetId === planAfter.action.targetId &&
    planBefore.action.secondaryTargetId === planAfter.action.secondaryTargetId &&
    planBefore.beatId === planAfter.beatId;
  if (sameAction) return false;

  // Cross-check: at least one applied event must be of a "state-mutating" type
  // that the plan tracks (item add, knowledge gained, npc status, location
  // change, combat success delta, beat completed).
  for (const ev of appliedEvents) {
    switch (ev.type) {
      case 'inventoryAdd':
      case 'knowledgeGained':
      case 'npcStatusChange':
      case 'locationChange':
      case 'beatCompleted':
        return true;
      case 'combatProgress':
        if ((ev.successDelta ?? 0) > 0) return true;
        break;
      default:
        break;
    }
  }
  return false;
}
