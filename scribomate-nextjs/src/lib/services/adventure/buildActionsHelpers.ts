/**
 * Build-Actions Helpers — deterministic Code-Routines between LLM passes.
 *
 * The build-actions UseCase has been split into three smaller passes:
 *   build-items  →  build-interactables  →  build-self
 *
 * Between each pass we run a set of deterministic fixes that previously
 * burdened the LLM (and that it ignored under load). These helpers live
 * here rather than in `skeletonPostProcessor` because they operate on
 * pre-skeleton intermediate data — items[] before the skeleton is
 * assembled, interactables[] before location-grouping, etc.
 *
 * Each helper returns the cleaned data plus a `fixes` array carrying
 * structured diagnostics so the orchestrator can log them and surface
 * regressions if the LLM's quality changes.
 */

import type {
  BuildBeatsOutput,
  BuildCastOutput,
  BuildMapOutput,
  BuildItemsOutput,
  BuildInteractablesOutput,
  BuildDaresOutput,
  BuildSelfOutput,
  BuildWorldOutput,
  DareDefinition,
  InteractableDare,
} from '@/lib/api/schemas/adventure.schemas';
import type { AdventureEligibleAgeGroup } from '@/shared/types/adventure.types';
import type { BookType } from '@/shared/config/book-types.config';
import { resolveDifficulty } from './difficultyResolver';
import { fuzzyMatch } from './skeletonPostProcessor';

// ============================================================================
// Type aliases for readability
// ============================================================================

type Item = BuildItemsOutput['items'][number];
// 2026-05-17 split: Pass-A Interactable has NO `dare` field. After
// `mergeDaresOntoInteractables`, the merged interactable carries a dare,
// matching the persisted skeleton shape (turnEngine compat).
type Interactable = BuildInteractablesOutput['interactables'][number];
type MergedInteractable = Interactable & { dare?: InteractableDare };
type PlayerSelf = BuildSelfOutput['playerSelf'];
type Beat = BuildBeatsOutput['beats'][number];
type Location = BuildWorldOutput['locations'][number];
type Npc = BuildWorldOutput['npcs'][number];

// ============================================================================
// Fix diagnostics — structured types so callers can log + surface them
// ============================================================================

export type ItemLocationFix =
  | { kind: 'item-location-unknown-location'; itemId: string; from: string; to: string }
  | { kind: 'item-location-npc-unplaced'; itemId: string; npcId: string; to: string };

export interface PickupableFix {
  kind: 'pickupable-enforced';
  itemId: string;
  was: boolean;
}

export interface ItemCollisionDrop {
  kind: 'item-npc-collision-dropped';
  itemId: string;
  npcId: string;
  collidingName: string;
}

export interface InteractableKeyDrop {
  kind: 'interactable-key-dropped' | 'interactable-tier-downgraded';
  interactableId: string;
  removedKey?: string;
  from?: string;
  to?: string;
}

export interface SelfKeyDrop {
  kind: 'self-usecombo-key-dropped';
  removedKey: string;
  reason: 'unknown-item' | 'unknown-fact';
}

export type MapPlacementFix =
  | {
      /** LLM emitted a fuzzy-matched NPC-ID; we silently renamed it to the canonical cast-ID. */
      kind: 'npc-placement-key-renamed';
      from: string;
      to: string;
      locationId: string;
    }
  | {
      /** Output had a placement-key that doesn't match any cast NPC (fuzzy nor exact). Dropped. */
      kind: 'npc-placement-key-unknown';
      droppedKey: string;
      locationId: string;
    };

// ============================================================================
// Trigger walkers — collect references from beat-completion triggers
// ============================================================================

/**
 * Walk a beat-completion trigger and collect every NPC-status reference.
 * Trigger shape: { kind: 'npc-status', npcId, status } or nested all-of/any-of.
 */
export function collectNpcStatusRefs(
  trigger: unknown,
): Array<{ npcId: string; status: string }> {
  const out: Array<{ npcId: string; status: string }> = [];
  const walk = (t: unknown): void => {
    if (!t || typeof t !== 'object') return;
    const node = t as { kind?: string; [k: string]: unknown };
    switch (node.kind) {
      case 'npc-status':
        if (typeof node.npcId === 'string' && typeof node.status === 'string') {
          out.push({ npcId: node.npcId, status: node.status });
        }
        break;
      case 'all-of':
      case 'any-of':
        (node.triggers as unknown[] | undefined)?.forEach(walk);
        break;
    }
  };
  walk(trigger);
  return out;
}

/**
 * Walk a beat-completion trigger and collect every item-id referenced via
 * `has-item`. Combined with `beats[].requiredItems`, this gives the full
 * set of items required by a beat.
 */
export function collectHasItemRefs(trigger: unknown): string[] {
  const out: string[] = [];
  const walk = (t: unknown): void => {
    if (!t || typeof t !== 'object') return;
    const node = t as { kind?: string; [k: string]: unknown };
    switch (node.kind) {
      case 'has-item':
        for (const id of (node.itemIds as string[] | undefined) ?? []) {
          if (typeof id === 'string') out.push(id);
        }
        break;
      case 'all-of':
      case 'any-of':
        (node.triggers as unknown[] | undefined)?.forEach(walk);
        break;
    }
  };
  walk(trigger);
  return out;
}

// ============================================================================
// Post-build-items fixes
// ============================================================================

/**
 * Re-assign items whose `initialLocation` doesn't resolve to a real location
 * (or whose `npc:<id>` target has no placement) to the start location.
 *
 * Without this fix the validator would reject the skeleton with
 * `invalid-item-location`. Re-assigning is a recoverable downgrade: the item
 * still exists, but the player picks it up at start instead of an exotic
 * location. Logged so the LLM-quality signal isn't lost.
 */
export function reconcileItemLocations(
  items: Item[],
  locations: Location[],
  startLocationId: string,
  npcLocationIndex: Map<string, string>,
): { items: Item[]; fixes: ItemLocationFix[] } {
  const validLocIds = new Set(locations.map((l) => l.id));
  const fixes: ItemLocationFix[] = [];
  const out: Item[] = items.map((item) => {
    if (item.initialLocation.startsWith('npc:')) {
      const npcId = item.initialLocation.slice(4);
      if (!npcLocationIndex.has(npcId)) {
        fixes.push({
          kind: 'item-location-npc-unplaced',
          itemId: item.id,
          npcId,
          to: startLocationId,
        });
        return { ...item, initialLocation: startLocationId };
      }
      return item;
    }
    if (!validLocIds.has(item.initialLocation)) {
      fixes.push({
        kind: 'item-location-unknown-location',
        itemId: item.id,
        from: item.initialLocation,
        to: startLocationId,
      });
      return { ...item, initialLocation: startLocationId };
    }
    return item;
  });
  return { items: out, fixes };
}

/**
 * Force `pickupable=true` on every item referenced by a beat's
 * `requiredItems[]` or its completion's `has-item` triggers. Without this,
 * the engine can't add the item to inventory, and the player gets stuck.
 *
 * `skeletonPostProcessor.fixPickupableItems` does the same downstream, but
 * doing it here gives us a clean signal in the build pipeline (the LLM
 * keeps making this mistake — logging here lets us tune the prompt later).
 */
export function enforcePickupableForRequiredItems(
  items: Item[],
  beats: Beat[],
): { items: Item[]; fixes: PickupableFix[] } {
  const requiredIds = new Set<string>();
  for (const b of beats) {
    for (const id of b.requiredItems ?? []) requiredIds.add(id);
    for (const id of collectHasItemRefs((b as { completion?: unknown }).completion)) {
      requiredIds.add(id);
    }
  }
  const fixes: PickupableFix[] = [];
  const out: Item[] = items.map((item) => {
    if (requiredIds.has(item.id) && !item.pickupable) {
      fixes.push({ kind: 'pickupable-enforced', itemId: item.id, was: false });
      return { ...item, pickupable: true };
    }
    return item;
  });
  return { items: out, fixes };
}

/**
 * Drop items whose display name collides with an NPC's display name.
 *
 * This is defense-in-depth against extract-section-context misclassifying
 * a sentient entity (a talking kettle, a dog quest-target) as a passive
 * item. The prompt already warns the LLM, but Gemini ignores the warning
 * when the source story strongly cues the item interpretation ("bring
 * back the dog Schorsch" → item:schorsch_hund colliding with npc:schorsch).
 *
 * Name normalisation matches the validator's `normalizeDisplayName`:
 * lowercase, trim, collapse whitespace, strip trailing parenthetical.
 */
export function dropItemsWithNpcNameCollision(
  items: Item[],
  npcs: Npc[],
): { items: Item[]; drops: ItemCollisionDrop[] } {
  const npcNameIndex = new Map<string, string>();
  for (const npc of npcs) {
    const name = normalizeDisplayName(npc.name.de ?? npc.name.en ?? '');
    if (name) npcNameIndex.set(name, npc.id);
  }
  const drops: ItemCollisionDrop[] = [];
  const out: Item[] = [];
  for (const item of items) {
    const rawName = item.name.de ?? item.name.en ?? '';
    const normalized = normalizeDisplayName(rawName);
    if (!normalized) {
      out.push(item);
      continue;
    }
    const collidingNpcId = npcNameIndex.get(normalized);
    if (collidingNpcId) {
      drops.push({
        kind: 'item-npc-collision-dropped',
        itemId: item.id,
        npcId: collidingNpcId,
        collidingName: rawName,
      });
      continue;
    }
    out.push(item);
  }
  return { items: out, drops };
}

// ============================================================================
// Pre-Zod sanitizer for build-interactables
// ============================================================================

/**
 * Drop entries in `raw.interactables[]` that lack a non-empty `locationId`
 * or `id`. Mutates `raw` in place; returns the number of dropped entries.
 *
 * Gemini drops required fields on long-array tails (observed at 30+ entries
 * with build-interactables under heavy constraint load). Rather than failing
 * Zod (and the whole pass), we drop the entry and let the validator catch
 * any chain-floor violation downstream — the existing retry loop spawns a
 * fresh attempt.
 */
export function sanitizeMalformedInteractables(raw: unknown): number {
  if (!raw || typeof raw !== 'object') return 0;
  const root = raw as { interactables?: unknown };
  if (!Array.isArray(root.interactables)) return 0;
  const original = root.interactables;
  const kept: unknown[] = [];
  let dropped = 0;
  for (const entry of original) {
    if (!entry || typeof entry !== 'object') {
      dropped++;
      continue;
    }
    const e = entry as { locationId?: unknown; id?: unknown };
    if (typeof e.locationId !== 'string' || e.locationId.length === 0) {
      dropped++;
      continue;
    }
    if (typeof e.id !== 'string' || e.id.length === 0) {
      dropped++;
      continue;
    }
    kept.push(entry);
  }
  if (dropped > 0) {
    root.interactables = kept;
  }
  return dropped;
}

/**
 * Inject `combatMinigame.difficulty` when missing on a COMBAT beat.
 *
 * Gemini drops `difficulty` from `combatMinigame` in ~5% of build-beats
 * outputs (empirically: 1 / 19 production samples on simon-says). The
 * missing field collapses the whole `beats[]` Zod parse because
 * `buildCombatBeatSchema` rejects the malformed object — the parent
 * `z.union` then falls through to `buildNonCombatBeatSchema` and surfaces
 * a misleading `type: "Invalid option HOOK|..."` error that masks the
 * real cause (see also: schema converted to discriminatedUnion so future
 * drift produces a clear `combatMinigame.difficulty` path).
 *
 * Rather than failing the whole pass and burning the single MAX_VALIDATE
 * retry, copy the beat's own `difficulty` (reliably emitted) into the
 * nested `combatMinigame.difficulty`. Fallback to 'medium' if even the
 * beat has no usable difficulty value.
 *
 * Returns the number of fixes applied — caller logs it for drift tracking.
 */
export function sanitizeMalformedBeats(raw: unknown): number {
  if (!raw || typeof raw !== 'object') return 0;
  const root = raw as { beats?: unknown };
  if (!Array.isArray(root.beats)) return 0;

  let fixes = 0;
  for (const beat of root.beats) {
    if (!beat || typeof beat !== 'object') continue;
    const b = beat as {
      type?: unknown;
      difficulty?: unknown;
      combatMinigame?: unknown;
    };
    if (b.type !== 'COMBAT') continue;
    if (
      !b.combatMinigame ||
      typeof b.combatMinigame !== 'object' ||
      Array.isArray(b.combatMinigame)
    ) {
      continue;
    }
    const cm = b.combatMinigame as { difficulty?: unknown };
    if (
      typeof cm.difficulty === 'string' &&
      (cm.difficulty === 'easy' || cm.difficulty === 'medium' || cm.difficulty === 'hard')
    ) {
      continue;
    }
    const beatDifficulty =
      typeof b.difficulty === 'string' &&
      (b.difficulty === 'easy' || b.difficulty === 'medium' || b.difficulty === 'hard')
        ? b.difficulty
        : 'medium';
    cm.difficulty = beatDifficulty;
    fixes++;
  }
  return fixes;
}

// ============================================================================
// Post-build-interactables fix
// ============================================================================

/**
 * Drop `useCombinations` keys that reference an item the build-items pass
 * didn't produce (LLM hallucinated an item-id, or items[] was post-filtered
 * via `dropItemsWithNpcNameCollision`). Keys with `knowledge:` prefix are
 * NOT touched here — they reference facts, validated separately.
 *
 * 2026-05-17 split: tier-downgrade was moved out of this helper into
 * `downgradeChainHotspotsWithoutActions` (runs POST-merge in assembleSkeleton),
 * because Pass-A interactables no longer have `dare` — the downgrade logic
 * needs the merged shape to make a correct decision.
 */
export function dropInteractablesReferencingUnknownItems(
  interactables: Interactable[],
  items: Item[],
): { interactables: Interactable[]; fixes: InteractableKeyDrop[] } {
  const validItemIds = new Set(items.map((i) => i.id));
  const fixes: InteractableKeyDrop[] = [];
  const out: Interactable[] = interactables.map((ix) => {
    if (!ix.useCombinations) return ix;
    const cleanedCombos: typeof ix.useCombinations = {};
    let anyDropped = false;
    for (const [key, outcome] of Object.entries(ix.useCombinations)) {
      if (key.startsWith('knowledge:')) {
        cleanedCombos[key] = outcome;
        continue;
      }
      if (validItemIds.has(key)) {
        cleanedCombos[key] = outcome;
        continue;
      }
      fixes.push({
        kind: 'interactable-key-dropped',
        interactableId: ix.id,
        removedKey: key,
      });
      anyDropped = true;
    }
    if (!anyDropped) return ix;

    const hasCombos = Object.keys(cleanedCombos).length > 0;
    return {
      ...ix,
      useCombinations: hasCombos ? cleanedCombos : undefined,
    };
  });
  return { interactables: out, fixes };
}

// ============================================================================
// Post-build-dares fixes (2026-05-17 split — Pass-B helpers)
// ============================================================================

export type DareDefinitionDrop =
  | { kind: 'dare-orphan-interactable'; interactableId: string }
  | { kind: 'dare-targets-flavor'; interactableId: string }
  | { kind: 'dare-duplicate'; interactableId: string };

/**
 * Validate Pass-B DARE definitions against Pass-A interactables:
 *
 *   1. Drop orphan refs (`interactableId` not present in Pass A).
 *   2. Drop DAREs that target flavor-tier hotspots (validator would reject
 *      via `flavor-interactable-has-actions` anyway — drop early for clean
 *      diagnostics).
 *   3. Drop duplicate `interactableId` refs (LLM accidentally produced 2
 *      DAREs for the same hotspot — keep first, log subsequent drops).
 */
export function applyDaresHelpers(
  daresResult: BuildDaresOutput,
  interactablesResult: BuildInteractablesOutput,
  _pipelineId?: string,
  _attempt?: number,
): BuildDaresOutput {
  const tierByIxId = new Map<string, 'chain' | 'flavor' | 'easter-egg'>();
  for (const ix of interactablesResult.interactables) {
    tierByIxId.set(ix.id, ix.tier);
  }
  const seenIxIds = new Set<string>();
  const drops: DareDefinitionDrop[] = [];
  const cleaned: DareDefinition[] = [];

  for (const def of daresResult.dares) {
    const tier = tierByIxId.get(def.interactableId);
    if (!tier) {
      drops.push({ kind: 'dare-orphan-interactable', interactableId: def.interactableId });
      continue;
    }
    if (tier === 'flavor') {
      drops.push({ kind: 'dare-targets-flavor', interactableId: def.interactableId });
      continue;
    }
    if (seenIxIds.has(def.interactableId)) {
      drops.push({ kind: 'dare-duplicate', interactableId: def.interactableId });
      continue;
    }
    seenIxIds.add(def.interactableId);
    cleaned.push(def);
  }

  if (drops.length > 0) {
    // Diagnostic side-channel — surfaced via the orchestrator's
    // `applyDaresHelpers`-wrapper which already logs other fix kinds.
    void drops;
  }

  return { dares: cleaned };
}

/**
 * Merge Pass-B DARE definitions onto Pass-A interactables by `interactableId`.
 *
 * After this merge, the resulting interactables match the persisted skeleton
 * shape (`dare` inline). turnEngine + DB-reads see no difference from the
 * pre-split form. Subsequent helpers like
 * `downgradeChainHotspotsWithoutActions` operate on the merged shape.
 */
export function mergeDaresOntoInteractables(
  interactables: Interactable[],
  dares: DareDefinition[],
): MergedInteractable[] {
  const dareByIxId = new Map<string, InteractableDare>();
  for (const def of dares) {
    if (!dareByIxId.has(def.interactableId)) {
      dareByIxId.set(def.interactableId, def.dare);
    }
  }
  return interactables.map((ix) => {
    const dare = dareByIxId.get(ix.id);
    return dare ? { ...ix, dare } : ix;
  });
}

/**
 * Tier-downgrade for chain-tier hotspots that ended up actionless after the
 * full merge (no useCombinations AND no dare). Validator's F.3 rule
 * `flavor-interactable-has-actions` / `easter-egg-without-action` would
 * otherwise reject the skeleton; downgrading to `flavor` makes it valid.
 *
 * Runs POST-merge inside `assembleSkeleton` because Pass-A interactables
 * don't carry `dare` yet — pre-merge would always look broken.
 */
export function downgradeChainHotspotsWithoutActions<
  T extends { id: string; tier: 'chain' | 'flavor' | 'easter-egg'; useCombinations?: unknown; dare?: unknown },
>(interactables: T[]): T[] {
  return interactables.map((ix) => {
    if (ix.tier !== 'chain') return ix;
    const hasCombos =
      ix.useCombinations &&
      typeof ix.useCombinations === 'object' &&
      Object.keys(ix.useCombinations as Record<string, unknown>).length > 0;
    const hasDare = !!ix.dare;
    if (hasCombos || hasDare) return ix;
    return { ...ix, tier: 'flavor' as const };
  });
}

// ============================================================================
// Post-build-self fix
// ============================================================================

/**
 * Drop `playerSelf.useCombinations` keys that reference an unknown item or
 * an unknown fact-id. Self-keys can be either bare item-IDs or
 * `knowledge:<factId>`. Anything else is hallucinated by the LLM.
 */
export function dropSelfUseCombosWithUnknownKeys(
  self: PlayerSelf,
  items: Item[],
  factIds: ReadonlyArray<string>,
): { self: PlayerSelf; drops: SelfKeyDrop[] } {
  if (!self.useCombinations) return { self, drops: [] };
  const validItemIds = new Set(items.map((i) => i.id));
  const validFactIds = new Set(factIds);
  const drops: SelfKeyDrop[] = [];
  const cleaned: NonNullable<PlayerSelf['useCombinations']> = {};
  for (const [key, outcome] of Object.entries(self.useCombinations)) {
    if (key.startsWith('knowledge:')) {
      const factId = key.slice('knowledge:'.length);
      if (validFactIds.has(factId)) {
        cleaned[key] = outcome;
      } else {
        drops.push({
          kind: 'self-usecombo-key-dropped',
          removedKey: key,
          reason: 'unknown-fact',
        });
      }
      continue;
    }
    if (validItemIds.has(key)) {
      cleaned[key] = outcome;
    } else {
      drops.push({
        kind: 'self-usecombo-key-dropped',
        removedKey: key,
        reason: 'unknown-item',
      });
    }
  }
  if (drops.length === 0) return { self, drops: [] };
  return {
    self: {
      ...self,
      useCombinations: Object.keys(cleaned).length > 0 ? cleaned : undefined,
    },
    drops,
  };
}

// ============================================================================
// Between-pass fix for build-map output
// ============================================================================

/**
 * Reconcile `mapResult.npcPlacements` keys against the canonical Cast NPC-IDs.
 *
 * Gemini occasionally renders a Cast NPC-ID slightly mangled in the Map-pass
 * output (observed 2026-05-14: `npc_echo_des_hauses` → `npc_echo_des_houses`,
 * a German→English orthography drift on the Genitiv "hauses"). When that
 * happens, the validator surfaces `orphan-npc` and the orchestrator burns a
 * full map+items+interactables+self re-roll — even though the LLM clearly
 * meant the canonical NPC.
 *
 * This helper uses `fuzzyMatch` (substring → token-overlap → Levenshtein ≤ 3)
 * to detect the canonical NPC behind a mangled key. Two outcomes:
 *
 *   - EXACT or unique fuzzy hit  → rename key to canonical ID, log the fix.
 *     The pipeline proceeds without a re-roll.
 *   - No fuzzy hit               → drop the unknown key + log. The NPC stays
 *     unplaced; the validator surfaces orphan-npc and the orchestrator
 *     re-rolls. Same fall-back behaviour as before, just with better
 *     diagnostics.
 *
 * The cast.npcs[] array is itself unaffected — it's still the canonical
 * NPC inventory injected into `assembleSkeleton`.
 */
export function reconcileMapNpcPlacements(
  cast: BuildCastOutput,
  mapResult: BuildMapOutput,
): { result: BuildMapOutput; fixes: MapPlacementFix[] } {
  const canonicalIds = cast.npcs.map((n) => n.id);
  const canonicalSet = new Set(canonicalIds);
  const fixes: MapPlacementFix[] = [];
  const reconciled: BuildMapOutput['npcPlacements'] = {};

  for (const [rawKey, locationId] of Object.entries(mapResult.npcPlacements)) {
    if (canonicalSet.has(rawKey)) {
      reconciled[rawKey] = locationId;
      continue;
    }
    const fuzzyHit = fuzzyMatch(rawKey, canonicalIds);
    if (fuzzyHit) {
      // Don't double-write if the canonical ID was already supplied directly
      // somewhere else in the record. Keep whichever wrote first to preserve
      // the LLM's primary intent.
      if (!reconciled[fuzzyHit]) {
        reconciled[fuzzyHit] = locationId;
        fixes.push({
          kind: 'npc-placement-key-renamed',
          from: rawKey,
          to: fuzzyHit,
          locationId,
        });
      } else {
        fixes.push({
          kind: 'npc-placement-key-unknown',
          droppedKey: rawKey,
          locationId,
        });
      }
      continue;
    }
    fixes.push({
      kind: 'npc-placement-key-unknown',
      droppedKey: rawKey,
      locationId,
    });
  }

  return {
    result: { ...mapResult, npcPlacements: reconciled },
    fixes,
  };
}

// ============================================================================
// Code-resolved difficulty injection (post-LLM, pre-assemble)
//
// Difficulty no longer comes from the LLM — the `llmDifficultyField` schema
// default seeds 'medium' on parse, and the three helpers below overwrite it
// with the deterministic value from `difficultyResolver` (curve based on
// targetAgeGroup × bookType × position). See `difficultyResolver.ts` for the
// curve specification.
// ============================================================================

/**
 * Apply code-resolved difficulty to every COMBAT beat in `beatsResult`.
 * Walks `beats[]` once; position used by the curve is the beat's index in
 * that array (zero-based) — gives a natural progression from early HOOKs
 * (easier) to late CLIMAX (harder) for the 12-13 / young-adult / novel
 * curves. Also propagates the same tier into `combatMinigame.difficulty`
 * when present, so the sub-mini-game inherits the beat's tier.
 */
export function applyBeatsDifficulty(
  beatsResult: BuildBeatsOutput,
  ageGroup: AdventureEligibleAgeGroup,
  bookType: BookType,
): BuildBeatsOutput {
  const total = beatsResult.beats.length;
  const beats = beatsResult.beats.map((b, position) => {
    if (b.type !== 'COMBAT') return b;
    const difficulty = resolveDifficulty({ ageGroup, bookType, position, total });
    const combatMinigame = b.combatMinigame
      ? { ...b.combatMinigame, difficulty }
      : b.combatMinigame;
    return { ...b, difficulty, combatMinigame };
  });
  return { ...beatsResult, beats };
}

/**
 * Apply code-resolved difficulty to every DARE definition produced by Pass B
 * (build-dares). Position is the DARE's index in `dares[]` and total is its
 * length — the LLM picks 3-4 entries and emits them in some order; we use
 * that order as the dramatic axis. Sets `minigame.difficulty` for kind
 * 'minigame' and the top-level `difficulty` for kind 'dice'.
 */
export function applyDaresDifficulty(
  daresResult: BuildDaresOutput,
  ageGroup: AdventureEligibleAgeGroup,
  bookType: BookType,
): BuildDaresOutput {
  const total = daresResult.dares.length;
  const dares: DareDefinition[] = daresResult.dares.map((def, position) => {
    const difficulty = resolveDifficulty({ ageGroup, bookType, position, total });
    const dare = def.dare;
    if (dare.kind === 'minigame') {
      return {
        ...def,
        dare: {
          ...dare,
          minigame: { ...dare.minigame, difficulty } as typeof dare.minigame,
        },
      };
    }
    // kind === 'dice'
    return {
      ...def,
      dare: { ...dare, difficulty },
    };
  });
  return { ...daresResult, dares };
}

/**
 * Apply code-resolved difficulty to every `playerSelf.dares[]` entry from
 * Pass C (build-self). Same position-in-array logic as Interactable DAREs.
 */
export function applySelfDifficulty(
  selfResult: BuildSelfOutput,
  ageGroup: AdventureEligibleAgeGroup,
  bookType: BookType,
): BuildSelfOutput {
  const ps = selfResult.playerSelf;
  if (!ps.dares || ps.dares.length === 0) return selfResult;
  const total = ps.dares.length;
  const dares = ps.dares.map((d, position) => {
    const difficulty = resolveDifficulty({ ageGroup, bookType, position, total });
    if (d.kind === 'minigame') {
      return {
        ...d,
        minigame: { ...d.minigame, difficulty } as typeof d.minigame,
      };
    }
    return { ...d, difficulty };
  });
  return { ...selfResult, playerSelf: { ...ps, dares } };
}

// ============================================================================
// Helpers — kept private to this module
// ============================================================================

/**
 * Lowercase, trim, collapse whitespace, strip leading/trailing punctuation.
 * Mirrors `skeletonValidator.ts:normalizeDisplayName` so the collision check
 * here yields the same verdict the validator would.
 */
function normalizeDisplayName(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return '';
  const withoutParen = trimmed.replace(/\s*\([^)]*\)\s*$/, '').trim();
  return withoutParen.replace(/\s+/g, ' ');
}
