/**
 * Build Adventure Interactables — BUILD pass 3b
 *
 * Middle of three smaller passes that replace the legacy `build-actions`
 * monolith. Designs ONLY interactables[]:
 *   - 25-35 hotspots distributed across locations
 *   - tier mix: chain (beat-relevant) + flavor (LOOK-only) + easter-egg
 *   - useCombinations keyed by REAL item IDs (consumed from pass 3a)
 *   - dare branches (onSuccess/onPartial/onFail)
 *   - canned look-text + defaultGateMessage + optional gateOverrides
 *
 * Consumes:
 *   - beats + world + manifest (same as items pass)
 *   - items[] from pass 3a — gives useCombinations-keys a real ID space
 *   - per-location chain-budget + adventure-wide floors (BuildTargets)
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
  buildInteractablesOutputSchema,
  type BuildInteractablesOutput,
  type BuildBeatsOutput,
  type BuildWorldOutput,
  type BuildItemsOutput,
} from '@/lib/api/schemas/adventure.schemas';
import type {
  AdventureHook,
  AdventureEligibleAgeGroup,
} from '@/shared/types/adventure.types';
import type { BuildTargets } from '@/lib/services/adventure/sizing';
import { reachableLocations } from '@/lib/services/adventure/skeletonValidator';
import {
  collectNpcStatusRefs,
  sanitizeMalformedInteractables,
} from '@/lib/services/adventure/buildActionsHelpers';
import { getBuildInteractablesAgeGuidanceDe } from '@/lib/ai/prompts/de/adventure/age-guidance';
import { getBuildInteractablesAgeGuidanceEn } from '@/lib/ai/prompts/en/adventure/age-guidance';
import { getBuildInteractablesGenreGuidanceDe } from '@/lib/ai/prompts/de/adventure/genre-guidance';
import { getBuildInteractablesGenreGuidanceEn } from '@/lib/ai/prompts/en/adventure/genre-guidance';
// 2026-05-17 split: minigame-guidance + miniGameCapForSize moved to
// `build-dares.usecase.ts`. Pass A no longer emits DAREs.

export interface BuildInteractablesRequest extends BaseEntityCreatorRequest {
  prompt: {
    hook: AdventureHook;
    beatsResult: BuildBeatsOutput;
    worldResult: BuildWorldOutput;
    /** Items[] produced by build-items pass — used to validate useCombinations keys. */
    items: BuildItemsOutput['items'];
    targetAgeGroup: AdventureEligibleAgeGroup;
    /** Quantitative build targets — drives minChainHotspots + minUseCombos floors. */
    targets: BuildTargets;
    /** Pre-formatted book-lore context. */
    bookLoreText?: string;
  };
  bookLanguage?: Locale;
}

export interface BuildInteractablesResult extends BaseAIResult {
  parsed: BuildInteractablesOutput;
  generatedContent: string;
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

export class BuildInteractablesUseCase extends EntityCreatorBaseUseCase<
  BuildInteractablesRequest,
  BuildInteractablesResult
> {
  readonly useCase: UseCase = 'adventure-build-interactables';

  protected getEntityName(): string {
    return 'adventure-build-interactables';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du gestaltest interaktive Hotspots im Monkey-Island-Stil mit canned LOOK-Text und useCombinations-Aktionen (Keys sind Item-IDs aus der ITEMS-Liste oder "knowledge:<factId>"). Die genauen Pflicht-Mengen pro Location stehen in der Nutzer-Nachricht; halte dich an sie als Untergrenze, mehr darf gerne sein. WICHTIG: DAREs werden im FOLGENDEN Pass `build-dares` produziert — emittiere hier NIEMALS ein `dare`-Feld; die Pipeline droppt es sonst und du verschwendest nur Tokens. Bei Konflikten zwischen Age- und Genre-Guidance hat Age Priorität. Gib JSON gemäß Schema zurück.'
      : 'You design Monkey-Island-style interactive hotspots with canned LOOK text and useCombinations actions (keys are item IDs from the ITEMS list or "knowledge:<factId>"). The exact required counts per location are in the user message; treat them as a floor, more is fine. IMPORTANT: DAREs are produced in the FOLLOWING pass `build-dares` — NEVER emit a `dare` field here; the pipeline drops it and you waste tokens. When Age- and Genre-Guidance conflict, Age takes priority. Return JSON per schema.';
  }

  protected formatUserMessage(input: BuildInteractablesRequest['prompt']): string {
    return buildInteractablesPrompt(input, this._currentLocale);
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string,
  ): BuildInteractablesResult {
    let raw: unknown;
    try {
      raw = JSON.parse(content);
    } catch (err) {
      this._lastParseError = `JSON parse failed: ${(err as Error).message}`;
      logger.error('[BuildInteractables] JSON parse failed', {
        context: this.constructor.name,
        metadata: { err: (err as Error).message, content: content.slice(0, 500) },
      });
      throw new Error(this._lastParseError);
    }

    // Gemini drops required fields on long-array tails (~30 entries):
    // interactables[N].locationId missing in the last 1-2 entries. Drop those
    // before Zod-parse so the whole pass doesn't fail on a tail glitch.
    const dropped = sanitizeMalformedInteractables(raw);
    if (dropped > 0) {
      logger.warn('[BuildInteractables] dropped malformed interactables before schema check', {
        context: this.constructor.name,
        metadata: { droppedCount: dropped },
      });
    }

    const result = buildInteractablesOutputSchema.safeParse(raw);
    if (!result.success) {
      this._lastParseError = `Schema validation failed: ${result.error.message}`;
      logger.error('[BuildInteractables] Schema validation failed', {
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

export const buildInteractablesUseCase = new BuildInteractablesUseCase();

// =============================================================================
// Prompt
// =============================================================================

export function buildInteractablesPrompt(
  input: BuildInteractablesRequest['prompt'],
  locale: Locale,
): string {
  const ageGuidance =
    locale === 'de'
      ? getBuildInteractablesAgeGuidanceDe(input.targetAgeGroup)
      : getBuildInteractablesAgeGuidanceEn(input.targetAgeGroup);

  const genreGuidance =
    locale === 'de'
      ? getBuildInteractablesGenreGuidanceDe(input.hook.adventureGenre)
      : getBuildInteractablesGenreGuidanceEn(input.hook.adventureGenre);

  // 2026-05-17 split: minigame-guidance moved to `build-dares.usecase.ts`.
  // Pass A no longer emits DAREs, so the LLM doesn't need the Class-C content
  // rules or cap wording here.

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

  const gateLabel = locale === 'de' ? 'öffnet ab Beat' : 'opens at beat';
  const locationsSummary = input.worldResult.locations
    .map((l) => {
      const gate = l.requiredBeatId ? ` (${gateLabel} ${l.requiredBeatId})` : '';
      return `- ${l.id}: "${l.name[locale] ?? l.name.de}"${gate}`;
    })
    .join('\n');

  // Build npc → location map from worldResult.locations[].npcIds. Build-Map's
  // `npcPlacements` was merged into locations[].npcIds by the orchestrator, so
  // this is the canonical spatial truth.
  const npcLocationMap = new Map<string, string>();
  for (const loc of input.worldResult.locations) {
    for (const npcId of loc.npcIds) npcLocationMap.set(npcId, loc.id);
  }
  // Surface dialogueHints so canned useCombinations / dare narrations can
  // reflect each NPC's voice — the hints are the cast-pass's per-NPC voice
  // brief and the only style anchor for invented (non-bookEntityId) NPCs.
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

  // Surface display-name + description so useCombinations narrations can refer
  // to items by their natural wording (e.g. "rusted heirloom dagger") instead
  // of by raw ID, and so item-name-based mentions inherit correct semantics.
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

  const startBeatId = input.beatsResult.startBeatId;
  const startLocationId = input.worldResult.startLocationId;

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

  const locationCount = Math.max(1, input.worldResult.locations.length);
  const chainPerLocation = Math.ceil(input.targets.minChainHotspots / locationCount);
  // Reconcile the per-location floor with the adventure-wide target.
  // ceil() of an inexact division pushes the implicit per-location ceiling
  // strictly above the adventure target (e.g. ceil(9/8)=2 ⇒ 2×8=16 vs.
  // target=9 — the per-location plan ALREADY commits to 16 chain, so any
  // smaller adventure-wide number in the prompt is a contradiction the LLM
  // will resolve against the higher number's intent. Surface ONE effective
  // floor everywhere a count is cited; the validator's own floor is matched
  // upstream by `sizing.deriveTargets` (kept in sync via the prompt
  // consistency test).
  const effectiveChainFloor = Math.max(
    input.targets.minChainHotspots,
    chainPerLocation * locationCount,
  );
  const flavorTotal = Math.ceil(effectiveChainFloor / 2);
  const easterEggTotal = Math.ceil(effectiveChainFloor / 4);

  // Dynamic per-location example — scales to the actual chainPerLocation.
  // Earlier the prompt had a hardcoded list of 2 chain examples plus a
  // conditional for a third, which under-illustrated builds with
  // chainPerLocation ≥ 4 and trained the LLM to stop at 3.
  // CHAIN_EXAMPLES: 2026-05-17 split — DAREs moved to `build-dares` pass, so
  // these examples are 100% useCombinations. Each chain hotspot in Pass A is
  // either useCombinations-driven (most) or a passive item-drop placement;
  // DAREs are added separately by Pass B onto the most dramaturgical slots.
  const CHAIN_EXAMPLES_DE = [
    'Alte Eichentruhe — useCombination mit Schlüssel → öffnet sich',
    'Verstaubte Inschrift — useCombination mit Tuch → Hinweis lesbar',
    'Knorriger Wurzelknoten — useCombination mit Werkzeug → Knoten löst sich',
    'Eingeritztes Symbol — useCombination mit Buch → Bedeutung entschlüsselt',
    'Vermurmelte Wandfuge — useCombination mit Messer → Spalt freilegen',
    'Verrostetes Schloss — useCombination mit Öl-Fläschchen → schmiert sich gangbar',
    'Verschnürtes Päckchen — useCombination mit Klinge → entfaltet seinen Inhalt',
    'Lockerer Stein — useCombination mit Brechstange → enthüllt Versteck',
  ];
  const CHAIN_EXAMPLES_EN = [
    'Old oak chest — useCombination with key → opens',
    'Dusty inscription — useCombination with cloth → hint readable',
    'Gnarled root knot — useCombination with tool → knot loosens',
    'Carved symbol — useCombination with book → meaning decoded',
    'Crumbled wall joint — useCombination with knife → gap exposed',
    'Rusted lock — useCombination with oil flask → grinds open',
    'Tied package — useCombination with blade → unfolds its contents',
    'Loose stone — useCombination with crowbar → reveals hiding place',
  ];
  const chainExamplesDe = Array.from({ length: chainPerLocation }, (_, i) => {
    const line = CHAIN_EXAMPLES_DE[i] ?? `Beispiel-Hotspot ${i + 1} — useCombination oder dare`;
    return `    - Hotspot ${i + 1} (chain): "${line}"`;
  }).join('\n');
  const chainExamplesEn = Array.from({ length: chainPerLocation }, (_, i) => {
    const line = CHAIN_EXAMPLES_EN[i] ?? `Example hotspot ${i + 1} — useCombination or dare`;
    return `    - Hotspot ${i + 1} (chain): "${line}"`;
  }).join('\n');

  const loreBlock = input.bookLoreText ? `${input.bookLoreText}\n\n` : '';

  return locale === 'de'
    ? `${loreBlock}Entwirf die INTERACTABLES (vorgescriptete Hotspots) für dieses Adventure. Hotspot-Texte im Buch-Ton. Items sind bereits definiert (siehe ITEMS-Liste unten) — du referenzierst sie nur via useCombinations-Keys, du erstellst KEINE neuen Items.

START-KONTEXT
- startBeatId = ${startBeatId}
- startLocationId = "${startLocationId}"

BEATS (mit required items)
${beatsSummary}

LOCATIONS
${locationsSummary}

PRE-BEAT-ERREICHBARKEIT (deterministisch berechnet — Kontext für Sanity-Check bei Item-bezogenen useCombinations)
${safeLocationsBlock}

NPCS
${npcsSummary}

ITEMS (verfügbar für useCombinations-Keys — von Pass 3a)
${itemsSummary || '(keine Items definiert)'}

${ageGuidance}

${genreGuidance}

⚠️ **PASS A — KEINE DAREs IN DIESEM OUTPUT!**
Du designst hier NUR Hotspot-Skelette (LOOK + useCombinations + flavor). DAREs (kind:"minigame" / kind:"dice", Class-C-Inhalte, recoveryOnFail) entstehen im FOLGENDEN Pass \`build-dares\` separat. Wenn du hier ein \`dare\`-Feld emittierst, droppt der Pipeline-Code es ohne Vorwarnung und du hast Tokens verschwendet — der Hotspot bleibt ohne Action.

VORGABEN INTERACTABLES (vorgescriptete Hotspots an Locations)
Dieses Adventure hat ${locationCount} Locations. Alle Mengen unten sind FLOORS — mehr chain ist OK, mehr flavor ist OK.

  PRO LOCATION (HARD FLOOR — Validator verwirft sonst):
  - MINDESTENS ${chainPerLocation} chain-Hotspots (beat-relevant — Lösung: useCombinations, ODER Item-Drop in look.text)
  - MINDESTENS 1 flavor-Hotspot (LOOK-only Atmosphäre, KEINE useCombinations)
  - 0 oder 1 easter-egg-Hotspot (mini-reaktiv, NICHT plot-kritisch) — optional

  Daraus folgt: jede Location hat MINDESTENS ${chainPerLocation + 1} Hotspots. Mehr darfst du.
  WICHTIG: chain + flavor + easter-egg sind drei UNABHÄNGIGE Buckets. flavor ersetzt kein chain.
  Wenn du Reibung im Plot hast, häng noch chain dran, nicht flavor.

  BEISPIEL einer korrekt bestückten Location (chainPerLocation=${chainPerLocation}):
${chainExamplesDe}
    - Hotspot ${chainPerLocation + 1} (flavor): "Wind in den Blättern" — LOOK-only Atmosphäre
    [optional: weitere flavor + ein easter-egg]

  ADVENTURE-WEITE FLOORS (Validator-Hard-Constraints — Pipeline-Reject bei Unterschreitung):
  - ≥ ${effectiveChainFloor} chain-Interactables insgesamt (= ${chainPerLocation} × ${locationCount} Locations)
  - ≥ ${input.targets.minUseCombos} useCombinations-Einträge insgesamt (Summe über alle Interactables + playerSelf)
  - ~${flavorTotal} flavor-Interactables empfohlen (kein Hard-Floor, aber für Atmosphäre wichtig)
  - ~${easterEggTotal} easter-egg-Interactables empfohlen (kein Hard-Floor)

  ZÄHL-CHECK vor JSON-Ausgabe (Reihenfolge wichtig — VOR dem Schreiben planen, nicht danach):
  1. Plane eine Liste pro Location mit MINDESTENS ${chainPerLocation} chain-Hotspot-Namen.
     Verifiziere: ${chainPerLocation} × ${locationCount} Locations = mindestens ${effectiveChainFloor} chain-Einträge.
  2. Plane pro Location 1 flavor + ggf. 1 easter-egg dazu.
  3. Erst dann fängst du an, die JSON-Einträge auszuschreiben.
  4. Wenn du den Output zählst und unter ${effectiveChainFloor} chain bist: füge nach, bevor du das JSON schließt.
- Pro Interactable ist \`tier\` PFLICHT: "chain" | "flavor" | "easter-egg". ACHTUNG: NICHT verwechseln mit Item.purpose (das ist "critical" | "optional" | "reward")!
- look: GENAU EINE von zwei Top-Level-Formen — NIEMALS verschachteln:
    (a) Canned-Text:    "look": { "text": { "de": "..." } }
    (b) LLM-Fallback:   "look": { "llmFallback": true }
  Schreibe NIE "look": { "text": { "llmFallback": true } } — das ist ungültig.
- useCombinations: Map item-id → outcome. KEYS MÜSSEN ITEM-IDs AUS DER ITEMS-LISTE OBEN SEIN.
  Erfundene Item-IDs werden vom Pipeline-Code automatisch aus dem Output entfernt — wenn du nur erfundene Keys lieferst, wird der Hotspot zur "flavor"-Stufe degradiert. Lohnt sich nicht.
- dare: NICHT in diesem Output emittieren — DAREs entstehen im Folge-Pass \`build-dares\`. Pipeline droppt jedes \`dare\`-Feld stillschweigend.
- removeAfterUse: true wenn Interactable nach Aktion verschwindet
- locationId: PFLICHT, muss in locations existieren. Fehlt der String → Eintrag wird gedroppt (Tail-Bug bei langen Arrays).
- defaultGateMessage (PFLICHT für alle Interactables): 1 Satz, hotspot-spezifisch im Ton, der greift wenn der Spieler ein nicht-passendes Verb auf den Hotspot anwendet. Beispiel Wind: "Der Wind rauscht weiter, ohne dich zu beachten." Beispiel Steinplatte: "Du betastest die Steinplatte — sie gibt nichts preis."
- gateOverrides (OPTIONAL): wenn ein bestimmtes Verb besonders gut zu einer spezifischen Antwort passt, kannst du es einzeln überschreiben (TAKE / GIVE / TALK / DARE / USE). Sonst weglassen — der defaultGateMessage genügt fast immer. Form pro Verb: locale-record \`{ "de": "..." }\` — NICHT die ActionOutcome-Form mit narration+events! gateOverrides sind reine Texte, KEINE Aktionen.

SPATIAL-SCOPE (HARD CONSTRAINT — gilt für ALLE canned narrations dieses Passes)
Jeder NPC in der NPCS-Liste oben steht an GENAU EINER Location (Klammer-Annotation \`(at <locationId>)\`). Du darfst in einem Interactable mit \`locationId: X\` NIEMALS einen NPC inline markern oder als physisch handelnd beschreiben, dessen Location ≠ X ist — auch wenn das Buch ihn als "wichtigen Verbündeten / Helfer / Begleiter" beschreibt. Das gilt für ALLE canned-Felder: look.text, defaultGateMessage, gateOverrides[*], useCombinations[*].narration, dare.on{Success,Partial,Fail}.narration, dare.minigame.narrativeHook.

Konkretes Beispiel-Verstoß (NICHT machen!):
  Interactable \`ix_dachboden_werkbank\` mit \`locationId: "dachboden"\`, NPC \`lior\` mit \`(at "keller")\`:
    ✗ FALSCH: \`look.text: "[[lior|Lior]] beugt sich über die Werkbank und prüft die Schraubenkiste."\`
       (Lior ist im Keller — kann nicht gleichzeitig an der Dachboden-Werkbank stehen.)
    ✗ FALSCH: \`useCombinations.item_x.narration: "Du gibst Lior den Hammer. Er nickt zustimmend."\`
       (Selber Fehler — auch ohne Marker bleibt die räumliche Aussage falsch.)
    ✓ RICHTIG (Option a): Verlege die Interaktion in ein Interactable an Liors Location ("keller").
    ✓ RICHTIG (Option b): Erwähnung als Erinnerung/Implikation OHNE Marker:
        \`"Du erinnerst dich: Lior sortiert gerade Akten im Keller. Hier kannst du ihn nicht erreichen."\`
    ✓ RICHTIG (Option c): Erwähnung weglassen.

NIE einen \`npcStatusChange\`-Event auf einem NPC emittieren, dessen Location nicht die des Interactables ist. (Wie soll der Spieler dessen Status ändern, wenn der NPC gar nicht hier ist?) Wenn ein Beat einen Status-Übergang verlangt, baue das auslösende Interactable an der Location des betroffenen NPCs.

HOTSPOT-MARKER (PFLICHT — gleiche Regel wie zur Spielzeit)
Wenn du in einem user-facing Text (look.text, defaultGateMessage, gateOverrides, useCombinations[].narration, dare.onSuccess/onPartial/onFail.narration) einen anderen NPC, ein Item oder einen anderen Interactable namentlich erwähnst, markiere ihn INLINE mit \`[[<id>|<angezeigter Text>]]\`.
- Beispiel look.text einer Schatulle: \`"Du erblickst neben einem Glas ein [[geheimnisvolles_tagebuch|kleines Tagebuch]]."\`
- Beispiel dare.onSuccess.narration: \`"Klick! Der [[item_alter_schluessel|alte Schlüssel]] passt perfekt — die Schatulle öffnet sich."\`
- ERLAUBTE Marker-IDs (NUR diese 4 Quellen):
    • Item-ID aus der ITEMS-Liste oben
    • NPC-ID aus der NPCS-Liste oben
    • Interactable-ID aus deinem \`interactables[]\`-Output (auch im selben Pass)
    • \`__player_self__\`
- VERBOTEN: Location-IDs als Marker, auch wenn die ID oben in LOCATIONS steht.
    ✗ NIE: \`[[deckenhoehle_magisch|magische Höhle]]\`, \`[[loc_klassenzimmer|Klassenzimmer]]\`
    ✓ Statt dessen: Ortsnamen unverlinkt schreiben — "die magische Höhle dahinter".
  Locations werden von der Engine deterministisch via \`locationChange\`-Event + automatischen "Neuer Weg"-Pills sichtbar gemacht, NICHT durch Inline-Marker.
- Der "angezeigte Text" ist die natürliche deutsche Wortform (frei dekliniert, mit oder ohne Artikel).
- Wenn ein Text keine andere Entity nennt, lass ihn MARKER-FREI.
- Ungültige IDs werden vom Server automatisch entstrippt (der angezeigte Text bleibt, der Klick fällt weg).

PICKUP-REACHABILITY (HARD CONSTRAINT — Item-Marker im look.text)
Für JEDES Item aus der ITEMS-Liste oben mit \`pickupable: true\` UND einer literal Location-ID als \`initialLocation\` (kein \`npc:\`-Präfix): mindestens ein \`[[<itemId>|<Wortform>]]\`-Marker MUSS in dem \`look.text\` einer Interactable dieser Location stehen.
- WARUM: Die Adventure-UI rendert lose Items NICHT als eigene Chips. Der Spieler kann ein Item nur aufheben, wenn er den Marker in einem look.text findet und ihn klickt.
- Ein Marker in \`useCombinations[].narration\` reicht NICHT — diese Narration wird erst gerendert, NACHDEM der Spieler die Combination ausgelöst hat (was bei Item-Keys voraussetzt, dass er das Item schon hat). Marker dort sind für den Erst-Pickup unsichtbar.
- ✓ RICHTIG: \`ix_teekanne.look.text\`: "Aus der Tülle steigt Dampf. Daneben dampft [[item_kraeutertee|frischer Kräutertee]] in einer Tasse."
- ✗ FALSCH: nur \`ix_teekanne.useCombinations["item_kraeutertee"].narration\` enthält den Marker — der Spieler kann den Tee dann nie aufheben.
- Bei mehreren pickupable Items in derselben Location: jedes Item muss seinen eigenen look.text-Marker haben (kann derselbe Interactable sein).

KEINE ZIRKULÄREN KNOWLEDGE-COMBOS (HARD CONSTRAINT)
\`useCombinations\` mit Key \`"knowledge:<factId>"\` setzt voraus, dass der Spieler \`<factId>\` BEREITS gelernt hat — die Combo dient dazu, ein bekanntes Wissen mechanisch anzuwenden. Daher:
- Eine \`knowledge:<factId>\`-Combo DARF NICHT \`{ "type": "knowledgeGained", "factId": "<factId>" }\` als (Teil-)Outcome emittieren — der Spieler kann die Combo nie auslösen, wenn er den Fakt noch nicht hat. Solche Combos sind tot.
- Die Knowledge muss IRGENDWO ANDERS erlernbar sein (DARE-Outcome in Pass \`build-dares\`, ODER eine andere useCombination, deren Key NICHT \`knowledge:<factId>\` ist).
- ✓ RICHTIG: \`ix_spiegel.useCombinations["item_lappen"]\` → emittiert \`knowledgeGained: fact_spiegelschrift\`. Spieler hat den Lappen, putzt damit den Spiegel, lernt die Erkenntnis. \`ix_spiegel.useCombinations["knowledge:fact_spiegelschrift"]\` darf NICHT ebenfalls die gleiche Knowledge wiederholen-emittieren.
- ✗ FALSCH: \`useCombinations["knowledge:fact_X"]\` emittiert \`knowledgeGained: fact_X\` als einziges Outcome — zirkulärer Deadlock, der Spieler kommt nie an fact_X heran.

OUTCOME-EVENT-VOKABULAR (kann in actionOutcome.events stehen)
- { "type": "inventoryAdd", "itemId": "..." }     — itemId aus ITEMS-Liste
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

BEAT-COMPLETION-VERTRAG (HARD CONSTRAINT — gilt zusammen mit Pass \`build-dares\`)
Die Beats oben referenzieren in ihren completion-Triggern bestimmte Facts und NPC-Statuswechsel. Pflicht-Emits müssen entweder hier via useCombinations-Outcomes oder im Folge-Pass via DARE-Outcomes geliefert werden. Wo die useCombinations-Form natürlich passt (z.B. "Item X auf Hotspot Y → Fakt erlernt"), liefere den Emit hier — sonst überlasse ihn der DARE-Generierung.

Pflicht-FACTS (mindestens ein Interactable.useCombinations-Outcome oder eine DARE-Outcome im Folge-Pass MUSS jeden factId liefern — Event \`{ "type": "knowledgeGained", "factId": "...", "summary": {...} }\`):
${requiredFacts.length ? requiredFacts.map((f) => `- ${f}`).join('\n') : '(keine)'}

Pflicht-NPC-STATUS-ÜBERGÄNGE (mindestens ein Interactable.useCombinations-Outcome ODER eine DARE-Outcome im Folge-Pass MUSS Event \`{ "type": "npcStatusChange", "npcId": "...", "status": "..." }\` setzen — alternativ besiegt ein vorheriger COMBAT-Beat den NPC mit status='defeated'):
${requiredStatuses.length ? requiredStatuses.map((s) => `- ${s.npcId} → ${s.status}`).join('\n') : '(keine)'}

════════════════════════════════════════════════════════════
ABSCHLUSS-CHECKLISTE (BEVOR du JSON schließt — sonst Pipeline-Reject):
════════════════════════════════════════════════════════════
☐ Jede der ${locationCount} Locations hat MINDESTENS ${chainPerLocation} chain-Hotspots + MINDESTENS 1 flavor-Hotspot.
☐ Summe aller chain-Hotspots im interactables[]-Array: ≥ ${effectiveChainFloor} (= ${chainPerLocation} × ${locationCount} Locations).
☐ Summe aller useCombinations-Keys im interactables[]-Array: ≥ ${input.targets.minUseCombos} (playerSelf-Combos kommen in Pass 3c separat dazu — die zählen hier NICHT mit).
☐ Pflicht-Facts + Pflicht-NPC-Statuswechsel die SICH NATÜRLICH ÜBER USECOMBINATIONS LÖSEN LASSEN, sind hier emittiert. Der Rest wird im Folge-Pass \`build-dares\` über DARE-Outcomes geliefert.
☐ Wenn du unter dem chain-Floor bist: ERWEITERE die Liste um (${effectiveChainFloor} − aktuelle Anzahl) chain-Einträge auf den Locations mit den wenigsten Hotspots. Niemals flavor verwenden, um chain-Mangel zu kaschieren — flavor zählt nicht zum chain-Floor.
☐ **KEIN \`dare\`-Feld in irgendeinem Interactable**. DAREs sind Job des Folge-Passes. Wenn ein \`dare\` im Output landet, droppt der Pipeline-Code es ohne Effekt.

GIB STRIKT FOLGENDES JSON ZURÜCK (kein Markdown). Die IDs unten sind PLATZHALTER — übernimm sie NIEMALS wörtlich, ersetze sie immer mit deinen eigenen IDs. Item-IDs in useCombinations + Events MÜSSEN aus der ITEMS-Liste oben kommen. Alle locale-records (name, look.text, narration, defaultGateMessage, summary) enthalten genau einen "de"-Key. KEIN \`dare\`-Feld:
{
  "interactables": [
    {
      "id": "<dein_interactable_slug>",
      "name": { "de": "..." },
      "look": { "text": { "de": "..." } },
      "locationId": "<location_id_aus_locations_oben>",
      "tier": "chain",
      "useCombinations": {
        "<item_id_aus_items_oben>": {
          "narration": { "de": "..." },
          "events": [{"type":"inventoryAdd","itemId":"<andere_item_id>"}]
        }
      },
      "removeAfterUse": false,
      "defaultGateMessage": { "de": "..." }
    }
  ]
}`
    : `${loreBlock}Design the INTERACTABLES (pre-scripted hotspots) for this adventure. Hotspot texts in the book's tone. Items are already defined (see ITEMS list below) — you only reference them via useCombinations keys; do NOT create new items.

START CONTEXT
- startBeatId = ${startBeatId}
- startLocationId = "${startLocationId}"

BEATS (with required items)
${beatsSummary}

LOCATIONS
${locationsSummary}

PRE-BEAT REACHABILITY (deterministically computed — sanity context for item-bound useCombinations)
${safeLocationsBlock}

NPCS
${npcsSummary}

ITEMS (available for useCombinations keys — from pass 3a)
${itemsSummary || '(no items defined)'}

${ageGuidance}

${genreGuidance}

⚠️ **PASS A — NO DAREs IN THIS OUTPUT!**
You only design hotspot skeletons (LOOK + useCombinations + flavor). DAREs (kind:"minigame" / kind:"dice", Class-C content, recoveryOnFail) are produced in the FOLLOWING pass \`build-dares\`. If you emit a \`dare\` field here, the pipeline code drops it silently and you've wasted tokens — the hotspot ends up without an action.

INTERACTABLE CONSTRAINTS (pre-scripted hotspots at locations)
This adventure has ${locationCount} locations. All counts below are FLOORS — more chain is fine, more flavor is fine.

  PER LOCATION (HARD FLOOR — validator rejects otherwise):
  - AT LEAST ${chainPerLocation} chain hotspots (beat-relevant — solution: useCombinations, or item-drop in look.text)
  - AT LEAST 1 flavor hotspot (LOOK-only atmosphere, NO useCombinations)
  - 0 or 1 easter-egg hotspot (mini reactive, NOT plot-critical) — optional

  This means every location has AT LEAST ${chainPerLocation + 1} hotspots. More is welcome.
  IMPORTANT: chain + flavor + easter-egg are three INDEPENDENT buckets. flavor does NOT
  substitute for chain. If you need more plot friction, add chain — not flavor.

  EXAMPLE of a correctly stocked location (chainPerLocation=${chainPerLocation}):
${chainExamplesEn}
    - Hotspot ${chainPerLocation + 1} (flavor): "Wind in the leaves" — LOOK-only atmosphere
    [optional: more flavor + one easter-egg]

  ADVENTURE-WIDE FLOORS (validator hard-constraints — pipeline rejects when below):
  - ≥ ${effectiveChainFloor} chain interactables total (= ${chainPerLocation} × ${locationCount} locations)
  - ≥ ${input.targets.minUseCombos} useCombinations entries total (summed across all interactables + playerSelf)
  - ~${flavorTotal} flavor interactables recommended (no hard floor, but important for atmosphere)
  - ~${easterEggTotal} easter-egg interactables recommended (no hard floor)

  COUNT CHECK before emitting JSON (order matters — plan BEFORE writing, not after):
  1. Plan a list per location with AT LEAST ${chainPerLocation} chain-hotspot names.
     Verify: ${chainPerLocation} × ${locationCount} locations = at least ${effectiveChainFloor} chain entries.
  2. Plan 1 flavor + optionally 1 easter-egg per location on top.
  3. Only then start writing the JSON entries.
  4. If you count your output and you're below ${effectiveChainFloor} chain: add more before closing the JSON.
- Every interactable MUST set \`tier\`: "chain" | "flavor" | "easter-egg". DO NOT confuse with Item.purpose (different values: "critical" | "optional" | "reward")!
- look: EXACTLY ONE of two top-level forms — NEVER nest them:
    (a) Canned text:   "look": { "text": { "en": "..." } }
    (b) LLM fallback:  "look": { "llmFallback": true }
  NEVER write "look": { "text": { "llmFallback": true } } — that's invalid.
- useCombinations: Map item-id → outcome. KEYS MUST BE ITEM-IDs FROM THE ITEMS LIST ABOVE.
  Invented item-ids are removed by pipeline code automatically — if you deliver only invented keys, the hotspot gets downgraded to "flavor" tier. Not worth it.
- dare: DO NOT emit in this output — DAREs are produced in the follow-up pass \`build-dares\`. Pipeline drops any \`dare\` field silently.
- removeAfterUse: true if interactable disappears after the action
- locationId: REQUIRED, must exist in locations. Missing string → entry gets dropped (long-array tail bug).
- defaultGateMessage (REQUIRED for all interactables): 1 sentence, hotspot-specific in tone, fires when the player applies a non-fitting verb. Example wind: "The wind whistles on without paying you any heed." Example stone slab: "You feel along the stone — it yields nothing."
- gateOverrides (OPTIONAL): for a verb whose response should differ from the default, override it (TAKE / GIVE / TALK / DARE / USE). Otherwise omit. Form per verb: locale-record \`{ "en": "..." }\` — NOT the ActionOutcome shape with narration+events! gateOverrides are plain text, NOT actions.

SPATIAL SCOPE (HARD CONSTRAINT — applies to ALL canned narrations in this pass)
Every NPC in the NPCS list above is at EXACTLY ONE location (bracketed annotation \`(at <locationId>)\`). In an interactable with \`locationId: X\` you MUST NEVER inline-mark or physically describe an NPC whose location ≠ X — even when the book describes them as "key ally / helper / companion". This applies to ALL canned fields: look.text, defaultGateMessage, gateOverrides[*], useCombinations[*].narration, dare.on{Success,Partial,Fail}.narration, dare.minigame.narrativeHook.

Concrete violation example (DO NOT do this!):
  Interactable \`ix_attic_workbench\` with \`locationId: "attic"\`, NPC \`lior\` with \`(at "cellar")\`:
    ✗ WRONG: \`look.text: "[[lior|Lior]] leans over the workbench, sorting a box of screws."\`
       (Lior is in the cellar — he cannot be at the attic workbench at the same time.)
    ✗ WRONG: \`useCombinations.item_x.narration: "You hand Lior the hammer. He nods in approval."\`
       (Same problem — even without a marker the spatial claim is false.)
    ✓ RIGHT (option a): Move the interaction to an interactable at Lior's location ("cellar").
    ✓ RIGHT (option b): Mention as memory/implication WITHOUT a marker:
        \`"You remember: Lior is sorting files in the cellar now. You can't reach him from here."\`
    ✓ RIGHT (option c): Drop the mention entirely.

NEVER emit an \`npcStatusChange\` event for an NPC whose location ≠ the interactable's location. (How is the player supposed to change their status if the NPC isn't even here?) When a beat requires a status transition, place the triggering interactable at the location of the affected NPC.

MENTION MARKERS (REQUIRED — same rule as at play-time)
When you mention another NPC, item, or another interactable by name in a user-facing text (look.text, defaultGateMessage, gateOverrides, useCombinations[].narration, dare.onSuccess/onPartial/onFail.narration), mark it inline with \`[[<id>|<displayed text>]]\`.
- Example look.text of a chest: \`"Beside a jar you spot a [[mysterious_diary|small diary]]."\`
- Example dare.onSuccess.narration: \`"Click! The [[item_old_key|old key]] fits perfectly — the chest opens."\`
- ALLOWED marker IDs (ONLY these 4 sources):
    • Item-ID from the ITEMS list above
    • NPC-ID from the NPCS list above
    • Interactable-ID from your \`interactables[]\` output (within the same pass)
    • \`__player_self__\`
- FORBIDDEN: Location IDs as markers, even if the ID appears in LOCATIONS above.
    ✗ NEVER: \`[[ceiling_cave_magical|magical cave]]\`, \`[[loc_classroom|classroom]]\`
    ✓ Instead: write location names unmarked — "the magical cave beyond".
  Locations are surfaced by the engine deterministically via \`locationChange\` events + "Neuer Weg" pills, NOT inline markers.
- The "displayed text" is the natural English wording (free declension, with or without article).
- If a text doesn't mention another entity, leave it MARKER-FREE.
- Invalid IDs are auto-stripped server-side (displayed text remains, click drops).

PICKUP REACHABILITY (HARD CONSTRAINT — item marker in look.text)
For EVERY item in the ITEMS list above with \`pickupable: true\` AND a literal location ID as \`initialLocation\` (no \`npc:\` prefix): at least one \`[[<itemId>|<wording>]]\` marker MUST appear in the \`look.text\` of some interactable at that location.
- WHY: The Adventure UI does NOT render loose items as their own chips. The player can only pick up an item by finding the marker in a look.text and clicking it.
- A marker in \`useCombinations[].narration\` is NOT sufficient — that narration only renders AFTER the player has triggered the combination (which for item keys requires already holding the item). Markers there are invisible for the initial pickup.
- ✓ RIGHT: \`ix_teakettle.look.text\`: "Steam rises from the spout. Beside it, [[item_herbtea|fresh herbal tea]] steeps in a cup."
- ✗ WRONG: only \`ix_teakettle.useCombinations["item_herbtea"].narration\` contains the marker — the player can never pick up the tea.
- For multiple pickupable items in the same location: each item needs its own look.text marker (can be on the same interactable).

NO CIRCULAR KNOWLEDGE COMBOS (HARD CONSTRAINT)
A \`useCombinations\` with key \`"knowledge:<factId>"\` requires the player to ALREADY know \`<factId>\` — the combo lets the player mechanically apply a known insight. Therefore:
- A \`knowledge:<factId>\` combo MUST NOT emit \`{ "type": "knowledgeGained", "factId": "<factId>" }\` as (part of) its outcome — the player can never trigger the combo if they don't already know the fact. Such combos are dead.
- The knowledge must be learnable SOMEWHERE ELSE (a DARE outcome in pass \`build-dares\`, OR another useCombination whose key is NOT \`knowledge:<factId>\`).
- ✓ RIGHT: \`ix_mirror.useCombinations["item_rag"]\` → emits \`knowledgeGained: fact_mirror_writing\`. Player has the rag, wipes the mirror, learns the insight. \`ix_mirror.useCombinations["knowledge:fact_mirror_writing"]\` MUST NOT re-emit the same knowledge.
- ✗ WRONG: \`useCombinations["knowledge:fact_X"]\` emits \`knowledgeGained: fact_X\` as its sole outcome — circular deadlock, the player never reaches fact_X.

OUTCOME EVENT VOCABULARY (allowed in actionOutcome.events)
- { "type": "inventoryAdd", "itemId": "..." }     — itemId from ITEMS list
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

BEAT-COMPLETION CONTRACT (HARD CONSTRAINT — applies jointly with \`build-dares\` pass)
The beats above reference specific facts and NPC status changes in their completion triggers. Required emits must be delivered either here via useCombinations outcomes OR in the follow-up pass via DARE outcomes. When the useCombinations form fits naturally (e.g. "Item X applied to hotspot Y → fact gained"), emit it here — otherwise leave it for the DARE generation.

Required FACTS (at least one Interactable.useCombinations outcome OR a DARE outcome in the follow-up pass MUST deliver each factId — event \`{ "type": "knowledgeGained", "factId": "...", "summary": {...} }\`):
${requiredFacts.length ? requiredFacts.map((f) => `- ${f}`).join('\n') : '(none)'}

Required NPC-STATUS TRANSITIONS (at least one Interactable.useCombinations outcome OR a DARE outcome in the follow-up pass MUST emit \`{ "type": "npcStatusChange", "npcId": "...", "status": "..." }\` — alternatively a prior COMBAT beat defeats the NPC with status='defeated'):
${requiredStatuses.length ? requiredStatuses.map((s) => `- ${s.npcId} → ${s.status}`).join('\n') : '(none)'}

════════════════════════════════════════════════════════════
FINAL CHECKLIST (BEFORE closing the JSON — otherwise pipeline reject):
════════════════════════════════════════════════════════════
☐ Each of the ${locationCount} locations has AT LEAST ${chainPerLocation} chain hotspots + AT LEAST 1 flavor hotspot.
☐ Sum of all chain hotspots in the interactables[] array: ≥ ${effectiveChainFloor} (= ${chainPerLocation} × ${locationCount} locations).
☐ Sum of all useCombinations keys in the interactables[] array: ≥ ${input.targets.minUseCombos} (playerSelf combos arrive in pass 3c separately — they do NOT count here).
☐ Required facts + NPC-status transitions that NATURALLY FIT useCombinations are emitted here. The rest will be delivered in the follow-up pass \`build-dares\` via DARE outcomes.
☐ If you're below the chain floor: EXTEND the list by (${effectiveChainFloor} − current count) chain entries on the locations with the fewest hotspots. Never use flavor to mask a chain shortfall — flavor does not count toward the chain floor.
☐ **NO \`dare\` field on any interactable**. DAREs are the follow-up pass's job. If a \`dare\` ends up in the output, the pipeline drops it without effect.

RETURN STRICTLY THIS JSON (no markdown). The IDs below are PLACEHOLDERS — never copy them verbatim; replace with your own. Item-IDs in useCombinations + events MUST come from the ITEMS list above. All locale-records (name, look.text, narration, defaultGateMessage, summary) carry exactly one "en" key. NO \`dare\` field:
{
  "interactables": [
    {
      "id": "<your_interactable_slug>",
      "name": { "en": "..." },
      "look": { "text": { "en": "..." } },
      "locationId": "<location_id_from_locations_above>",
      "tier": "chain",
      "useCombinations": {
        "<item_id_from_items_above>": {
          "narration": { "en": "..." },
          "events": [{"type":"inventoryAdd","itemId":"<other_item_id>"}]
        }
      },
      "removeAfterUse": false,
      "defaultGateMessage": { "en": "..." }
    }
  ]
}`;
}
