/**
 * Adventure Mini-Games — Build-Prompt Guidance (DE)
 *
 * Builds the prompt sections that teach the build-LLM:
 *   1. Which mini-games are available for THIS adventure (pre-filtered pool)
 *   2. How to choose between kind:'minigame' (most DAREs) and kind:'dice'
 *      (max 1 per adventure, dramatic moment with recoveryOnFail)
 *   3. Class-C content requirements (deduction / insult-duel / voodoo-recipe)
 *   4. Mini-Game cap per adventure size
 *
 * Pool is filtered upstream via getAvailablePoolForAdventure() so we only
 * inject games that pass age + genre + (optional) combat-suitability.
 */

import type { MiniGameMetadata } from '@/lib/services/adventure/minigames/pool';
import type { AdventureSize } from '@/shared/types/adventure.types';
import type { MiniGameKind } from '@/shared/types/adventure.minigames.types';

function describePool(pool: readonly MiniGameMetadata[]): string {
  if (pool.length === 0) return '(keine — fallback auf reine Würfel-DAREs)';
  return pool
    .map((g) => {
      const c = g.contentClass === 'C' ? ' [Class C — braucht LLM-Inhalt]' : '';
      return `- "${g.kind}" (${g.skillType}${c}): ${g.description}\n    Wann: ${g.whenToUse}`;
    })
    .join('\n');
}

// Per-kind Class-C schema reminders. Rendered pool-filtered in
// `buildClassCContentDe` — so the LLM only sees required-field instructions
// for games it is actually allowed to pick. Previously all 12 Class-C blocks
// were hardcoded → the LLM regularly picked Class-C games outside the
// pre-filtered pool (e.g. contradiction-spotter in a mystery adventure
// whose manifest did not have enough facts for distractorFactIds.min(2)).
const CLASS_C_BLOCKS_DE: Partial<Record<MiniGameKind, string>> = {
  deduction: `  • "deduction": Spieler wählt aus 3 Hinweis-Texten den echten Fact.
      - correctFactId: existierender KnowledgeFact-ID aus dem Adventure (der Spieler MUSS ihn vor diesem Beat erhalten)
      - distractorTexts: GENAU 2 plausible-aber-falsche Alternativ-Texte (LocaleStrings)`,
  'insult-duel': `  • "insult-duel": Beleidigungsfechten mit N Schlagabtauschen (Monkey-Island-Stil).
      - exchanges: GENAU 3 Einträge bei easy, 5 bei medium, 7 bei hard
      - Pro Eintrag: { insult, correctCounter, distractors: [3 falsche Konter] }
      - Stil: trocken-witzig, geistreich; KEIN gemeines Mobbing, KEINE Beleidigungen unter der Gürtellinie`,
  'voodoo-recipe': `  • "voodoo-recipe": Spieler kombiniert 3 Items für ein kryptisches Rezept.
      - recipeDescription: 1-2 Sätze, kryptisch ("Etwas das stinkt, etwas das leuchtet, etwas von einem Toten")
      - correctItemIds: GENAU 3 Item-IDs aus der ITEMS-Liste oben, die der Spieler bis zum aktuellen Beat erreichen KANN (Reachability!)`,
  'spell-duel': `  • "spell-duel": Magier-Duell mit N Schlagabtauschen (analog insult-duel, aber Konter-Zauber-Logik).
      - exchanges: GENAU 3 Einträge bei easy, 5 bei medium, 7 bei hard
      - Pro Eintrag: { attack, correctCounter, distractors: [3 falsche Konter] }
      - Konter MUSS thematisch zur Attacke passen (Feuer-Zauber → Wasser-Konter, Schock → Schild, etc.)`,
  'swipe-judgement': `  • "swipe-judgement": Tinder-Swipe nach Regel.
      - rulePrompt: 1 klarer Satz, der erklärt was "passt" (z.B. "Wer Süßes aß, lügt.")
      - statements: GENAU 6 bei easy, 8 bei medium, 10 bei hard
      - Pro Eintrag: { text, matchesRule: bool }. Mix aus passenden + nicht-passenden Aussagen.`,
  'sequence-puzzle': `  • "sequence-puzzle": Drag-Sort der richtigen Reihenfolge.
      - prompt: 1 Satz Ziel ("Lenke die Wache ab")
      - steps: GENAU 4 bei easy, 5 bei medium, 6 bei hard. Pro Eintrag: { id, text }. Reihenfolge im Array = canonical (richtige) Reihenfolge.`,
  'liar-detector': `  • "liar-detector": 4 NPC-Aussagen, einer lügt.
      - prompt: 1 Satz Situation
      - npcs: TUPLE von genau 4. Pro Eintrag: { name, statement, isLiar }. EXAKT EINER hat isLiar=true.`,
  'reigns-decision': `  • "reigns-decision": 3-5 Swipe-Entscheidungen.
      - decisions: GENAU 3 bei easy, 4 bei medium, 5 bei hard
      - Pro Eintrag: { question, leftChoice, rightChoice, correctSide, outcomeText }. correctSide ist die "gute" Wahl.`,
  'mind-meld': `  • "mind-meld": Progressive Hinweise + Multiple-Choice.
      - prompt: 1 Satz Setup
      - hints: 3 Hinweise (vage → spezifisch) als Tuple
      - candidates: 4 Antwort-Optionen als Tuple
      - correctIndex: 0/1/2/3 — Index des richtigen Eintrags`,
  'code-wheel': `  • "code-wheel": 3 drehbare Symbol-Ringe mit Hint-Lyrik.
      - hintLyric: 1-2 kryptische Sätze, die den Code andeuten
      - rings: 3 Ringe. Pro Ring: { symbols: [4-12 LocaleString], correctIndex: int }`,
  'stress-meter': `  • "stress-meter": NPC-Monolog mit Lügen.
      - npcName: LocaleString
      - sentences: 5-10 Aussagen
      - liarIndices: 2 bei easy / 3 bei medium / 4 bei hard. Indizes in sentences[], die Lügen sind.`,
  'contradiction-spotter': `  • "contradiction-spotter": Widerspruchs-Beweis (Phoenix Wright Light).
      - npcClaim: NPC-Behauptung als 1 Satz
      - contradictingFactId: existierender KnowledgeFact-ID, der die Behauptung widerlegt
      - distractorFactIds: 2-3 weitere existierende Fact-IDs, die NICHT widersprechen`,
};

function buildClassCContentDe(pool: readonly MiniGameMetadata[]): string {
  const blocks = pool
    .filter((g) => g.contentClass === 'C')
    .map((g) => CLASS_C_BLOCKS_DE[g.kind])
    .filter((b): b is string => b !== undefined);
  if (blocks.length === 0) return '';
  return `CLASS-C-INHALT (NUR wenn du einen dieser Spiel-Typen wählst):

${blocks.join('\n\n')}
`;
}

// Per-kind JSON schema example (compact one-liners). These end up at the end
// of the output-format block in the prompt — they are the last thing the LLM
// sees before emitting JSON. Previously they were hardcoded and contained
// ALL 12 Class-C examples regardless of the pool — which led the LLM to
// pick kinds outside the pool. Pool-filtered via
// `buildClassCExamplesDe`.
const CLASS_C_EXAMPLES_DE: Partial<Record<MiniGameKind, string>> = {
  deduction:
    '- "minigame": { "kind": "deduction", "correctFactId": "fact_xyz", "distractorTexts": [{"de":"..."}, {"de":"..."}] }',
  'insult-duel':
    '- "minigame": { "kind": "insult-duel", "exchanges": [ { "insult":{"de":"..."}, "correctCounter":{"de":"..."}, "distractors":[{"de":"..."},{"de":"..."},{"de":"..."}] } /* Anzahl Einträge laut Slot-Tier */ ] }',
  'voodoo-recipe':
    '- "minigame": { "kind": "voodoo-recipe", "recipeDescription": {"de":"..."}, "correctItemIds": ["item_a","item_b","item_c"] }',
  'spell-duel':
    '- "minigame": { "kind": "spell-duel", "exchanges": [ { "attack":{"de":"..."}, "correctCounter":{"de":"..."}, "distractors":[{"de":"..."},{"de":"..."},{"de":"..."}] } /* Anzahl Einträge laut Slot-Tier */ ] }',
  'swipe-judgement':
    '- "minigame": { "kind": "swipe-judgement", "rulePrompt": {"de":"..."}, "statements": [ {"text":{"de":"..."},"matchesRule":true} /* Anzahl Einträge laut Slot-Tier */ ] }',
  'sequence-puzzle':
    '- "minigame": { "kind": "sequence-puzzle", "prompt": {"de":"Lenke die Wache ab"}, "steps": [ {"id":"s1","text":{"de":"..."}} /* Anzahl Einträge laut Slot-Tier, Reihenfolge im Array = canonical */ ] }',
  'liar-detector':
    '- "minigame": { "kind": "liar-detector", "prompt": {"de":"..."}, "npcs": [ {"name":{"de":"..."},"statement":{"de":"..."},"isLiar":false} /* EXAKT 4 */ ] }',
  'reigns-decision':
    '- "minigame": { "kind": "reigns-decision", "decisions": [ {"question":{"de":"..."},"leftChoice":{"de":"..."},"rightChoice":{"de":"..."},"correctSide":"left","outcomeText":{"de":"..."}} /* Anzahl Einträge laut Slot-Tier */ ] }',
  'mind-meld':
    '- "minigame": { "kind": "mind-meld", "prompt": {"de":"..."}, "hints": [{"de":"..."},{"de":"..."},{"de":"..."}], "candidates": [{"de":"..."},{"de":"..."},{"de":"..."},{"de":"..."}], "correctIndex": 0 }',
  'code-wheel':
    '- "minigame": { "kind": "code-wheel", "hintLyric": {"de":"..."}, "rings": [ {"symbols":[{"de":"..."},{"de":"..."},{"de":"..."},{"de":"..."}],"correctIndex":0} /* 3 Ringe */ ] }',
  'stress-meter':
    '- "minigame": { "kind": "stress-meter", "npcName": {"de":"..."}, "sentences": [{"de":"..."} /* 5-10 */], "liarIndices": [1,3 /* Anzahl laut Slot-Tier */] }',
  'contradiction-spotter':
    '- "minigame": { "kind": "contradiction-spotter", "npcClaim": {"de":"..."}, "contradictingFactId": "fact_xyz", "distractorFactIds": ["fact_a","fact_b"] }',
};

/**
 * Pool-aware compact JSON-Schema-Examples for the OUTPUT-FORMAT-BLOCK at
 * the end of build-dares + build-self prompts. Empty string when no
 * Class-C games are available — caller suppresses the whole block then.
 */
export function buildClassCExamplesDe(pool: readonly MiniGameMetadata[]): string {
  const lines = pool
    .filter((g) => g.contentClass === 'C')
    .map((g) => CLASS_C_EXAMPLES_DE[g.kind])
    .filter((l): l is string => l !== undefined);
  if (lines.length === 0) return '';
  return `CLASS-C Mini-Game Beispiele (Inhalt im \`minigame\`-Objekt einbauen — KEIN \`difficulty\` emitten; Content-Größe pro Slot siehe DARE-SLOT-PLAN oben):
${lines.join('\n')}`;
}

export function miniGameCapForSize(size: AdventureSize): { min: number; max: number } {
  return size === 'compact' ? { min: 2, max: 3 } : { min: 3, max: 4 };
}

export function getMiniGamesInteractableGuidanceDe(
  pool: readonly MiniGameMetadata[],
  size: AdventureSize,
): string {
  const cap = miniGameCapForSize(size);
  return `
DARE-SPARSAMKEIT (GRUNDREGEL — bevor du weiter liest!)
DAREs sind die SELTENEN dramatischen Höhepunkte des Adventures — KEIN Standard-Werkzeug. Die ALLERMEISTEN chain-Hotspots (≥ 80%) werden über \`useCombinations\` gelöst, NICHT über dare. Ein Adventure hat EXAKT ${cap.min}-${cap.max} mini-game-DAREs und HÖCHSTENS 1 dice-DARE im gesamten interactables[]-Array — egal wie viele Locations oder Beats. Wenn du gerade die 5. dare-DARE planst: STOPP, mach daraus eine useCombinations.

MINI-GAMES (Spielart-Wahl FÜR DAREs — kein "mehr DAREs"-Aufruf)
Wenn du dich FÜR eine DARE entscheidest, wähle EINE der beiden Spielarten:

  Variante (A) — wenn DARE, dann meistens: kind:"minigame"
    - Spieler löst eine kleine, klick-basierte Herausforderung im Frontend
    - Outcome (success/partial/fail) routet auf dieselben Branches wie früher der Würfel
    - Wähle EXAKT EINEN der nachfolgenden verfügbaren Spiel-Typen

  Variante (B) — DRAMATIK-MOMENT: kind:"dice"
    - Echter W6-Würfel mit Glücks-Element
    - PFLICHT: \`recoveryOnFail\` als OBJEKT mit Feld \`activatesInteractableIds\` (Array mit 2-4 Interactable-IDs aus dem selben Beat). Beispielform: \`"recoveryOnFail": { "activatesInteractableIds": ["ix_xxx", "ix_yyy"] }\`. NIEMALS recoveryOnFail direkt als Array schreiben — das schlägt Schema-Validierung fehl.
    - HARD CAP: nur EINE EINZIGE dice-DARE im gesamten Adventure (Spieler-Erlebnis: ein dramatischer Glücks-Moment, danach reine Skill-Spiele)

DICE-MOMENT setzen, wo dramatik passt — typisch im OBSTACLE oder CLIMAX. Wenn kein guter Moment existiert, lass die dice-DARE einfach weg (0 ist okay). NIEMALS mehr als 1.

ADVENTURE-WEITES MINI-GAME-CAP (HARD MAX = ${cap.max}, **KEIN MEHR**): GENAU ${cap.min}-${cap.max} mini-game-DAREs im gesamten interactables[]-Array — NICHT ${cap.max} pro Location, sondern ${cap.max} GESAMT für ALLE ${cap.max < 4 ? 'Locations' : 'Locations zusammen'}. Der Pipeline-Code droppt JEDE mini-game-DARE über ${cap.max} hinaus gnadenlos — und wenn die gedroppte DARE einen \`knowledgeGained\`- oder \`npcStatusChange\`-Event emittiert, der für eine Beat-Completion benötigt wird, wird das Adventure UNSPIELBAR und die Pipeline failed. Plane EXAKT ${cap.min}-${cap.max} Mini-Games an den dramatisch wichtigsten DARE-Stellen ein, der Rest der Hotspots bleibt OHNE DARE (es ist okay und sogar GEWÜNSCHT, dass die meisten Hotspots nur mit useCombinations + canned look ausgestattet sind). Wenn du mehr Reibung im Plot brauchst → mehr useCombinations, NICHT mehr DAREs.

VERFÜGBARER MINI-GAME-POOL (vorgefiltert nach Adventure-Genre + Alter):
${describePool(pool)}

REGELN PRO MINI-GAME:
- Wähle "kind" + Spiel-Typ aus dem Pool oben
- Emittiere KEIN \`difficulty\`-Feld — der Pipeline-Code setzt es deterministisch (siehe DARE-SLOT-PLAN im Prompt)
- onSuccess/onPartial/onFail bleiben wie immer — narration + events
- "narrativeHook" (OPTIONAL): kurze, atmosphärische Einleitung (1-2 Sätze) die VOR dem Spielstart angezeigt wird. Empfohlen bei Class-B-Spielen, weggelassen bei reinen Reflex-Spielen.
- VARIETY (gilt NUR innerhalb deiner ${cap.min}-${cap.max} DAREs, kein Aufruf zu mehr DAREs!): Falls du z.B. 4 mini-game-DAREs hast, sollten das 4 verschiedene Spiel-Typen sein — nicht 4× simon-says. Höchstens 2× derselbe Spiel-Typ. Diese Regel ist KEIN Argument, mehr DAREs einzubauen, um "Variety" zu rechtfertigen — der Cap von ${cap.max} steht über Variety.

${buildClassCContentDe(pool)}
WICHTIG: bei Class-A/B-Spielen (simon-says, pendulum-strike, number-cracker, wire-fix, frequency-scan, button-mash, imperius-resist, sword-parry, lockbox-dial, valve-pressure, rune-trace, stealth-step, pipe-routing, crank-pump, circuit-switches, wordle-cipher, whisper-listen) reicht NUR \`kind\` + optional \`narrativeHook\`. KEINE weiteren Felder, kein \`difficulty\` (Code setzt es). Der Code würfelt die spielspezifischen Werte (Sequenz-Reihenfolge, Code-Zahlen, Kabel-Mapping) deterministisch zur Spielzeit.

HOTSPOT-MARKER auch in narrativeHook + Class-C-Strings: nutze \`[[<id>|<text>]]\` wenn du Items/NPCs/Interactables erwähnst.
`.trim();
}

export function getMiniGamesCombatGuidanceDe(
  pool: readonly MiniGameMetadata[],
): string {
  if (pool.length === 0) return '';
  return `
COMBAT-MINI-GAMES (OPTIONAL — neu)
Für COMBAT-Beats kannst du ein \`combatMinigame\` setzen: pro Combat-Attempt spielt der Spieler dieses Spiel statt zu würfeln. Outcome (success/partial/fail) ersetzt den Würfel-Level.

VERFÜGBARE COMBAT-TAUGLICHE MINI-GAMES (vorgefiltert — NUR diese, KEINE anderen):
${describePool(pool)}

Format: { "kind": "<spiel-typ aus liste oben>" }
Emittiere KEIN \`difficulty\` — der Pipeline-Code setzt es per Code-Resolver gleich der beat.difficulty.
Optional + "narrativeHook" (LocaleString) bei Class B.

HARD CONSTRAINT — VERBOTEN bei combatMinigame:
- Class-C-Spiele (deduction / insult-duel / voodoo-recipe) sind NICHT für Combat. Sie tragen Per-DARE-Inhalt (Exchanges/Rezepte/Distractor-Hinweise), der pro Combat-Attempt nicht sinnvoll wiederholt. Verwende sie NUR als kind:"minigame" auf einem normalen Interactable-DARE, NICHT in combatMinigame.
- Wenn der gewünschte Game-Typ NICHT in der Liste oben steht: lass combatMinigame einfach weg, dann nimmt die Engine den klassischen W6-Würfel.

WANN benutzen: Wenn das Combat dramaturgisch zu einem schnellen Skill-Spiel passt (z.B. Pendulum-Strike gegen einen Schwertkämpfer, Simon-Says gegen Magie). Wenn nicht — weglassen.
`.trim();
}
