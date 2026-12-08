/**
 * Build Adventure Map — BUILD pass 2b
 *
 * Second half of the former BUILD-WORLD pass. Designs the geographic layout
 * (locations + connections + biomes) AND assigns every NPC from the Cast pass
 * to exactly one location via `npcPlacements: Record<npcId, locationId>`.
 *
 * The Record-based placement contract is the structural fix for the
 * orphan-npc bug class: the LLM cannot "forget" to assign an NPC because
 * forgetting = missing key in the Record, which the orchestrator's
 * `validateCastPlacementsComplete` check detects immediately and surfaces
 * as a clear `orphan-npc` deadlock routed back to this phase.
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
  buildMapOutputSchema,
  type BuildMapOutput,
  type BuildBeatsOutput,
  type BuildCastOutput,
  type BeatManifest,
} from '@/lib/api/schemas/adventure.schemas';
import type {
  AdventureHook,
  AdventureEligibleAgeGroup,
} from '@/shared/types/adventure.types';
import type { BuildTargets } from '@/lib/services/adventure/sizing';
import { getBuildMapAgeGuidanceDe } from '@/lib/ai/prompts/de/adventure/age-guidance';
import { getBuildMapAgeGuidanceEn } from '@/lib/ai/prompts/en/adventure/age-guidance';
import { getBuildMapGenreGuidanceDe } from '@/lib/ai/prompts/de/adventure/genre-guidance';
import { getBuildMapGenreGuidanceEn } from '@/lib/ai/prompts/en/adventure/genre-guidance';

export interface BuildMapRequest extends BaseEntityCreatorRequest {
  prompt: {
    hook: AdventureHook;
    beatsResult: BuildBeatsOutput;
    /** Cast pass output — every NPC here MUST appear as a key in npcPlacements. */
    castResult: BuildCastOutput;
    bookExcerpts: string[];
    manifest: BeatManifest;
    requiredOpenLocations: Array<{ locationId: string; latestBeatId: number }>;
    targetAgeGroup: AdventureEligibleAgeGroup;
    /** Quantitative build targets — drives minLocations floor. */
    targets: BuildTargets;
    /** Pre-formatted book-lore context (drives world-anchoring + setting fidelity). */
    bookLoreText?: string;
  };
  bookLanguage?: Locale;
}

export interface BuildMapResult extends BaseAIResult {
  parsed: BuildMapOutput;
  generatedContent: string;
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

export class BuildMapUseCase extends EntityCreatorBaseUseCase<
  BuildMapRequest,
  BuildMapResult
> {
  readonly useCase: UseCase = 'adventure-build-map';

  protected getEntityName(): string {
    return 'adventure-build-map';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du designst die geografische Welt eines Adventures: Locations + Connections + Biome. Die NPCs sind bereits definiert — deine Aufgabe ist auch: JEDEN NPC in genau einer Location platzieren via npcPlacements. Vergiss keinen. Du orientierst dich an Age- und Genre-Guidance aus der Nutzer-Nachricht. WICHTIG: Bei Konflikten zwischen Age- und Genre-Guidance hat Age Priorität. Gib JSON gemäß Schema zurück.'
      : 'You design the geographic world of an adventure: locations + connections + biomes. The NPCs are already defined — your job also includes placing EVERY NPC in exactly one location via npcPlacements. Forget none. Follow the Age- and Genre-Guidance in the user message. IMPORTANT: when Age- and Genre-Guidance conflict, Age takes priority. Return JSON per schema.';
  }

  protected formatUserMessage(input: BuildMapRequest['prompt']): string {
    return buildMapPrompt(input, this._currentLocale);
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string,
  ): BuildMapResult {
    let parsed: BuildMapOutput;
    let raw: unknown;
    try {
      raw = JSON.parse(content);
    } catch (err) {
      this._lastParseError = `JSON parse failed: ${(err as Error).message}`;
      logger.error('[BuildMap] JSON parse failed', {
        context: this.constructor.name,
        metadata: { err: (err as Error).message, content: content.slice(0, 500) },
      });
      throw new Error(this._lastParseError);
    }
    const result = buildMapOutputSchema.safeParse(raw);
    if (!result.success) {
      this._lastParseError = `Schema validation failed: ${result.error.message}`;
      logger.error('[BuildMap] Schema validation failed', {
        context: this.constructor.name,
        metadata: { errors: result.error.issues.slice(0, 5), content: content.slice(0, 500) },
      });
      throw new Error(this._lastParseError);
    }
    parsed = result.data;

    return {
      parsed,
      generatedContent: content,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };
  }
}

export const buildMapUseCase = new BuildMapUseCase();

// =============================================================================
// Prompt
// =============================================================================

export function buildMapPrompt(input: BuildMapRequest['prompt'], locale: Locale): string {
  const ageGuidance =
    locale === 'de'
      ? getBuildMapAgeGuidanceDe(input.targetAgeGroup)
      : getBuildMapAgeGuidanceEn(input.targetAgeGroup);

  const genreGuidance =
    locale === 'de'
      ? getBuildMapGenreGuidanceDe(input.hook.adventureGenre)
      : getBuildMapGenreGuidanceEn(input.hook.adventureGenre);

  const beatSummary = input.beatsResult.beats
    .map((b) => `${b.id}. ${b.type}: ${b.title[locale] ?? b.title.de}`)
    .join('\n');

  const excerptsBlock = input.bookExcerpts.length
    ? input.bookExcerpts.slice(0, 3).join('\n\n---\n\n')
    : locale === 'de'
      ? '(keine Ausschnitte)'
      : '(no excerpts)';

  // Surface initialStatus so a hostile combat-boss vs a friendly mentor can be
  // placed in dramatically appropriate locations (lair vs village centre).
  // Cast-pass produced the status; without it map-pass placement is style-blind.
  const castBlock = input.castResult.npcs.length
    ? input.castResult.npcs
        .map((n) => {
          const name = n.name?.[locale] ?? n.name?.de ?? n.id;
          const role = n.role?.[locale] ?? n.role?.de ?? '';
          const status = n.initialStatus ? ` [${n.initialStatus}]` : '';
          return `- ${n.id}: "${name}"${role ? ` — ${role}` : ''}${status}`;
        })
        .join('\n')
    : locale === 'de'
      ? '(keine NPCs)'
      : '(no NPCs)';

  const manifestLocationsBlock = input.manifest.locations.length
    ? input.manifest.locations
        .map((l) => `- ${l.id}${l.biomeHint ? ` (biome hint: ${l.biomeHint})` : ''}`)
        .join('\n')
    : locale === 'de'
      ? '(keine — Beats haben keine Locations deklariert)'
      : '(none — beats declared no locations)';

  const requiredOpenLocationsBlock = input.requiredOpenLocations.length
    ? input.requiredOpenLocations
        .map((r) =>
          locale === 'de'
            ? `- ${r.locationId} (muss spätestens ab Beat ${r.latestBeatId} offen sein — also requiredBeatId ≤ ${r.latestBeatId} oder weggelassen)`
            : `- ${r.locationId} (must be accessible by beat ${r.latestBeatId} at latest — requiredBeatId ≤ ${r.latestBeatId} or omitted)`,
        )
        .join('\n')
    : '(none)';

  // Build the explicit npcPlacements skeleton example using actual NPC IDs from
  // the cast so the LLM sees the exact shape it must produce. Showing every key
  // anchored to a placeholder location demonstrates the completeness contract.
  const placementSkeleton = input.castResult.npcs.length
    ? input.castResult.npcs
        .map((n) => `    "${n.id}": "<eine_location_id_aus_locations_oben>"`)
        .join(',\n')
    : '    "<npc_id>": "<location_id>"';

  const loreBlock = input.bookLoreText ? `${input.bookLoreText}\n\n` : '';

  return locale === 'de'
    ? `${loreBlock}Entwirf die geografische Welt für dieses Adventure: Locations + NPC-Platzierung. Die BUCH-WELT oben (insb. SETTING + Plot-Outline) ist verbindlicher Welt-Anker — neue Locations dürfen erweitern, aber Stil + Atmosphäre müssen passen.

BEATS (für die du die Welt brauchst)
${beatSummary}

WORLD-HINTS aus Beat-Pass: ${input.beatsResult.worldOutlineHints ?? '(keine)'}

PFLICHT-CAST (HARD CONSTRAINT — JEDER dieser NPCs MUSS in \`npcPlacements\` als Schlüssel erscheinen)
Vergessen ist nicht erlaubt. Die Pipeline bricht ab, wenn auch nur ein NPC ohne Placement bleibt.
${castBlock}

PFLICHT-LOCATIONS aus Beat-Manifest (HARD CONSTRAINT — kanonisches Vokabular)
Du MUSST diese Location-IDs mit EXAKT der gleichen Schreibweise materialisieren — keine Aliase. Du darfst zusätzliche Locations erschaffen, aber die deklarierten müssen existieren.
${manifestLocationsBlock}

ZEITLICHES GATING (visited-location-Triggers)
Manche Manifest-Locations haben zusätzlich eine zeitliche Anforderung — sie müssen bis zu einem bestimmten Beat zugänglich sein. \`requiredBeatId\` darf für sie NICHT größer sein als der angegebene Beat:
${requiredOpenLocationsBlock}

BUCH-AUSSCHNITTE (für Welt-Konsistenz)
${excerptsBlock}

${ageGuidance}

${genreGuidance}

DESIGN-VORGABEN
- Locations: MINDESTENS ${input.targets.minLocations} (Validator prüft hart — bei Verletzung wird die Map-Phase neu gerollt). Obergrenze ~${input.targets.minLocations + 3}; mehr nur, wenn die Quest es wirklich braucht.
- Location-IDs sind beschreibende Slug-Strings nach Schema "loc_<name>" (Pflicht-IDs aus dem Manifest oben EXAKT übernehmen!)
- Connections sind bidirektional, aber EINE Richtung im Array reicht (Code symmetrisiert)
- startLocationId muss in locations existieren UND DARF KEIN \`requiredBeatId\` haben (Spieler beginnt dort bei Beat 1)
- interactableIds: leer lassen ODER 1-3 erwartete IDs pro Location als Hint (kommt in Pass 3 finalisiert)
- biome: water, forest, plains, mountain, urban, desert, snow, sky — die dominante geografische Umgebung. Höhle im Berg → \`mountain\`. Schiffskajüte → \`water\`.

NPC-PLACEMENT (PFLICHT, HARD CONSTRAINT)
\`npcPlacements\` ist ein Record. Jeder Schlüssel ist eine NPC-ID aus dem Cast oben, jeder Wert eine Location-ID aus deinem \`locations\`-Array.
- Combat-Boss-NPCs (aus Beats mit \`opponentNpcId\`) gehören in die Location, an der ihr Combat-Beat spielt.
- Sonst: thematisch passend platzieren (Wächter am Tor, Händler im Dorf, etc.).
- KEIN NPC darf in zwei Locations gleichzeitig sein (Records erlauben das schemamäßig sowieso nicht).
- BUCHSTABEN-EXAKTHEIT (HARD): Die NPC-IDs sind case-sensitive Strings — übernimm sie ZEICHEN-FÜR-ZEICHEN aus PFLICHT-CAST oben. Insbesondere: KEINE deutsch→englisch Übersetzungen (z.B. "hauses" NICHT zu "houses" verändern, "stille" NICHT zu "stillness"). KEINE Umlaut-Entfernung (z.B. "waechter" NICHT zu "wachter"). Das JSON-Skelett unten zeigt dir die exakten Keys — füll nur die Location-Values aus.

WICHTIG (HARD CONSTRAINT): Wenn unten in PFLICHT-OFFENE-LOCATIONS Location-IDs gelistet sind, dürfen DIESE Locations KEIN \`requiredBeatId\` haben, das größer ist als der angegebene Beat.

GIB STRIKT FOLGENDES JSON ZURÜCK (kein Markdown). Die NPC-IDs in npcPlacements sind die EXAKTEN IDs aus PFLICHT-CAST oben — alle müssen erscheinen. Alle locale-records (name, description) enthalten genau einen "de"-Key:
{
  "locations": [
    {
      "id": "<dein_loc_slug>",
      "name": { "de": "..." },
      "description": { "de": "..." },
      "connectionIds": ["..."],
      "interactableIds": [],
      "biome": "plains",
      "requiredBeatId": 3
    }
  ],
  "startLocationId": "<dein_start_loc_slug>",
  "npcPlacements": {
${placementSkeleton}
  }
}`
    : `${loreBlock}Design the geographic world for this adventure: locations + NPC placement. The BOOK WORLD above (esp. SETTING + Plot Outline) is a binding world-anchor — new locations may extend, but style + atmosphere must match.

BEATS (which need this world)
${beatSummary}

WORLD HINTS from beat pass: ${input.beatsResult.worldOutlineHints ?? '(none)'}

REQUIRED CAST (HARD CONSTRAINT — EVERY NPC below MUST appear as a key in \`npcPlacements\`)
Forgetting is not allowed. The pipeline rejects the response if even one NPC has no placement.
${castBlock}

REQUIRED LOCATIONS from beat manifest (HARD CONSTRAINT — canonical vocabulary)
You MUST materialize these location IDs with EXACTLY the spelling shown — no aliases. You may add additional locations, but the declared ones MUST exist.
${manifestLocationsBlock}

TIMING GATE (visited-location triggers)
Some manifest locations carry a timing constraint — they MUST be accessible by a specific beat. Their \`requiredBeatId\` MUST NOT exceed the listed beat:
${requiredOpenLocationsBlock}

BOOK EXCERPTS (for world consistency)
${excerptsBlock}

${ageGuidance}

${genreGuidance}

DESIGN CONSTRAINTS
- Locations: AT LEAST ${input.targets.minLocations} (validator enforces — under-shooting triggers a map-phase re-roll). Upper bound ~${input.targets.minLocations + 3}; go higher only if the quest genuinely demands it.
- Location IDs are descriptive slug strings following "loc_<name>" (manifest IDs above MUST be reused verbatim!)
- Connections are bidirectional, but ONE direction in the array is enough (code symmetrizes)
- startLocationId must exist in locations AND MUST NOT have a \`requiredBeatId\` (player begins there at beat 1)
- interactableIds: leave empty OR 1-3 expected IDs per location as a hint (pass 3 finalizes)
- biome: water, forest, plains, mountain, urban, desert, snow, sky — the dominant outer geographic context. Cave inside a mountain → \`mountain\`. Captain's cabin → \`water\`.

NPC PLACEMENT (REQUIRED, HARD CONSTRAINT)
\`npcPlacements\` is a Record. Each key is an NPC ID from the cast above; each value is a location ID from your \`locations\` array.
- Combat-boss NPCs (from beats with \`opponentNpcId\`) belong in the location where their combat beat plays out.
- Otherwise: thematically appropriate placement (guard at the gate, merchant in the village, etc.).
- NO NPC may be in two locations simultaneously (Records don't allow this anyway).
- LITERAL-EXACT IDS (HARD): NPC IDs are case-sensitive strings — copy them CHARACTER-FOR-CHARACTER from REQUIRED CAST above. Do NOT translate German→English (e.g. don't change "hauses" to "houses", or "stille" to "stillness"). Do NOT drop umlauts (e.g. don't change "waechter" to "wachter"). The JSON skeleton below shows the exact keys — only fill in the location values.

IMPORTANT (HARD CONSTRAINT): If any location IDs are listed in REQUIRED-OPEN-LOCATIONS above, those locations MUST NOT have a \`requiredBeatId\` higher than the listed beat number.

RETURN STRICTLY THIS JSON (no markdown). The NPC IDs in npcPlacements are the EXACT IDs from REQUIRED CAST above — all must appear. All locale-records (name, description) carry exactly one "en" key:
{
  "locations": [
    {
      "id": "<your_loc_slug>",
      "name": { "en": "..." },
      "description": { "en": "..." },
      "connectionIds": ["..."],
      "interactableIds": [],
      "biome": "plains",
      "requiredBeatId": 3
    }
  ],
  "startLocationId": "<your_start_loc_slug>",
  "npcPlacements": {
${placementSkeleton}
  }
}`;
}
