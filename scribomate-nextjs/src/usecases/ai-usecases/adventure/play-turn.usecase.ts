/**
 * Play Turn UseCase
 *
 * Per-turn LLM call. Receives compact session state + action context,
 * returns narration + structured events. Code validates everything,
 * dropped events get logged.
 *
 * Called by the /api/adventure/sessions/[sessionId]/turn route through
 * the turnEngine.LLMTurnCaller interface (which adapts shape).
 */
import { EntityCreatorBaseUseCase, BaseEntityCreatorRequest, type Locale } from '../base/entity-creator-base.usecase';
import { BaseAIResult } from '../base/scribomate-base-ai.usecase';
import { logger } from '@/lib/logging';
import type { UseCase } from '@/shared/config/usecase.config';
import {
  playTurnLLMOutputSchema,
  type PlayTurnLLMOutput,
} from '@/lib/api/schemas/adventure.schemas';
import type {
  AdventureSkeleton,
  AdventureSessionState,
  PlayerAction,
  AdventureBeat,
  AdventureEligibleAgeGroup,
} from '@/shared/types/adventure.types';
import type { DiceRoll } from '@/lib/services/adventure/diceRoller';
import { getPlayTurnAgeGuidanceDe } from '@/lib/ai/prompts/de/adventure/age-guidance';
import { getPlayTurnAgeGuidanceEn } from '@/lib/ai/prompts/en/adventure/age-guidance';
import { getPlayTurnGenreGuidanceDe } from '@/lib/ai/prompts/de/adventure/genre-guidance';
import { getPlayTurnGenreGuidanceEn } from '@/lib/ai/prompts/en/adventure/genre-guidance';
import { formatBookLoreFromSkeleton } from '@/lib/services/adventure/promptBlocks';

export interface PlayTurnPromptInput {
  skeleton: AdventureSkeleton;
  state: AdventureSessionState;
  action: PlayerAction;
  rolls: DiceRoll[];
  currentBeat: AdventureBeat | null;
  stuckHint: 0 | 1 | 2 | 3;
  /**
   * Set by the /move route when the player enters a previously-unvisited
   * location. The prompt-builder swaps to a movement-only mode: atmospheric
   * 2-3 sentence transition narration, NO events, no beat-completion, no
   * NPC-interaction. Re-visits skip the LLM entirely (code-only move).
   */
  isFirstVisitMove?: boolean;
  /**
   * Age group of the source book. Drives age-aware narration style
   * (sentence length, vocabulary, subtext). Optional for backward-compat
   * with older stubs/tests — falls through to GENERIC guidance when absent.
   */
  targetAgeGroup?: AdventureEligibleAgeGroup;
}

export interface PlayTurnRequest extends BaseEntityCreatorRequest {
  prompt: PlayTurnPromptInput;
  bookLanguage?: Locale;
}

export interface PlayTurnResult extends BaseAIResult {
  parsed: PlayTurnLLMOutput;
  generatedContent: string;
  model: string;
  usedPrompt: string;
  thinking?: string;
  inputTokens?: number;
  outputTokens?: number;
  costDollars?: number;
}

export class PlayTurnUseCase extends EntityCreatorBaseUseCase<
  PlayTurnRequest,
  PlayTurnResult
> {
  readonly useCase: UseCase = 'adventure-play-turn';

  protected getEntityName(): string {
    return 'adventure-play-turn';
  }

  protected getFallbackSystemMessage(locale: Locale): string {
    return locale === 'de'
      ? `Du bist ein erzählerischer Spielleiter eines kinderfreundlichen Adventures. Du beschreibst kurz und lebendig, was nach der Spieler-Aktion passiert. Du erzählst NUR — der Code verwaltet den Spielzustand (Inventar, NPC-Status, Wissen, Ortswechsel, Beat-Ende, Win/Loss). Du würfelst NIEMALS — Würfel-Ergebnisse werden dir vom Code mitgegeben. Du erfindest KEINE Items, die nicht in der bekannten Item-Liste stehen. Du orientierst dich an Age- und Genre-Guidance aus der Nutzer-Nachricht. WICHTIG: Bei Konflikten zwischen Age- und Genre-Guidance hat Age Priorität. Antworte strikt im vorgegebenen JSON-Format.`
      : `You are a narrative game-master for a kid-friendly adventure. Describe vividly and concisely what happens after the player action. You ONLY narrate — code manages game state (inventory, NPC status, knowledge, location change, beat end, win/loss). NEVER roll dice — roll results are given to you by code. NEVER invent items that are not in the known item list. Follow the Age- and Genre-Guidance in the user message. IMPORTANT: when Age- and Genre-Guidance conflict, Age takes priority. Respond strictly in the JSON schema.`;
  }

  protected formatUserMessage(input: PlayTurnPromptInput): string {
    return buildPlayTurnPrompt(input, this._currentLocale);
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string,
  ): PlayTurnResult {
    let parsed: PlayTurnLLMOutput = {
      narration: '',
    };

    try {
      const raw: unknown = JSON.parse(content);
      const result = playTurnLLMOutputSchema.safeParse(raw);
      if (!result.success) {
        this._lastParseError = `Schema validation failed: ${result.error.message}`;
        logger.error('[PlayTurn] schema validation failed', {
          context: this.constructor.name,
          metadata: { errors: result.error.issues.slice(0, 5), content: content.slice(0, 400) },
        });
      } else {
        parsed = result.data;
      }
    } catch (err) {
      this._lastParseError = `JSON parse failed: ${(err as Error).message}`;
      logger.error('[PlayTurn] JSON parse failed', {
        context: this.constructor.name,
        metadata: { err: (err as Error).message, content: content.slice(0, 400) },
      });
    }

    return {
      parsed,
      generatedContent: content,
      model: this.modelConfig.name,
      usedPrompt,
      thinking,
    };
  }
}

export const playTurnUseCase = new PlayTurnUseCase();

// ============================================================================
// Prompt builder
// ============================================================================

export function buildPlayTurnPrompt(input: PlayTurnPromptInput, locale: Locale): string {
  const { skeleton, state, action, rolls, currentBeat, stuckHint } = input;

  // First-visit-move branch: short atmospheric transition, no events.
  if (input.isFirstVisitMove) {
    return buildFirstVisitMovePrompt(input, locale);
  }

  const ageGuidance =
    locale === 'de'
      ? getPlayTurnAgeGuidanceDe(input.targetAgeGroup)
      : getPlayTurnAgeGuidanceEn(input.targetAgeGroup);

  const genreGuidance =
    locale === 'de'
      ? getPlayTurnGenreGuidanceDe(skeleton.adventureGenre)
      : getPlayTurnGenreGuidanceEn(skeleton.adventureGenre);

  const currentLocation = skeleton.locations.find(
    (l) => l.id === state.currentLocationId,
  );

  const inventoryList = state.inventory
    .map((id) => skeleton.items.find((i) => i.id === id))
    .filter(Boolean)
    .map((item) => `  - ${item!.id}: ${item!.name?.[locale] ?? item!.name?.de}`)
    .join('\n') || '  (leer)';

  // All items in the adventure world (including ones not yet in inventory) —
  // exposed so the LLM can mark them inline when NPC dialogue or beat
  // narration references them, even before the player has picked them up.
  // Inventory items are still listed separately above so the LLM knows
  // what the player is currently carrying.
  const inventorySet = new Set(state.inventory);
  const worldItemsList = skeleton.items.length
    ? skeleton.items
        .map((it) => {
          const name = it.name?.[locale] ?? it.name?.de;
          const carried = inventorySet.has(it.id) ? ' (im Inventar)' : '';
          return `  - ${it.id}: ${name}${carried}`;
        })
        .join('\n')
    : '  (keine)';

  const knowledgeList =
    state.knowledgeGained.length === 0
      ? '  (nichts entdeckt)'
      : state.knowledgeGained
          .map((k) => `  - ${k.id}: ${k.summary?.[locale] ?? k.summary?.de}`)
          .join('\n');

  // Live NPC status takes precedence over the build-time initialStatus —
  // beat-driven status flips (npcStatusChange events) only appear in
  // state.npcStatuses, never in the skeleton. Without this signal the LLM
  // narrates a now-friendly NPC as if still hostile (and vice versa).
  // dialogueHints is the cast-pass's per-NPC voice brief; surfacing it here
  // is the only way each NPC keeps a distinct speaking style across turns.
  const npcLine = (npc: (typeof skeleton.npcs)[number]): string => {
    const name = npc.name?.[locale] ?? npc.name?.de;
    const role = npc.role?.[locale] ?? npc.role?.de;
    const liveStatus = state.npcStatuses?.[npc.id] ?? npc.initialStatus;
    const statusTag = liveStatus ? ` [${liveStatus}]` : '';
    const hint = npc.dialogueHints?.[locale] ?? npc.dialogueHints?.de;
    const voice = hint ? ` — voice: ${hint}` : '';
    return `  - ${npc.id}: ${name} (${role})${statusTag}${voice}`;
  };

  const npcsHere =
    currentLocation?.npcIds
      .map((id) => skeleton.npcs.find((n) => n.id === id))
      .filter((n): n is NonNullable<typeof n> => Boolean(n))
      .map(npcLine)
      .join('\n') ?? '  (keine)';

  // Split interactables in this location into discovered vs undiscovered
  // so the LLM can pace the "Umsehen" ("look around") reveal (LOOK without
  // target) — reveal ONE undiscovered hotspot per click.
  const discoveredHere = new Set(
    state.discoveredInteractables[state.currentLocationId] ?? [],
  );
  const undiscoveredInteractables = (currentLocation?.interactables ?? [])
    .filter((ix) => !discoveredHere.has(ix.id));
  const discoveredInteractables = (currentLocation?.interactables ?? [])
    .filter((ix) => discoveredHere.has(ix.id));

  const undiscoveredList = undiscoveredInteractables.length
    ? undiscoveredInteractables
        .map((ix) => `  - ${ix.id}: ${ix.name?.[locale] ?? ix.name?.de}`)
        .join('\n')
    : '  (keine — alle Hotspots dieser Location sind dem Spieler bereits bekannt)';
  const discoveredList = discoveredInteractables.length
    ? discoveredInteractables
        .map((ix) => `  - ${ix.id}: ${ix.name?.[locale] ?? ix.name?.de}`)
        .join('\n')
    : '  (noch keine)';

  const interactablesHere =
    currentLocation?.interactables
      .map(
        (ix) =>
          `  - ${ix.id}: ${ix.name?.[locale] ?? ix.name?.de}`,
      )
      .join('\n') ?? '  (keine)';

  const connections =
    currentLocation?.connectionIds.join(', ') || '(keine)';

  const beatSummary = currentBeat
    ? `${currentBeat.id}. ${currentBeat.type} — "${
        currentBeat.title?.[locale] ?? currentBeat.title?.de
      }"\n   summary: ${
        currentBeat.summary?.[locale] ?? currentBeat.summary?.de ?? ''
      }\n   completionCriteria: ${currentBeat.completionCriteria}`
    : '(kein Beat aktiv)';

  // Other NPCs in the world (not at the current location) — useful so the
  // LLM knows the full cast and can mention them by name when narratively
  // appropriate without inventing strangers.
  const presentNpcIds = new Set(currentLocation?.npcIds ?? []);
  const otherNpcs =
    skeleton.npcs
      .filter((n) => !presentNpcIds.has(n.id))
      .map(npcLine)
      .join('\n') || '  (keine)';

  // Beat-chain overview so the LLM can foreshadow / reference what's coming.
  const beatChain = skeleton.beats
    .map(
      (b) =>
        `  ${b.id === skeleton.startBeatId ? '*' : ' '}${b.id}. ${b.type} — ${
          b.title?.[locale] ?? b.title?.de
        }`,
    )
    .join('\n');

  const themesList = skeleton.themes?.length
    ? skeleton.themes.join(', ')
    : '(keine)';

  const rollsSummary = rolls.length
    ? rolls
        .map(
          (r) =>
            `- Würfel (${r.difficulty}): raw=${r.raw} → ${r.level}`,
        )
        .join('\n')
    : '(kein Würfelwurf in dieser Aktion)';

  const stuckHintText =
    stuckHint === 0
      ? '(kein Hinweis nötig)'
      : stuckHint === 1
        ? 'Spieler hängt seit ein paar Runden — lass einen sanften Hinweis fallen.'
        : stuckHint === 2
          ? 'Spieler hängt deutlich — ein NPC sollte aktiv eingreifen oder etwas Auffälliges passiert.'
          : 'Spieler hängt sehr lange — schubse ihn klar in Richtung Lösung, ohne ihm den Erfolg zu schenken.';

  const recentLog =
    state.turnLog
      .slice(-5)
      .map((e, i) => `T${e.turnNumber} [${e.verb}]: ${e.narrationSnippet}`)
      .join('\n') || '(noch keine vorherigen Runden)';

  const loreBlock = formatBookLoreFromSkeleton(skeleton.bookLore, locale);
  const loreHeader = loreBlock ? `${loreBlock}\n\n` : '';

  // Resolve actual player-self name once so the marker-example in Rule 5d
  // matches the SPIELER-CHARAKTER (player character) block above (no hardcoded "Marit" leak).
  // 'Mira' as a neutral fallback when skeleton.playerSelf.name is missing —
  // an LLM-Worked-Example placeholder that does not collide with any
  // entity in well-formed skeletons.
  const playerName =
    skeleton.playerSelf.name?.[locale] ??
    skeleton.playerSelf.name?.de ??
    skeleton.playerSelf.name?.en ??
    'Mira';

  return locale === 'de'
    ? `${loreHeader}Du erzählst was passiert, nachdem der Spieler folgende Aktion ausgeführt hat. Die BUCH-WELT oben ist ausschließlich Quelle für **Persona, NPC-Stimmen, Tonalität und Sprachstil** — NICHT für räumliche oder Inventar-Fakten. Wo ein NPC, Item oder Ort gerade ist, was der Spieler dabei hat und welche Beat-Stufe gilt, steht UNTEN im ADVENTURE-KONTEXT. Bei jedem Widerspruch zwischen BUCH-WELT und ADVENTURE-KONTEXT gewinnt der ADVENTURE-KONTEXT.

ADVENTURE-KONTEXT
- Genre: ${skeleton.adventureGenre}
- Themen: ${themesList}
- Win-Bedingung: ${skeleton.winCondition?.[locale] ?? skeleton.winCondition?.de ?? '?'}
- Fail-Bedingung: ${skeleton.failCondition?.[locale] ?? skeleton.failCondition?.de ?? '?'}

BEAT-FAHRPLAN (* = Start-Beat)
${beatChain}

AKTION
- Verb: ${action.verb}
- Target: ${action.targetId ?? '(kein Ziel)'}
- Sekundär-Target: ${action.secondaryTargetId ?? '-'}

WÜRFEL-ERGEBNISSE (vom Code gewürfelt, NICHT neu würfeln!)
${rollsSummary}

AKTUELLER BEAT
${beatSummary}

PACING-HINT
${stuckHintText}

SPIELER-CHARAKTER
- Name: ${skeleton.playerSelf.name?.[locale] ?? skeleton.playerSelf.name?.de ?? 'Du'}
- id für Inline-Marker: \`__player_self__\`

ORT
- Aktuell: ${currentLocation?.id} — ${currentLocation?.name?.[locale] ?? currentLocation?.name?.de}
- Beschreibung: ${currentLocation?.description?.[locale] ?? currentLocation?.description?.de}
- Anwesende NPCs:
${npcsHere}
- Interactables (alle in dieser Location):
${interactablesHere}
- BEREITS ENTDECKT (Spieler hat sie schon gesehen):
${discoveredList}
- NOCH UNENTDECKT (für Umsehen-Reveal verfügbar):
${undiscoveredList}
- Verbindungen zu: ${connections}

WEITERE NPCS IN DER WELT (nicht hier anwesend, aber zur Welt gehörend)
${otherNpcs}

INVENTAR
${inventoryList}

ALLE ITEMS DER ADVENTURE-WELT (für Inline-Marker — auch Items, die noch nicht aufgehoben wurden)
${worldItemsList}

WISSEN
${knowledgeList}

LETZTE TURNS (Kontext)
${recentLog}

${ageGuidance}

${genreGuidance}

REGELN
1. PERSPEKTIVE & UMFANG: Erzähle 1-3 Sätze, lebendig, kinderfreundlich, IMMER in **zweiter Person** ("Du tust X", "Du siehst Y", "in deiner Tasche"). Tonalität + Satzlänge folgen den Altersvorgaben oben. Die in der BUCH-WELT angegebene Erzählperspektive (z.B. "Erste Person Singular aus Sicht von Bodo") gilt AUSSCHLIESSLICH für NPC-Stimmen, Dialog-Tonalität und Sprachstil — NICHT für die Erzähler-Stimme. Auch wenn das Quell-Buch im Ich-Modus geschrieben ist: Im Adventure bist du der Spielleiter, der Spieler ist "du". NIEMALS "ich zische / in meiner Tasche / ich greife" — IMMER "du zischst / in deiner Tasche / du greifst".
2. STATE-AUTORITÄT (HARD CONSTRAINT — vor allen anderen Regeln gültig): Der ADVENTURE-KONTEXT (ORT, Anwesende NPCs, INVENTAR, WISSEN, BEREITS ENTDECKT, aktueller Beat) ist die ALLEINIGE Wahrheit über räumliche Fakten, Besitz und Status. Die BUCH-WELT liefert NUR Persona, Stimmen, Tonalität und Sprachstil — NIE räumliche/Besitz-Aussagen. Wenn die BUCH-WELT behauptet "NPC X vibriert in der Tasche", "Y schleicht in die Backstube", "Z hält ein Klemmbrett", und der ADVENTURE-KONTEXT das NICHT bestätigt, ignoriere die Buch-Aussage VOLLSTÄNDIG — auch wenn sie im Buch wiederholt vorkommt. Konkretes Schema, das du IMMER prüfst, bevor du einen Satz schreibst:
   • Ist NPC im "Anwesende NPCs"-Block UND nicht im INVENTAR → er ist AM ORT, NIEMALS "in deiner Tasche / auf deiner Schulter / an deiner Hand".
   • Ist NPC NICHT im "Anwesende NPCs"-Block der aktuellen Location → er ist NICHT hier, lass ihn weg oder erwähne ihn nur als Erinnerung/Gedanke.
   • Ist Item NICHT im INVENTAR → der Spieler hält es nicht, kein "du ziehst das X aus der Tasche".
   • Beispiel-Verstoß (NICHT machen!): Buch sagt "Begleiter vibriert in der Schürzentasche", aber Anwesende NPCs listet ihn am Ort und INVENTAR enthält ihn nicht → Buch-Aussage IGNORIEREN. Korrekt: "Die Waage neben dir wackelt aufgeregt", NICHT "die Waage in deiner Tasche vibriert".
3. Würfle NIE selbst. Wenn ein Wurf nötig wäre, hast du ihn oben schon.
4. Du erzählst NUR. State-Änderungen (Inventar, NPC-Status, Wissen, Ortswechsel, Beat-Ende, Win/Loss) erledigt die Engine basierend auf der Spieler-Interaktion mit Hotspots/Items/NPCs im Skeleton. Wenn deine Narration impliziert, dass sich etwas Größeres ändert (NPC freundet sich an, Geheimnis gelüftet), beschreib es als sanfte Geste — die Engine flippt den State nur, wenn der Spieler die passende Aktion gegen ein Skeleton-Element ausgeführt hat. Emittiere KEINE strukturellen Events.
5. ANKLICKBARKEIT (HARD CONSTRAINT — Pflicht für JEDE namentliche Erwähnung):
   a) Markiere JEDEN NPC, Item, Interactable ODER den Spieler-Charakter, den du in der Narration namentlich nennst, INLINE im Text mit \`[[<id>|<angezeigter Text>]]\`. JEDE Erwähnung — auch wenn das Wort kurz ist ("Schlüssel"), auch wenn die Entity bereits zuvor genannt wurde, auch wenn sie aus dem Inventar kommt.
   b) Beispiel NPC: \`[[fidibus_der_drache|Fidibus]] hüpft auf den Tisch.\`
   c) Beispiel Item (Kurzform!): \`Du steckst den [[item_alter_schluessel|Schlüssel]] ins Schloss.\`
   d) Beispiel Spieler-Charakter (wenn du ihn namentlich nennst): \`[[__player_self__|${playerName}]] atmet tief durch.\` — wenn du "du" / "dich" / "dir" schreibst, BRAUCHST du KEINEN Marker. **AUSNAHME: Wenn das Verb LOOK ist und das Target \`__player_self__\` (Spieler betrachtet sich selbst), MUSST du den Spielernamen mindestens einmal markiert nennen — z.B. \`[[__player_self__|${playerName}]] atmet tief durch.\` In den Folgesätzen darfst du wieder "du" verwenden, aber der Marker muss mindestens einmal in der Narration auftauchen.**
   e) Erlaubte IDs: NPC.id + Item.id + Interactable.id aus den CONTEXT-Blöcken oben + \`__player_self__\` für den Spieler-Charakter.
   f) **NIE Locations inline markieren oder als Output-Feld emittieren** — Locations sind keine Hotspots im Text. "Neuer Weg:"-Pills für neu freigeschaltete Locations werden deterministisch von der Engine berechnet (aus dem Beat-Gate-Diff), nicht von dir. Wenn du eine Location atmosphärisch andeutest ("in der Ferne siehst du eine Burg"), schreib den Satz einfach — kein Marker, kein Output-Feld.
   g) **NIE Entities erfinden** — wenn ein "Kamin", "Tisch" etc. NICHT in den Interactables/Items/NPCs gelistet ist, NENN ihn nicht namentlich oder beschreibe ihn unverbindlich ("ein warmes Möbelstück"). Nur explizit gelistete Entities dürfen erwähnt werden.
   h) Der angezeigte Text ist die natürliche deutsche Wortform — beliebig dekliniert, mit oder ohne Artikel. ABER: das Kern-Substantiv der Entity bleibt erhalten. "altes Tagebuch" → "altes Tagebuch" oder "verstaubtes Tagebuch", NIE "altes Buch" (Tagebuch ≠ Buch). Bedeutungs-verändernde Verkürzungen sind verboten.
   i) Auch INDIREKTE Beschreibungen einer bekannten Entity MÜSSEN markiert werden.
      ✗ FALSCH: "Er öffnet die Hand und ein goldenes Schmuckstück glänzt darin."
         (Schmuckstück = item_amulett aus den CONTEXT-Listen, aber NICHT markiert → Spieler kann nicht klicken)
      ✓ RICHTIG: "Er öffnet die Hand und ein [[item_amulett|goldenes Schmuckstück]] glänzt darin."
      Faustregel: Sobald ein Substantiv eine Entity aus den CONTEXT-Listen meint —
      egal wie indirekt die Wortwahl ("Schatz", "Ding", "Geschenk", "der Kleine") —
      gehört der zugehörige \`[[id|wortform]]\`-Marker drum. Markiere auch wenn das
      Substantiv im Genitiv, Dativ oder als Akkusativ-Objekt steht.
6. UMSEHEN-REVEAL: Wenn das Verb "LOOK" ist und Target leer (Spieler will sich umsehen), enthülle GENAU EINEN noch unentdeckten Hotspot (aus der UNENTDECKT-Liste oben). Erzähle in 2-3 Sätzen, wie der Spieler ihn bemerkt — und markiere ihn inline mit \`[[<id>|<angezeigter Text>]]\`. Wenn die UNENTDECKT-Liste leer ist, erkläre dem Spieler in 1-2 Sätzen, dass er bereits alle Winkel kennt — kein Marker nötig.
7. SELBST-PRÜFUNG vor Antwort (DOPPELT, beide Stufen nicht-optional): Bevor du dein JSON absendest, gehe deine Narration mental Wort für Wort durch.
   a) MARKER-CHECK: Für JEDES Substantiv das ein Item / NPC / Interactable bezeichnen könnte — auch indirekt — frage: "Steht das in den CONTEXT-Listen?" Falls ja, MUSS ein \`[[id|wortform]]\`-Marker drum.
   b) SPATIAL-CHECK (gegen REGEL 2): Für JEDE räumliche/Besitz-Aussage in deinem Satz — Präpositionalphrasen wie "in deiner Tasche / auf deiner Schulter / in deiner Hand / an deiner Seite", aber auch "schleicht zu X / hält Y / sitzt auf Z" — frage: "Bestätigt der ADVENTURE-KONTEXT das? Steht der NPC im 'Anwesende NPCs'-Block UND nicht im INVENTAR? Ist das Item im INVENTAR?" Falls NEIN: Satz umformulieren oder Aussage streichen. Buch-Welt-Wiederholungen sind KEIN Beleg.

ANTWORTE STRIKT IM JSON-FORMAT (kein Markdown, kein zusätzlicher Text, KEINE weiteren Felder):
{ "narration": "Du klopfst an die [[alte_holztuer|alte Holztür]] und sie knarrt leise." }`
    : `${loreHeader}Narrate what happens after the player's action. The BOOK WORLD above is the sole source for **persona, NPC voices, tone and linguistic style** — NOT for spatial or inventory facts. Where an NPC, item or place currently is, what the player carries, and which beat is active is defined BELOW in the ADVENTURE CONTEXT. Whenever BOOK WORLD and ADVENTURE CONTEXT disagree, the ADVENTURE CONTEXT wins.

ADVENTURE CONTEXT
- Genre: ${skeleton.adventureGenre}
- Themes: ${themesList}
- Win condition: ${skeleton.winCondition?.[locale] ?? skeleton.winCondition?.en ?? '?'}
- Fail condition: ${skeleton.failCondition?.[locale] ?? skeleton.failCondition?.en ?? '?'}

BEAT ROADMAP (* = start beat)
${beatChain}

ACTION
- Verb: ${action.verb}
- Target: ${action.targetId ?? '(none)'}
- Secondary target: ${action.secondaryTargetId ?? '-'}

DICE ROLLS (rolled by code, do NOT re-roll!)
${rollsSummary}

CURRENT BEAT
${beatSummary}

PACING HINT
${stuckHintText}

PLAYER CHARACTER
- Name: ${skeleton.playerSelf.name?.[locale] ?? skeleton.playerSelf.name?.en ?? 'You'}
- id for inline marker: \`__player_self__\`

LOCATION
- Current: ${currentLocation?.id} — ${currentLocation?.name?.[locale] ?? currentLocation?.name?.en}
- Description: ${currentLocation?.description?.[locale] ?? currentLocation?.description?.en}
- NPCs present:
${npcsHere}
- Interactables (alle in dieser Location):
${interactablesHere}
- BEREITS ENTDECKT (Spieler hat sie schon gesehen):
${discoveredList}
- NOCH UNENTDECKT (für Umsehen-Reveal verfügbar):
${undiscoveredList}
- Connected locations: ${connections}

OTHER NPCS IN THE WORLD (not here, but part of the cast)
${otherNpcs}

INVENTORY
${inventoryList}

ALL ITEMS IN THE ADVENTURE WORLD (for inline markers — including items not yet picked up)
${worldItemsList}

KNOWLEDGE
${knowledgeList}

RECENT TURNS
${recentLog}

${ageGuidance}

${genreGuidance}

RULES
1. PERSPECTIVE & LENGTH: Narrate 1-3 sentences, vivid, kid-friendly, ALWAYS in **second person** ("You do X", "you see Y", "in your pocket"). Tone + sentence length follow the age guidance above. The narrative perspective stated in the BOOK WORLD (e.g. "first person singular from Bodo's point of view") applies ONLY to NPC voices, dialogue tone and linguistic style — NOT to the narrator voice. Even if the source book is written in first person: in the adventure you are the game master, the player is "you". NEVER "I hiss / in my pocket / I grab" — ALWAYS "you hiss / in your pocket / you grab".
2. STATE AUTHORITY (HARD CONSTRAINT — overrides every other rule): The ADVENTURE CONTEXT (LOCATION, NPCs present, INVENTORY, KNOWLEDGE, ALREADY DISCOVERED, current beat) is the SOLE source of truth for spatial facts, possession and status. The BOOK WORLD only supplies persona, voices, tone and linguistic style — NEVER spatial/possession claims. If the BOOK WORLD asserts "NPC X is vibrating in the pocket", "Y sneaks into the bakery", "Z holds a clipboard", and the ADVENTURE CONTEXT does NOT confirm it, ignore the book statement ENTIRELY — even if it appears repeatedly in the book. Concrete schema to check BEFORE writing any sentence:
   • NPC listed in "NPCs present" AND not in INVENTORY → they are AT THE LOCATION, NEVER "in your pocket / on your shoulder / in your hand".
   • NPC NOT in the current location's "NPCs present" block → they are NOT here; omit them or mention only as memory/thought.
   • Item NOT in INVENTORY → the player is not holding it, no "you pull the X from your pocket".
   • Example violation (DO NOT write!): book says "companion vibrates in the apron pocket", but NPCs present lists him at the location and INVENTORY does not contain him → IGNORE the book statement. Correct: "the scales next to you wobble excitedly", NOT "the scales in your pocket vibrate".
3. NEVER roll. If a roll is needed, code has provided it above.
4. You ONLY narrate. State changes (inventory, NPC status, knowledge, location change, beat end, win/loss) are handled by the engine based on the player's interaction with hotspots/items/NPCs in the skeleton. If your narration implies a larger change (NPC becomes friendly, secret revealed), describe it as a soft gesture — the engine only flips state when the player has performed the matching action against a skeleton element. Do NOT emit structural events.
5. CLICKABILITY (HARD CONSTRAINT — required for EVERY named mention):
   a) Mark every NPC, item, interactable, OR the player character you name in narration INLINE with \`[[<id>|<display text>]]\`. EVERY mention — even short forms ("key"), even when the entity was already named earlier, even when it comes from inventory.
   b) Example NPC: \`[[fidibus_dragon|Fidibus]] jumps onto the table.\`
   c) Example item (short form!): \`You slide the [[item_old_key|key]] into the lock.\`
   d) Example player character (when named): \`[[__player_self__|${playerName}]] takes a deep breath.\` — if you write "you" / "your", NO marker needed. **EXCEPTION: When the verb is LOOK and the target is \`__player_self__\` (player looks at themselves), you MUST mention the player name marked at least once — e.g. \`[[__player_self__|${playerName}]] takes a deep breath.\` Subsequent sentences may use "you" again, but the marker must appear at least once in the narration.**
   e) Allowed IDs: NPC.id + Item.id + Interactable.id from the CONTEXT blocks above + \`__player_self__\` for the player character.
   f) **NEVER mark locations inline or emit them as an output field** — locations are not text hotspots. "New route:"-pills for freshly unlocked locations are computed deterministically by the engine (from the beat-gate diff), not by you. If you hint at a distant location atmospherically ("you spot a castle far away"), just write the sentence — no marker, no output field.
   g) **NEVER invent entities** — if a "fireplace", "table", etc. is NOT in the Interactables/Items/NPCs list, don't name it specifically or describe it vaguely ("a warm piece of furniture"). Only explicitly listed entities may be named.
   h) Display text is the natural English word form — any article, declension, or modifier is fine. BUT: the head noun of the entity must be preserved. "old diary" → "old diary" or "dusty diary", NEVER "old book" (diary ≠ book). Meaning-changing shortenings are forbidden.
   i) INDIRECT references to a known entity MUST also be marked.
      ✗ WRONG: "He opens his hand and a golden trinket glimmers in his palm."
         (trinket = item_amulet from the CONTEXT lists, but NOT marked → player can't click)
      ✓ RIGHT: "He opens his hand and a [[item_amulet|golden trinket]] glimmers in his palm."
      Rule of thumb: as soon as a noun stands for an entity in the CONTEXT lists —
      no matter how indirect the wording ("treasure", "thing", "gift", "the little one") —
      wrap it with the matching \`[[id|wording]]\` marker. Mark it even when the
      noun appears as a possessive, indirect object, or in a prepositional phrase.
6. LOOK-AROUND REVEAL: When the verb is "LOOK" and the target is empty (player wants to look around), reveal EXACTLY ONE undiscovered hotspot (from the UNDISCOVERED list above). Describe in 2-3 sentences how the player notices it, and mark it inline with \`[[<id>|<display text>]]\`. If the UNDISCOVERED list is empty, tell the player in 1-2 sentences that they know every corner already — no marker needed.
7. SELF-CHECK before answering (TWO stages, both non-optional): Before you emit the JSON, walk through your narration mentally word by word.
   a) MARKER CHECK: For EVERY noun that could denote an item / NPC / interactable — including indirect wording — ask: "is it in the CONTEXT lists?" If yes, it MUST carry a \`[[id|wording]]\` marker.
   b) SPATIAL CHECK (against RULE 2): For EVERY spatial/possession claim in your sentence — prepositional phrases like "in your pocket / on your shoulder / in your hand / at your side", but also "sneaks to X / holds Y / sits on Z" — ask: "does the ADVENTURE CONTEXT confirm this? Is the NPC in the 'NPCs present' block AND not in INVENTORY? Is the item in INVENTORY?" If NO: rephrase the sentence or drop the claim. Repetitions in the BOOK WORLD are NOT evidence.

RESPOND STRICTLY IN JSON (no markdown, no extra text, NO additional fields):
{ "narration": "You knock on the [[old_wooden_door|old wooden door]] and it creaks softly." }`;
}

/**
 * Prompt for the first time the player enters a location. Pure
 * atmosphere — 2-3 sentence transition, no events, no beat progression.
 * Subsequent visits to the same location are code-only (no LLM call at all).
 */
function buildFirstVisitMovePrompt(
  input: PlayTurnPromptInput,
  locale: Locale,
): string {
  const { skeleton, state, action } = input;
  const from = skeleton.locations.find((l) => l.id === state.currentLocationId);
  const to = skeleton.locations.find((l) => l.id === action.targetId);
  if (!to) {
    // Defensive — caller is supposed to validate this. Fall through with a
    // minimal prompt that won't break the parser.
    return locale === 'de'
      ? 'Beschreibe einen kurzen Ortswechsel. Antworte JSON: { "narration": "..." }'
      : 'Describe a brief transition. Respond JSON: { "narration": "..." }';
  }

  const ageGuidance =
    locale === 'de'
      ? getPlayTurnAgeGuidanceDe(input.targetAgeGroup)
      : getPlayTurnAgeGuidanceEn(input.targetAgeGroup);

  const genreGuidance =
    locale === 'de'
      ? getPlayTurnGenreGuidanceDe(skeleton.adventureGenre)
      : getPlayTurnGenreGuidanceEn(skeleton.adventureGenre);

  return locale === 'de'
    ? `Der Spieler betritt zum ERSTEN MAL einen neuen Ort. Erzähle den Übergang.

VON
- ${from?.id ?? '?'}: "${from?.name?.[locale] ?? from?.name?.de ?? '?'}"

ZU
- ${to.id}: "${to.name?.[locale] ?? to.name?.de ?? '?'}"
- Beschreibung: ${to.description?.[locale] ?? to.description?.de ?? ''}
- Biome: ${to.biome}
- Anwesende NPCs: ${to.npcIds.length === 0
        ? '(niemand)'
        : to.npcIds
            .map((id) => skeleton.npcs.find((n) => n.id === id))
            .filter(Boolean)
            .map((n) => n!.name?.[locale] ?? n!.name?.de)
            .join(', ')}

${ageGuidance}

${genreGuidance}

REGELN
1. Erzähle 2-3 Sätze, atmosphärisch, kinderfreundlich. Stil + Wortwahl folgen den Altersvorgaben oben.
2. Beschreibe NUR den Übergang + den ersten Eindruck am neuen Ort.
3. KEINE Items aufheben, KEINE Dialoge führen, KEINEN Beat-Fortschritt machen.

ANTWORTE STRIKT IM JSON-FORMAT (kein Markdown, KEINE weiteren Felder):
{ "narration": "..." }`
    : `The player enters a new location for the FIRST TIME. Narrate the transition.

FROM
- ${from?.id ?? '?'}: "${from?.name?.[locale] ?? from?.name?.en ?? '?'}"

TO
- ${to.id}: "${to.name?.[locale] ?? to.name?.en ?? '?'}"
- Description: ${to.description?.[locale] ?? to.description?.en ?? ''}
- Biome: ${to.biome}
- NPCs present: ${to.npcIds.length === 0
        ? '(none)'
        : to.npcIds
            .map((id) => skeleton.npcs.find((n) => n.id === id))
            .filter(Boolean)
            .map((n) => n!.name?.[locale] ?? n!.name?.en)
            .join(', ')}

${ageGuidance}

${genreGuidance}

RULES
1. Narrate 2-3 sentences, atmospheric, kid-friendly. Style + vocabulary follow the age guidance above.
2. Describe ONLY the transition + first impression at the new place.
3. NO item pickups, NO dialogue, NO beat progression.

RESPOND STRICTLY IN JSON (no markdown, NO additional fields):
{ "narration": "..." }`;
}
