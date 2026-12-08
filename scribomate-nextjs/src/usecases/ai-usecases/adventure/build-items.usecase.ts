/**
 * Build Adventure Items — BUILD pass 3a
 *
 * First of three smaller passes that replace the legacy `build-actions`
 * monolith. Designs ONLY items[]:
 *   - canonical Pflicht-Items realised from the beats manifest (purpose='critical')
 *   - optional + reward items for exploration appeal
 *   - per-item initialLocation drawn from the deterministically pre-computed
 *     PRE-BEAT-ERREICHBARKEIT list (placement bugs become structurally
 *     impossible — the LLM only sees safe locations per beat)
 *
 * Outputs feed into build-interactables (useCombinations-keys must reference
 * real item IDs) and build-self (playerSelf.useCombinations also reference
 * real item IDs).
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
  buildItemsOutputSchema,
  type BuildItemsOutput,
  type BuildBeatsOutput,
  type BuildWorldOutput,
} from '@/lib/api/schemas/adventure.schemas';
import type {
  AdventureHook,
  AdventureEligibleAgeGroup,
} from '@/shared/types/adventure.types';
import { reachableLocations } from '@/lib/services/adventure/skeletonValidator';
import { collectHasItemRefs } from '@/lib/services/adventure/buildActionsHelpers';
import { getBuildItemsAgeGuidanceDe } from '@/lib/ai/prompts/de/adventure/age-guidance';
import { getBuildItemsAgeGuidanceEn } from '@/lib/ai/prompts/en/adventure/age-guidance';
import { getBuildItemsGenreGuidanceDe } from '@/lib/ai/prompts/de/adventure/genre-guidance';
import { getBuildItemsGenreGuidanceEn } from '@/lib/ai/prompts/en/adventure/genre-guidance';

export interface BuildItemsRequest extends BaseEntityCreatorRequest {
  prompt: {
    hook: AdventureHook;
    beatsResult: BuildBeatsOutput;
    worldResult: BuildWorldOutput;
    targetAgeGroup: AdventureEligibleAgeGroup;
    /** Pre-formatted book-lore context. Drives item theming. */
    bookLoreText?: string;
  };
  bookLanguage?: Locale;
}

export interface BuildItemsResult extends BaseAIResult {
  parsed: BuildItemsOutput;
  generatedContent: string;
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

export class BuildItemsUseCase extends EntityCreatorBaseUseCase<
  BuildItemsRequest,
  BuildItemsResult
> {
  readonly useCase: UseCase = 'adventure-build-items';

  protected getEntityName(): string {
    return 'adventure-build-items';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du gestaltest die Items eines Adventures: kanonische Pflicht-Items aus dem Beat-Manifest, plus optionale Belohnungen. Du orientierst dich an Age- und Genre-Guidance aus der Nutzer-Nachricht. WICHTIG: Bei Konflikten zwischen Age- und Genre-Guidance hat Age Priorität. Gib JSON gemäß Schema zurück.'
      : 'You design the items of an adventure: canonical required items from the beat manifest, plus optional rewards. Follow the Age- and Genre-Guidance in the user message. IMPORTANT: when Age- and Genre-Guidance conflict, Age takes priority. Return JSON per schema.';
  }

  protected formatUserMessage(input: BuildItemsRequest['prompt']): string {
    return buildItemsPrompt(input, this._currentLocale);
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string,
  ): BuildItemsResult {
    let raw: unknown;
    try {
      raw = JSON.parse(content);
    } catch (err) {
      this._lastParseError = `JSON parse failed: ${(err as Error).message}`;
      logger.error('[BuildItems] JSON parse failed', {
        context: this.constructor.name,
        metadata: { err: (err as Error).message, content: content.slice(0, 500) },
      });
      throw new Error(this._lastParseError);
    }
    const result = buildItemsOutputSchema.safeParse(raw);
    if (!result.success) {
      this._lastParseError = `Schema validation failed: ${result.error.message}`;
      logger.error('[BuildItems] Schema validation failed', {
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

export const buildItemsUseCase = new BuildItemsUseCase();

// =============================================================================
// Prompt
// =============================================================================

export function buildItemsPrompt(
  input: BuildItemsRequest['prompt'],
  locale: Locale,
): string {
  const ageGuidance =
    locale === 'de'
      ? getBuildItemsAgeGuidanceDe(input.targetAgeGroup)
      : getBuildItemsAgeGuidanceEn(input.targetAgeGroup);

  const genreGuidance =
    locale === 'de'
      ? getBuildItemsGenreGuidanceDe(input.hook.adventureGenre)
      : getBuildItemsGenreGuidanceEn(input.hook.adventureGenre);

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

  const gateLabel = locale === 'de' ? 'öffnet ab Beat' : 'opens at beat';
  const locationsSummary = input.worldResult.locations
    .map((l) => {
      const gate = l.requiredBeatId ? ` (${gateLabel} ${l.requiredBeatId})` : '';
      return `- ${l.id}: "${l.name[locale] ?? l.name.de}"${gate}`;
    })
    .join('\n');

  // Build npc → location map from worldResult.locations[].npcIds. Required for
  // NPC-carried items: the LLM needs to know where each NPC stands to validate
  // against the safeLocationsPerBeat list (otherwise: silent soft-lock when an
  // item is `npc:<npcId>` with the NPC stuck behind a beat-gate).
  const npcLocationMap = new Map<string, string>();
  for (const loc of input.worldResult.locations) {
    for (const npcId of loc.npcIds) npcLocationMap.set(npcId, loc.id);
  }
  const npcsSummary = input.worldResult.npcs
    .map((n) => {
      const name = n.name[locale] ?? n.name.de;
      const loc = npcLocationMap.get(n.id);
      const at = loc ? ` (at ${loc})` : ' (unplaced)';
      return `- ${n.id}: "${name}" (${n.initialStatus})${at}`;
    })
    .join('\n');

  const startBeatId = input.beatsResult.startBeatId;
  const startLocationId = input.worldResult.startLocationId;

  // Deterministic Pre-Beat-Reachability — used both for the safe-list display
  // block and for per-item targeted safe-location lookup. Mirrors validator BFS.
  const reachabilityGraph = {
    locations: input.worldResult.locations,
    startLocationId,
  };
  const beatIds = input.beatsResult.beats.map((b) => b.id);
  const minBeatId = beatIds.length > 0 ? Math.min(...beatIds) : 1;
  const maxBeatId = beatIds.length > 0 ? Math.max(...beatIds) : 1;
  const safeLocationsPerBeat = new Map<number, string[]>();
  for (let beatId = minBeatId; beatId <= maxBeatId; beatId++) {
    const reach = reachableLocations(reachabilityGraph, beatId - 1);
    safeLocationsPerBeat.set(beatId, [...reach].sort());
  }
  const safeLocationsBlock = [...safeLocationsPerBeat.entries()]
    .map(([beatId, locs]) => {
      if (locs.length === 0) {
        return locale === 'de'
          ? `- Beat ${beatId}: (KEINE Location vor diesem Beat erreichbar — Map ist degeneriert)`
          : `- Beat ${beatId}: (NO location reachable before this beat — map is degenerate)`;
      }
      return `- Beat ${beatId}: ${locs.join(', ')}`;
    })
    .join('\n');

  // Per-manifest-item earliest beat → safe-location list shown inline next to
  // the item ID. The LLM keeps semantic-biasing item placement to a narratively
  // "fitting" location even when the abstract Beat-N safe-list block forbids it.
  // Putting the constraint on the same line where the LLM picks the location
  // is much harder for it to override with vibes.
  const itemTargetBeats = new Map<string, number>();
  for (const b of input.beatsResult.beats) {
    const directIds = [
      ...(b.requiredItems ?? []),
      ...collectHasItemRefs((b as { completion?: unknown }).completion),
    ];
    for (const id of directIds) {
      const existing = itemTargetBeats.get(id);
      if (existing === undefined || b.id < existing) {
        itemTargetBeats.set(id, b.id);
      }
    }
  }

  // Keep full manifest-item shape so we can surface `purposeHint` next to each
  // required ID in the prompt — the hint is the beats-pass's per-item brief and
  // is the only way the LLM knows what each ID semantically represents.
  const requiredItems = input.beatsResult.manifest.items;
  const loreBlock = input.bookLoreText ? `${input.bookLoreText}\n\n` : '';

  return locale === 'de'
    ? `${loreBlock}Entwirf die ITEMS für dieses Adventure. Items sollen thematisch zur BUCH-WELT passen, Beschreibungen im Buch-Ton.

START-KONTEXT (wichtig für Item-Platzierung!)
- startBeatId = ${startBeatId}
- startLocationId = "${startLocationId}"

BEATS (mit required items)
${beatsSummary}

LOCATIONS
${locationsSummary}

PRE-BEAT-ERREICHBARKEIT (DETERMINISTISCH BERECHNET — DEINE EINZIG GÜLTIGE QUELLE FÜR ITEM-PLATZIERUNG)
Für jeden Beat unten steht die geschlossene Liste der Locations, die der Spieler
VOR Beat-Start erreichen kann (BFS über connectionIds mit aktiven Gates).
Ein Item mit requiredForBeat=N MUSS seine initialLocation in der Liste für Beat N
haben — sonst Soft-Lock (Spieler kommt nie an den Schlüssel für den Beat, der den
Weg öffnet). NPC-getragene Items: der NPC muss in einer Location aus der Liste stehen.
${safeLocationsBlock}

NPCS
${npcsSummary}

${ageGuidance}

${genreGuidance}

VORGABEN ITEMS
- Jedes Item, das in einem Beat als requiredItem genannt wird, MUSS in items[] mit purpose='critical' existieren
- requiredForBeat: ZWINGEND auf die Beat-ID setzen, wenn das Item für einen Beat gebraucht wird (positive Zahl). LASS DAS FELD WEG, wenn das Item keinen Beat freischaltet. Schreibe NIE "requiredForBeat": 0 — gib das Feld dann gar nicht an.
- initialLocation: Slug einer Location ODER "npc:<npcId>" (NPC trägt das Item)
- purpose: 'critical' (für Lösung), 'optional' (Bonus-Pfad), 'reward' (Trophäe)
- IDs sind beschreibende Slug-Strings nach Schema "item_<name>" (z.B. "item_<dein_item_name>")
- ITEMS FÜR DEN START-BEAT (requiredForBeat == startBeatId): MUSS initialLocation == startLocationId sein ODER bei einem NPC, der an startLocationId ist. Der Spieler beginnt dort und kann nicht zuerst woanders hin um das Item zu holen.
- BEAT-GATE-REGEL (HARD CONSTRAINT, sonst Soft-Lock): initialLocation eines Items mit requiredForBeat=N MUSS aus der Liste "Beat N" im PRE-BEAT-ERREICHBARKEIT-Block oben kommen. Direkte Gates (Location oben mit "(öffnet ab Beat X)") sind dort schon abgezogen, ABER auch transitiv gegated Locations (nominell ungegated, aber nur über eine gegatete Verbindung erreichbar) fallen raus. Verlass dich AUSSCHLIESSLICH auf die berechnete Liste, nicht auf eigene Erreichbarkeits-Intuition. Im Zweifel: nimm "${startLocationId}" oder eine andere Location aus der Liste für Beat ${startBeatId}.
- NPC-VS-ITEM-DISAMBIGUIERUNG (HARD CONSTRAINT — Code-Layer verwirft sonst):
  Items dürfen KEINEN Display-Namen tragen, der mit einem NPC aus der NPCS-Liste
  oben kollidiert (case-insensitive, parenthetical-tolerant). Wenn eine Entity
  in der NPCS-Liste steht (z.B. "Schorsch" der Hund, "Der Pfeifer" der sprechende
  Wasserkessel), ist sie KEIN Item — sie wird via TALK/GIVE/Status-Wechsel modelliert.
  Wiederbringen eines NPCs ist KEIN Item-Pickup, sondern ein npcStatusChange-Event
  am Climax-Beat.
- CRITICAL-ITEMS-DISZIPLIN: Items mit purpose='critical' SIND GENAU die IDs aus
  der "Pflicht-ITEMS"-Sektion unten — nicht mehr, nicht weniger. Erfinde keine
  zusätzlichen kritischen Items. Zusätzliche Items dürfen nur purpose='optional'
  oder 'reward' haben.

BEAT-COMPLETION-VERTRAG (Item-Teil — HARD CONSTRAINT)
Die Beats referenzieren in ihren completion-Triggern bestimmte Items. Jede der
unten gelisteten itemIds MUSS in items[] mit purpose='critical' existieren UND
der Spieler MUSS sie aufnehmen können (pickupable=true wird vom Pipeline-Code
forciert, falls du es vergisst — siehe Bonus-Hinweis unten).

Pflicht-ITEMS (jeder dieser itemIds MUSS in items[] mit purpose='critical' existieren). Hinter jedem Item steht der EARLIEST BEAT, der es braucht, plus die geschlossene Liste der erlaubten initialLocation-Slugs (= PRE-BEAT-ERREICHBARKEIT für diesen Beat). Du DARFST NUR aus dieser Liste wählen, alles andere ist Soft-Lock:
${requiredItems.length ? requiredItems
  .map((it) => {
    const i = it.id;
    const hint = it.purposeHint ? ` — Hinweis: "${it.purposeHint}"` : '';
    const beatId = itemTargetBeats.get(i);
    if (beatId === undefined) {
      return `- ${i}${hint} (kein Beat referenziert dieses Item — initialLocation darf jede ungegatete Location sein)`;
    }
    const safe = safeLocationsPerBeat.get(beatId) ?? [];
    if (safe.length === 0) {
      return `- ${i}${hint} (für Beat ${beatId} — KEINE Location erreichbar; Map ist degeneriert, fallback auf "${startLocationId}")`;
    }
    return `- ${i}${hint} (für Beat ${beatId} — initialLocation MUSS aus: ${safe.join(', ')})`;
  })
  .join('\n') : '(keine)'}

GIB STRIKT FOLGENDES JSON ZURÜCK (kein Markdown). Die IDs unten sind PLATZHALTER — übernimm sie NIEMALS wörtlich, ersetze sie immer mit deinen eigenen IDs (für Pflicht-Items: zwingend die IDs aus Pflicht-ITEMS oben). Alle locale-records (name, description) enthalten genau einen "de"-Key:
{
  "items": [
    {
      "id": "<dein_item_slug>",
      "name": { "de": "..." },
      "description": { "de": "..." },
      "purpose": "critical",
      "requiredForBeat": 2,
      "pickupable": true,
      "initialLocation": "<eine_location_id_aus_der_safe_list>"
    }
  ]
}`
    : `${loreBlock}Design the ITEMS for this adventure. Items should be thematically rooted in the BOOK WORLD; descriptions in the book's tone.

START CONTEXT (important for item placement!)
- startBeatId = ${startBeatId}
- startLocationId = "${startLocationId}"

BEATS (with required items)
${beatsSummary}

LOCATIONS
${locationsSummary}

PRE-BEAT REACHABILITY (DETERMINISTICALLY COMPUTED — YOUR ONLY VALID SOURCE FOR ITEM PLACEMENT)
For each beat below, here is the closed set of locations the player can reach
BEFORE that beat starts (BFS over connectionIds with active gates).
An item with requiredForBeat=N MUST place initialLocation in the beat-N list —
otherwise soft-lock (player never gets the key for the beat that unlocks its
path). NPC-carried items: the carrying NPC must stand in a beat-N-list location.
${safeLocationsBlock}

NPCS
${npcsSummary}

${ageGuidance}

${genreGuidance}

ITEM CONSTRAINTS
- Every item named as requiredItem in a beat MUST exist in items[] with purpose='critical'
- requiredForBeat: MUST be the beat ID (positive number) when the item unlocks a beat. OMIT THIS FIELD ENTIRELY if the item is not tied to any beat. NEVER write "requiredForBeat": 0 — just omit the field.
- initialLocation: location slug OR "npc:<npcId>" (NPC carries item)
- purpose: 'critical' (solution), 'optional' (bonus path), 'reward' (trophy)
- IDs are descriptive slug strings following "item_<name>" (e.g. "item_<your_item_name>")
- ITEMS FOR THE START-BEAT (requiredForBeat == startBeatId): MUST have initialLocation == startLocationId OR be held by an NPC at startLocationId. The player begins there and cannot detour elsewhere first.
- BEAT-GATE RULE (HARD CONSTRAINT, otherwise soft-lock): an item's initialLocation MUST come from the "Beat N" list in the PRE-BEAT REACHABILITY block above (N = item's requiredForBeat). Direct gates (locations marked "(opens at beat X)") are already filtered out, AND so are transitively gated locations (nominally ungated but only reachable via a gated connection). Trust the computed list — do NOT rely on your own reachability intuition. When in doubt: use "${startLocationId}" or another location from the beat-${startBeatId} list.
- NPC-VS-ITEM DISAMBIGUATION (HARD CONSTRAINT — code layer rejects otherwise):
  Items MUST NOT carry a display name that collides with any NPC in the NPCS
  list above (case-insensitive, parenthetical-tolerant). If an entity is in the
  NPCS list (e.g. "Schorsch" the dog, "The Whistler" the talking kettle) it is
  NOT an item — it is modelled via TALK/GIVE/status change. Bringing back an
  NPC is NOT an item pickup, it's an npcStatusChange event at the climax beat.
- CRITICAL-ITEMS DISCIPLINE: items with purpose='critical' MUST exactly match
  the IDs in the required-items section below — no more, no fewer. Do not
  invent additional critical items. Additional items must use purpose='optional'
  or 'reward'.

BEAT-COMPLETION CONTRACT (item portion — HARD CONSTRAINT)
The beats reference specific items in their completion triggers. Each itemId
listed below MUST exist in items[] with purpose='critical' AND the player MUST
be able to pick it up (pickupable=true is enforced by the pipeline code if you
forget — see hint below).

Required ITEMS (every itemId below MUST exist in items[] with purpose='critical'). Each item lists its EARLIEST BEAT and the closed set of allowed initialLocation slugs (= PRE-BEAT REACHABILITY for that beat). You MUST pick from that set, anything else is soft-lock:
${requiredItems.length ? requiredItems
  .map((it) => {
    const i = it.id;
    const hint = it.purposeHint ? ` — hint: "${it.purposeHint}"` : '';
    const beatId = itemTargetBeats.get(i);
    if (beatId === undefined) {
      return `- ${i}${hint} (no beat references this item — initialLocation can be any un-gated location)`;
    }
    const safe = safeLocationsPerBeat.get(beatId) ?? [];
    if (safe.length === 0) {
      return `- ${i}${hint} (needed for Beat ${beatId} — NO location reachable; map is degenerate, fallback to "${startLocationId}")`;
    }
    return `- ${i}${hint} (for Beat ${beatId} — initialLocation MUST come from: ${safe.join(', ')})`;
  })
  .join('\n') : '(none)'}

RETURN STRICTLY THIS JSON (no markdown). The IDs below are PLACEHOLDERS — never copy them verbatim; replace with your own (for required items: the IDs from the required-items section above). All locale-records (name, description) contain exactly one "en" key:
{
  "items": [
    {
      "id": "<your_item_slug>",
      "name": { "en": "..." },
      "description": { "en": "..." },
      "purpose": "critical",
      "requiredForBeat": 2,
      "pickupable": true,
      "initialLocation": "<a_location_id_from_the_safe_list>"
    }
  ]
}`;
}
