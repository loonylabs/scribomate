/**
 * Build Adventure Cast — BUILD pass 2a
 *
 * First half of the former BUILD-WORLD pass. Designs ONLY the NPCs.
 * Location design + NPC-Placement come in pass 2b (Build-Map).
 *
 * Splitting the world-pass into Cast + Map reduces cognitive load on the
 * LLM — at 6+ NPCs and 5+ locations with cross-references, the single-pass
 * design occasionally dropped an NPC without any location assignment
 * (orphan-npc deadlock). With NPCs designed in isolation, the next pass
 * receives an explicit cast list and a `npcPlacements: Record<npcId, locationId>`
 * contract that physically prevents the LLM from "forgetting" a placement.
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
  buildCastOutputSchema,
  type BuildCastOutput,
  type BuildBeatsOutput,
  type BeatManifest,
} from '@/lib/api/schemas/adventure.schemas';
import type {
  AdventureHook,
  AdventureEligibleAgeGroup,
} from '@/shared/types/adventure.types';
import { getBuildCastAgeGuidanceDe } from '@/lib/ai/prompts/de/adventure/age-guidance';
import { getBuildCastAgeGuidanceEn } from '@/lib/ai/prompts/en/adventure/age-guidance';
import { getBuildCastGenreGuidanceDe } from '@/lib/ai/prompts/de/adventure/genre-guidance';
import { getBuildCastGenreGuidanceEn } from '@/lib/ai/prompts/en/adventure/genre-guidance';
import { collectNpcStatusRefs } from '@/lib/services/adventure/buildActionsHelpers';

export interface BuildCastRequest extends BaseEntityCreatorRequest {
  prompt: {
    hook: AdventureHook;
    beatsResult: BuildBeatsOutput;
    bookExcerpts: string[];
    /**
     * Book characters with FULL persona (R-Item adventure-maxctx — was
     * `{id,name,role,description}` only before, persona fields were
     * dropped on the orchestrator boundary). Re-use anchor for the LLM.
     */
    bookCharacters: Array<{
      id: string;
      name: string;
      role?: string;
      description?: string;
      traits?: string[];
      speakingStyle?: string;
      species?: string;
      isProtagonist?: boolean;
    }>;
    manifest: BeatManifest;
    targetAgeGroup: AdventureEligibleAgeGroup;
    /** Pre-formatted book-lore context. Empty when bundle is unavailable. */
    bookLoreText?: string;
  };
  bookLanguage?: Locale;
}

export interface BuildCastResult extends BaseAIResult {
  parsed: BuildCastOutput;
  generatedContent: string;
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

export class BuildCastUseCase extends EntityCreatorBaseUseCase<
  BuildCastRequest,
  BuildCastResult
> {
  readonly useCase: UseCase = 'adventure-build-cast';

  protected getEntityName(): string {
    return 'adventure-build-cast';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? 'Du designst die Charaktere (NPCs) für ein interaktives Adventure. Keine Locations, keine Welt — nur die Cast. Fokus: Rollen, Stimmen, Status. Du orientierst dich an Age- und Genre-Guidance aus der Nutzer-Nachricht. WICHTIG: Bei Konflikten zwischen Age- und Genre-Guidance hat Age Priorität. Gib JSON gemäß Schema zurück.'
      : 'You design the cast (NPCs) for an interactive adventure. No locations, no world — just the cast. Focus: roles, voices, status. Follow the Age- and Genre-Guidance in the user message. IMPORTANT: when Age- and Genre-Guidance conflict, Age takes priority. Return JSON per schema.';
  }

  protected formatUserMessage(input: BuildCastRequest['prompt']): string {
    return buildCastPrompt(input, this._currentLocale);
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string,
  ): BuildCastResult {
    let parsed: BuildCastOutput;
    let raw: unknown;
    try {
      raw = JSON.parse(content);
    } catch (err) {
      this._lastParseError = `JSON parse failed: ${(err as Error).message}`;
      logger.error('[BuildCast] JSON parse failed', {
        context: this.constructor.name,
        metadata: { err: (err as Error).message, content: content.slice(0, 500) },
      });
      throw new Error(this._lastParseError);
    }
    const result = buildCastOutputSchema.safeParse(raw);
    if (!result.success) {
      this._lastParseError = `Schema validation failed: ${result.error.message}`;
      logger.error('[BuildCast] Schema validation failed', {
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

export const buildCastUseCase = new BuildCastUseCase();

// =============================================================================
// Prompt
// =============================================================================

export function buildCastPrompt(input: BuildCastRequest['prompt'], locale: Locale): string {
  const ageGuidance =
    locale === 'de'
      ? getBuildCastAgeGuidanceDe(input.targetAgeGroup)
      : getBuildCastAgeGuidanceEn(input.targetAgeGroup);

  const genreGuidance =
    locale === 'de'
      ? getBuildCastGenreGuidanceDe(input.hook.adventureGenre)
      : getBuildCastGenreGuidanceEn(input.hook.adventureGenre);

  const beatSummary = input.beatsResult.beats
    .map((b) => `${b.id}. ${b.type}: ${b.title[locale] ?? b.title.de}`)
    .join('\n');

  const charactersBlock = input.bookCharacters.length
    ? input.bookCharacters
        .map((c) => {
          const protagonistTag = c.isProtagonist
            ? locale === 'de'
              ? ' [PROTAGONIST — IST DER SPIELER, NIE IN DEINE NPC-LISTE AUFNEHMEN]'
              : ' [PROTAGONIST — IS THE PLAYER, NEVER INCLUDE IN YOUR NPC LIST]'
            : '';
          const head = `- id=${c.id}, name="${c.name}"${c.role ? `, role=${c.role}` : ''}${protagonistTag}`;
          const detailLines: string[] = [];
          if (c.species) {
            detailLines.push(`    ${locale === 'de' ? 'Spezies' : 'Species'}: ${c.species}`);
          }
          if (c.traits && c.traits.length > 0) {
            detailLines.push(
              `    ${locale === 'de' ? 'Wesenszüge' : 'Traits'}: ${c.traits.join(', ')}`,
            );
          }
          if (c.speakingStyle) {
            detailLines.push(
              `    ${locale === 'de' ? 'Sprechstil' : 'Speaking style'}: ${c.speakingStyle}`,
            );
          }
          if (c.description) {
            detailLines.push(
              `    ${locale === 'de' ? 'Beschreibung' : 'Description'}: ${c.description}`,
            );
          }
          return detailLines.length > 0 ? `${head}\n${detailLines.join('\n')}` : head;
        })
        .join('\n')
    : locale === 'de'
      ? '(keine vorhandenen Buch-Charaktere)'
      : '(no existing book characters)';

  const excerptsBlock = input.bookExcerpts.length
    ? input.bookExcerpts.slice(0, 3).join('\n\n---\n\n')
    : locale === 'de'
      ? '(keine Ausschnitte)'
      : '(no excerpts)';

  const manifestNpcsBlock = input.manifest.npcs.length
    ? input.manifest.npcs.map((n) => `- ${n.id} (${n.roleHint})`).join('\n')
    : locale === 'de'
      ? '(keine — Beats haben keine NPCs deklariert)'
      : '(none — beats declared no NPCs)';

  // Per-NPC target statuses pulled from beats[].completion. If a beat needs to
  // transition NPC X to 'friendly', that NPC's initialStatus must be something
  // OTHER than 'friendly' — otherwise there's no arc room for the transition.
  // Same goes for combat-boss target 'defeated' (initialStatus must be hostile).
  const npcStatusTargets = new Map<string, Set<string>>();
  for (const b of input.beatsResult.beats) {
    for (const ref of collectNpcStatusRefs((b as { completion?: unknown }).completion)) {
      const existing = npcStatusTargets.get(ref.npcId) ?? new Set<string>();
      existing.add(ref.status);
      npcStatusTargets.set(ref.npcId, existing);
    }
    const opponentId = (b as { opponentNpcId?: string }).opponentNpcId;
    if (opponentId) {
      const existing = npcStatusTargets.get(opponentId) ?? new Set<string>();
      existing.add('defeated');
      npcStatusTargets.set(opponentId, existing);
    }
  }
  const arcTargetsBlock = npcStatusTargets.size > 0
    ? [...npcStatusTargets.entries()]
        .map(([npcId, statuses]) => `- ${npcId} → ${[...statuses].join(', ')}`)
        .join('\n')
    : locale === 'de'
      ? '(keine Status-Übergänge gefordert)'
      : '(no status transitions required)';

  const loreBlock = input.bookLoreText ? `${input.bookLoreText}\n\n` : '';

  return locale === 'de'
    ? `${loreBlock}Entwirf die NPCs (Cast) für dieses Adventure. Locations folgen im nächsten Pass — du brauchst sie hier NICHT zu erfinden. RE-USE bestehender Buch-Charaktere (mit voller Persona oben) ist Pflicht, wo immer dramaturgisch möglich.

BEATS (für die du die NPCs brauchst)
${beatSummary}

WORLD-HINTS aus Beat-Pass: ${input.beatsResult.worldOutlineHints ?? '(keine)'}

PFLICHT-NPC-MANIFEST (HARD CONSTRAINT — kanonisches Vokabular aus Beat-Pass)
Du MUSST diese NPC-IDs mit EXAKT der gleichen Schreibweise materialisieren — keine Aliase. Du darfst zusätzliche NPCs erschaffen, aber die deklarierten müssen existieren.

${manifestNpcsBlock}

PFLICHT-STATUS-ÜBERGÄNGE aus Beat-Completion-Triggern (HARD CONSTRAINT — wirkt auf initialStatus!)
Die Beats verlangen, dass folgende NPCs während des Spiels einen bestimmten Status erreichen. Der \`initialStatus\` MUSS dramatisch entgegengesetzt zum Ziel-Status sein — sonst gibt es keinen Bogen zu spielen:
- Ziel "friendly" → initialStatus MUSS "neutral" oder "hostile" sein (NICHT bereits friendly).
- Ziel "hostile" → initialStatus MUSS "neutral" oder "friendly" sein.
- Ziel "defeated" → initialStatus MUSS "hostile" sein (Combat-Boss-Konvention).
- Ziel "neutral" → initialStatus MUSS "friendly" oder "hostile" sein.
${arcTargetsBlock}

VORHANDENE BUCH-CHARAKTERE (bookEntityId-Mapping — wenn passend, RE-USE!)
${charactersBlock}

BUCH-AUSSCHNITTE (für Konsistenz von Tonalität)
${excerptsBlock}

${ageGuidance}

${genreGuidance}

DESIGN-VORGABEN
- HARD CONSTRAINT — SPIELER-AUSSCHLUSS: Der Buch-Charakter mit Tag \`[PROTAGONIST — IST DER SPIELER, …]\` gehört NIE in deine NPC-Liste — er ist der Spieler-Charakter (playerSelf), nicht ein NPC. Wenn du seine \`bookEntityId\` oder seinen Namen als NPC ausgibst, baust du einen Duplikat-Fehler. Gilt auch wenn er in den Buch-Ausschnitten als Akteur vorkommt: spiegele seine Handlungen in der Spieler-Persona (build-self läuft separat), nicht durch einen NPC.
- NPCs: Helden + Nebencharaktere + Gegner (auch Combat-Beat-Opponents) — ABER NIE der Spieler.
- NPC-IDs sind beschreibende Slug-Strings nach Schema "npc_<name>" (Pflicht-IDs aus dem Manifest oben EXAKT übernehmen!). Verwende NIEMALS eine Buch-UUID als NPC-ID — Slug-Strings sind Pflicht.
- Wo Buch-Charaktere passen (außer Protagonist!): \`bookEntityId\` setzen (Avatar-Re-Use!)
- dialogueHints (EXAKTE Schreibweise: "dialogueHints", nicht "dialogiesHints" oder "dialogHints") auf Deutsch — kurzer Persönlichkeitssatz
- initialStatus: "friendly" | "neutral" | "hostile"
- Combat-Boss-NPCs (aus Beats mit \`opponentNpcId\`) gehören in den Cast mit initialStatus="hostile"

GIB STRIKT FOLGENDES JSON ZURÜCK (kein Markdown). Alle locale-records (name, role, dialogueHints) enthalten genau einen "de"-Key:
{
  "npcs": [
    {
      "id": "<dein_npc_slug>",
      "name": { "de": "..." },
      "role": { "de": "..." },
      "bookEntityId": "...optional...",
      "dialogueHints": { "de": "..." },
      "initialStatus": "friendly"
    }
  ]
}`
    : `${loreBlock}Design the cast (NPCs) for this adventure. Locations come in the next pass — you do NOT need to invent them here. Re-using existing book characters (full persona above) is required wherever dramaturgically feasible.

BEATS (which need this cast)
${beatSummary}

WORLD HINTS from beat pass: ${input.beatsResult.worldOutlineHints ?? '(none)'}

REQUIRED NPC MANIFEST (HARD CONSTRAINT — canonical vocabulary from beats pass)
You MUST use these NPC IDs with EXACTLY the spelling shown — no aliases. You may create ADDITIONAL NPCs on top, but the declared ones MUST exist.

${manifestNpcsBlock}

REQUIRED STATUS TRANSITIONS from beat-completion triggers (HARD CONSTRAINT — affects initialStatus!)
The beats require these NPCs to reach a specific status during play. The \`initialStatus\` MUST be dramatically opposite to the target status — otherwise there's no arc to play:
- target "friendly" → initialStatus MUST be "neutral" or "hostile" (NOT already friendly).
- target "hostile" → initialStatus MUST be "neutral" or "friendly".
- target "defeated" → initialStatus MUST be "hostile" (combat-boss convention).
- target "neutral" → initialStatus MUST be "friendly" or "hostile".
${arcTargetsBlock}

EXISTING BOOK CHARACTERS (bookEntityId mapping — RE-USE when fitting!)
${charactersBlock}

BOOK EXCERPTS (for tone consistency)
${excerptsBlock}

${ageGuidance}

${genreGuidance}

DESIGN CONSTRAINTS
- HARD CONSTRAINT — PLAYER EXCLUSION: The book character tagged \`[PROTAGONIST — IS THE PLAYER, …]\` MUST NOT appear in your NPC list — they are the player character (playerSelf), not an NPC. Emitting their \`bookEntityId\` or name as an NPC produces a duplicate bug. This applies even when the book excerpts show them acting: their actions become the player persona (built in a separate build-self pass), never an NPC.
- NPCs: heroes + supporting + opponents (incl. combat beat opponents) — but NEVER the player.
- NPC IDs are descriptive slug strings following "npc_<name>" (manifest IDs above MUST be reused verbatim!). NEVER use a book UUID as an NPC id — slug strings are required.
- Where book characters fit (except the protagonist!): set \`bookEntityId\` (avatar re-use!)
- dialogueHints (EXACT spelling: "dialogueHints", not "dialogiesHints" or "dialogHints") in English — short personality line
- initialStatus: "friendly" | "neutral" | "hostile"
- Combat-boss NPCs (from beats with \`opponentNpcId\`) belong in the cast with initialStatus="hostile"

RETURN STRICTLY THIS JSON (no markdown). All locale-records (name, role, dialogueHints) carry exactly one "en" key:
{
  "npcs": [
    {
      "id": "<your_npc_slug>",
      "name": { "en": "..." },
      "role": { "en": "..." },
      "bookEntityId": "...optional...",
      "dialogueHints": { "en": "..." },
      "initialStatus": "friendly"
    }
  ]
}`;
}
