/**
 * Build Adventure Dares — BUILD pass 3b₂
 *
 * 2026-05-17 split: extracted DARE generation from the build-interactables
 * monolith. Pass A (build-interactables) now emits hotspots WITHOUT a `dare`
 * field; this pass picks 3-4 dramaturgically important chain/easter-egg
 * hotspots and designs a DARE for each.
 *
 * Rationale: the legacy single-pass build-interactables had ~30% schema-fail
 * rate, almost all of it concentrated in the DARE-subschema (recoveryOnFail
 * array-vs-object drift, sequence-puzzle.prompt missing, Class-C content
 * LocaleString-vs-String drift). The DARE area is structurally heterogeneous
 * (12 Class-C minigame kinds, each with its own content schema) — separating
 * it into a smaller, focused pass reduces schema-drift surface area and
 * isolates retry cost (~5-10s for the DARE pass alone vs. a full 25-35-hotspot
 * re-roll). The persisted AdventureSkeleton form is unchanged: the orchestrator
 * merges these DARE definitions back onto interactables by interactableId
 * before validation, so turnEngine + DB queries see the same inline shape.
 */
import {
  EntityCreatorBaseUseCase,
  BaseEntityCreatorRequest,
  type Locale,
} from '../base/entity-creator-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import type { UseCase } from '@/shared/config/usecase.config';
import {
  buildDaresOutputSchema,
  type BuildDaresOutput,
  type BuildBeatsOutput,
  type BuildWorldOutput,
  type BuildItemsOutput,
  type BuildInteractablesOutput,
} from '@/lib/api/schemas/adventure.schemas';
import type {
  AdventureHook,
  AdventureEligibleAgeGroup,
} from '@/shared/types/adventure.types';
import type { BuildTargets } from '@/lib/services/adventure/sizing';
import {
  getMiniGamesInteractableGuidanceDe,
  miniGameCapForSize,
  buildClassCExamplesDe,
} from '@/lib/ai/prompts/de/adventure/minigames-guidance';
import {
  getMiniGamesInteractableGuidanceEn,
  buildClassCExamplesEn,
} from '@/lib/ai/prompts/en/adventure/minigames-guidance';
import { getAvailablePoolForAdventure } from '@/lib/services/adventure/minigames/poolForAdventure';
import { collectNpcStatusRefs } from '@/lib/services/adventure/buildActionsHelpers';
import {
  resolveDifficulty,
  formatMiniGameCountHints,
} from '@/lib/services/adventure/difficultyResolver';
import { BookType, isValidBookType } from '@/shared/config/book-types.config';

export interface BuildDaresRequest extends BaseEntityCreatorRequest {
  prompt: {
    hook: AdventureHook;
    beatsResult: BuildBeatsOutput;
    worldResult: BuildWorldOutput;
    /** Items produced by build-items pass — DARE event-emits reference these by ID. */
    items: BuildItemsOutput['items'];
    /** Pass-A hotspots — DAREs target a subset of these (chain or easter-egg tier only). */
    interactablesResult: BuildInteractablesOutput;
    targetAgeGroup: AdventureEligibleAgeGroup;
    /**
     * Canonical BookType — drives the code-side difficulty curve per slot.
     * Optional for test-fixture ergonomics; the prompt builder falls back to
     * ChildrensBook when missing/invalid (safest curve default).
     */
    bookType?: BookType;
    /** Quantitative build targets — drives the DARE-count range via miniGameCapForSize. */
    targets: BuildTargets;
    /** Pre-formatted book-lore context. */
    bookLoreText?: string;
  };
  bookLanguage?: Locale;
}

export interface BuildDaresResult extends BaseAIResult {
  parsed: BuildDaresOutput;
  generatedContent: string;
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

export class BuildDaresUseCase extends EntityCreatorBaseUseCase<
  BuildDaresRequest,
  BuildDaresResult
> {
  readonly useCase: UseCase = 'adventure-build-dares';

  protected getEntityName(): string {
    return 'adventure-build-dares';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du gestaltest die dramaturgisch wichtigen DAREs für ein Adventure. Aus der Liste der chain/easter-egg Hotspots wählst du 3-4 Stellen aus und designst pro Slot eine DARE (Mini-Game ODER der eine dramatische Würfel-Moment). Class-C-Inhalte (deduction/insult-duel/sequence-puzzle/voodoo-recipe/etc.) gehören hier rein, nicht in andere Passes. WICHTIG: die DARE-Anzahl ist GENAU 3-4 — der Pipeline-Code droppt Surplus. Bei Konflikten zwischen Age- und Genre-Guidance hat Age Priorität. Gib JSON gemäß Schema zurück.'
      : 'You design the dramaturgically important DAREs for an adventure. From the list of chain/easter-egg hotspots you pick 3-4 slots and design a DARE for each (mini-game OR the single dramatic dice moment). Class-C content (deduction/insult-duel/sequence-puzzle/voodoo-recipe/etc.) belongs here, not in other passes. IMPORTANT: the DARE count is EXACTLY 3-4 — the pipeline code drops surplus. When Age- and Genre-Guidance conflict, Age takes priority. Return JSON per schema.';
  }

  protected formatUserMessage(input: BuildDaresRequest['prompt']): string {
    return buildDaresPrompt(input, this._currentLocale);
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string,
  ): BuildDaresResult {
    let raw: unknown;
    try {
      raw = JSON.parse(content);
    } catch (err) {
      this._lastParseError = `JSON parse failed: ${(err as Error).message}`;
      logger.error('[BuildDares] JSON parse failed', {
        context: this.constructor.name,
        metadata: { err: (err as Error).message, content: content.slice(0, 500) },
      });
      throw new Error(this._lastParseError);
    }
    const result = buildDaresOutputSchema.safeParse(raw);
    if (!result.success) {
      this._lastParseError = `Schema validation failed: ${result.error.message}`;
      logger.error('[BuildDares] Schema validation failed', {
        context: this.constructor.name,
        metadata: { errors: result.error.issues.slice(0, 5), content: content.slice(0, 500) },
      });
      throw new Error(this._lastParseError);
    }
    return {
      parsed: result.data,
      generatedContent: content,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };
  }
}

export const buildDaresUseCase = new BuildDaresUseCase();

// =============================================================================
// Prompt
// =============================================================================

export function buildDaresPrompt(
  input: BuildDaresRequest['prompt'],
  locale: Locale,
): string {
  // Mini-Games pool — pre-filtered by adventure-genre + age-group. The LLM
  // only sees this subset; it never picks games outside the pool. The
  // guidance includes the DARE-Sparsamkeit preamble, cap wording, Class-C
  // content rules — all moved here from build-interactables in the split.
  const miniGamePool = getAvailablePoolForAdventure(
    input.hook.adventureGenre,
    input.targetAgeGroup,
  );
  const miniGamesGuidance =
    locale === 'de'
      ? getMiniGamesInteractableGuidanceDe(miniGamePool, input.hook.naturalSize)
      : getMiniGamesInteractableGuidanceEn(miniGamePool, input.hook.naturalSize);

  const cap = miniGameCapForSize(input.hook.naturalSize);

  // Defensive: `bookType` is required on `BuildDaresRequest.prompt` post-2026-05-17
  // but historical call-sites (legacy tests, mocks) may omit it. Fall back to
  // ChildrensBook so the slot-plan still resolves to a defined tier.
  const slotBookType: BookType =
    input.bookType && isValidBookType(input.bookType)
      ? input.bookType
      : BookType.ChildrensBook;

  // Build the per-slot DARE-plan. Position in the slot-plan = order in which
  // the LLM emits DAREs. The pipeline asserts cap.min ≤ N ≤ cap.max emitted
  // DAREs; `applyDaresDifficulty` later overrides `difficulty` with the same
  // curve using actual dares.length as total.
  const slotPlanLines: string[] = [];
  for (let i = 0; i < cap.max; i++) {
    const tier = resolveDifficulty({
      ageGroup: input.targetAgeGroup,
      bookType: slotBookType,
      position: i,
      total: cap.max,
    });
    const countHints = formatMiniGameCountHints(miniGamePool.map((g) => g.kind), tier);
    const countSuffix = countHints ? ` · Content-Größen: ${countHints}` : '';
    slotPlanLines.push(`  Slot ${i + 1} (${i < cap.min ? 'Pflicht' : 'Optional'}): tier=${tier}${countSuffix}`);
  }
  const slotPlanDe =
    `DARE-SLOT-PLAN (BINDEND — pro DARE in der Reihenfolge deiner Emission):\n` +
    slotPlanLines.join('\n') +
    `\nEmittiere KEIN \`difficulty\`-Feld in deinen DAREs — der Pipeline-Code setzt es deterministisch nach diesem Pass. Halte dich an die Content-Größen oben für deinen Slot.`;
  const slotPlanEn =
    `DARE SLOT PLAN (BINDING — per DARE in the order you emit them):\n` +
    slotPlanLines.map((l, i) => {
      const tier = resolveDifficulty({
        ageGroup: input.targetAgeGroup,
        bookType: slotBookType,
        position: i,
        total: cap.max,
      });
      const countHints = formatMiniGameCountHints(miniGamePool.map((g) => g.kind), tier);
      const countSuffix = countHints ? ` · Content sizes: ${countHints}` : '';
      return `  Slot ${i + 1} (${i < cap.min ? 'required' : 'optional'}): tier=${tier}${countSuffix}`;
    }).join('\n') +
    `\nDO NOT emit a \`difficulty\` field on your DAREs — the pipeline code sets it deterministically after this pass. Match the content sizes above for your slot.`;

  // Beats summary — surfaces beat-type + completion criteria + structured
  // trigger so the LLM knows which transitions a DARE outcome can satisfy.
  const beatsSummary = input.beatsResult.beats
    .map((b) => {
      const required = (b.requiredItems ?? []).join(', ');
      const completion = (b as { completion?: unknown }).completion
        ? ` [completion: ${JSON.stringify((b as { completion: unknown }).completion)}]`
        : '';
      return `${b.id}. ${b.type} — ${b.completionCriteria}${
        required ? ` [requires: ${required}]` : ''
      }${completion}`;
    })
    .join('\n');

  // Required facts + NPC-status transitions — DARE outcomes can emit these
  // events to satisfy beat-completion. The LLM is told which emits are
  // beat-relevant so it preferentially wires them into DARE.onSuccess.
  const requiredFacts = input.beatsResult.manifest.facts.map((f) => f.id);
  const statusPairs = new Set<string>();
  const requiredStatuses: Array<{ npcId: string; status: string }> = [];
  for (const b of input.beatsResult.beats) {
    for (const s of collectNpcStatusRefs((b as { completion?: unknown }).completion)) {
      const key = `${s.npcId}:${s.status}`;
      if (statusPairs.has(key)) continue;
      statusPairs.add(key);
      requiredStatuses.push(s);
    }
  }

  // Locations — context for spatial coherence (a DARE narration shouldn't
  // describe an action happening at a location other than its host hotspot's).
  const gateLabel = locale === 'de' ? 'öffnet ab Beat' : 'opens at beat';
  const locationsSummary = input.worldResult.locations
    .map((l) => {
      const gate = l.requiredBeatId ? ` (${gateLabel} ${l.requiredBeatId})` : '';
      return `- ${l.id}: "${l.name[locale] ?? l.name.de}"${gate}`;
    })
    .join('\n');

  // Build npc → location map so the LLM knows where each NPC is — critical
  // for the SPATIAL-SCOPE constraint (no NPC marker for an NPC at a different
  // location than the DARE's host interactable).
  const npcLocationMap = new Map<string, string>();
  for (const loc of input.worldResult.locations) {
    for (const npcId of loc.npcIds) npcLocationMap.set(npcId, loc.id);
  }
  const npcsSummary = input.worldResult.npcs
    .map((n) => {
      const name = n.name[locale] ?? n.name.de;
      const loc = npcLocationMap.get(n.id);
      const at = loc ? ` (at ${loc})` : ' (unplaced)';
      const hint = n.dialogueHints?.[locale] ?? n.dialogueHints?.de;
      const voice = hint ? ` — voice: ${hint}` : '';
      return `- ${n.id}: "${name}" (${n.initialStatus})${at}${voice}`;
    })
    .join('\n');

  // Items — DARE outcome events can inventoryAdd / inventoryRemove these;
  // useCombination-keys in dare-related narration also reference them.
  const itemsSummary = input.items
    .map((it) => {
      const beatTag = it.requiredForBeat ? `, beat=${it.requiredForBeat}` : '';
      const locTag =
        it.initialLocation.startsWith('npc:')
          ? ` (held by ${it.initialLocation})`
          : ` (at ${it.initialLocation})`;
      const name = it.name?.[locale] ?? it.name?.de ?? '';
      const nameTag = name ? ` "${name}"` : '';
      return `- ${it.id}${nameTag} (purpose=${it.purpose}${beatTag}${locTag})`;
    })
    .join('\n');

  // DARE-Slot candidates: chain + easter-egg hotspots from Pass A. FLAVOR
  // tier is excluded — placing a DARE on a flavor hotspot is a hard validator
  // violation (`flavor-interactable-has-actions`).
  const dareSlotCandidates = input.interactablesResult.interactables
    .filter((ix) => ix.tier === 'chain' || ix.tier === 'easter-egg')
    .map((ix) => {
      const name = ix.name[locale] ?? ix.name.de ?? '';
      const hasCombos =
        ix.useCombinations && Object.keys(ix.useCombinations).length > 0;
      const combosHint = hasCombos ? ' [has useCombinations already]' : '';
      return `- ${ix.id} (${ix.tier}, at ${ix.locationId}) — "${name}"${combosHint}`;
    })
    .join('\n');

  const loreBlock = input.bookLoreText ? `${input.bookLoreText}\n\n` : '';

  return locale === 'de'
    ? `${loreBlock}Entwirf die DAREs für dieses Adventure. EXAKT ${cap.min}-${cap.max} DAREs insgesamt — wähle die dramaturgisch wichtigsten Stellen aus der unten gelisteten HOTSPOT-KANDIDATEN-Liste und designe pro Slot eine DARE.

WICHTIG:
- Du wählst aus den HOTSPOT-KANDIDATEN — die haben tier="chain" oder "easter-egg". FLAVOR-Hotspots sind verboten (Pipeline-Reject via "flavor-interactable-has-actions").
- Pro DARE referenzierst du den Hotspot per \`interactableId\`.
- DU baust NICHT neue Hotspots — die existieren schon aus Pass A.
- DU baust auch KEINE neuen Items — du referenzierst Items aus der ITEMS-Liste in DARE-Events (inventoryAdd / inventoryRemove).

BEATS (für completion-Kontext — welche Facts + NPC-Status soll eine DARE liefern?)
${beatsSummary}

LOCATIONS (für räumlichen Kontext der DARE-Narrationen)
${locationsSummary}

NPCS (gültige Marker-IDs in DARE-Narrationen — beachte SPATIAL-SCOPE: nur NPCs aus der gleichen Location)
${npcsSummary}

ITEMS (gültige IDs für DARE-Outcome-Events: inventoryAdd / inventoryRemove / als knowledge-Voraussetzung)
${itemsSummary || '(keine Items)'}

HOTSPOT-KANDIDATEN (Pass-A interactables[] gefiltert auf chain/easter-egg — DAREs zielen NUR auf diese)
${dareSlotCandidates || '(KEINE Kandidaten — kein DARE-Pass möglich)'}

${miniGamesGuidance}

${slotPlanDe}

PFLICHT-FACTS (jeder factId MUSS spätestens in einer DARE.onSuccess.events oder useCombinations emittiert werden — useCombinations laufen schon in Pass A, aber DAREs sind die zweite Anker-Stelle):
${requiredFacts.length ? requiredFacts.map((f) => `- ${f}`).join('\n') : '(keine)'}

PFLICHT-NPC-STATUS-ÜBERGÄNGE (DARE.onSuccess.events kann \`npcStatusChange\` setzen — bevorzuge das wenn der Status-Übergang dramaturgisch passt):
${requiredStatuses.length ? requiredStatuses.map((s) => `- ${s.npcId} → ${s.status}`).join('\n') : '(keine)'}

OUTCOME-EVENT-VOKABULAR (kann in dare.onSuccess.events / onPartial.events / onFail.events stehen)
- { "type": "inventoryAdd", "itemId": "..." }     — itemId aus ITEMS oben
- { "type": "inventoryRemove", "itemId": "..." }
- { "type": "knowledgeGained", "factId": "...", "summary": { "de": "..." } }
- { "type": "npcStatusChange", "npcId": "...", "status": "..." }
- { "type": "locationChange", "locationId": "..." }
- { "type": "sfx", "key": "dice|success|failure|combat_hit|item_pickup|door_open|footsteps|magic" }
- { "type": "moodChange", "mood": "peaceful|tense|mysterious|dangerous" }

SUMMARY-FORMULIERUNG (HARD CONSTRAINT für jedes \`knowledgeGained.summary\`):
- IMMER in 2.-Person-Du ("du", "dir", "dein"). Der Summary wird dem Spieler im Hint-System angezeigt.
- Der Name des Protagonisten DARF NICHT vorkommen. Keine 3.-Person-Pronomen ("sie", "er") für den Spieler.
- Ein Satz, max ~15 Wörter. Konkrete Erkenntnis. Keine Hotspot-Marker im summary.
- ✓ RICHTIG: "Der alte Schlüssel passt in die verborgene Tür hinter dem Bücherregal."
- ✗ FALSCH: "Lars erkennt, dass der Schlüssel in die Tür passt." (3. Person + Name)

SPATIAL-SCOPE (HARD CONSTRAINT — gilt für ALLE narration-Felder dieser DAREs)
Eine DARE für \`interactableId: X\` liegt räumlich an der Location des Hotspots X. In den narration-Texten (dare.onSuccess/onPartial/onFail.narration + dare.minigame.narrativeHook) darfst du NIEMALS einen NPC inline markern, dessen Location ≠ der Hotspot-Location ist. Marker für NPCs aus anderen Locations werden vom Server-Sanitiser entstrippt (DisplayText bleibt, Klick fällt weg).

HOTSPOT-MARKER (PFLICHT in DARE-narrations)
Wenn du in einer narration einen NPC / ein Item / einen anderen Interactable namentlich erwähnst, markiere ihn INLINE mit \`[[<id>|<angezeigter Text>]]\`. Erlaubte Marker-IDs: Item-IDs / NPC-IDs / Interactable-IDs (auch aus HOTSPOT-KANDIDATEN) / \`__player_self__\`. VERBOTEN: Location-IDs als Marker. Ungültige IDs werden vom Server entstrippt.

════════════════════════════════════════════════════════════
ABSCHLUSS-CHECKLISTE (BEVOR du JSON schließt — sonst Pipeline-Reject):
════════════════════════════════════════════════════════════
☐ Anzahl \`dares[]\`: GENAU ${cap.min}-${cap.max} Einträge — niemals mehr als ${cap.max}.
☐ Jede \`interactableId\` referenziert einen Eintrag aus den HOTSPOT-KANDIDATEN oben.
☐ KEIN \`interactableId\` zeigt auf einen flavor-tier Hotspot (du siehst keine in der Liste, aber falls erfunden → Pipeline-Reject).
☐ Höchstens 1 dare mit \`kind="dice"\` im gesamten dares[]-Array.
☐ \`recoveryOnFail\` (bei dice-DARE): OBJEKT mit Feld \`activatesInteractableIds\` (Array mit 2-4 IDs aus HOTSPOT-KANDIDATEN). NIEMALS als Array direkt schreiben.
☐ Class-C Mini-Game-Felder vollständig (siehe minigames-guidance oben): \`prompt\`/\`exchanges\`/\`recipeDescription\` etc.
☐ Pflicht-Facts + Pflicht-NPC-Status-Übergänge — wenn DARE-Outcomes die natürlichste Anker-Stelle sind, emittiere sie.

GIB STRIKT FOLGENDES JSON ZURÜCK (kein Markdown). Die IDs unten sind PLATZHALTER — übernimm sie NIEMALS wörtlich, ersetze sie immer mit echten Werten aus den HOTSPOT-KANDIDATEN-, ITEMS-, NPCS-Listen:

{
  "dares": [
    {
      "interactableId": "<ix_id_aus_hotspot_kandidaten>",
      "dare": {
        "kind": "minigame",
        "minigame": { "kind": "simon-says", "narrativeHook": { "de": "..." } },
        "onSuccess": { "narration": { "de": "..." }, "events": [{"type":"inventoryAdd","itemId":"<item_id>"}] },
        "onPartial": { "narration": null, "events": [] },
        "onFail": { "narration": null, "events": [] }
      }
    }
  ]
}

ALTERNATIVE DARE-FORM (höchstens EINMAL pro Adventure — der "dramatische Würfel-Moment"):
{
  "interactableId": "<ix_id>",
  "dare": {
    "kind": "dice",
    "onSuccess": { "narration": { "de": "..." }, "events": [] },
    "onPartial": { "narration": null, "events": [] },
    "onFail": { "narration": null, "events": [] },
    "recoveryOnFail": { "activatesInteractableIds": ["<ix_id_im_selben_beat>", "<ix_id_im_selben_beat>"] }
  }
}

${buildClassCExamplesDe(miniGamePool)}`
    : `${loreBlock}Design the DAREs for this adventure. EXACTLY ${cap.min}-${cap.max} DAREs total — pick the most dramatically important slots from the HOTSPOT CANDIDATES list below and design a DARE for each.

IMPORTANT:
- Pick from HOTSPOT CANDIDATES — they have tier="chain" or "easter-egg". FLAVOR hotspots are forbidden (pipeline-reject via "flavor-interactable-has-actions").
- Each DARE references its host hotspot via \`interactableId\`.
- DO NOT invent new hotspots — they exist from Pass A.
- DO NOT invent new items — reference items from the ITEMS list in DARE events (inventoryAdd / inventoryRemove).

BEATS (completion context — which facts + NPC-status should a DARE deliver?)
${beatsSummary}

LOCATIONS (spatial context for DARE narrations)
${locationsSummary}

NPCS (valid marker IDs in DARE narrations — respect SPATIAL SCOPE: only NPCs from the host hotspot's location)
${npcsSummary}

ITEMS (valid IDs for DARE outcome events: inventoryAdd / inventoryRemove / knowledge prerequisite)
${itemsSummary || '(no items)'}

HOTSPOT CANDIDATES (Pass-A interactables filtered to chain/easter-egg — DAREs ONLY target these)
${dareSlotCandidates || '(NO candidates — DARE pass impossible)'}

${miniGamesGuidance}

${slotPlanEn}

REQUIRED FACTS (each factId MUST be emitted by either DARE.onSuccess.events OR useCombinations — useCombinations run in Pass A, but DAREs are the second anchor point):
${requiredFacts.length ? requiredFacts.map((f) => `- ${f}`).join('\n') : '(none)'}

REQUIRED NPC-STATUS TRANSITIONS (DARE.onSuccess.events can set \`npcStatusChange\` — prefer it when the status transition is dramatically fitting):
${requiredStatuses.length ? requiredStatuses.map((s) => `- ${s.npcId} → ${s.status}`).join('\n') : '(none)'}

OUTCOME EVENT VOCABULARY (allowed in dare.onSuccess/onPartial/onFail.events)
- { "type": "inventoryAdd", "itemId": "..." }     — itemId from ITEMS above
- { "type": "inventoryRemove", "itemId": "..." }
- { "type": "knowledgeGained", "factId": "...", "summary": { "en": "..." } }
- { "type": "npcStatusChange", "npcId": "...", "status": "..." }
- { "type": "locationChange", "locationId": "..." }
- { "type": "sfx", "key": "dice|success|failure|combat_hit|item_pickup|door_open|footsteps|magic" }
- { "type": "moodChange", "mood": "peaceful|tense|mysterious|dangerous" }

SUMMARY WORDING (HARD CONSTRAINT for every \`knowledgeGained.summary\`):
- ALWAYS 2nd-person ("you", "your"). The summary is shown to the player in the hint system.
- The protagonist's name MUST NOT appear. No 3rd-person pronouns ("she", "he") referring to the player.
- One sentence, max ~15 words. Concrete insight. No hotspot markers inside the summary.
- ✓ CORRECT: "The old key fits the hidden door behind the bookshelf."
- ✗ WRONG: "Lars realises the key fits the door." (3rd person + name)

SPATIAL SCOPE (HARD CONSTRAINT — applies to ALL narration fields in these DAREs)
A DARE for \`interactableId: X\` lives at the location of hotspot X. In narration texts (dare.onSuccess/onPartial/onFail.narration + dare.minigame.narrativeHook) you MUST NEVER inline-mark an NPC whose location ≠ the hotspot's location. Markers for NPCs in other locations are stripped by the server-sanitiser (display text remains, click drops).

HOTSPOT MARKERS (REQUIRED in DARE narrations)
When mentioning an NPC / item / another interactable by name in a narration, mark it inline with \`[[<id>|<displayed text>]]\`. Allowed marker IDs: item IDs / NPC IDs / interactable IDs (also from HOTSPOT CANDIDATES) / \`__player_self__\`. FORBIDDEN: location IDs as markers. Invalid IDs are auto-stripped server-side.

════════════════════════════════════════════════════════════
FINAL CHECKLIST (BEFORE closing the JSON — otherwise pipeline reject):
════════════════════════════════════════════════════════════
☐ Number of \`dares[]\`: EXACTLY ${cap.min}-${cap.max} entries — never more than ${cap.max}.
☐ Every \`interactableId\` references an entry from HOTSPOT CANDIDATES above.
☐ NO \`interactableId\` points at a flavor-tier hotspot (none appear in the list, but if invented → pipeline reject).
☐ At most 1 dare with \`kind="dice"\` in the entire dares[] array.
☐ \`recoveryOnFail\` (on dice DARE): OBJECT with field \`activatesInteractableIds\` (array of 2-4 IDs from HOTSPOT CANDIDATES). NEVER write it as a bare array.
☐ Class-C minigame fields complete (see minigames-guidance above): \`prompt\` / \`exchanges\` / \`recipeDescription\` / etc.
☐ Required facts + NPC-status transitions — when DARE outcomes are the most natural anchor point, emit them.

RETURN STRICTLY THIS JSON (no markdown). IDs below are PLACEHOLDERS — replace with real values from HOTSPOT CANDIDATES / ITEMS / NPCS lists:

{
  "dares": [
    {
      "interactableId": "<ix_id_from_hotspot_candidates>",
      "dare": {
        "kind": "minigame",
        "minigame": { "kind": "simon-says", "narrativeHook": { "en": "..." } },
        "onSuccess": { "narration": { "en": "..." }, "events": [{"type":"inventoryAdd","itemId":"<item_id>"}] },
        "onPartial": { "narration": null, "events": [] },
        "onFail": { "narration": null, "events": [] }
      }
    }
  ]
}

ALTERNATIVE DARE FORM (at most ONCE per adventure — the "dramatic dice moment"):
{
  "interactableId": "<ix_id>",
  "dare": {
    "kind": "dice",
    "onSuccess": { "narration": { "en": "..." }, "events": [] },
    "onPartial": { "narration": null, "events": [] },
    "onFail": { "narration": null, "events": [] },
    "recoveryOnFail": { "activatesInteractableIds": ["<ix_id_in_same_beat>", "<ix_id_in_same_beat>"] }
  }
}

${buildClassCExamplesEn(miniGamePool)}`;
}
