/**
 * Adventure Mini-Games — Build-Prompt Guidance (EN)
 *
 * Mirror of the DE version. See de/adventure/minigames-guidance.ts for
 * design notes.
 */

import type { MiniGameMetadata } from '@/lib/services/adventure/minigames/pool';
import type { AdventureSize } from '@/shared/types/adventure.types';
import type { MiniGameKind } from '@/shared/types/adventure.minigames.types';

function describePool(pool: readonly MiniGameMetadata[]): string {
  if (pool.length === 0) return '(none — fall back to pure dice DAREs)';
  return pool
    .map((g) => {
      const c = g.contentClass === 'C' ? ' [Class C — needs LLM content]' : '';
      return `- "${g.kind}" (${g.skillType}${c}): ${g.description}\n    When: ${g.whenToUse}`;
    })
    .join('\n');
}

// Per-kind Class-C schema reminders. Pool-filtered render order in
// `buildClassCContentEn` so the LLM only sees mandatory-field guidance for
// games it is actually allowed to pick. Previously all 12 Class-C blocks
// were hardcoded → the LLM regularly chose Class-C games outside the
// pre-filtered pool (e.g. contradiction-spotter in a mystery whose manifest
// did not have enough facts for distractorFactIds.min(2)).
const CLASS_C_BLOCKS_EN: Partial<Record<MiniGameKind, string>> = {
  deduction: `  • "deduction": player picks the real clue text among 3 candidates.
      - correctFactId: existing KnowledgeFact-ID from the adventure (player MUST gain it before this beat)
      - distractorTexts: EXACTLY 2 plausible-but-wrong alternative texts (LocaleStrings)`,
  'insult-duel': `  • "insult-duel": insult-fencing with N exchanges (Monkey-Island-style).
      - exchanges: EXACTLY 3 entries on easy, 5 on medium, 7 on hard
      - Each entry: { insult, correctCounter, distractors: [3 wrong comebacks] }
      - Tone: dry-witty, clever; NO mean-spirited bullying, NO below-the-belt insults`,
  'voodoo-recipe': `  • "voodoo-recipe": player combines 3 items for a cryptic recipe.
      - recipeDescription: 1-2 sentences, cryptic ("something that stinks, something that glows, something from the dead")
      - correctItemIds: EXACTLY 3 Item-IDs from the ITEMS list above that the player CAN reach by this beat (reachability!)`,
  'spell-duel': `  • "spell-duel": wizard duel with N counter-spell exchanges (analog to insult-duel).
      - exchanges: EXACTLY 3 entries on easy, 5 on medium, 7 on hard
      - Each entry: { attack, correctCounter, distractors: [3 wrong counter-spells] }
      - Counter MUST thematically match the attack (fire → water, shock → shield, etc.)`,
  'swipe-judgement': `  • "swipe-judgement": Tinder-swipe with a rule.
      - rulePrompt: 1 clear sentence stating what "matches" (e.g. "Anyone who ate sweets is lying.")
      - statements: EXACTLY 6 on easy, 8 on medium, 10 on hard
      - Each entry: { text, matchesRule: bool }. Mix of matching + non-matching.`,
  'sequence-puzzle': `  • "sequence-puzzle": drag-sort the correct order.
      - prompt: 1 sentence goal ("Distract the guard")
      - steps: EXACTLY 4 on easy, 5 on medium, 6 on hard. Each entry: { id, text }. Array order = canonical correct order.`,
  'liar-detector': `  • "liar-detector": 4 NPC statements, one is lying.
      - prompt: 1 sentence situation
      - npcs: TUPLE of exactly 4. Each entry: { name, statement, isLiar }. EXACTLY ONE has isLiar=true.`,
  'reigns-decision': `  • "reigns-decision": 3-5 swipe decisions with consequences.
      - decisions: EXACTLY 3 on easy, 4 on medium, 5 on hard
      - Each entry: { question, leftChoice, rightChoice, correctSide, outcomeText }. correctSide is the "good" choice.`,
  'mind-meld': `  • "mind-meld": progressive hints + multiple choice.
      - prompt: 1 sentence setup
      - hints: 3 hints (vague → specific) as tuple
      - candidates: 4 answer options as tuple
      - correctIndex: 0/1/2/3 — index of the correct entry`,
  'code-wheel': `  • "code-wheel": 3 rotatable symbol rings with hint lyric.
      - hintLyric: 1-2 cryptic sentences encoding the code
      - rings: 3 rings. Each: { symbols: [4-12 LocaleString], correctIndex: int }`,
  'stress-meter': `  • "stress-meter": NPC monologue with lies.
      - npcName: LocaleString
      - sentences: 5-10 statements
      - liarIndices: 2 on easy / 3 on medium / 4 on hard. Indices into sentences[] that are lies.`,
  'contradiction-spotter': `  • "contradiction-spotter": contradiction evidence (Phoenix Wright Light).
      - npcClaim: NPC claim as 1 sentence
      - contradictingFactId: existing KnowledgeFact-ID that contradicts the claim
      - distractorFactIds: 2-3 other existing fact-IDs that do NOT contradict`,
};

function buildClassCContentEn(pool: readonly MiniGameMetadata[]): string {
  const blocks = pool
    .filter((g) => g.contentClass === 'C')
    .map((g) => CLASS_C_BLOCKS_EN[g.kind])
    .filter((b): b is string => b !== undefined);
  if (blocks.length === 0) return '';
  return `CLASS-C CONTENT (ONLY when you pick one of these game-types):

${blocks.join('\n\n')}
`;
}

// Compact JSON-schema examples per kind — used at the very end of the
// output-format block in build-dares + build-self. Previously hardcoded
// across all 12 Class-C games regardless of pool — see commit 0e4cabca1.
const CLASS_C_EXAMPLES_EN: Partial<Record<MiniGameKind, string>> = {
  deduction:
    '- "minigame": { "kind": "deduction", "correctFactId": "fact_xyz", "distractorTexts": [{"en":"..."}, {"en":"..."}] }',
  'insult-duel':
    '- "minigame": { "kind": "insult-duel", "exchanges": [ { "insult":{"en":"..."}, "correctCounter":{"en":"..."}, "distractors":[{"en":"..."},{"en":"..."},{"en":"..."}] } /* entry count per slot tier */ ] }',
  'voodoo-recipe':
    '- "minigame": { "kind": "voodoo-recipe", "recipeDescription": {"en":"..."}, "correctItemIds": ["item_a","item_b","item_c"] }',
  'spell-duel':
    '- "minigame": { "kind": "spell-duel", "exchanges": [ { "attack":{"en":"..."}, "correctCounter":{"en":"..."}, "distractors":[{"en":"..."},{"en":"..."},{"en":"..."}] } /* entry count per slot tier */ ] }',
  'swipe-judgement':
    '- "minigame": { "kind": "swipe-judgement", "rulePrompt": {"en":"..."}, "statements": [ {"text":{"en":"..."},"matchesRule":true} /* entry count per slot tier */ ] }',
  'sequence-puzzle':
    '- "minigame": { "kind": "sequence-puzzle", "prompt": {"en":"Distract the guard"}, "steps": [ {"id":"s1","text":{"en":"..."}} /* entry count per slot tier, array order = canonical */ ] }',
  'liar-detector':
    '- "minigame": { "kind": "liar-detector", "prompt": {"en":"..."}, "npcs": [ {"name":{"en":"..."},"statement":{"en":"..."},"isLiar":false} /* EXACTLY 4 */ ] }',
  'reigns-decision':
    '- "minigame": { "kind": "reigns-decision", "decisions": [ {"question":{"en":"..."},"leftChoice":{"en":"..."},"rightChoice":{"en":"..."},"correctSide":"left","outcomeText":{"en":"..."}} /* entry count per slot tier */ ] }',
  'mind-meld':
    '- "minigame": { "kind": "mind-meld", "prompt": {"en":"..."}, "hints": [{"en":"..."},{"en":"..."},{"en":"..."}], "candidates": [{"en":"..."},{"en":"..."},{"en":"..."},{"en":"..."}], "correctIndex": 0 }',
  'code-wheel':
    '- "minigame": { "kind": "code-wheel", "hintLyric": {"en":"..."}, "rings": [ {"symbols":[{"en":"..."},{"en":"..."},{"en":"..."},{"en":"..."}],"correctIndex":0} /* 3 rings */ ] }',
  'stress-meter':
    '- "minigame": { "kind": "stress-meter", "npcName": {"en":"..."}, "sentences": [{"en":"..."} /* 5-10 */], "liarIndices": [1,3 /* count per slot tier */] }',
  'contradiction-spotter':
    '- "minigame": { "kind": "contradiction-spotter", "npcClaim": {"en":"..."}, "contradictingFactId": "fact_xyz", "distractorFactIds": ["fact_a","fact_b"] }',
};

/**
 * Pool-aware compact JSON-schema-examples for the OUTPUT-FORMAT-BLOCK at
 * the end of build-dares + build-self prompts. Empty string when no
 * Class-C games are available — caller suppresses the whole block then.
 */
export function buildClassCExamplesEn(pool: readonly MiniGameMetadata[]): string {
  const lines = pool
    .filter((g) => g.contentClass === 'C')
    .map((g) => CLASS_C_EXAMPLES_EN[g.kind])
    .filter((l): l is string => l !== undefined);
  if (lines.length === 0) return '';
  return `CLASS-C MINIGAME EXAMPLES (embed content inside the minigame object — DO NOT emit \`difficulty\`; content size per slot is set by the DARE SLOT PLAN above):
${lines.join('\n')}`;
}

export function miniGameCapForSize(size: AdventureSize): { min: number; max: number } {
  return size === 'compact' ? { min: 2, max: 3 } : { min: 3, max: 4 };
}

export function getMiniGamesInteractableGuidanceEn(
  pool: readonly MiniGameMetadata[],
  size: AdventureSize,
): string {
  const cap = miniGameCapForSize(size);
  return `
DARE FRUGALITY (BASE RULE — read this before everything else!)
DAREs are the RARE dramatic peaks of the adventure — NOT a default tool. The VAST MAJORITY of chain hotspots (≥ 80%) are solved via \`useCombinations\`, NOT dare. An adventure has EXACTLY ${cap.min}-${cap.max} mini-game DAREs and AT MOST 1 dice DARE in the whole interactables[] array — regardless of how many locations or beats. If you're planning your 5th dare DARE: STOP, convert it to useCombinations.

MINI-GAMES (game-type choice FOR DAREs — not a "more DAREs" instruction)
WHEN you decide on a DARE, pick ONE of two game-types:

  Variant (A) — when DARE, mostly: kind:"minigame"
    - Player solves a small click-based challenge in the frontend
    - Outcome (success/partial/fail) routes to the same branches a dice roll used to
    - Pick EXACTLY ONE of the available game-types below

  Variant (B) — DRAMATIC MOMENT: kind:"dice"
    - Genuine W6 roll with luck element
    - MANDATORY: \`recoveryOnFail\` as an OBJECT with field \`activatesInteractableIds\` (array of 2-4 Interactable-IDs from the same beat). Shape: \`"recoveryOnFail": { "activatesInteractableIds": ["ix_xxx", "ix_yyy"] }\`. NEVER write recoveryOnFail directly as an array — that fails schema validation.
    - HARD CAP: at most ONE dice-DARE in the WHOLE adventure (player experience: one luck-driven dramatic moment, everything else skill-based)

DICE MOMENT — pick a beat with dramatic stakes — typically OBSTACLE or CLIMAX. If no fitting moment exists, simply omit the dice-DARE (0 is OK). NEVER more than 1.

ADVENTURE-WIDE MINI-GAME CAP (HARD MAX = ${cap.max}, **NO MORE**): EXACTLY ${cap.min}-${cap.max} mini-game DAREs total in the interactables[] array — NOT ${cap.max} per location, but ${cap.max} TOTAL across ALL locations combined. The pipeline code MERCILESSLY drops every mini-game DARE beyond ${cap.max} — and if the dropped DARE emits a \`knowledgeGained\` or \`npcStatusChange\` event that a beat-completion needs, the adventure becomes UNPLAYABLE and the pipeline fails. Plan EXACTLY ${cap.min}-${cap.max} mini-games at the most dramatically important DARE points; the rest of the hotspots stay WITHOUT a DARE (it is fine and even DESIRED that most hotspots only carry useCombinations + canned look). If you need more plot friction → add more useCombinations, NOT more DAREs.

AVAILABLE MINI-GAME POOL (pre-filtered by adventure-genre + age):
${describePool(pool)}

PER MINI-GAME RULES:
- Choose "kind" + game-type from the pool above
- DO NOT emit a \`difficulty\` field — the pipeline code sets it deterministically (see DARE SLOT PLAN in the prompt)
- onSuccess/onPartial/onFail stay as before — narration + events
- "narrativeHook" (OPTIONAL): short atmospheric intro (1-2 sentences) shown BEFORE the game starts. Recommended for Class-B games, skip for pure reflex games.
- VARIETY (applies ONLY WITHIN your ${cap.min}-${cap.max} DAREs, NOT a call for more DAREs!): If you have e.g. 4 mini-game DAREs, those should be 4 different game-types — not 4× simon-says. At most 2× the same game-type. This rule is NOT an argument to add more DAREs to justify "variety" — the cap of ${cap.max} overrides variety.

${buildClassCContentEn(pool)}
IMPORTANT: for Class-A/B games (simon-says, pendulum-strike, number-cracker, wire-fix, frequency-scan, button-mash, imperius-resist, sword-parry, lockbox-dial, valve-pressure, rune-trace, stealth-step, pipe-routing, crank-pump, circuit-switches, wordle-cipher, whisper-listen) only \`kind\` + optional \`narrativeHook\` is needed. NO further fields, no \`difficulty\` (code sets it). The engine deterministically rolls the game-specific values (Simon sequence, code digits, wire mapping) at play-time.

HOTSPOT MARKERS in narrativeHook + Class-C strings: use \`[[<id>|<text>]]\` when mentioning items/NPCs/interactables.
`.trim();
}

export function getMiniGamesCombatGuidanceEn(
  pool: readonly MiniGameMetadata[],
): string {
  if (pool.length === 0) return '';
  return `
COMBAT MINI-GAMES (OPTIONAL — new)
For COMBAT beats you can set \`combatMinigame\`: each combat attempt the player plays this game instead of rolling. Outcome (success/partial/fail) replaces the dice level.

COMBAT-SUITABLE GAMES (pre-filtered — ONLY these, NO others):
${describePool(pool)}

Format: { "kind": "<game-type from list above>" }
DO NOT emit \`difficulty\` — the pipeline code sets it per code-resolver equal to beat.difficulty.
Optional + "narrativeHook" (LocaleString) for Class B.

HARD CONSTRAINT — FORBIDDEN in combatMinigame:
- Class-C games (deduction / insult-duel / voodoo-recipe) are NOT for combat. They carry per-DARE content (exchanges/recipes/distractor-clues) that doesn't naturally repeat across combat-attempts. Use them ONLY as kind:"minigame" on a regular Interactable DARE, NEVER in combatMinigame.
- If the game-type you want is NOT in the list above: just omit combatMinigame, the engine falls back to the classic W6 dice.

WHEN to use: when the combat fits a fast skill game dramaturgically (e.g. pendulum-strike against a swordsman, simon-says against a mage). Otherwise — omit.
`.trim();
}
