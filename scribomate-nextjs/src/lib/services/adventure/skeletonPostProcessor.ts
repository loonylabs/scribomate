/**
 * Skeleton Post-Processor — deterministic auto-fixes between assembleSkeleton
 * and validateSkeleton.
 *
 * Purpose: catches the common coordination bugs that the LLM build passes
 * occasionally produce despite the manifest contract:
 *
 *  - **ID mismatch in triggers** — beats.completion references `npc_holm`
 *    but world materialised it as `npc_kapitaen_holm`. The post-processor
 *    fuzzy-matches the trigger ID against the existing skeleton entities
 *    and rewrites the trigger.
 *
 *  - **Item with pickupable=false used in has-item trigger, no
 *    inventoryAdd-event reachable** — flips `pickupable` to `true` so the
 *    player can grab it via TAKE.
 *
 *  - **Fact referenced by has-knowledge trigger but never emitted by any
 *    Interactable action** — attaches a default `knowledgeGained` event to
 *    a canned-text LOOK on a reachable Interactable (or creates a minimal
 *    `lore_marker` Interactable in the start location).
 *
 * Each applied fix is reported in the result so the orchestrator can log
 * them — useful for observation and prompt-tuning feedback.
 *
 * The post-processor is conservative: it ONLY fixes well-defined classes
 * of coordination bugs that the validator would otherwise reject. If a
 * fix is ambiguous or would require semantic interpretation, it leaves the
 * skeleton alone and lets the validator flag the issue.
 */
import type {
  AdventureSkeleton,
  AdventureBeat,
  AdventureLocation,
  AdventureItem,
  AdventureNPC,
  BeatCompletionTrigger,
  Interactable,
  ActionOutcome,
  NPCStatus,
  MiniGameConfig,
} from '@/shared/types/adventure.types';
import type { BeatManifest } from '@/lib/api/schemas/adventure.schemas';
import { reachableLocations } from './skeletonValidator';
import { sanitizeMentionMarkers } from './inlineMentions';
import { isItemMarkedInLocation } from './walkthroughEngine';
import type { LocaleString } from '@/shared/types/adventure.types';
import { logger } from '@/lib/logging';

// ============================================================================
// Public types
// ============================================================================

export type PostProcessorFix =
  | { kind: 'id-renamed-in-trigger'; beatId: number; field: 'npcId' | 'itemId' | 'locationId' | 'factId' | 'opponentNpcId'; from: string; to: string }
  | { kind: 'manifest-rename'; entity: 'npc' | 'location' | 'item'; from: string; to: string }
  | { kind: 'item-location-renamed'; itemId: string; from: string; to: string }
  | { kind: 'placeholder-replaced'; itemId: string; field: string; from: string; to: string }
  | { kind: 'start-location-ungated'; locationId: string; clearedBeatId: number }
  | { kind: 'orphan-item-dropped'; itemId: string; reason: string }
  | { kind: 'item-pickupable-set'; itemId: string }
  | { kind: 'item-marker-injected'; itemId: string; locationId: string; interactableId: string }
  | { kind: 'circular-knowledge-combo-dropped'; interactableId: string; factId: string; locationId: string }
  | { kind: 'fact-materialised'; factId: string; viaInteractableId: string }
  | { kind: 'item-moved-out-of-gate'; itemId: string; from: string; to: string; itemBeat: number; locationGate: number }
  | { kind: 'interactable-tier-downgraded'; interactableId: string; from: 'easter-egg' | 'chain'; to: 'flavor' | 'chain'; reason: string }
  | { kind: 'npc-status-materialised'; npcId: string; status: string; viaInteractableId: string }
  | { kind: 'invalid-mention-marker-stripped'; entityKind: 'interactable' | 'playerSelf'; entityId: string; field: string; invalidId: string }
  | { kind: 'protagonist-npc-dropped'; npcId: string; bookEntityId: string; reason: string }
  // Mini-Game architectural fixes (Stage 9 — see enforceMiniGameCaps).
  | { kind: 'dice-dare-cap-exceeded'; entityKind: 'interactable' | 'playerSelf'; entityId: string; action: 'dropped' }
  | { kind: 'minigame-dare-cap-exceeded'; entityKind: 'interactable' | 'playerSelf'; entityId: string; cap: number; action: 'dropped' }
  // Class-C content validation (Stage 9b — see validateMiniGameClassCContent).
  | { kind: 'minigame-class-c-invalid'; entityKind: 'interactable' | 'playerSelf'; entityId: string; minigameKind: string; reason: string; action: 'minigame-dropped' }
  | { kind: 'minigame-insult-duel-trimmed'; entityKind: 'interactable' | 'playerSelf'; entityId: string; from: number; to: number }
  | { kind: 'minigame-spell-duel-trimmed'; entityKind: 'interactable' | 'playerSelf'; entityId: string; from: number; to: number }
  | { kind: 'minigame-class-c-trimmed'; entityKind: 'interactable' | 'playerSelf'; entityId: string; minigameKind: string; field: string; from: number; to: number }
  // Map-graph symmetrisation (see symmetriseConnections — defends against
  // build-map LLM producing one-way edges, which the validator + walkthrough
  // planner treat as bidirectional but eventApplier rejects directionally).
  | { kind: 'connection-mirrored'; from: string; to: string }
  | { kind: 'connection-deduplicated'; locationId: string; targetId: string; removed: number }
  | { kind: 'connection-dropped-dangling'; locationId: string; targetId: string }
  // Defensive ungating of combat-arena locations whose gate is locked
  // above their own combat-beat. See ungateCombatArenas() — same family
  // as moveItemsOutOfGate(), but for opponent placement.
  | { kind: 'combat-arena-ungated'; opponentNpcId: string; locationId: string; beatId: number; fromGate: number; toGate: number };

/**
 * Pattern for prompt-placeholder leakage: the LLM occasionally copies our
 * `<dein_xyz>` / `<your_xyz>` placeholders verbatim into the output.
 * Anything matching `<...>` (angle-bracketed slug) is a leak; we replace
 * it with a safe fallback (typically startLocationId for item locations).
 */
const PLACEHOLDER_PATTERN = /^<[^>]+>$/;
const isPlaceholder = (s: string): boolean => PLACEHOLDER_PATTERN.test(s);

export interface PostProcessorResult {
  skeleton: AdventureSkeleton;
  fixes: PostProcessorFix[];
}

// ============================================================================
// Entry point
// ============================================================================

export function postProcessSkeleton(
  skeleton: AdventureSkeleton,
  manifest?: BeatManifest,
): PostProcessorResult {
  const fixes: PostProcessorFix[] = [];
  let current = skeleton;

  // -2) Force start-location ungated — the LLM occasionally puts a
  //    requiredBeatId on the very start location, making the player
  //    unable to be anywhere when the adventure begins.
  current = forceStartLocationUngated(current, fixes);

  // -1) Placeholder substitution — LLM sometimes copies `<dein_xyz>` /
  //    `<your_xyz>` literally from the prompt. Replace those with safe
  //    fallbacks BEFORE any other stage so manifest reconciliation works
  //    on real IDs.
  current = replaceLeakedPlaceholders(current, fixes);

  // -0.5) Protagonist-NPC drop — build-cast occasionally materialises
  //     the book protagonist as a regular NPC (same bookEntityId as
  //     playerSelf), which creates a duplicate character pill in the UI
  //     ("Bodo (Du)" + "Bodo") and pollutes the play-turn prompt's
  //     "Anwesende NPCs" block. The drop runs BEFORE manifest reconciliation
  //     so subsequent stages see a clean cast.
  current = dropProtagonistNpcs(current, fixes);

  // 0) Manifest-aware rename — if beats declared an ID but world / actions
  //    materialised a fuzzy variant (`loc_sternwarte_nordkliff` declared but
  //    `loc_sternwarte_inneres` produced), rename the skeleton entry +
  //    every reference back to the canonical manifest ID. Runs FIRST so
  //    later stages see consistent IDs.
  if (manifest) {
    current = reconcileToManifest(current, manifest, fixes);
  }

  // 0.5) Map-graph symmetrisation — mirror missing reverse edges, dedupe
  //      duplicates, drop references to non-existent locations. Runs BEFORE
  //      every reachability-dependent pass (moveItemsOutOfGate, fact /
  //      npc-status materialisation, validator) so all downstream code sees
  //      the same undirected graph the engine's runtime check eventually
  //      enforces (after the matching eventApplier fix). Without this pass,
  //      the validator + walkthrough planner traverse symmetrically while
  //      eventApplier rejects asymmetric edges, producing the
  //      "validator/walkthrough drift" build failure observed 2026-05-19.
  current = symmetriseConnections(current, fixes);

  // 1) Trigger-side ID reconciliation — catches remaining mismatches
  //    in trigger references (e.g. beats invented `npc_holm`, world made
  //    `npc_kapitaen_holm` — no manifest entry for either).
  current = reconcileTriggerIds(current, fixes);

  // 2) Item-location reconciliation — item.initialLocation pointing at a
  //    non-existent location → fuzzy-match to an existing one.
  current = reconcileItemLocations(current, fixes);

  // 2.5) Orphan-item cleanup — items still pointing at a non-existent
  //      location after reconciliation AND not declared in the manifest
  //      are LLM-hallucinations (often prompt-example leakage). Drop them
  //      so they don't trip the validator. Manifest-declared items survive
  //      regardless (they're authoritative — the validator will flag them
  //      as `invalid-item-location` and trigger a re-roll).
  current = dropOrphanItems(current, manifest, fixes);

  // 3) Pickupable fix — items in has-item triggers must be obtainable.
  current = fixPickupableItems(current, fixes);

  // 3b) Orphan-Marker fix — pickupable items with `initialLocation: <loc>`
  //     that have NO `[[itemId|…]]` marker in any narration of that
  //     location are unreachable in the UI (no clickable hotspot). Inject
  //     a marker into the first interactable's look text so the player can
  //     pick the item up. Runs AFTER fixPickupableItems so items just
  //     promoted to pickupable get marker-fixed in the same pass.
  current = injectOrphanItemMarkers(current, fixes);

  // 3c) Circular-knowledge-combo drop — `useCombinations["knowledge:fact_X"]`
  //     whose outcome emits `knowledgeGained{factId:fact_X}` is a deadlock:
  //     the combo requires the player to already know fact_X to trigger it,
  //     but the only way to LEARN fact_X inside that combo is the combo's
  //     own outcome. Drop the offending key — the orphan-fact pass (step 4)
  //     can then materialise fact_X elsewhere if no other source exists.
  current = dropCircularKnowledgeCombos(current, fixes);

  // 4) Fact materialisation — has-knowledge factIds not emitted anywhere
  //    get a default knowledgeGained event attached to a reachable Interactable.
  current = materialiseOrphanFacts(current, fixes);

  // 5) Item-in-gated-location fix — LLM occasionally places an item
  //    needed for beat N in a location that only opens at beat N or
  //    later (chicken-and-egg). Move such items to the start location.
  current = moveItemsOutOfGate(current, fixes);

  // 5b) Combat-arena ungating — opponent NPC's location must be open AT
  //     the COMBAT beat, not later. Sister fix to item-moved-out-of-gate
  //     for the same family of validator/walkthrough drift. Runs AFTER
  //     manifest reconciliation so renamed npcs / locations are reflected.
  current = ungateCombatArenas(current, fixes);

  // 6) Tier-shape coherence — easter-egg without action → downgrade to
  //    flavor (LLM occasionally classifies a LOOK-only hotspot as
  //    easter-egg). Cheaper than re-rolling the whole actions pass.
  current = downgradeEasterEggsWithoutAction(current, fixes);

  // 7) Orphan NPC-status-changes — same pattern as orphan facts but for
  //    npc-status triggers. LLM occasionally forgets to wire up the
  //    npcStatusChange event for an NPC that a Beat-trigger requires.
  //    We attach the event to a reachable Interactable's useCombinations
  //    or dare outcome.
  current = materialiseOrphanNpcStatuses(current, fixes);

  // 8) Inline-mention marker sanitisation — Build-Actions instructs the LLM
  //    to mark entities inline with [[id|displayText]] in user-facing
  //    interactable + playerSelf texts. Any marker whose id is unknown to
  //    the skeleton gets stripped here (displayText survives, the click
  //    falls away). Runs LAST so all earlier renames/materialisations are
  //    already reflected in the id-set.
  current = sanitizeSkeletonMentionMarkers(current, fixes);

  // 9) Mini-Game architectural caps + Class-C content validation.
  //    Hard limits the LLM should follow per prompt instructions, enforced
  //    here as defense-in-depth. Drops extras / invalid configs by removing
  //    the offending `dare` field (keeps the hotspot, just demotes it).
  current = enforceMiniGameCaps(current, fixes);
  current = validateMiniGameClassCContent(current, fixes);

  return { skeleton: current, fixes };
}

// ============================================================================
// -0.5. Protagonist-NPC drop
// ============================================================================

/**
 * Drops NPCs that share identity with `playerSelf` (same `bookEntityId`, or
 * `id === playerSelf.bookEntityId`). build-cast occasionally materialises
 * the book protagonist as a regular NPC despite the prompt's PLAYER-EXCLUSION
 * constraint — the player would then see themselves twice in the character
 * pill rail ("Bodo (Du)" + "Bodo") and the play-turn prompt would list the
 * player in "Anwesende NPCs", confusing both the LLM and the engine.
 *
 * Skip when playerSelf has no `bookEntityId` — without a stable identity
 * anchor we cannot prove duplicate-ness deterministically.
 *
 * Also removes references from every location's `npcIds`. Other places
 * (beats, interactables, useCombinations, knowledge events) are NOT
 * remapped — by design the protagonist-NPC carries no story logic (the
 * engine drives the player via the `playerSelf` block, not via NPC actions).
 * If a future build-cast leak references the dropped NPC from a structural
 * field, the validator catches it as a dangling id and triggers a re-roll.
 */
function dropProtagonistNpcs(
  skeleton: AdventureSkeleton,
  fixes: PostProcessorFix[],
): AdventureSkeleton {
  const protagonistId = skeleton.playerSelf.bookEntityId;
  if (!protagonistId) return skeleton;

  const droppedIds = new Set<string>();
  const remainingNpcs = skeleton.npcs.filter((n) => {
    const matches = n.id === protagonistId || n.bookEntityId === protagonistId;
    if (matches) {
      droppedIds.add(n.id);
      fixes.push({
        kind: 'protagonist-npc-dropped',
        npcId: n.id,
        bookEntityId: protagonistId,
        reason:
          n.id === protagonistId
            ? 'NPC id equals playerSelf.bookEntityId'
            : 'NPC.bookEntityId equals playerSelf.bookEntityId',
      });
    }
    return !matches;
  });

  if (droppedIds.size === 0) return skeleton;

  const newLocations = skeleton.locations.map((loc) => {
    const filtered = loc.npcIds.filter((id) => !droppedIds.has(id));
    return filtered.length === loc.npcIds.length ? loc : { ...loc, npcIds: filtered };
  });

  return { ...skeleton, npcs: remainingNpcs, locations: newLocations };
}

// ============================================================================
// 5. Item-in-gated-location auto-fix (Phase F live-test hardening)
// ============================================================================

/**
 * If a critical item with `requiredForBeat = N` lives in a location whose
 * `requiredBeatId >= N`, the player can never reach it before beat N
 * activates — but beat N is locked until the player has the item. Classic
 * soft-lock. The prompt warns the LLM about this, but it slips through
 * occasionally. Auto-fix: move the item to startLocationId (always
 * un-gated; forced by forceStartLocationUngated above).
 *
 * Items held by an NPC are handled via the NPC's location, but we don't
 * re-home NPCs here — only the item's `initialLocation` is rewritten.
 * If the original location was an NPC reference, we leave it (the NPC
 * may be at the start location anyway; the validator's reachability
 * check uses npcLocationIndex).
 */
function moveItemsOutOfGate(
  skeleton: AdventureSkeleton,
  fixes: PostProcessorFix[],
): AdventureSkeleton {
  const locationGate = new Map<string, number>();
  for (const loc of skeleton.locations) {
    if (loc.requiredBeatId !== undefined) locationGate.set(loc.id, loc.requiredBeatId);
  }

  // NPC → containing-location lookup so we can check NPC-held start-beat
  // items: the validator treats `npc:<id>` as residing at the NPC's
  // location, so a start-beat item must be on an NPC who lives in the
  // start location.
  const npcLocation = new Map<string, string>();
  for (const loc of skeleton.locations) {
    for (const npcId of loc.npcIds) npcLocation.set(npcId, loc.id);
  }

  const newItems = skeleton.items.map((item) => {
    if (item.requiredForBeat === undefined) return item;

    // Resolve the effective location (NPC-held → the NPC's location).
    let effectiveLocation = item.initialLocation;
    if (item.initialLocation.startsWith('npc:')) {
      const heldBy = item.initialLocation.slice(4);
      const resolved = npcLocation.get(heldBy);
      if (!resolved) return item; // dangling NPC reference — orphan-item-drop handles that
      effectiveLocation = resolved;
    }

    // Start-beat items MUST be at the start location.
    if (item.requiredForBeat === skeleton.startBeatId) {
      if (effectiveLocation === skeleton.startLocationId) return item;
      fixes.push({
        kind: 'item-moved-out-of-gate',
        itemId: item.id,
        from: item.initialLocation,
        to: skeleton.startLocationId,
        itemBeat: item.requiredForBeat,
        locationGate: locationGate.get(effectiveLocation) ?? -1,
      });
      return { ...item, initialLocation: skeleton.startLocationId };
    }

    // Beat-gated items: skip NPC-held (out of scope — we don't re-home NPCs).
    if (item.initialLocation.startsWith('npc:')) return item;
    const gate = locationGate.get(item.initialLocation);
    if (gate === undefined) return item;
    if (gate < item.requiredForBeat) return item; // OK — gate opens before the item is needed

    // Chicken-and-egg: move to start location.
    fixes.push({
      kind: 'item-moved-out-of-gate',
      itemId: item.id,
      from: item.initialLocation,
      to: skeleton.startLocationId,
      itemBeat: item.requiredForBeat,
      locationGate: gate,
    });
    return { ...item, initialLocation: skeleton.startLocationId };
  });

  if (newItems.every((it, i) => it === skeleton.items[i])) return skeleton;
  return { ...skeleton, items: newItems };
}

// ============================================================================
// 6. Easter-egg-without-action auto-downgrade
// ============================================================================

/**
 * LLM occasionally tags a LOOK-only hotspot as `tier: 'easter-egg'` even
 * though it has no `useCombinations` and no `dare` — which the validator
 * rejects (easter-eggs MUST be reactive). Cheap fix: relabel as `flavor`,
 * since the shape (LOOK only, nothing reactive) is precisely the flavor
 * tier's contract. No retry needed.
 */
function downgradeEasterEggsWithoutAction(
  skeleton: AdventureSkeleton,
  fixes: PostProcessorFix[],
): AdventureSkeleton {
  let touched = false;
  const newLocations = skeleton.locations.map((loc) => {
    let locTouched = false;
    const newInteractables = loc.interactables.map((ix) => {
      if (ix.tier !== 'easter-egg') return ix;
      const hasAction =
        (ix.useCombinations && Object.keys(ix.useCombinations).length > 0) ||
        !!ix.dare;
      if (hasAction) return ix;
      fixes.push({
        kind: 'interactable-tier-downgraded',
        interactableId: ix.id,
        from: 'easter-egg',
        to: 'flavor',
        reason: 'no useCombinations and no dare → not reactive, treat as flavor',
      });
      locTouched = true;
      return { ...ix, tier: 'flavor' as const };
    });
    if (!locTouched) return loc;
    touched = true;
    return { ...loc, interactables: newInteractables };
  });
  return touched ? { ...skeleton, locations: newLocations } : skeleton;
}

// ============================================================================
// 5b. Combat-arena ungating
// ============================================================================

/**
 * If a COMBAT beat's opponent NPC lives in a location gated above the
 * combat beat itself, the player can never reach the arena: the
 * walkthrough engine will return null with `combat-opponent-unreachable`
 * — visible to the orchestrator as "validator/walkthrough drift".
 *
 * Sister fix to `moveItemsOutOfGate`: instead of re-rolling the entire
 * map pass on a 1-bit LLM mistake, we drop the location's gate down to
 * the combat-beat's id. The arena is then open exactly when the player
 * needs to be there. Narrative implication: any "this room is locked
 * until beat X" hint the build-map LLM may have invented is silently
 * relaxed — there is no other place the combat can happen, so the gate
 * was wrong by construction.
 *
 * Defense-in-depth: `validateSkeleton` also flags this as
 * `combat-opponent-unreachable` so we still get a hard rejection if a
 * future refactor breaks this post-processor pass.
 */
function ungateCombatArenas(
  skeleton: AdventureSkeleton,
  fixes: PostProcessorFix[],
): AdventureSkeleton {
  // Map NPC → location for opponent lookup (first occurrence wins,
  // matches validator's npcLocationIndex semantics).
  const npcLocation = new Map<string, string>();
  for (const loc of skeleton.locations) {
    for (const npcId of loc.npcIds) {
      if (!npcLocation.has(npcId)) npcLocation.set(npcId, loc.id);
    }
  }

  // Patches by location-id → new gate. Multiple combat beats can target
  // NPCs in the same location; keep the lowest required beat.
  const patches = new Map<string, number>();
  for (const beat of skeleton.beats) {
    if (beat.type !== 'COMBAT') continue;
    const opponentNpcId = (beat as { opponentNpcId?: string }).opponentNpcId;
    if (!opponentNpcId) continue;
    const locId = npcLocation.get(opponentNpcId);
    if (!locId) continue;
    const loc = skeleton.locations.find((l) => l.id === locId);
    if (!loc || loc.requiredBeatId === undefined) continue;
    if (loc.requiredBeatId <= beat.id) continue; // gate is already legal

    const prev = patches.get(locId);
    const target = prev !== undefined ? Math.min(prev, beat.id) : beat.id;
    patches.set(locId, target);

    fixes.push({
      kind: 'combat-arena-ungated',
      opponentNpcId,
      locationId: locId,
      beatId: beat.id,
      fromGate: loc.requiredBeatId,
      toGate: target,
    });
  }

  if (patches.size === 0) return skeleton;

  return {
    ...skeleton,
    locations: skeleton.locations.map((l) => {
      const patch = patches.get(l.id);
      return patch === undefined ? l : { ...l, requiredBeatId: patch };
    }),
  };
}

// ============================================================================
// -2. Force start-location ungated
// ============================================================================

/**
 * If world set a `requiredBeatId` on the start location, the player can't
 * legally be there at turn 1 — every reachability query for beat 1 returns
 * an empty set. Always clear the gate on the start location.
 */
function forceStartLocationUngated(
  skeleton: AdventureSkeleton,
  fixes: PostProcessorFix[],
): AdventureSkeleton {
  const startLoc = skeleton.locations.find((l) => l.id === skeleton.startLocationId);
  if (!startLoc || startLoc.requiredBeatId === undefined) return skeleton;
  fixes.push({
    kind: 'start-location-ungated',
    locationId: startLoc.id,
    clearedBeatId: startLoc.requiredBeatId,
  });
  return {
    ...skeleton,
    locations: skeleton.locations.map((l) =>
      l.id === skeleton.startLocationId
        ? { ...l, requiredBeatId: undefined }
        : l,
    ),
  };
}

// ============================================================================
// 0.5. Map-graph symmetrisation
// ============================================================================

/**
 * Normalise the location graph so every connection is bidirectional, every
 * connectionIds[] entry is unique, and no entry points to a non-existent
 * location.
 *
 * Why this exists: three components consume the connection lists with
 * incompatible assumptions:
 *
 *   - `skeletonValidator.reachableLocations` / `walkthroughEngine.nextHopTowards`
 *     build a SYMMETRIC graph internally (reverse-edge scan) so reachability
 *     and shortest-path queries treat A→B as bidirectional.
 *   - `eventApplier.applyEvents` (case `locationChange`) checks ONLY
 *     `currentLoc.connectionIds.includes(target)` — strict directional.
 *
 * When the build-map LLM emits a one-way edge (observed 2026-05-19:
 * `loc_dachsbau_nebenan.connectionIds = ['loc_ausgang_am_stumpf']`, but
 * `loc_ausgang_am_stumpf` does NOT list dachsbau), validator and walkthrough
 * accept the graph, the walkthrough planner suggests `GO_TO dachsbau`, but the
 * engine drops the locationChange event. The planner re-proposes the same
 * step → stuck → 200-iteration cap → null walkthrough →
 * "validator/walkthrough drift" build failure.
 *
 * This pass is the data-side fix that aligns the three components by
 * materialising the bidirectional graph the validator + planner already
 * assume.
 *
 * Idempotent: running on an already-symmetric graph returns the input
 * locations array unchanged (modulo reference-equality of unchanged
 * locations) and emits no fixes.
 */
function symmetriseConnections(
  skeleton: AdventureSkeleton,
  fixes: PostProcessorFix[],
): AdventureSkeleton {
  const locationIds = new Set(skeleton.locations.map((l) => l.id));

  // 1) Compute the deduped, dangling-stripped set of outbound connections
  //    per location. Cheap pre-pass — gives us a clean baseline to merge
  //    the mirror-edges into.
  const cleaned = new Map<string, string[]>();
  for (const loc of skeleton.locations) {
    const seen = new Set<string>();
    const out: string[] = [];
    let duplicates = 0;
    for (const target of loc.connectionIds) {
      if (!locationIds.has(target)) {
        fixes.push({
          kind: 'connection-dropped-dangling',
          locationId: loc.id,
          targetId: target,
        });
        continue;
      }
      if (target === loc.id) {
        // Self-loops are non-sensical (the player can't "go to" their
        // current location via a connection). Skip silently — covered by
        // duplicate accounting if it also appears elsewhere.
        continue;
      }
      if (seen.has(target)) {
        duplicates++;
        continue;
      }
      seen.add(target);
      out.push(target);
    }
    if (duplicates > 0) {
      // Report duplicates per (location, target) pair so the operator can
      // see the LLM's pattern. We aggregate per target since duplicates of
      // the same id are the typical case.
      const counts = new Map<string, number>();
      for (const t of loc.connectionIds) counts.set(t, (counts.get(t) ?? 0) + 1);
      for (const [t, n] of counts) {
        if (n > 1 && locationIds.has(t) && t !== loc.id) {
          fixes.push({
            kind: 'connection-deduplicated',
            locationId: loc.id,
            targetId: t,
            removed: n - 1,
          });
        }
      }
    }
    cleaned.set(loc.id, out);
  }

  // 2) Mirror-edge pass: for every A→B in the cleaned graph where B does
  //    NOT list A, inject A into B's connectionIds. Iterate over the
  //    pre-cleaned snapshot so mirror-edges added during this pass don't
  //    themselves trigger further mirror-edges in the same pass (would
  //    still converge but produce noise).
  const mirrorSnapshot = new Map(
    [...cleaned.entries()].map(([k, v]) => [k, [...v]] as const),
  );
  for (const [from, outs] of mirrorSnapshot) {
    for (const to of outs) {
      const reverseList = cleaned.get(to);
      if (!reverseList) continue; // should be impossible after dangling-strip
      if (reverseList.includes(from)) continue;
      reverseList.push(from);
      fixes.push({ kind: 'connection-mirrored', from, to });
    }
  }

  // 3) Decide whether to allocate new objects. If nothing changed for a
  //    given location (same content + same ordering), reuse the original
  //    reference — keeps the post-processor's "no-op preserves identity"
  //    contract intact for unrelated tests.
  let touched = false;
  const newLocations = skeleton.locations.map((loc) => {
    const next = cleaned.get(loc.id) ?? [];
    const same =
      next.length === loc.connectionIds.length &&
      next.every((id, i) => id === loc.connectionIds[i]);
    if (same) return loc;
    touched = true;
    return { ...loc, connectionIds: next };
  });
  if (!touched) return skeleton;
  return { ...skeleton, locations: newLocations };
}

// ============================================================================
// -1. Placeholder substitution — recover from LLM literal-copy leakage
// ============================================================================

function replaceLeakedPlaceholders(
  skeleton: AdventureSkeleton,
  fixes: PostProcessorFix[],
): AdventureSkeleton {
  let current = skeleton;
  const fallbackLoc = current.startLocationId;

  // Items.initialLocation is the most frequently-affected field.
  const newItems = current.items.map((item) => {
    if (!isPlaceholder(item.initialLocation)) return item;
    fixes.push({
      kind: 'placeholder-replaced',
      itemId: item.id,
      field: 'initialLocation',
      from: item.initialLocation,
      to: fallbackLoc,
    });
    return { ...item, initialLocation: fallbackLoc };
  });
  current = { ...current, items: newItems };

  // Locations with `<...>` connection-ids — strip them out (they'd just
  // create dead edges; reconciliation can't fix them either).
  const newLocations = current.locations.map((loc) => {
    const cleaned = loc.connectionIds.filter((id) => !isPlaceholder(id));
    return cleaned.length === loc.connectionIds.length
      ? loc
      : { ...loc, connectionIds: cleaned };
  });
  current = { ...current, locations: newLocations };

  return current;
}

// ============================================================================
// 0. Manifest-aware rename
// ============================================================================

function reconcileToManifest(
  skeleton: AdventureSkeleton,
  manifest: BeatManifest,
  fixes: PostProcessorFix[],
): AdventureSkeleton {
  let current = skeleton;
  // NPCs
  current = reconcileEntityGroup(
    current,
    manifest.npcs.map((n) => n.id),
    current.npcs.map((n) => n.id),
    'npc',
    fixes,
    (sk, fromId, toId) => renameNpc(sk, fromId, toId),
  );
  // Locations
  current = reconcileEntityGroup(
    current,
    manifest.locations.map((l) => l.id),
    current.locations.map((l) => l.id),
    'location',
    fixes,
    (sk, fromId, toId) => renameLocation(sk, fromId, toId),
  );
  // Items
  current = reconcileEntityGroup(
    current,
    manifest.items.map((i) => i.id),
    current.items.map((i) => i.id),
    'item',
    fixes,
    (sk, fromId, toId) => renameItem(sk, fromId, toId),
  );
  return current;
}

function reconcileEntityGroup(
  skeleton: AdventureSkeleton,
  manifestIds: string[],
  existingIds: string[],
  entity: 'npc' | 'location' | 'item',
  fixes: PostProcessorFix[],
  rename: (sk: AdventureSkeleton, fromId: string, toId: string) => AdventureSkeleton,
): AdventureSkeleton {
  const existing = new Set(existingIds);
  const claimed = new Set<string>();
  let current = skeleton;
  for (const manifestId of manifestIds) {
    if (existing.has(manifestId)) continue; // already correct
    // Find skeleton entry to rename — pick fuzzy-match that isn't already claimed
    // by another manifest entry.
    const candidates = existingIds.filter(
      (id) => !claimed.has(id) && !manifestIds.includes(id),
    );
    const match = fuzzyMatch(manifestId, candidates);
    if (!match) continue; // no plausible rename; leave for validator
    claimed.add(match);
    fixes.push({ kind: 'manifest-rename', entity, from: match, to: manifestId });
    current = rename(current, match, manifestId);
  }
  return current;
}

function renameNpc(sk: AdventureSkeleton, from: string, to: string): AdventureSkeleton {
  return {
    ...sk,
    npcs: sk.npcs.map((n) => (n.id === from ? { ...n, id: to } : n)),
    locations: sk.locations.map((l) => ({
      ...l,
      npcIds: l.npcIds.map((id) => (id === from ? to : id)),
    })),
    items: sk.items.map((i) =>
      i.initialLocation === `npc:${from}` ? { ...i, initialLocation: `npc:${to}` } : i,
    ),
    beats: sk.beats.map((b) => {
      const updated = { ...b };
      if ('opponentNpcId' in b && b.opponentNpcId === from) {
        (updated as typeof b).opponentNpcId = to;
      }
      if (b.completion) updated.completion = rewriteIdInTrigger(b.completion, 'npc', from, to);
      return updated;
    }),
  };
}

function renameLocation(sk: AdventureSkeleton, from: string, to: string): AdventureSkeleton {
  return {
    ...sk,
    locations: sk.locations.map((l) => {
      if (l.id === from) return { ...l, id: to };
      // Rewrite connectionIds that pointed to the old location.
      return l.connectionIds.includes(from)
        ? { ...l, connectionIds: l.connectionIds.map((id) => (id === from ? to : id)) }
        : l;
    }),
    items: sk.items.map((i) =>
      i.initialLocation === from ? { ...i, initialLocation: to } : i,
    ),
    startLocationId: sk.startLocationId === from ? to : sk.startLocationId,
    beats: sk.beats.map((b) => {
      const updated = { ...b };
      if (b.startLocationId === from) updated.startLocationId = to;
      if (b.completion) updated.completion = rewriteIdInTrigger(b.completion, 'location', from, to);
      return updated;
    }),
  };
}

function renameItem(sk: AdventureSkeleton, from: string, to: string): AdventureSkeleton {
  return {
    ...sk,
    items: sk.items.map((i) => (i.id === from ? { ...i, id: to } : i)),
    locations: sk.locations.map((l) => ({
      ...l,
      interactables: l.interactables.map((ix) => rewriteItemRefsInInteractable(ix, from, to)),
    })),
    beats: sk.beats.map((b) => {
      const updated = { ...b };
      if (b.requiredItems?.includes(from)) {
        updated.requiredItems = b.requiredItems.map((id) => (id === from ? to : id));
      }
      if (b.completion) updated.completion = rewriteIdInTrigger(b.completion, 'item', from, to);
      return updated;
    }),
  };
}

function rewriteItemRefsInInteractable(ix: Interactable, from: string, to: string): Interactable {
  let changed = false;
  const remapEventList = (events: unknown[]): unknown[] => events.map((e) => {
    const evt = e as { type?: string; itemId?: string };
    if ((evt?.type === 'inventoryAdd' || evt?.type === 'inventoryRemove') && evt.itemId === from) {
      changed = true;
      return { ...evt, itemId: to };
    }
    return evt;
  });
  const updated: Interactable = { ...ix };
  if (ix.useCombinations) {
    const renamedKeys: Interactable['useCombinations'] = {};
    for (const [key, outcome] of Object.entries(ix.useCombinations)) {
      const newKey = key === from ? to : key;
      if (newKey !== key) changed = true;
      renamedKeys[newKey] = { ...outcome, events: remapEventList(outcome.events) as ActionOutcome['events'] };
    }
    updated.useCombinations = renamedKeys;
  }
  if (ix.dare) {
    updated.dare = {
      ...ix.dare,
      onSuccess: { ...ix.dare.onSuccess, events: remapEventList(ix.dare.onSuccess.events) as ActionOutcome['events'] },
      onPartial: { ...ix.dare.onPartial, events: remapEventList(ix.dare.onPartial.events) as ActionOutcome['events'] },
      onFail: { ...ix.dare.onFail, events: remapEventList(ix.dare.onFail.events) as ActionOutcome['events'] },
    };
  }
  return changed ? updated : ix;
}

function rewriteIdInTrigger(
  trigger: BeatCompletionTrigger,
  entity: 'npc' | 'location' | 'item',
  from: string,
  to: string,
): BeatCompletionTrigger {
  switch (trigger.kind) {
    case 'has-item':
      return entity === 'item'
        ? { ...trigger, itemIds: trigger.itemIds.map((id) => (id === from ? to : id)) }
        : trigger;
    case 'visited-location':
      return entity === 'location'
        ? { ...trigger, locationIds: trigger.locationIds.map((id) => (id === from ? to : id)) }
        : trigger;
    case 'npc-status':
      return entity === 'npc' && trigger.npcId === from
        ? { ...trigger, npcId: to }
        : trigger;
    case 'combat-won':
      return entity === 'npc' && trigger.opponentNpcId === from
        ? { ...trigger, opponentNpcId: to }
        : trigger;
    case 'has-knowledge':
      return trigger;
    case 'all-of':
    case 'any-of':
      return {
        ...trigger,
        triggers: trigger.triggers.map((t) => rewriteIdInTrigger(t, entity, from, to)),
      };
  }
}

// ============================================================================
// 2.5 Orphan-item cleanup
// ============================================================================

function dropOrphanItems(
  skeleton: AdventureSkeleton,
  manifest: BeatManifest | undefined,
  fixes: PostProcessorFix[],
): AdventureSkeleton {
  const locIds = new Set(skeleton.locations.map((l) => l.id));
  const npcSet = new Set(skeleton.npcs.map((n) => n.id));
  const manifestItemIds = new Set(manifest?.items.map((i) => i.id) ?? []);
  const survivors: typeof skeleton.items = [];

  for (const item of skeleton.items) {
    const ref = item.initialLocation;
    let validRef = false;
    if (ref.startsWith('npc:')) {
      validRef = npcSet.has(ref.slice(4));
    } else {
      validRef = locIds.has(ref);
    }
    if (validRef) {
      survivors.push(item);
      continue;
    }
    // Invalid ref. If manifest declared this item, keep it — validator will
    // flag the broken ref and trigger a retry (manifest is authoritative).
    if (manifestItemIds.has(item.id)) {
      survivors.push(item);
      continue;
    }
    // Otherwise drop — almost certainly prompt-example leakage.
    fixes.push({
      kind: 'orphan-item-dropped',
      itemId: item.id,
      reason: `initialLocation '${ref}' not in skeleton and item not in manifest`,
    });
  }

  if (survivors.length === skeleton.items.length) return skeleton;
  return { ...skeleton, items: survivors };
}

// ============================================================================
// 2. Item-location reconciliation
// ============================================================================

function reconcileItemLocations(
  skeleton: AdventureSkeleton,
  fixes: PostProcessorFix[],
): AdventureSkeleton {
  const locIds = new Set(skeleton.locations.map((l) => l.id));
  const npcLocations = new Set(skeleton.npcs.map((n) => n.id));
  const newItems = skeleton.items.map((item) => {
    const ref = item.initialLocation;
    if (ref.startsWith('npc:')) {
      const npcId = ref.slice(4);
      if (npcLocations.has(npcId)) return item;
      // Try fuzzy-match against NPC IDs
      const match = fuzzyMatch(npcId, [...npcLocations]);
      if (match) {
        fixes.push({ kind: 'item-location-renamed', itemId: item.id, from: ref, to: `npc:${match}` });
        return { ...item, initialLocation: `npc:${match}` };
      }
      return item;
    }
    if (locIds.has(ref)) return item;
    const match = fuzzyMatch(ref, [...locIds]);
    if (match) {
      fixes.push({ kind: 'item-location-renamed', itemId: item.id, from: ref, to: match });
      return { ...item, initialLocation: match };
    }
    return item;
  });
  return { ...skeleton, items: newItems };
}

// ============================================================================
// 1. ID reconciliation
// ============================================================================

function reconcileTriggerIds(skeleton: AdventureSkeleton, fixes: PostProcessorFix[]): AdventureSkeleton {
  const npcIds = new Set(skeleton.npcs.map((n) => n.id));
  const itemIds = new Set(skeleton.items.map((i) => i.id));
  const locationIds = new Set(skeleton.locations.map((l) => l.id));

  const remapNpc = (id: string): string | null =>
    npcIds.has(id) ? null : fuzzyMatch(id, [...npcIds]);
  const remapItem = (id: string): string | null =>
    itemIds.has(id) ? null : fuzzyMatch(id, [...itemIds]);
  const remapLocation = (id: string): string | null =>
    locationIds.has(id) ? null : fuzzyMatch(id, [...locationIds]);

  const newBeats: AdventureBeat[] = skeleton.beats.map((b) => {
    const updated = { ...b };
    if (b.completion) {
      updated.completion = rewriteTrigger(b.completion, b.id, fixes, {
        remapNpc, remapItem, remapLocation,
      });
    }
    if ('opponentNpcId' in b) {
      const remapped = remapNpc(b.opponentNpcId);
      if (remapped) {
        fixes.push({
          kind: 'id-renamed-in-trigger',
          beatId: b.id,
          field: 'opponentNpcId',
          from: b.opponentNpcId,
          to: remapped,
        });
        (updated as typeof b).opponentNpcId = remapped;
      }
    }
    return updated;
  });

  return { ...skeleton, beats: newBeats };
}

function rewriteTrigger(
  trigger: BeatCompletionTrigger,
  beatId: number,
  fixes: PostProcessorFix[],
  remap: {
    remapNpc: (id: string) => string | null;
    remapItem: (id: string) => string | null;
    remapLocation: (id: string) => string | null;
  },
): BeatCompletionTrigger {
  switch (trigger.kind) {
    case 'has-item':
      return {
        ...trigger,
        itemIds: trigger.itemIds.map((id) => {
          const replacement = remap.remapItem(id);
          if (replacement) {
            fixes.push({ kind: 'id-renamed-in-trigger', beatId, field: 'itemId', from: id, to: replacement });
            return replacement;
          }
          return id;
        }),
      };
    case 'visited-location':
      return {
        ...trigger,
        locationIds: trigger.locationIds.map((id) => {
          const replacement = remap.remapLocation(id);
          if (replacement) {
            fixes.push({ kind: 'id-renamed-in-trigger', beatId, field: 'locationId', from: id, to: replacement });
            return replacement;
          }
          return id;
        }),
      };
    case 'npc-status': {
      const replacement = remap.remapNpc(trigger.npcId);
      if (replacement) {
        fixes.push({ kind: 'id-renamed-in-trigger', beatId, field: 'npcId', from: trigger.npcId, to: replacement });
        return { ...trigger, npcId: replacement };
      }
      return trigger;
    }
    case 'combat-won': {
      const replacement = remap.remapNpc(trigger.opponentNpcId);
      if (replacement) {
        fixes.push({ kind: 'id-renamed-in-trigger', beatId, field: 'opponentNpcId', from: trigger.opponentNpcId, to: replacement });
        return { ...trigger, opponentNpcId: replacement };
      }
      return trigger;
    }
    case 'has-knowledge':
      // factIds are not entity-IDs — the post-processor can't reconcile them,
      // and they're authoritative from manifest.facts anyway. Pass through.
      return trigger;
    case 'all-of':
    case 'any-of':
      return {
        ...trigger,
        triggers: trigger.triggers.map((t) => rewriteTrigger(t, beatId, fixes, remap)),
      };
  }
}

/**
 * Find the closest existing ID for a foreign reference. Three-stage match:
 *   1) Substring (either direction) — `npc_x` is fully contained in another id.
 *   2) Token overlap on '_'-separated parts AFTER the type prefix — handles
 *      `npc_holm` ↔ `npc_kapitaen_holm` (shared discriminator "holm").
 *   3) Levenshtein distance ≤ 3 — small typos.
 * Returns null when no candidate is plausibly close.
 */
export function fuzzyMatch(target: string, candidates: string[]): string | null {
  if (candidates.length === 0) return null;

  // Stage 1: substring match
  const subMatches = candidates.filter(
    (c) => c.includes(target) || target.includes(c),
  );
  if (subMatches.length === 1) return subMatches[0];
  if (subMatches.length > 1) {
    return subMatches.reduce((best, c) =>
      levenshtein(c, target) < levenshtein(best, target) ? c : best,
    );
  }

  // Stage 2: token overlap (after stripping the leading type prefix like "npc_")
  // Tokens count as "matching" via exact equality OR Levenshtein within a
  // length-adjusted threshold. The historical fixed threshold (≤ 2) silently
  // equated 3-character tokens with completely unrelated words (`mia` ↔ `die`
  // — m→d, a→e — distance 2, but semantically a different person entirely;
  // see 2026-05-17 Mia-Kastor side-quest regression in fuzzyMatch.test.ts).
  // The new dynamic threshold requires exact match for very short tokens:
  //   - minLen ≤ 3 → exact equality only (no Levenshtein tolerance)
  //   - minLen 4-7 → ≤ 1 edit (catches "wachter" ↔ "waechter" umlaut omission)
  //   - minLen ≥ 8 → ≤ 2 edits (catches longer compound-word drift)
  const tokenLevThreshold = (a: string, b: string): number => {
    const minLen = Math.min(a.length, b.length);
    if (minLen <= 3) return 0;
    if (minLen <= 7) return 1;
    return 2;
  };
  const targetTokens = significantTokens(target);
  if (targetTokens.length > 0) {
    let bestCandidate: string | null = null;
    let bestScore = 0;
    for (const c of candidates) {
      const candTokens = significantTokens(c);
      if (candTokens.length === 0) continue;
      let overlap = 0;
      for (const t of targetTokens) {
        const hasMatch = candTokens.some(
          (ct) => ct === t || levenshtein(ct, t) <= tokenLevThreshold(ct, t),
        );
        if (hasMatch) overlap++;
      }
      const score = overlap / Math.max(targetTokens.length, candTokens.length);
      if (overlap >= 1 && score > bestScore) {
        bestCandidate = c;
        bestScore = score;
      }
    }
    // Accept token-overlap match if at least one significant token matched
    // AND the share is ≥ 25% (cap that still avoids matching purely on prefix).
    if (bestCandidate && bestScore >= 0.25) return bestCandidate;
  }

  // Stage 3: small Levenshtein distance
  let best: string | null = null;
  let bestDist = Infinity;
  for (const c of candidates) {
    const d = levenshtein(c, target);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return bestDist <= 3 ? best : null;
}

/** Split id on '_', drop common type prefixes, filter trivial tokens. */
function significantTokens(id: string): string[] {
  const parts = id.split('_').filter((p) => p.length > 0);
  return parts.filter(
    (p, idx) => !(idx === 0 && ['npc', 'item', 'loc', 'fact'].includes(p)),
  );
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  const matrix: number[][] = Array.from({ length: b.length + 1 }, () => new Array<number>(a.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) matrix[0][i] = i;
  for (let j = 0; j <= b.length; j++) matrix[j][0] = j;
  for (let j = 1; j <= b.length; j++) {
    for (let i = 1; i <= a.length; i++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[j][i] = Math.min(
        matrix[j][i - 1] + 1,
        matrix[j - 1][i] + 1,
        matrix[j - 1][i - 1] + cost,
      );
    }
  }
  return matrix[b.length][a.length];
}

// ============================================================================
// 2. Pickupable fix
// ============================================================================

function fixPickupableItems(skeleton: AdventureSkeleton, fixes: PostProcessorFix[]): AdventureSkeleton {
  // Items referenced by any has-item trigger
  const hasItemRefs = new Set<string>();
  for (const b of skeleton.beats) {
    if (b.completion) collectHasItemIds(b.completion, hasItemRefs);
  }
  if (hasItemRefs.size === 0) return skeleton;

  // Which items already get added via some interactable's events?
  const addedByEvents = new Set<string>();
  for (const loc of skeleton.locations) {
    for (const ix of loc.interactables) {
      for (const eventList of collectInteractableEventLists(ix)) {
        for (const e of eventList) {
          const evt = e as { type?: string; itemId?: string };
          if (evt?.type === 'inventoryAdd' && typeof evt.itemId === 'string') {
            addedByEvents.add(evt.itemId);
          }
        }
      }
    }
  }

  const newItems: AdventureItem[] = skeleton.items.map((item) => {
    if (item.pickupable) return item;
    if (!hasItemRefs.has(item.id)) return item;
    if (addedByEvents.has(item.id)) return item; // reachable via interactable event
    // pickupable=false, no inventoryAdd event reaches it, but trigger needs it
    fixes.push({ kind: 'item-pickupable-set', itemId: item.id });
    return { ...item, pickupable: true };
  });

  return { ...skeleton, items: newItems };
}

/**
 * Pickupable items with `initialLocation: <locationId>` are only reachable
 * in the UI when SOME narration in that location contains a
 * `[[itemId|displayText]]` hotspot marker — markers in `location.description`
 * don't count (it's rendered as plain text, not parsed). When the LLM
 * forgets to set such a marker, the player can see the item exists in the
 * Skeleton but has no way to click it. This pass injects a fallback
 * marker into the first interactable's look text.
 *
 * Strategy:
 *   - Append `Hier liegt [[itemId|<itemName>]].` (DE) / `An item lies here: [[…]].` (EN)
 *     to the first interactable's `look.text` of the item's initialLocation.
 *   - Skip if the location has no interactables (rare; validator will flag
 *     the location separately).
 *   - Skip NPC-held items (initialLocation starts with `npc:`) — those go
 *     through TALK and don't need narration markers.
 */
function injectOrphanItemMarkers(
  skeleton: AdventureSkeleton,
  fixes: PostProcessorFix[],
): AdventureSkeleton {
  const newLocations = skeleton.locations.map((loc) => {
    let updated = loc;
    for (const item of skeleton.items) {
      if (!item.pickupable) continue;
      if (item.initialLocation !== loc.id) continue;
      if (item.initialLocation.startsWith('npc:')) continue;
      if (isItemMarkedInLocation(skeleton, item.id, loc.id)) continue;
      if (updated.interactables.length === 0) continue;
      const first = updated.interactables[0];
      const updatedFirst = appendMarkerToLook(first, item);
      if (updatedFirst === first) continue;
      updated = {
        ...updated,
        interactables: [updatedFirst, ...updated.interactables.slice(1)],
      };
      fixes.push({
        kind: 'item-marker-injected',
        itemId: item.id,
        locationId: loc.id,
        interactableId: first.id,
      });
    }
    return updated;
  });
  return { ...skeleton, locations: newLocations };
}

function appendMarkerToLook(ix: Interactable, item: AdventureItem): Interactable {
  // `look` is either `{ text: LocaleString }` or `{ llmFallback: true }`.
  // For the latter we can't append — skip with no-op (validator will flag
  // the location separately).
  if (!('text' in ix.look)) return ix;
  const existing: LocaleString = ix.look.text;
  const merged: LocaleString = { ...existing };
  const locales: Array<'de' | 'en'> = ['de', 'en'];
  for (const locale of locales) {
    const hasExistingLocale = locale in existing || locale in (item.name ?? {});
    if (!hasExistingLocale && locale === 'en') continue;
    const current = typeof merged[locale] === 'string' ? merged[locale] : undefined;
    const itemName =
      item.name?.[locale] ??
      item.name?.de ??
      item.name?.en ??
      item.id;
    const sentence =
      locale === 'en'
        ? `Here lies [[${item.id}|${itemName}]].`
        : `Hier liegt [[${item.id}|${itemName}]].`;
    const prefix = current ?? '';
    const sep = !prefix ? '' : prefix.endsWith('.') || prefix.endsWith('!') || prefix.endsWith('?') ? ' ' : '. ';
    merged[locale] = `${prefix}${sep}${sentence}`;
  }
  return { ...ix, look: { text: merged } };
}

/**
 * Drop `useCombinations["knowledge:<factId>"]` entries whose outcome's only
 * `knowledgeGained` event has the SAME `factId`. Such combos are dead:
 *
 *   - The key `knowledge:<factId>` makes the combo applicable ONLY when the
 *     player already has `<factId>` in `state.knowledgeGained`.
 *   - But the combo's own outcome is the only place that emits the fact.
 *   - → The player can never trigger the combo, the fact stays unreachable.
 *
 * We drop the offending combo (entire `useCombinations` key) and emit a
 * fix-log. The downstream `materialiseOrphanFacts` pass will attach the
 * fact to a different reachable interactable if no other source exists.
 *
 * We leave combos alone that emit additional non-circular events (e.g.
 * an `inventoryAdd` plus the redundant `knowledgeGained`) — those still
 * provide value via the side-effect, and the redundant knowledge emit is
 * a no-op (the player already has the fact).
 */
function dropCircularKnowledgeCombos(
  skeleton: AdventureSkeleton,
  fixes: PostProcessorFix[],
): AdventureSkeleton {
  const newLocations = skeleton.locations.map((loc) => {
    let touched = false;
    const newIxs = loc.interactables.map((ix) => {
      if (!ix.useCombinations) return ix;
      const newCombos: Record<string, ActionOutcome> = {};
      let comboChanged = false;
      for (const [key, outcome] of Object.entries(ix.useCombinations)) {
        if (!key.startsWith('knowledge:')) {
          newCombos[key] = outcome;
          continue;
        }
        const factId = key.slice('knowledge:'.length);
        const events = outcome.events ?? [];
        const knowledgeEvents = events.filter(
          (e) => (e as { type?: string; factId?: string }).type === 'knowledgeGained',
        );
        const sideEffects = events.filter(
          (e) => (e as { type?: string }).type !== 'knowledgeGained',
        );
        const circular = knowledgeEvents.some(
          (e) => (e as { factId?: string }).factId === factId,
        );
        // Drop ONLY if circular AND no side-effects (i.e. the combo's only
        // contribution is the circular fact emit). When side-effects exist
        // the combo still provides value once the player has the fact, so
        // we leave it alone — the redundant knowledgeGained is a no-op.
        if (circular && sideEffects.length === 0) {
          fixes.push({
            kind: 'circular-knowledge-combo-dropped',
            interactableId: ix.id,
            factId,
            locationId: loc.id,
          });
          comboChanged = true;
          continue;
        }
        newCombos[key] = outcome;
      }
      if (!comboChanged) return ix;
      touched = true;
      const useCombinations = Object.keys(newCombos).length > 0 ? newCombos : undefined;
      return { ...ix, useCombinations };
    });
    return touched ? { ...loc, interactables: newIxs } : loc;
  });
  return { ...skeleton, locations: newLocations };
}

function collectHasItemIds(trigger: BeatCompletionTrigger, out: Set<string>): void {
  switch (trigger.kind) {
    case 'has-item':
      trigger.itemIds.forEach((id) => out.add(id));
      return;
    case 'all-of':
    case 'any-of':
      trigger.triggers.forEach((t) => collectHasItemIds(t, out));
      return;
    default:
      return;
  }
}

// ============================================================================
// 3. Fact materialisation
// ============================================================================

function materialiseOrphanFacts(skeleton: AdventureSkeleton, fixes: PostProcessorFix[]): AdventureSkeleton {
  // Map factId → earliest beat that requires it (or undefined when not required).
  // We use the EARLIEST beat to compute the necessary reachability — a fact
  // referenced by beat 4 must be emittable in a location reachable at beat 3.
  const referencedByBeat = new Map<string, number>();
  for (const b of skeleton.beats) {
    if (!b.completion) continue;
    const inThisBeat = new Set<string>();
    collectHasKnowledgeFactIds(b.completion, inThisBeat);
    for (const f of inThisBeat) {
      const prev = referencedByBeat.get(f);
      if (prev === undefined || b.id < prev) referencedByBeat.set(f, b.id);
    }
  }
  if (referencedByBeat.size === 0) return skeleton;

  // For each referenced fact, is it emittable in time? It is if SOME
  // location reachable at (earliestBeat - 1) contains an interactable that
  // emits a knowledgeGained event for that factId. Locations that open
  // only at later beats don't count.
  const orphans: string[] = [];
  for (const [factId, earliestBeat] of referencedByBeat) {
    const reachBefore = reachableLocations(skeleton, Math.max(earliestBeat - 1, 1));
    let emittedInTime = false;
    for (const loc of skeleton.locations) {
      if (!reachBefore.has(loc.id)) continue;
      for (const ix of loc.interactables) {
        for (const eventList of collectInteractableEventLists(ix)) {
          for (const e of eventList) {
            const evt = e as { type?: string; factId?: string };
            if (evt?.type === 'knowledgeGained' && evt.factId === factId) {
              emittedInTime = true;
              break;
            }
          }
          if (emittedInTime) break;
        }
        if (emittedInTime) break;
      }
      if (emittedInTime) break;
    }
    if (emittedInTime) continue;
    // playerSelf is always reachable, count its emits too
    for (const events of collectPlayerSelfEventListsForFact(skeleton.playerSelf, factId)) {
      if (events) { emittedInTime = true; break; }
    }
    if (!emittedInTime) orphans.push(factId);
  }
  if (orphans.length === 0) return skeleton;

  // Attach each orphan fact to a reachable Interactable as a LOOK-emitted
  // knowledgeGained event. Prefer the start location; fall back to any
  // location with an existing interactable; else create a `lore_marker`
  // interactable at the start location.
  const maxBeatId = Math.max(...skeleton.beats.map((b) => b.id), 1);
  const reach = reachableLocations(skeleton, maxBeatId);
  const newLocations = skeleton.locations.map((l) => ({ ...l, interactables: [...l.interactables] }));
  const locByIdx = new Map<string, number>(newLocations.map((l, i) => [l.id, i]));

  for (const factId of orphans) {
    const hostLocId = pickHostLocationId(skeleton.startLocationId, reach, newLocations);
    if (!hostLocId) continue; // pathological, leave for validator
    const locIdx = locByIdx.get(hostLocId)!;
    const loc = newLocations[locIdx];

    // Attach the event to an existing Interactable's first useCombinations
    // outcome (so a TALK/USE delivers the fact), or create a `lore_marker`
    // with a canned-text LOOK that grants the fact.
    let attached = false;
    for (const ix of loc.interactables) {
      if (attachFactToInteractable(ix, factId)) {
        fixes.push({ kind: 'fact-materialised', factId, viaInteractableId: ix.id });
        attached = true;
        break;
      }
    }
    if (!attached) {
      const newIx: Interactable = {
        id: `lore_marker_${factId}`,
        name: { de: 'Spurkundliches Mal', en: 'Lore Marker' },
        look: { llmFallback: true },
        useCombinations: {
          // Any item brought here triggers the lore.
          __any: makeFactOutcome(factId),
        },
        // Lore-marker synthetic dare: dice-kind, easy difficulty, no recovery
        // (this is a build-time-injected helper hotspot, not a "dramatic moment").
        // recoveryOnFail is mandatory in the type but functionally optional here
        // since the easy onFail is a no-op anyway.
        dare: {
          kind: 'dice',
          difficulty: 'easy',
          onSuccess: makeFactOutcome(factId),
          onPartial: { events: [] },
          onFail: { events: [] },
          recoveryOnFail: { activatesInteractableIds: [] },
        },
        removeAfterUse: false,
        tier: 'chain',
        defaultGateMessage: {
          de: 'Das Mal reagiert nur, wenn du es richtig prüfst.',
          en: 'The marker only reacts when you probe it correctly.',
        },
      };
      loc.interactables.push(newIx);
      fixes.push({ kind: 'fact-materialised', factId, viaInteractableId: newIx.id });
    }
  }

  return { ...skeleton, locations: newLocations };
}

/**
 * Same pattern as materialiseOrphanFacts but for npc-status triggers.
 * Live observation (ADVANCED Mira run): Beat 4 required
 * `npc-status npc_kapitaen_holm = friendly` but no Interactable action
 * emitted that npcStatusChange anywhere. The validator throws
 * trigger-unreachable, the player can never legitimately satisfy the
 * beat. Auto-fix: attach a synthetic npcStatusChange to a reachable
 * interactable's first useCombinations outcome.
 */
function materialiseOrphanNpcStatuses(
  skeleton: AdventureSkeleton,
  fixes: PostProcessorFix[],
): AdventureSkeleton {
  // Collect (npcId, status) pairs referenced by any npc-status trigger.
  const referenced: { npcId: string; status: string }[] = [];
  for (const b of skeleton.beats) {
    if (b.completion) collectNpcStatusRefs(b.completion, referenced);
  }
  if (referenced.length === 0) return skeleton;

  // Filter to pairs that are NOT already reachable: NPC initialStatus
  // already matches OR some action emits the matching npcStatusChange.
  const orphans = referenced.filter(({ npcId, status }) => {
    const npc = skeleton.npcs.find((n) => n.id === npcId);
    if (npc && npc.initialStatus === status) return false;
    for (const loc of skeleton.locations) {
      for (const ix of loc.interactables) {
        for (const eventList of collectInteractableEventLists(ix)) {
          for (const e of eventList) {
            const evt = e as { type?: string; npcId?: string; status?: string };
            if (evt?.type === 'npcStatusChange' && evt.npcId === npcId && evt.status === status) {
              return false;
            }
          }
        }
      }
    }
    // playerSelf-emitted statuses also count
    const ps = skeleton.playerSelf;
    const psLists: unknown[][] = [];
    if (ps.useCombinations) for (const o of Object.values(ps.useCombinations)) psLists.push(o.events as unknown[]);
    for (const d of ps.dares ?? []) {
      psLists.push(d.onSuccess.events as unknown[]);
      psLists.push(d.onPartial.events as unknown[]);
      psLists.push(d.onFail.events as unknown[]);
    }
    for (const eventList of psLists) {
      for (const e of eventList) {
        const evt = e as { type?: string; npcId?: string; status?: string };
        if (evt?.type === 'npcStatusChange' && evt.npcId === npcId && evt.status === status) {
          return false;
        }
      }
    }
    return true;
  });
  if (orphans.length === 0) return skeleton;

  const maxBeatId = Math.max(...skeleton.beats.map((b) => b.id), 1);
  const reach = reachableLocations(skeleton, maxBeatId);
  const newLocations = skeleton.locations.map((l) => ({ ...l, interactables: [...l.interactables] }));
  const locByIdx = new Map<string, number>(newLocations.map((l, i) => [l.id, i]));

  for (const { npcId, status } of orphans) {
    const hostLocId = pickHostLocationId(skeleton.startLocationId, reach, newLocations);
    if (!hostLocId) continue;
    const locIdx = locByIdx.get(hostLocId)!;
    const loc = newLocations[locIdx];
    // Try to attach to an existing interactable first.
    let attached = false;
    for (const ix of loc.interactables) {
      if (attachNpcStatusToInteractable(ix, npcId, status)) {
        fixes.push({ kind: 'npc-status-materialised', npcId, status, viaInteractableId: ix.id });
        attached = true;
        break;
      }
    }
    if (!attached) {
      const newIx: Interactable = {
        id: `npc_trigger_${npcId}_${status}`,
        name: { de: 'Begegnungs-Anker', en: 'Encounter Anchor' },
        look: { llmFallback: true },
        useCombinations: {
          __any: {
            events: [
              { type: 'npcStatusChange', npcId, status: status as NPCStatus },
            ],
          },
        },
        removeAfterUse: false,
        tier: 'chain',
        defaultGateMessage: {
          de: 'Hier braucht es das Richtige im Gepäck.',
          en: 'Bring the right thing for this to work.',
        },
      };
      loc.interactables.push(newIx);
      fixes.push({ kind: 'npc-status-materialised', npcId, status, viaInteractableId: newIx.id });
    }
  }
  return { ...skeleton, locations: newLocations };
}

function attachNpcStatusToInteractable(ix: Interactable, npcId: string, status: string): boolean {
  const newEvent = { type: 'npcStatusChange' as const, npcId, status: status as NPCStatus };
  if (ix.useCombinations) {
    const firstKey = Object.keys(ix.useCombinations)[0];
    if (firstKey) {
      const outcome = ix.useCombinations[firstKey];
      outcome.events = [...outcome.events, newEvent];
      return true;
    }
  }
  ix.useCombinations = {
    __any: { events: [newEvent] },
  };
  return true;
}

function collectNpcStatusRefs(
  trigger: BeatCompletionTrigger,
  out: { npcId: string; status: string }[],
): void {
  switch (trigger.kind) {
    case 'npc-status':
      out.push({ npcId: trigger.npcId, status: trigger.status });
      return;
    case 'all-of':
    case 'any-of':
      trigger.triggers.forEach((t) => collectNpcStatusRefs(t, out));
      return;
    default:
      return;
  }
}

/**
 * Returns truthy values (one per emit-path) when playerSelf emits the
 * given factId — used by materialiseOrphanFacts as a "always reachable"
 * additional emit source.
 */
function collectPlayerSelfEventListsForFact(
  ps: AdventureSkeleton['playerSelf'],
  factId: string,
): boolean[] {
  const hits: boolean[] = [];
  const check = (events: unknown): void => {
    if (!Array.isArray(events)) return;
    for (const e of events) {
      const evt = e as { type?: string; factId?: string };
      if (evt?.type === 'knowledgeGained' && evt.factId === factId) hits.push(true);
    }
  };
  if (ps.useCombinations) {
    for (const o of Object.values(ps.useCombinations)) check(o.events);
  }
  for (const d of ps.dares ?? []) {
    check(d.onSuccess.events);
    check(d.onPartial.events);
    check(d.onFail.events);
  }
  for (const seed of ps.talkSeeds ?? []) {
    if (seed.revealsKnowledge && seed.revealsKnowledge.id === factId) hits.push(true);
  }
  return hits;
}

function collectHasKnowledgeFactIds(trigger: BeatCompletionTrigger, out: Set<string>): void {
  switch (trigger.kind) {
    case 'has-knowledge':
      trigger.factIds.forEach((id) => out.add(id));
      return;
    case 'all-of':
    case 'any-of':
      trigger.triggers.forEach((t) => collectHasKnowledgeFactIds(t, out));
      return;
    default:
      return;
  }
}

function pickHostLocationId(
  startId: string,
  reach: Set<string>,
  locations: AdventureLocation[],
): string | null {
  if (reach.has(startId)) return startId;
  for (const l of locations) if (reach.has(l.id)) return l.id;
  return null;
}

/**
 * If the Interactable already has a useCombinations slot, append the fact-
 * event to the FIRST outcome. Otherwise add a generic key. Returns true if
 * the fact was attached.
 */
function attachFactToInteractable(ix: Interactable, factId: string): boolean {
  const factEvent = { type: 'knowledgeGained', factId, summary: { de: '', en: '' } } as const;
  if (ix.useCombinations) {
    const firstKey = Object.keys(ix.useCombinations)[0];
    if (firstKey) {
      ix.useCombinations[firstKey] = {
        ...ix.useCombinations[firstKey],
        events: [...ix.useCombinations[firstKey].events, factEvent],
      };
      return true;
    }
  }
  if (ix.dare) {
    ix.dare.onSuccess = {
      ...ix.dare.onSuccess,
      events: [...ix.dare.onSuccess.events, factEvent],
    };
    return true;
  }
  return false;
}

function makeFactOutcome(factId: string): ActionOutcome {
  return {
    events: [
      { type: 'knowledgeGained', factId, summary: { de: '', en: '' } },
    ],
  };
}

// ============================================================================
// Shared helpers (mirrors of skeletonValidator's collectInteractableEventLists)
// ============================================================================

function collectInteractableEventLists(ix: Interactable): unknown[][] {
  const lists: unknown[][] = [];
  if (ix.useCombinations) {
    for (const outcome of Object.values(ix.useCombinations)) {
      lists.push(outcome.events as unknown[]);
    }
  }
  if (ix.dare) {
    lists.push(ix.dare.onSuccess.events as unknown[]);
    lists.push(ix.dare.onPartial.events as unknown[]);
    lists.push(ix.dare.onFail.events as unknown[]);
  }
  return lists;
}

// ============================================================================
// Mini-Game inline-marker sanitiser — walks narrativeHook + Class-C content
// (deduction.distractorTexts, insult-duel.exchanges[*], voodoo-recipe.
// recipeDescription) using the same per-LocaleString sanitiser the
// existing pipeline uses for canned narrations.
// ============================================================================

type LocaleSanitiser = (
  record: Record<string, string> | undefined,
  entityKind: 'interactable' | 'playerSelf',
  entityId: string,
  field: string,
) => Record<string, string> | undefined;

function sanitiseMinigame(
  mg: MiniGameConfig,
  entityKind: 'interactable' | 'playerSelf',
  entityId: string,
  fieldPrefix: string,
  sanitiseLocale: LocaleSanitiser,
): MiniGameConfig {
  let touched = false;
  let next: MiniGameConfig = mg;

  // narrativeHook (all kinds)
  if (mg.narrativeHook) {
    const sanitised = sanitiseLocale(mg.narrativeHook, entityKind, entityId, `${fieldPrefix}.narrativeHook`);
    if (sanitised !== mg.narrativeHook) {
      touched = true;
      next = { ...next, narrativeHook: sanitised };
    }
  }

  if (mg.kind === 'deduction') {
    const d0 = sanitiseLocale(mg.distractorTexts[0], entityKind, entityId, `${fieldPrefix}.distractorTexts.0`);
    const d1 = sanitiseLocale(mg.distractorTexts[1], entityKind, entityId, `${fieldPrefix}.distractorTexts.1`);
    if (d0 !== mg.distractorTexts[0] || d1 !== mg.distractorTexts[1]) {
      touched = true;
      next = { ...(next as typeof mg), distractorTexts: [d0!, d1!] };
    }
  }

  if (mg.kind === 'insult-duel') {
    type Exchange = (typeof mg.exchanges)[number];
    let exchangesTouched = false;
    const newExchanges: Exchange[] = mg.exchanges.map((ex, i) => {
      const insult = sanitiseLocale(ex.insult, entityKind, entityId, `${fieldPrefix}.exchanges.${i}.insult`);
      const correctCounter = sanitiseLocale(
        ex.correctCounter,
        entityKind,
        entityId,
        `${fieldPrefix}.exchanges.${i}.correctCounter`,
      );
      const d0 = sanitiseLocale(ex.distractors[0], entityKind, entityId, `${fieldPrefix}.exchanges.${i}.distractors.0`);
      const d1 = sanitiseLocale(ex.distractors[1], entityKind, entityId, `${fieldPrefix}.exchanges.${i}.distractors.1`);
      const d2 = sanitiseLocale(ex.distractors[2], entityKind, entityId, `${fieldPrefix}.exchanges.${i}.distractors.2`);
      const exTouched =
        insult !== ex.insult ||
        correctCounter !== ex.correctCounter ||
        d0 !== ex.distractors[0] ||
        d1 !== ex.distractors[1] ||
        d2 !== ex.distractors[2];
      if (!exTouched) return ex;
      exchangesTouched = true;
      const next: Exchange = {
        insult: insult ?? ex.insult,
        correctCounter: correctCounter ?? ex.correctCounter,
        distractors: [d0 ?? ex.distractors[0], d1 ?? ex.distractors[1], d2 ?? ex.distractors[2]],
      };
      return next;
    });
    if (exchangesTouched) {
      touched = true;
      next = { ...(next as typeof mg), exchanges: newExchanges };
    }
  }

  if (mg.kind === 'voodoo-recipe') {
    const rd = sanitiseLocale(mg.recipeDescription, entityKind, entityId, `${fieldPrefix}.recipeDescription`);
    if (rd !== mg.recipeDescription) {
      touched = true;
      next = { ...(next as typeof mg), recipeDescription: rd! };
    }
  }

  return touched ? next : mg;
}

// ============================================================================
// 8. Inline-mention marker sanitisation
// ============================================================================

/**
 * Build-Actions instructs the LLM to mark entities inline in user-facing
 * canned texts (look responses, gate messages, dare/use narrations,
 * playerSelf monologues) using `[[id|displayText]]`. We sanitise the
 * full skeleton here so the run-time turn engine only ever sees markers
 * with valid ids — invalid ids get stripped to plain `displayText` and
 * each strip is logged as a Build-time-drift signal.
 */
function sanitizeSkeletonMentionMarkers(
  skeleton: AdventureSkeleton,
  fixes: PostProcessorFix[],
): AdventureSkeleton {
  let touched = false;

  const sanitiseLocale = (
    record: Record<string, string> | undefined,
    entityKind: 'interactable' | 'playerSelf',
    entityId: string,
    field: string,
  ): Record<string, string> | undefined => {
    if (!record) return record;
    let recordTouched = false;
    const next: Record<string, string> = { ...record };
    for (const locale of Object.keys(next)) {
      const before = next[locale];
      if (typeof before !== 'string' || before.length === 0) continue;
      const { text: after, validIds } = sanitizeMentionMarkers(before, skeleton);
      if (after !== before) {
        recordTouched = true;
        // Walk markers in the original to find which ones got stripped.
        const beforeIds = extractAllIds(before);
        const validSet = new Set(validIds);
        for (const id of beforeIds) {
          if (!validSet.has(id)) {
            fixes.push({
              kind: 'invalid-mention-marker-stripped',
              entityKind,
              entityId,
              field: `${field}.${locale}`,
              invalidId: id,
            });
          }
        }
        next[locale] = after;
      }
    }
    if (!recordTouched) return record;
    touched = true;
    return next;
  };

  const sanitiseOutcome = (
    outcome: ActionOutcome | undefined,
    entityKind: 'interactable' | 'playerSelf',
    entityId: string,
    field: string,
  ): ActionOutcome | undefined => {
    if (!outcome) return outcome;
    const narration = sanitiseLocale(outcome.narration, entityKind, entityId, `${field}.narration`);
    if (narration === outcome.narration) return outcome;
    return { ...outcome, narration };
  };

  const newLocations = skeleton.locations.map((loc) => {
    let locTouched = false;
    const newInteractables = loc.interactables.map((ix) => {
      let ixTouched = false;
      let newLook = ix.look;
      if ('text' in ix.look) {
        const newText = sanitiseLocale(ix.look.text, 'interactable', ix.id, 'look.text');
        if (newText !== ix.look.text) {
          ixTouched = true;
          newLook = { text: newText! };
        }
      }
      const newDefaultGate = sanitiseLocale(
        ix.defaultGateMessage,
        'interactable',
        ix.id,
        'defaultGateMessage',
      );
      if (newDefaultGate !== ix.defaultGateMessage) ixTouched = true;

      let newUseCombinations = ix.useCombinations;
      if (ix.useCombinations) {
        let combTouched = false;
        const nextComb: Record<string, ActionOutcome> = {};
        for (const [key, outcome] of Object.entries(ix.useCombinations)) {
          const sanitised = sanitiseOutcome(
            outcome,
            'interactable',
            ix.id,
            `useCombinations.${key}`,
          );
          if (sanitised !== outcome) combTouched = true;
          nextComb[key] = sanitised!;
        }
        if (combTouched) {
          ixTouched = true;
          newUseCombinations = nextComb;
        }
      }

      let newDare = ix.dare;
      if (ix.dare) {
        const onSuccess = sanitiseOutcome(ix.dare.onSuccess, 'interactable', ix.id, 'dare.onSuccess');
        const onPartial = sanitiseOutcome(ix.dare.onPartial, 'interactable', ix.id, 'dare.onPartial');
        const onFail = sanitiseOutcome(ix.dare.onFail, 'interactable', ix.id, 'dare.onFail');
        // Mini-Game inline-marker sanitisation: walks narrativeHook +
        // Class-C-content (deduction/insult-duel/voodoo-recipe).
        let newMinigame = ix.dare.kind === 'minigame' ? ix.dare.minigame : undefined;
        if (ix.dare.kind === 'minigame') {
          newMinigame = sanitiseMinigame(
            ix.dare.minigame,
            'interactable',
            ix.id,
            'dare.minigame',
            sanitiseLocale,
          );
        }
        const dareTouched =
          onSuccess !== ix.dare.onSuccess ||
          onPartial !== ix.dare.onPartial ||
          onFail !== ix.dare.onFail ||
          (ix.dare.kind === 'minigame' && newMinigame !== ix.dare.minigame);
        if (dareTouched) {
          ixTouched = true;
          if (ix.dare.kind === 'minigame') {
            newDare = {
              ...ix.dare,
              minigame: newMinigame!,
              onSuccess: onSuccess!,
              onPartial: onPartial!,
              onFail: onFail!,
            };
          } else {
            newDare = {
              ...ix.dare,
              onSuccess: onSuccess!,
              onPartial: onPartial!,
              onFail: onFail!,
            };
          }
        }
      }

      if (!ixTouched) return ix;
      locTouched = true;
      return {
        ...ix,
        look: newLook,
        defaultGateMessage: newDefaultGate!,
        useCombinations: newUseCombinations,
        dare: newDare,
      } as Interactable;
    });
    if (!locTouched) return loc;
    touched = true;
    return { ...loc, interactables: newInteractables };
  });

  // playerSelf — same fields as Interactable + talkSeeds[].response.
  const ps = skeleton.playerSelf;
  let newPlayerSelf = ps;
  let psTouched = false;

  const psLookText = sanitiseLocale(ps.look.text, 'playerSelf', '__player_self__', 'look.text');
  if (psLookText !== ps.look.text) psTouched = true;

  let psUseCombinations = ps.useCombinations;
  if (ps.useCombinations) {
    let combTouched = false;
    const nextComb: Record<string, ActionOutcome> = {};
    for (const [key, outcome] of Object.entries(ps.useCombinations)) {
      const sanitised = sanitiseOutcome(
        outcome,
        'playerSelf',
        '__player_self__',
        `useCombinations.${key}`,
      );
      if (sanitised !== outcome) combTouched = true;
      nextComb[key] = sanitised!;
    }
    if (combTouched) {
      psTouched = true;
      psUseCombinations = nextComb;
    }
  }

  let psDares = ps.dares;
  if (ps.dares) {
    let daresTouched = false;
    const nextDares = ps.dares.map((d) => {
      const onSuccess = sanitiseOutcome(d.onSuccess, 'playerSelf', d.id, 'dare.onSuccess');
      const onPartial = sanitiseOutcome(d.onPartial, 'playerSelf', d.id, 'dare.onPartial');
      const onFail = sanitiseOutcome(d.onFail, 'playerSelf', d.id, 'dare.onFail');
      let mgChanged: MiniGameConfig | undefined;
      if (d.kind === 'minigame') {
        mgChanged = sanitiseMinigame(
          d.minigame,
          'playerSelf',
          d.id,
          'dare.minigame',
          sanitiseLocale,
        );
      }
      const dTouched =
        onSuccess !== d.onSuccess ||
        onPartial !== d.onPartial ||
        onFail !== d.onFail ||
        (d.kind === 'minigame' && mgChanged !== d.minigame);
      if (!dTouched) return d;
      daresTouched = true;
      if (d.kind === 'minigame') {
        return { ...d, minigame: mgChanged!, onSuccess: onSuccess!, onPartial: onPartial!, onFail: onFail! };
      }
      return { ...d, onSuccess: onSuccess!, onPartial: onPartial!, onFail: onFail! };
    });
    if (daresTouched) {
      psTouched = true;
      psDares = nextDares;
    }
  }

  let psTalkSeeds = ps.talkSeeds;
  if (ps.talkSeeds) {
    let seedsTouched = false;
    const nextSeeds = ps.talkSeeds.map((s) => {
      const response = sanitiseLocale(s.response, 'playerSelf', s.id, 'talkSeeds.response');
      if (response === s.response) return s;
      seedsTouched = true;
      return { ...s, response: response! };
    });
    if (seedsTouched) {
      psTouched = true;
      psTalkSeeds = nextSeeds;
    }
  }

  if (psTouched) {
    touched = true;
    newPlayerSelf = {
      ...ps,
      look: { text: psLookText! },
      useCombinations: psUseCombinations,
      dares: psDares,
      talkSeeds: psTalkSeeds,
    };
  }

  if (!touched) return skeleton;

  const stripCount = fixes.filter((f) => f.kind === 'invalid-mention-marker-stripped').length;
  if (stripCount > 0) {
    logger.warn('[skeletonPostProcessor] Stripped invalid mention markers', {
      context: 'skeletonPostProcessor',
      metadata: { stripCount },
    });
  }

  return { ...skeleton, locations: newLocations, playerSelf: newPlayerSelf };
}

/**
 * Helper for the sanitiser: pull all marker ids out of a text without
 * validating them (so we can diff before/after sanitisation and emit
 * one fix per stripped id). Mirrors the parser logic minus the validity
 * check.
 */
function extractAllIds(text: string): string[] {
  const ids: string[] = [];
  const re = /\[\[([^\[\]|]+)\|([^\[\]]+)\]\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const id = m[1].trim();
    const display = m[2].trim();
    if (!id || !display) continue;
    ids.push(id);
  }
  return ids;
}

// Re-export the canonical NPC/Item type names for builder convenience in tests.
export type { AdventureSkeleton, AdventureItem, AdventureNPC };

// ============================================================================
// 9. Mini-Game architectural caps
// ============================================================================

/**
 * Hard upper bound on mini-game DAREs per adventure. Plan specifies
 * 2-3 (compact) / 3-4 (standard) — the prompt tells the LLM that range,
 * but in practice the LLM lands at 5-7 even with hardened wording. To
 * eliminate the drop-risk-for-required-emits class of bugs entirely, we
 * use a BUFFERED cap: the prompt stays at 4, but code only starts
 * dropping at 6. This "loose-output-strict-display" pattern means:
 *   - Spec / Spielerfahrung: still 3-4 (prompt-driven intent)
 *   - LLM reality: 5-6 typical, no drop, no Beat-completion risk
 *   - Code drops only when LLM grossly over-produces (≥ 7)
 * Priority-sort still protects required-emit DAREs when drop kicks in.
 *
 * History: was 4 (mirror of prompt) until 2026-05-16. Raised to 6 after
 * the `fluchtweg_lueftungsschacht` regression — see commit c6a536d3 +
 * adventure-build-minigame-cap.live.test.ts for the rationale.
 */
const MINIGAME_CAP_HARD_MAX = 6;

/**
 * Hard upper bound on dice DAREs per adventure (the "dramatic moment").
 * Plan requires at most ONE; we drop overflow.
 */
const DICE_CAP_HARD_MAX = 1;

/**
 * Walk Interactable.dare + playerSelf.dares; enforce dice + mini-game caps.
 *
 * **Drop strategy (2026-05-16 update):** DAREs whose `onSuccess/onPartial/onFail`
 * branches emit a `knowledgeGained` or `npcStatusChange` event referenced by
 * a beat-completion trigger are PRIORITISED — they survive the cap. Surplus
 * DAREs are dropped from the tail of the priority-sorted list.
 *
 * Without this priority, a blind drop-by-encounter-order could remove the
 * only emitter of a required fact and make the Beat-completion impossible —
 * the validator then surfaces `trigger-unreachable` and the pipeline retries
 * (the LLM re-rolls but the prompt-compliance failure repeats). Real-world
 * regression: 2026-05-16 pipeline bec138a9-… where `ix_tresor_wand` was the
 * 5th minigame-DARE and emitted `fluchtweg_lueftungsschacht` — dropped, beat
 * unsolvable.
 */
function enforceMiniGameCaps(
  skeleton: AdventureSkeleton,
  fixes: PostProcessorFix[],
): AdventureSkeleton {
  const required = collectRequiredEmits(skeleton.beats);

  type DareRef = {
    entityKind: 'interactable' | 'playerSelf';
    entityId: string;
    /** Encounter order — locations first (location-order then ix-order), then playerSelf. */
    originalIdx: number;
    /** True if the dare emits a beat-required fact/status. Protected from drop. */
    isPriority: boolean;
  };

  const minigameRefs: DareRef[] = [];
  const diceRefs: DareRef[] = [];

  let idx = 0;
  for (const loc of skeleton.locations) {
    for (const ix of loc.interactables) {
      if (!ix.dare) continue;
      const ref: DareRef = {
        entityKind: 'interactable',
        entityId: ix.id,
        originalIdx: idx++,
        isPriority: dareHasRequiredEmit(ix.dare, required),
      };
      if (ix.dare.kind === 'dice') diceRefs.push(ref);
      else minigameRefs.push(ref);
    }
  }
  for (const d of skeleton.playerSelf.dares ?? []) {
    const ref: DareRef = {
      entityKind: 'playerSelf',
      entityId: d.id,
      originalIdx: idx++,
      isPriority: dareHasRequiredEmit(d, required),
    };
    if (d.kind === 'dice') diceRefs.push(ref);
    else minigameRefs.push(ref);
  }

  // Priority sort: required-emit dares first, then encounter order. Stable.
  const sortByPriority = (a: DareRef, b: DareRef): number => {
    if (a.isPriority !== b.isPriority) return a.isPriority ? -1 : 1;
    return a.originalIdx - b.originalIdx;
  };
  const sortedMg = [...minigameRefs].sort(sortByPriority);
  const sortedDice = [...diceRefs].sort(sortByPriority);

  const toDrop = new Set<string>();
  const dropKey = (r: DareRef): string => `${r.entityKind}:${r.entityId}`;

  for (const r of sortedMg.slice(MINIGAME_CAP_HARD_MAX)) {
    toDrop.add(dropKey(r));
    fixes.push({
      kind: 'minigame-dare-cap-exceeded',
      entityKind: r.entityKind,
      entityId: r.entityId,
      cap: MINIGAME_CAP_HARD_MAX,
      action: 'dropped',
    });
  }
  for (const r of sortedDice.slice(DICE_CAP_HARD_MAX)) {
    toDrop.add(dropKey(r));
    fixes.push({
      kind: 'dice-dare-cap-exceeded',
      entityKind: r.entityKind,
      entityId: r.entityId,
      action: 'dropped',
    });
  }

  if (toDrop.size === 0) return skeleton;

  let touched = false;
  const newLocations = skeleton.locations.map((loc) => {
    let locTouched = false;
    const newInteractables = loc.interactables.map((ix) => {
      if (!ix.dare) return ix;
      if (!toDrop.has(`interactable:${ix.id}`)) return ix;
      locTouched = true;
      const { dare: _drop, ...rest } = ix;
      void _drop;
      return rest as Interactable;
    });
    if (!locTouched) return loc;
    touched = true;
    return { ...loc, interactables: newInteractables };
  });

  let psTouched = false;
  let newPlayerSelf = skeleton.playerSelf;
  if (newPlayerSelf.dares) {
    const filteredDares = newPlayerSelf.dares.filter(
      (d) => !toDrop.has(`playerSelf:${d.id}`),
    );
    if (filteredDares.length !== newPlayerSelf.dares.length) {
      psTouched = true;
      newPlayerSelf = { ...newPlayerSelf, dares: filteredDares };
    }
  }

  if (!touched && !psTouched) return skeleton;
  return {
    ...skeleton,
    locations: touched ? newLocations : skeleton.locations,
    playerSelf: newPlayerSelf,
  };
}

// ----------------------------------------------------------------------------
// Helpers for priority-aware mini-game cap enforcement
// ----------------------------------------------------------------------------

export interface RequiredEmits {
  factIds: Set<string>;
  /** Composite key: `${npcId}:${status}` */
  statusTransitions: Set<string>;
}

/** Collect every factId + npc-status-pair referenced by any beat-completion trigger.
 * Exported for use in regression tests that need to verify priority-sort
 * preserves required-emit DAREs through the cap drop. */
export function collectRequiredEmits(
  beats: AdventureSkeleton['beats'],
): RequiredEmits {
  const factIds = new Set<string>();
  const statusTransitions = new Set<string>();
  const walk = (trigger: unknown): void => {
    if (!trigger || typeof trigger !== 'object') return;
    const t = trigger as { kind?: string; [k: string]: unknown };
    switch (t.kind) {
      case 'has-knowledge':
        for (const id of (t.factIds as string[] | undefined) ?? []) factIds.add(id);
        return;
      case 'npc-status':
        if (typeof t.npcId === 'string' && typeof t.status === 'string') {
          statusTransitions.add(`${t.npcId}:${t.status}`);
        }
        return;
      case 'all-of':
      case 'any-of':
        (t.triggers as unknown[] | undefined)?.forEach(walk);
        return;
    }
  };
  for (const beat of beats) {
    walk((beat as { completion?: unknown }).completion);
  }
  return { factIds, statusTransitions };
}

/** True if any onSuccess/onPartial/onFail branch emits a required fact or npc-status.
 * Exported for tests — see collectRequiredEmits. */
export function dareHasRequiredEmit(
  dare: unknown,
  required: RequiredEmits,
): boolean {
  if (!dare || typeof dare !== 'object') return false;
  const d = dare as {
    onSuccess?: { events?: unknown[] };
    onPartial?: { events?: unknown[] };
    onFail?: { events?: unknown[] };
  };
  const branches = [d.onSuccess, d.onPartial, d.onFail];
  for (const branch of branches) {
    for (const event of branch?.events ?? []) {
      const e = event as { type?: string; factId?: string; npcId?: string; status?: string };
      if (e.type === 'knowledgeGained' && e.factId && required.factIds.has(e.factId)) {
        return true;
      }
      if (
        e.type === 'npcStatusChange'
        && e.npcId
        && e.status
        && required.statusTransitions.has(`${e.npcId}:${e.status}`)
      ) {
        return true;
      }
    }
  }
  return false;
}

// ============================================================================
// 9b. Class-C content domain validation
// ============================================================================

/**
 * Validate the Class-C content inside MiniGameConfig for each mini-game
 * DARE in the skeleton. Failed validations cause the `dare` field to be
 * dropped (kills only the broken mini-game, leaves the hotspot intact).
 *
 * Validations:
 *   - deduction.correctFactId must be findable as a fact id somewhere in
 *     the skeleton (either gainable via an interactable outcome or in
 *     playerSelf paths). We accept any known id — runtime resolveFactText
 *     in AdventureGameShell will turn it into a real LocaleString.
 *   - voodoo-recipe.correctItemIds must each be present in skeleton.items.
 *   - insult-duel.exchanges.length must match difficulty (easy=3 / med=5 /
 *     hard=7). When the count is in range but off the exact target, we
 *     trim to the closest valid length (3/5/7) and log a fix.
 */
function validateMiniGameClassCContent(
  skeleton: AdventureSkeleton,
  fixes: PostProcessorFix[],
): AdventureSkeleton {
  // Collect known fact ids — same logic used by the orphan-fact pass.
  const knownFactIds = collectAllKnownFactIds(skeleton);
  const knownItemIds = new Set(skeleton.items.map((i) => i.id));

  const requiredExchanges = (diff: 'easy' | 'medium' | 'hard'): number =>
    diff === 'easy' ? 3 : diff === 'medium' ? 5 : 7;

  function validateAndMaybeFix(
    minigame: MiniGameConfig,
    entityKind: 'interactable' | 'playerSelf',
    entityId: string,
  ): { keep: boolean; replacement?: MiniGameConfig } {
    if (minigame.kind === 'deduction') {
      if (!knownFactIds.has(minigame.correctFactId)) {
        fixes.push({
          kind: 'minigame-class-c-invalid',
          entityKind,
          entityId,
          minigameKind: 'deduction',
          reason: `correctFactId "${minigame.correctFactId}" not in known facts`,
          action: 'minigame-dropped',
        });
        return { keep: false };
      }
    }
    if (minigame.kind === 'voodoo-recipe') {
      const missing = minigame.correctItemIds.filter((id) => !knownItemIds.has(id));
      if (missing.length > 0) {
        fixes.push({
          kind: 'minigame-class-c-invalid',
          entityKind,
          entityId,
          minigameKind: 'voodoo-recipe',
          reason: `correctItemIds missing from skeleton.items: ${missing.join(', ')}`,
          action: 'minigame-dropped',
        });
        return { keep: false };
      }
    }
    if (minigame.kind === 'insult-duel') {
      const want = requiredExchanges(minigame.difficulty);
      const have = minigame.exchanges.length;
      if (have < 3) {
        fixes.push({
          kind: 'minigame-class-c-invalid',
          entityKind,
          entityId,
          minigameKind: 'insult-duel',
          reason: `exchanges.length=${have} below schema minimum 3`,
          action: 'minigame-dropped',
        });
        return { keep: false };
      }
      if (have !== want) {
        // Trim down to target if too long, leave alone if shorter than target
        // (but ≥3 — schema floor). Engine tolerates any 3-7 range.
        if (have > want) {
          fixes.push({
            kind: 'minigame-insult-duel-trimmed',
            entityKind,
            entityId,
            from: have,
            to: want,
          });
          return {
            keep: true,
            replacement: { ...minigame, exchanges: minigame.exchanges.slice(0, want) },
          };
        }
        // have < want but >= 3 — leave as-is; LLM under-delivered but
        // playable. Log a soft warning at orchestrator level via the
        // existing fixes channel (insult-duel-trimmed used here with
        // from < to to signal under-delivery).
        fixes.push({
          kind: 'minigame-insult-duel-trimmed',
          entityKind,
          entityId,
          from: have,
          to: have, // unchanged
        });
      }
    }
    if (minigame.kind === 'spell-duel') {
      const want = requiredExchanges(minigame.difficulty);
      const have = minigame.exchanges.length;
      if (have < 3) {
        fixes.push({
          kind: 'minigame-class-c-invalid',
          entityKind,
          entityId,
          minigameKind: 'spell-duel',
          reason: `exchanges.length=${have} below schema minimum 3`,
          action: 'minigame-dropped',
        });
        return { keep: false };
      }
      if (have > want) {
        fixes.push({
          kind: 'minigame-spell-duel-trimmed',
          entityKind,
          entityId,
          from: have,
          to: want,
        });
        return {
          keep: true,
          replacement: { ...minigame, exchanges: minigame.exchanges.slice(0, want) },
        };
      }
    }
    if (minigame.kind === 'swipe-judgement') {
      const want = minigame.difficulty === 'easy' ? 6 : minigame.difficulty === 'medium' ? 8 : 10;
      const have = minigame.statements.length;
      if (have < 6) {
        fixes.push({
          kind: 'minigame-class-c-invalid',
          entityKind,
          entityId,
          minigameKind: 'swipe-judgement',
          reason: `statements.length=${have} below schema minimum 6`,
          action: 'minigame-dropped',
        });
        return { keep: false };
      }
      if (have > want) {
        fixes.push({
          kind: 'minigame-class-c-trimmed',
          entityKind,
          entityId,
          minigameKind: 'swipe-judgement',
          field: 'statements',
          from: have,
          to: want,
        });
        return {
          keep: true,
          replacement: { ...minigame, statements: minigame.statements.slice(0, want) },
        };
      }
    }
    if (minigame.kind === 'sequence-puzzle') {
      const want = minigame.difficulty === 'easy' ? 4 : minigame.difficulty === 'medium' ? 5 : 6;
      const have = minigame.steps.length;
      if (have < 4) {
        fixes.push({
          kind: 'minigame-class-c-invalid',
          entityKind,
          entityId,
          minigameKind: 'sequence-puzzle',
          reason: `steps.length=${have} below schema minimum 4`,
          action: 'minigame-dropped',
        });
        return { keep: false };
      }
      if (have > want) {
        fixes.push({
          kind: 'minigame-class-c-trimmed',
          entityKind,
          entityId,
          minigameKind: 'sequence-puzzle',
          field: 'steps',
          from: have,
          to: want,
        });
        return {
          keep: true,
          replacement: { ...minigame, steps: minigame.steps.slice(0, want) },
        };
      }
    }
    if (minigame.kind === 'liar-detector') {
      // Exactly one liar required
      const liarCount = minigame.npcs.filter((n) => n.isLiar).length;
      if (liarCount !== 1) {
        fixes.push({
          kind: 'minigame-class-c-invalid',
          entityKind,
          entityId,
          minigameKind: 'liar-detector',
          reason: `npcs has ${liarCount} liars, must have exactly 1`,
          action: 'minigame-dropped',
        });
        return { keep: false };
      }
    }
    if (minigame.kind === 'reigns-decision') {
      const want = minigame.difficulty === 'easy' ? 3 : minigame.difficulty === 'medium' ? 4 : 5;
      const have = minigame.decisions.length;
      if (have < 3) {
        fixes.push({
          kind: 'minigame-class-c-invalid',
          entityKind,
          entityId,
          minigameKind: 'reigns-decision',
          reason: `decisions.length=${have} below schema minimum 3`,
          action: 'minigame-dropped',
        });
        return { keep: false };
      }
      if (have > want) {
        fixes.push({
          kind: 'minigame-class-c-trimmed',
          entityKind,
          entityId,
          minigameKind: 'reigns-decision',
          field: 'decisions',
          from: have,
          to: want,
        });
        return {
          keep: true,
          replacement: { ...minigame, decisions: minigame.decisions.slice(0, want) },
        };
      }
    }
    if (minigame.kind === 'stress-meter') {
      const want = minigame.difficulty === 'easy' ? 2 : minigame.difficulty === 'medium' ? 3 : 4;
      const haveLies = minigame.liarIndices.length;
      const sentenceCount = minigame.sentences.length;
      // Sanity: all liarIndices must be inside sentences array
      const validIndices = minigame.liarIndices.filter((i) => i >= 0 && i < sentenceCount);
      if (validIndices.length !== haveLies) {
        fixes.push({
          kind: 'minigame-class-c-invalid',
          entityKind,
          entityId,
          minigameKind: 'stress-meter',
          reason: `liarIndices contained ${haveLies - validIndices.length} out-of-range indices`,
          action: 'minigame-dropped',
        });
        return { keep: false };
      }
      if (haveLies < 2) {
        fixes.push({
          kind: 'minigame-class-c-invalid',
          entityKind,
          entityId,
          minigameKind: 'stress-meter',
          reason: `liarIndices.length=${haveLies} below schema minimum 2`,
          action: 'minigame-dropped',
        });
        return { keep: false };
      }
      if (haveLies > want) {
        fixes.push({
          kind: 'minigame-class-c-trimmed',
          entityKind,
          entityId,
          minigameKind: 'stress-meter',
          field: 'liarIndices',
          from: haveLies,
          to: want,
        });
        return {
          keep: true,
          replacement: { ...minigame, liarIndices: minigame.liarIndices.slice(0, want) },
        };
      }
    }
    if (minigame.kind === 'contradiction-spotter') {
      // contradictingFactId + every distractorFactId must be a known fact
      const unknown: string[] = [];
      if (!knownFactIds.has(minigame.contradictingFactId)) {
        unknown.push(minigame.contradictingFactId);
      }
      for (const id of minigame.distractorFactIds) {
        if (!knownFactIds.has(id)) unknown.push(id);
      }
      if (unknown.length > 0) {
        fixes.push({
          kind: 'minigame-class-c-invalid',
          entityKind,
          entityId,
          minigameKind: 'contradiction-spotter',
          reason: `factIds missing from skeleton: ${unknown.join(', ')}`,
          action: 'minigame-dropped',
        });
        return { keep: false };
      }
    }
    if (minigame.kind === 'code-wheel') {
      // Each ring's correctIndex must be within its symbols array
      for (let r = 0; r < minigame.rings.length; r++) {
        const ring = minigame.rings[r]!;
        if (ring.correctIndex < 0 || ring.correctIndex >= ring.symbols.length) {
          fixes.push({
            kind: 'minigame-class-c-invalid',
            entityKind,
            entityId,
            minigameKind: 'code-wheel',
            reason: `ring[${r}].correctIndex=${ring.correctIndex} out of symbols range (0..${ring.symbols.length - 1})`,
            action: 'minigame-dropped',
          });
          return { keep: false };
        }
      }
    }
    if (minigame.kind === 'mind-meld') {
      if (minigame.correctIndex < 0 || minigame.correctIndex > 3) {
        fixes.push({
          kind: 'minigame-class-c-invalid',
          entityKind,
          entityId,
          minigameKind: 'mind-meld',
          reason: `correctIndex=${minigame.correctIndex} not in 0..3`,
          action: 'minigame-dropped',
        });
        return { keep: false };
      }
    }
    return { keep: true };
  }

  let touched = false;
  const newLocations = skeleton.locations.map((loc) => {
    let locTouched = false;
    const newInteractables = loc.interactables.map((ix) => {
      if (!ix.dare || ix.dare.kind !== 'minigame') return ix;
      const { keep, replacement } = validateAndMaybeFix(ix.dare.minigame, 'interactable', ix.id);
      if (!keep) {
        locTouched = true;
        const { dare: _drop, ...rest } = ix;
        void _drop;
        return rest as Interactable;
      }
      if (replacement && replacement !== ix.dare.minigame) {
        locTouched = true;
        return { ...ix, dare: { ...ix.dare, minigame: replacement } };
      }
      return ix;
    });
    if (!locTouched) return loc;
    touched = true;
    return { ...loc, interactables: newInteractables };
  });

  // playerSelf.dares — same content validation.
  let psTouched = false;
  let newPlayerSelf = skeleton.playerSelf;
  if (newPlayerSelf.dares) {
    const updatedDares = newPlayerSelf.dares
      .map((d) => {
        if (d.kind !== 'minigame') return d;
        const { keep, replacement } = validateAndMaybeFix(d.minigame, 'playerSelf', d.id);
        if (!keep) return null;
        if (replacement && replacement !== d.minigame) {
          psTouched = true;
          return { ...d, minigame: replacement };
        }
        return d;
      })
      .filter((d) => d !== null);
    if (updatedDares.length !== newPlayerSelf.dares.length) psTouched = true;
    if (psTouched) {
      newPlayerSelf = { ...newPlayerSelf, dares: updatedDares as typeof newPlayerSelf.dares };
    }
  }

  if (!touched && !psTouched) return skeleton;
  return {
    ...skeleton,
    locations: touched ? newLocations : skeleton.locations,
    playerSelf: newPlayerSelf,
  };
}

/**
 * Walk the skeleton and collect every fact id that's either declared
 * (manifest or knowledgeGained event in some outcome) or referenced as
 * a completion-trigger.
 */
function collectAllKnownFactIds(skeleton: AdventureSkeleton): Set<string> {
  const ids = new Set<string>();
  // Triggers
  function walk(t: BeatCompletionTrigger): void {
    if (t.kind === 'has-knowledge') t.factIds.forEach((f) => ids.add(f));
    if (t.kind === 'all-of' || t.kind === 'any-of') t.triggers.forEach(walk);
  }
  skeleton.beats.forEach((b) => walk(b.completion));
  // knowledgeGained events in outcomes
  function walkOutcome(out: ActionOutcome | undefined): void {
    if (!out) return;
    (out.events as Array<{ type?: string; factId?: string }>).forEach((e) => {
      if (e && e.type === 'knowledgeGained' && typeof e.factId === 'string') ids.add(e.factId);
    });
  }
  for (const loc of skeleton.locations) {
    for (const ix of loc.interactables) {
      if (ix.useCombinations) Object.values(ix.useCombinations).forEach(walkOutcome);
      if (ix.dare) {
        walkOutcome(ix.dare.onSuccess);
        walkOutcome(ix.dare.onPartial);
        walkOutcome(ix.dare.onFail);
      }
    }
  }
  const ps = skeleton.playerSelf;
  if (ps.useCombinations) Object.values(ps.useCombinations).forEach(walkOutcome);
  if (ps.dares) {
    for (const d of ps.dares) {
      walkOutcome(d.onSuccess);
      walkOutcome(d.onPartial);
      walkOutcome(d.onFail);
    }
  }
  if (ps.talkSeeds) {
    for (const seed of ps.talkSeeds) {
      if (seed.revealsKnowledge) ids.add(seed.revealsKnowledge.id);
    }
  }
  return ids;
}
