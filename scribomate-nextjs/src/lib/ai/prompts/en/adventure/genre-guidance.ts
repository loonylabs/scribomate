/**
 * Adventure-Mode genre-specific guidance (English)
 *
 * See `src/lib/ai/prompts/de/adventure/genre-guidance.ts` for full pattern
 * documentation. This file mirrors the German content in English.
 *
 * Age-vs-Genre priority is enforced via the System-Message in each build
 * use-case (Age wins on conflict). Genre-guidance here only colours style
 * within what age allows.
 */

import type { AdventureGenre } from '@/shared/types/adventure.types';

// ============================================================================
// EXTRACT — Genre catalogue (maturity-aware: comedy-snark only at '12-13' / '14+')
// ============================================================================

const COMEDY_SNARK_LINE_EN = `  • comedy-snark  — Diary of a Wimpy Kid, Lemony Snicket, Tiffany Aching.
                    Dry-sarcastic, eye-rolling self-irony. Narrator and
                    player-figure comment on quest absurdity laconically.
                    NPCs take themselves too seriously, the player knows
                    more. NO bullying-down, NO nihilism.
                    Fits: books with an ironic-distant narrator, kids
                    annoyed by adult logic.
`;

function buildExtractGenreCatalogEn(maturity?: string): string {
  const showSnark = maturity === '12-13' || maturity === '14+';
  const genreCount = showSnark ? 6 : 5;
  return `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE CATALOG (pick one genre per hook — fitting the book material)
═══════════════════════════════════════════════════════════════════════════════

You have ${genreCount} genre options per hook. Pick the genre that's genuinely derivable
from the book's material — one strong hook beats three forced ones.

  • comedy        — Monkey Island, gentle slapstick. Absurd USE-combos, quirky
                    NPCs, warm slapstick, no combat. Conflicts are outwitted,
                    not fought. No one is genuinely hurt.
                    Fits: slapstick stories, quirky animal characters,
                    picture-books-with-wit.
${showSnark ? COMEDY_SNARK_LINE_EN : ''}  • mystery       — Sherlock Light, kid detective. Gather evidence, interview
                    suspects, knowledge triggers. NPCs have secrets.
                    Fits: detective books, school mysteries, missing-thing plots.
  • heroic-quest  — Classic quest adventure. Gather tokens, find allies,
                    COMBAT climax (can be a verbal showdown / dare). Pathos
                    allowed.
                    Fits: dragon fantasy, epic conflict, courage arcs.
  • treasure-hunt — Goonies, Indy light. Maps, hidden items, multi-step
                    puzzle paths. No classic antagonist — the "opponent" is
                    the secret itself.
                    Fits: treasure plots, old maps, explorer stories.
  • friendship    — Slice-of-life. Build NPC relationships, help, listen.
                    No combat, barely any DARE. TALK is the main mechanic.
                    Fits: school slice-of-life, gentle animal stories, books
                    about togetherness.

Note: when multiple hooks from the same book carry different genres, real play-
variety emerges. If the book material only supports one genre, 1 hook beats
several with forced genres.
`;
}

export function getExtractGenreCatalogEn(maturity?: string): string {
  return buildExtractGenreCatalogEn(maturity);
}

// ============================================================================
// BUILD-BEATS — beat-distribution per genre
// ============================================================================

const BEATS_COMEDY = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: COMEDY — Beat Structure
═══════════════════════════════════════════════════════════════════════════════

BEAT DESIGN:
- NO COMBAT beats. Conflicts are outwitted, talked through, or solved by
  trickery.
- Antagonists are pompous figures, not threats (vain guards, offended bakers).
- Prefer OBSTACLE beats with creatively absurd solutions (item-combos or
  NPC-outsmarting).
- DISCOVERY beats: every reveal is a small punchline, never a grave turning
  point.
- HELP beats: NPCs help for strange reasons (wants a banana instead of money,
  is looking for a lost song).
- CLIMAX: absurd resolution — the "opponent" is outsmarted, embarrassed, or
  hugged, never fought.

AVOID:
- Fights, real threats, death, loss
- Dark beat transitions ("all is lost" moments)
- Layered grave discoveries ("the terrible truth")
`;

const BEATS_MYSTERY = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: MYSTERY — Beat Structure
═══════════════════════════════════════════════════════════════════════════════

BEAT DESIGN:
- DISCOVERY-heavy. At least 3 DISCOVERY beats with \`has-knowledge\` triggers.
- OBSTACLE beats are interrogations, alibi checks, exposing suspects — no
  physical obstacles.
- HELP beats: NPCs deliver hints when talked into it (\`npc-status\` flip via
  TALK/GIVE).
- CLIMAX: confront the culprit with assembled evidence. \`all-of\` trigger
  over multiple has-knowledge + has-item (evidence pieces).
- NO COMBAT beats. Detectives don't defeat — they expose.
- \`any-of\` triggers welcome: multiple solution paths (confession OR
  evidence stack).

AVOID:
- Physical obstacles as primary beats
- COMBAT
- Clear good/bad alignment from the start (everyone's a suspect first)
`;

const BEATS_HEROIC_QUEST = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: HEROIC QUEST — Beat Structure
═══════════════════════════════════════════════════════════════════════════════

BEAT DESIGN:
- CLASSIC quest structure: HOOK (threat) → DISCOVERY (what must be done) →
  OBSTACLE (gather tools, find allies) → HELP (mentor / sidekick) →
  COMBAT (climax) → RESOLUTION (victory + return home).
- COMBAT beat as CLIMAX is desired. The hero faces the antagonist directly.
- COMBAT need not be physical — can be a contest, a dare, or a verbal
  showdown. Mechanic (D6, requiredSuccesses) stays the same.
- Item-gathering is the core loop: hero collects 2-3 tools / tokens that come
  together at the climax (CLIMAX = all-of with has-item triggers).
- HELP beat: 1 mentor who tests whether the hero is ready (npc-status flip
  after a trial).

AVOID:
- Quest without climax (that's treasure-hunt or friendship)
- Pure DISCOVERY chains without action (that's mystery)
- Quest ending in slapstick (comedy)
`;

const BEATS_TREASURE_HUNT = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: TREASURE HUNT — Beat Structure
═══════════════════════════════════════════════════════════════════════════════

BEAT DESIGN:
- HOOK = map / legend / lost artifact surfaces.
- DISCOVERY beats for clue / fragment collection (\`has-knowledge\` or
  \`has-item\` for map pieces).
- OBSTACLE beats are RIDDLES and mechanical hindrances: locked chests, secret
  mechanisms, symbol codes — no interrogations, no combat.
- CLIMAX: open the treasure room / recover the artifact — \`all-of\` over
  multiple has-item + has-knowledge triggers (map pieces assembled + code
  cracked).
- NO COMBAT beats. If a guard's in the way → outsmart or bypass, don't fight.
- HELP beat optional: old treasure hunter / wise librarian hands over a map
  fragment after the right action.

AVOID:
- Antagonist-driven quests (heroic-quest)
- Personal interrogations as primary beats (mystery)
- COMBAT climax
`;

const BEATS_FRIENDSHIP = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: FRIENDSHIP — Beat Structure
═══════════════════════════════════════════════════════════════════════════════

BEAT DESIGN:
- HOOK: someone needs help / misunderstanding among friends / NPC seems
  down and nobody knows why.
- DISCOVERY beats don't explore "the truth about a culprit" but "why NPC X
  is the way they are right now" (\`has-knowledge\` about small, personal
  truths).
- HELP beats are CENTRAL and frequent — the main work is supporting NPCs
  (npc-status flip neutral → friendly).
- OBSTACLE beats are SOCIAL: clear up a misunderstanding, recover a
  forgotten gift, broker reconciliation between two arguing parties.
- CLIMAX: NPC-status conjunction — \`all-of\` over multiple npc-status
  "friendly". Several people reconnected, no one left alone.
- NO COMBAT beat. NO antagonist in the classic sense.

AVOID:
- Epic arcs (heroic-quest)
- Conflict-driven beats
- Clear good/bad alignment
`;

const BEATS_COMEDY_SNARK = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: DRY-WIT — Beat Structure
═══════════════════════════════════════════════════════════════════════════════

BEAT DESIGN:
- NO classical COMBAT beats. Conflicts are resolved through logic-dismantling
  or weary acknowledgement, not combat. A verbal showdown (player exposes the
  antagonist's self-importance) MAY be modelled mechanically as a COMBAT beat
  — mechanic stays the same, narration is dialogue-focused.
- OBSTACLE beats: obstacles arise mostly from adult absurdity (bureaucracy,
  self-overestimation, stubbornness, ritual-devotion). The player de-escalates
  rather than persuades.
- DISCOVERY beats: every reveal comes with an inner "Of course. How else."
  The player perceives absurd connections before the NPCs do.
- HELP beats: ironically conditional. An NPC helps, but under cumbersome
  conditions they take seriously and the player does not (the form must be
  stamped first, the rhyme must be recited, etc.).
- CLIMAX: resolution through dry confrontation. The "antagonist" is exposed
  as someone who takes themselves too seriously — and either yields offendedly
  or laughs (genuinely, for the first time) at themselves.

AVOID:
- Physical combat, real threat
- Pathos / heroic posing
- Slapstick punchlines (comedy territory)
- Sarcasm aimed at the weak — the joke targets the self-overconfident
`;

const BEATS_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: GENERIC — Beat Structure
═══════════════════════════════════════════════════════════════════════════════

Keep beat distribution balanced, COMBAT optional as climax, at least 1
OBSTACLE beat. When in doubt, lean toward a mild heroic-quest or treasure-hunt
shape.
`;

const BEATS_MAP: Record<AdventureGenre, string> = {
  comedy: BEATS_COMEDY,
  'comedy-snark': BEATS_COMEDY_SNARK,
  mystery: BEATS_MYSTERY,
  'heroic-quest': BEATS_HEROIC_QUEST,
  'treasure-hunt': BEATS_TREASURE_HUNT,
  friendship: BEATS_FRIENDSHIP,
};

export function getBuildBeatsGenreGuidanceEn(genre?: AdventureGenre): string {
  return (genre && BEATS_MAP[genre]) ?? BEATS_GENERIC;
}

// ============================================================================
// BUILD-CAST — NPC style per genre
// ============================================================================

const CAST_COMEDY = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: COMEDY — Cast
═══════════════════════════════════════════════════════════════════════════════

NPC DESIGN:
- EVERY NPC has ONE distinctive quirk. Make it concrete and absurd:
  - speaks only in questions
  - secretly thinks they're a king
  - forgets their own name every 5 sentences
  - is offended by every little thing
  - always answers "Maybe." first
- dialogueHints should encode the quirk EXPLICITLY — no generic "friendly".
- initialStatus "hostile" is allowed, but as "absurdly unfriendly" (argues
  about jam varieties), not as a real threat.
- Exaggerations are encouraged. NPCs are more caricature than person.

AVOID:
- Genuinely threatening NPCs
- Multiple NPCs with the same quirk (each quirk once!)
- Generic dialogueHints ("is nice", "talks a lot")
`;

const CAST_MYSTERY = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: MYSTERY — Cast
═══════════════════════════════════════════════════════════════════════════════

NPC DESIGN:
- EVERY NPC has something to hide or something to know. Nobody is pure
  background.
- At least 1 NPC who lies (initialStatus "neutral", hiding a hole in their
  alibi).
- At least 1 witness who hesitates (wants to help, needs convincing — turns
  "friendly" after the right action).
- 1 antagonist = the culprit (initialStatus "neutral" or "friendly" — not
  recognisable as an opponent at the start!).
- dialogueHints should encode micro-behaviour: "trips up on detail
  questions", "glances upper-left when lying", "answers twice as fast when
  the truth would hurt".
- NO openly hostile NPCs from the start (would expose the culprit too soon).

AVOID:
- Caricatures or quirks (comedy territory)
- NPCs that disclose their role in the quest
`;

const CAST_HEROIC_QUEST = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: HEROIC QUEST — Cast
═══════════════════════════════════════════════════════════════════════════════

NPC DESIGN:
- Clear roles the player recognises immediately:
  - 1 MENTOR (initialStatus "friendly" or "neutral" with trial) — gives
    knowledge, not solutions
  - 1 SIDEKICK / ALLY (initialStatus "friendly") — accompanies, comments,
    believes in the hero
  - 1 ANTAGONIST (initialStatus "hostile") — the boss
  - 1-2 MINIONS (initialStatus "hostile" or "neutral") — convertible
- dialogueHints are serious-engaged: "speaks in calm, weighty sentences",
  "starts every day with a warning", "laughs loud when scared".
- Antagonist has a UNDERSTANDABLE motivation (power, loss, revenge) — no
  evil-just-because.
- At least one minion is convertible — the conversion arc is classic.

AVOID:
- Caricatures (comedy)
- Ambiguous loyalties (mystery)
- "Just evil because evil" antagonist
`;

const CAST_TREASURE_HUNT = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: TREASURE HUNT — Cast
═══════════════════════════════════════════════════════════════════════════════

NPC DESIGN:
- Small cast (3-5 NPCs). The world itself carries the quest, not the social
  net.
- At least 1 HINT-GIVER: old treasure hunter with a scarred hand, wise
  librarian, talkative dockyard innkeeper.
- Optionally 1-2 RIVALS (other treasure hunters, curious competition) —
  initialStatus "neutral", may turn "friendly" (alliance) or "hostile"
  (competitor) after action.
- NO classic antagonist with power motive. If a hostile NPC exists, they're
  a rival, not an enemy.
- dialogueHints: experienced, slightly mysterious, with unspoken knowledge:
  "speaks in old proverbs", "answers questions with questions", "laughs every
  time someone mentions the old temple".

AVOID:
- Clear good/bad camps
- Conversion arc for antagonists (heroic-quest)
- Interrogation mode (mystery)
`;

const CAST_FRIENDSHIP = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: FRIENDSHIP — Cast
═══════════════════════════════════════════════════════════════════════════════

NPC DESIGN:
- 4-7 NPCs. The cast IS the adventure.
- ALL NPCs start "neutral" or "friendly". NO "hostile" NPCs.
- Every NPC carries a small worry, a wish, an unshared truth.
- dialogueHints are warm and concrete: "shy but cosy if you have patience",
  "has a favourite joke they always tell wrong", "misses someone, doesn't
  speak about it openly".
- Status transitions are SOFT: neutral → friendly after a shared moment (NPC
  receives something personal, player listens).
- NO conversion arcs (heroic-quest), NO lying NPCs (mystery), NO caricatures
  (comedy).

AVOID:
- Antagonistic figures
- NPCs without an inner life (pure quest-givers)
- Quirk NPCs (comedy)
`;

const CAST_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: GENERIC — Cast
═══════════════════════════════════════════════════════════════════════════════

Balanced cast (4-6 NPCs), mixed initialStatus. Clear characterisation in
dialogueHints, each NPC with a recognisable role.
`;

const CAST_COMEDY_SNARK = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: DRY-WIT — Cast
═══════════════════════════════════════════════════════════════════════════════

NPC DESIGN:
- At least 1 NPC who takes themselves WAY TOO SERIOUSLY: mayor with three
  titles, librarian defending their drawer-order like a legacy, janitor
  convinced their job is cosmically important.
- At least 1 NPC who sees THROUGH the whole situation but no longer explains
  anything to anyone (resigned mail carrier, great-aunt with half-eye-rolling
  resting face). This NPC becomes the player's secret ally — via dry glances,
  not speeches.
- At least 1 NPC who doesn't notice that THEY are the problem (the dragon-
  researcher stressing the sheep, the teacher in the wrong classroom, the
  kind uncle opening every letter "to help").
- dialogueHints codify self-conviction EXPLICITLY: "speaks of themselves in
  plural", "repeats their title at least three times per conversation",
  "corrects grammar but has none of their own".
- initialStatus "hostile" allowed, but as "haughty-dismissive" (won't engage
  because they are too important), NOT as threat.

AVOID:
- Quirk-caricatures (comedy) — comedy-snark NPCs are PEOPLE with a self-image
  problem, not joke figures.
- Lying suspects (mystery)
- Conversion arcs for clear antagonists (heroic-quest)
- Pure cartoon NPCs without a real self-conviction core
`;

const CAST_MAP: Record<AdventureGenre, string> = {
  comedy: CAST_COMEDY,
  'comedy-snark': CAST_COMEDY_SNARK,
  mystery: CAST_MYSTERY,
  'heroic-quest': CAST_HEROIC_QUEST,
  'treasure-hunt': CAST_TREASURE_HUNT,
  friendship: CAST_FRIENDSHIP,
};

export function getBuildCastGenreGuidanceEn(genre?: AdventureGenre): string {
  return (genre && CAST_MAP[genre]) ?? CAST_GENERIC;
}

// ============================================================================
// BUILD-MAP — world style per genre
// ============================================================================

const MAP_COMEDY = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: COMEDY — Map
═══════════════════════════════════════════════════════════════════════════════

WORLD DESIGN:
- Locations carry smuggled-in absurdity: leaning house, cheese factory with
  its own opinion, library that talks back, talking fountain.
- Location names may carry wordplay: "The Crooked Blockhead", "Bakery
  Goldfinger", "Square of the Unexplained Puddles".
- Biomes stay sensible, but descriptions colour absurd.
- 3-5 locations, small zany world rather than epic vastness.
- Connections may be unusual (through a letterbox, through a song, across a
  sleeping dog).

AVOID:
- Generic locations (just "forest" or "market" — give it a twist)
- Pathos locations (dragon cave, royal throne room)
`;

const MAP_MYSTERY = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: MYSTERY — Map
═══════════════════════════════════════════════════════════════════════════════

WORLD DESIGN:
- "Crime-scene" logic: every location holds at least one clue (visible or
  hidden).
- Consistent, plausible world. No absurd twists, no epic pathos locations.
- 4-6 locations, similarly toned (school, village, courtyard, district —
  depending on the book setting).
- 1-2 locations with \`requiredBeatId\` gates: crime-scene back-room, secret
  archive, key-accessible cellar.
- Atmosphere: sober, observant, slightly tense.

AVOID:
- Quirky or absurd-named locations
- Heroic-pathos locations (throne room, dragon cave)
`;

const MAP_HEROIC_QUEST = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: HEROIC QUEST — Map
═══════════════════════════════════════════════════════════════════════════════

WORLD DESIGN:
- Classic quest topology: HOME → WILDERNESS / THRESHOLD → ANTAGONIST'S
  FORTRESS.
- Geographic logic: world feels large but not scattered.
- 4-6 locations with distinct biome shifts (home meadow → dark forest →
  rocky pass → fortress).
- Beat-gating makes sense here: fortress only accessible after hero has
  all 3 tokens (requiredBeatId after OBSTACLE chain).
- Pathos-laden location names allowed: "Dragon's Hollow", "Temple of
  Silence", "Last Mountain Pass". Not every location needs pathos —
  home can simply be "Village at the Brook".

AVOID:
- Quirky / absurd locations (comedy)
- Pure indoor world (mystery)
- Static topology
`;

const MAP_TREASURE_HUNT = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: TREASURE HUNT — Map
═══════════════════════════════════════════════════════════════════════════════

WORLD DESIGN:
- Topology follows the MAP: stations must be discovered step by step.
- Locations are PLACES WITH SECRETS: cave behind waterfall, old temple,
  forgotten well, sunken ship, library cupola, abandoned lighthouse.
- 5-7 locations (MORE than other genres — exploration is core).
- Beat-gating CENTRAL: target location only visible / accessible after
  map clues have been assembled.
- Atmosphere: exploratory, curious, slightly mysterious — but not dark.

AVOID:
- Linear topology
- Quirky locations (comedy)
- Clear pathos "fortress of evil" locations (heroic-quest)
`;

const MAP_FRIENDSHIP = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: FRIENDSHIP — Map
═══════════════════════════════════════════════════════════════════════════════

WORLD DESIGN:
- Cosy, familiar world: village square, park, living room, school garden,
  café, hill with a view, favourite tree by the brook.
- 3-5 locations — small intimate world.
- Connections are short, everything close together, no long travel.
- Beat-gating rare — maybe 1 location as a special meeting place
  (someone's favourite spot, accessible only after trust is built).
- Atmosphere: warm, calm, safe.
- Biomes preferred: plains, forest, urban (small-town).

AVOID:
- Wild / dangerous locations
- Pathos places (temple, fortress)
- Quirky world twists (comedy)
`;

const MAP_COMEDY_SNARK = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: DRY-WIT — Map
═══════════════════════════════════════════════════════════════════════════════

WORLD DESIGN:
- Locations are very EVERYDAY, but slightly off in one spot: town hall with
  waiting-tickets up to number 4711, a library where no one is allowed to
  borrow books anymore "due to dust risk", a schoolyard with excessive
  signage ("Jumping only in Zone B"). The world is normal — the logic is
  crooked.
- Location names sober-bureaucratic: "Civic Hall (renovated 1987)", "Brook
  behind the cemetery", "Backyard of Mrs Cramer". NO pathos, NO wordplay
  like in comedy.
- 4-6 locations, semi-realistic topology. Connections are mundane (sidewalk,
  yard gate, stairs). No absurd passages.
- Biomes civilized: urban (small-town), plains (schoolyard, garden). No
  wilderness.

AVOID:
- Quirky places (comedy) — in comedy-snark the world is boring, only the
  PEOPLE in it take it too seriously.
- Pathos places (temple, fortress)
- Mystery/tension locations
- Magical / mystical places
`;

const MAP_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: GENERIC — Map
═══════════════════════════════════════════════════════════════════════════════

4-6 locations, clear topology, 1-2 beat-gated locations. World style
consistent with the book setting.
`;

const MAP_MAP: Record<AdventureGenre, string> = {
  comedy: MAP_COMEDY,
  'comedy-snark': MAP_COMEDY_SNARK,
  mystery: MAP_MYSTERY,
  'heroic-quest': MAP_HEROIC_QUEST,
  'treasure-hunt': MAP_TREASURE_HUNT,
  friendship: MAP_FRIENDSHIP,
};

export function getBuildMapGenreGuidanceEn(genre?: AdventureGenre): string {
  return (genre && MAP_MAP[genre]) ?? MAP_GENERIC;
}

// ============================================================================
// BUILD-ACTIONS — item style, USE-combo logic, DARE per genre
// ============================================================================

const ACTIONS_COMEDY = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: COMEDY — Actions
═══════════════════════════════════════════════════════════════════════════════

ACTION DESIGN:
- USE-combos are absurd-logical. At least 1 utterly zany combo per adventure:
  - Rubber chicken on lock → door laughs, falls off hinges
  - Mustard on letterbox → letterbox flinches, spits out a letter
  - Cheese as bribe for the guard dog
- Item names have character: "Very Embarrassing Bread", "Square Stone of
  Awkwardness", "Almost Empty Honey". NO generic names ("key" → "key with
  eyes").
- Look-texts are small punchlines, not sober descriptions.
- DARE outcomes Fail = slapstick (pudding, hay, bucket of water over the
  head). Nobody gets hurt.
- DARE difficulty mostly "easy", at most "medium". Fail is punchline, not
  frustration.

AVOID:
- "Heroic" items (sword, shield)
- Look-texts without a punchline
- DARE-fails with physical injury
`;

const ACTIONS_MYSTERY = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: MYSTERY — Actions
═══════════════════════════════════════════════════════════════════════════════

ACTION DESIGN:
- Items are EVIDENCE, not tools: letters, photos, notes, diaries, lost
  buttons, ink-stained handkerchiefs.
- Item names are descriptive-precise: "Photo from last summer", "Torn note",
  "Key engraved 'M.'".
- USE-combos often require KNOWLEDGE as precondition: "Show photo to the
  suspect" only works if the player already knows what's on the photo.
- Look-texts contain REAL hints — hidden but findable. Detail observations
  ("The dust on the desk has been wiped only in one spot").
- DARE rare — only for infiltration (climb into the room, listen at the
  door). DARE difficulty "medium". Fail = missed information, no slapstick.
- Multiple alternative solution paths per beat (any-of with 2-3 triggers).

AVOID:
- Tools or "magical" items (sword, potion)
- Look-texts without hints (pure atmospheric description)
- DARE as primary mechanic (only supportive)
`;

const ACTIONS_HEROIC_QUEST = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: HEROIC QUEST — Actions
═══════════════════════════════════════════════════════════════════════════════

ACTION DESIGN:
- Items are TOOLS and TOKENS: sword / shield / amulet / potion / map. Each
  item has a clear purpose at the climax.
- Item names carry weight: "Steel of Courage", "Shield of Truth", "Amulet
  of Memory". NO slapstick names.
- USE-combos are tool-on-obstacle: potion on poisoned spring, sword on locked
  gate, amulet on magical barrier.
- requiredItems gates on the COMBAT beat: climax demands multiple tokens.
- DARE more often and MORE SERIOUS: difficulty "medium" to "hard". Fail =
  hero gets hurt (not lethal, but substantial — loses an item charge,
  loses a combat round).
- Look-texts hint at meaning, not at punchlines.

AVOID:
- Absurd items (comedy)
- Evidence instead of tools (mystery)
- DARE slapstick fails
`;

const ACTIONS_TREASURE_HUNT = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: TREASURE HUNT — Actions
═══════════════════════════════════════════════════════════════════════════════

ACTION DESIGN:
- Items are KEYS and FRAGMENTS: map fragments, old coins, key shards,
  bronze tokens with symbols, code notes.
- Item names sound aged and precise: "Faded map fragment (NW)", "Bronze
  token with moth symbol", "Key with three teeth".
- USE-combos are MULTI-STEP. At least 1 three-step combo per adventure:
  fragment A + fragment B → complete map → map on table lamp → symbol
  lights up.
- DARE for exploration: climbing, jumping, balancing, water crossings.
  Difficulty "medium", Fail = player must turn back, item stays
  inaccessible.
- Look-texts are EXPLORER'S NOTES: precise observations, often with a
  hidden clue ("The third tile from the left is lighter — barely
  perceptible.").

AVOID:
- Tools with combat function (heroic-quest)
- Evidence against people (mystery)
- Slapstick items (comedy)
- Trivial single-step combos
`;

const ACTIONS_FRIENDSHIP = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: FRIENDSHIP — Actions
═══════════════════════════════════════════════════════════════════════════════

ACTION DESIGN:
- Items are GESTURES and MEMENTOS: hand-drawn map, favourite cookie, old
  glasses, pressed flower, song-lyric note, borrowed hat.
- Item names are everyday and personal: "Mrs Holst's favourite tea bag",
  "Hand-drawn map for Sami", "Pressed forget-me-not".
- USE-combos are GESTURE-on-NPC: hand over a map, share a cookie, return
  borrowed glasses. Simple 1-2-step combos are enough.
- MAIN MECHANIC is TALK, not USE/DARE. Beat progression mostly through
  NPC conversation.
- DARE very rare — when used, optional atmosphere (climb the apple tree
  for a view, no gating). Difficulty ALWAYS "easy".
- Look-texts are warm and observant, with a small emotional resonance.

AVOID:
- Tools with obstacle function (heroic-quest)
- Evidence items (mystery)
- Slapstick items (comedy)
- Multi-step combos (treasure-hunt)
- DARE as gating mechanic
`;

const ACTIONS_COMEDY_SNARK = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: DRY-WIT — Actions
═══════════════════════════════════════════════════════════════════════════════

ACTION DESIGN:
- USE-combos are deliberately specific — the EFFECT is dry-pointed.
  Example: form on the mayor's desk → mayor starts stamping, forgets what
  he was going to say. Whistle in the staff room → all teachers stand up,
  no one knows why.
- Items are EVERYDAY with a small twist: "Form 14b (triplicate carbon)",
  "Whistle (official, with badge)", "Note from Mrs Cramer (in red ink,
  underlined three times)".
- Item names bureaucratically precise, NOT wordplay.
- Look-texts are dry micro-observations with an ironic edge: "A form.
  Triplicate carbon. Whoever invented this had a difficult childhood."
- DARE rare, difficulty mostly "medium". Fail is NEVER slapstick (no
  pudding-on-head), but quiet defeat: "You slip. No one sees it. That
  makes it worse." Success drily commented: "Done. No one applauds. No
  one promised either."

AVOID:
- Absurd USE-combos (comedy) — in snark the combo is plausible, only the
  EFFECT is dry-deadpan.
- Heroic items (heroic-quest)
- Evidence items (mystery)
- Slapstick DARE-fails
- Item names with wordplay or wink
`;

const ACTIONS_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: GENERIC — Actions
═══════════════════════════════════════════════════════════════════════════════

Mixed DARE difficulty, USE-combos clear and intuitive.
Items with understandable function.
`;

const ACTIONS_MAP: Record<AdventureGenre, string> = {
  comedy: ACTIONS_COMEDY,
  'comedy-snark': ACTIONS_COMEDY_SNARK,
  mystery: ACTIONS_MYSTERY,
  'heroic-quest': ACTIONS_HEROIC_QUEST,
  'treasure-hunt': ACTIONS_TREASURE_HUNT,
  friendship: ACTIONS_FRIENDSHIP,
};

// ============================================================================
// BUILD-ITEMS — item style per genre (compact, focused)
// Pragma: full item+interactable logic lives in the interactables block;
// items only gets the style anchor for names + function.
// ============================================================================

const ITEMS_GENRE_MAP: Record<AdventureGenre, string> = {
  comedy: `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: COMEDY — Items
═══════════════════════════════════════════════════════════════════════════════
- Item names with a wink: "Squeaky Duck With A Plan", "Aunt Helga's Cardigan",
  "Half-eaten Marzipan Stollen".
- Items often have an UNUSABLE main function + ONE surprisingly useful side
  function. Description highlights both.
- More "optional" and "reward" items than other genres — collecting is fun.
`,
  mystery: `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: MYSTERY — Items
═══════════════════════════════════════════════════════════════════════════════
- Items are EVIDENCE and TOOLS: notebooks, scraps of paper, magnifying glass,
  keys, diary pages, receipts.
- Item names precise and factual: "Receipt from March 7", "Diary (red leather
  binding)", "Key with initials B.H.".
- Description states WHAT the item points to or which door/lock/NPC it
  involves. No emotional descriptions.
`,
  'heroic-quest': `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: HEROIC QUEST — Items
═══════════════════════════════════════════════════════════════════════════════
- Items are TOOLS and INSIGNIA: sword / shield / amulet / potion / map.
- Item names carry meaning: "Bladesteel of Courage", "Shield of Truth",
  "Amulet of Remembrance". NO slapstick names.
- Each critical item has a clear role in the climax. Multiple insignia
  converge at the COMBAT beat.
`,
  'treasure-hunt': `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: TREASURE HUNT — Items
═══════════════════════════════════════════════════════════════════════════════
- Items are KEYS and FRAGMENTS: map fragments, old coins, key pieces, bronze
  game tokens with symbols, code notes.
- Item names old-feeling and precise: "Faded Map Fragment (NW)",
  "Bronze Game Token With Moth Symbol", "Key With Three Teeth".
- Description in field-research style: material + condition + observation.
`,
  friendship: `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: FRIENDSHIP — Items
═══════════════════════════════════════════════════════════════════════════════
- Items are GESTURES and KEEPSAKES: hand-drawn card, favourite biscuit, old
  pair of glasses, pressed flower, lyrics note, borrowed cap.
- Item names everyday and personal: "Mrs. Holst's Favourite Teabag",
  "Hand-drawn Card For Sami", "Pressed Forget-Me-Not".
- Description names WHO the item is connected to — no neutral object.
`,
  'comedy-snark': `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: DRY-WIT — Items
═══════════════════════════════════════════════════════════════════════════════
- Item names bureaucratically precise, no wordplay: "Form 14b", "Key
  (probably the cellar)", "Note from Mrs Cramer".
- Description names the item laconically + ONE dry observation sentence.
  ("A whistle. Official. Some people carry these in their handbag.")
- Items often have an OBVIOUS function that becomes valuable only through
  exaggerated adult reaction.
`,
};

const ITEMS_GENRE_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: GENERIC — Items
═══════════════════════════════════════════════════════════════════════════════

Items with understandable function and tonality matching the story.
`;

export function getBuildItemsGenreGuidanceEn(genre?: AdventureGenre): string {
  return (genre && ITEMS_GENRE_MAP[genre]) ?? ITEMS_GENRE_GENERIC;
}

// ============================================================================
// BUILD-INTERACTABLES — genre guidance for hotspots / DARE / USE
// 1:1 reuse of the existing ACTIONS_* blocks; only exposed under a new name
// because the interactables pass inherits this main load.
// ============================================================================

export function getBuildInteractablesGenreGuidanceEn(genre?: AdventureGenre): string {
  return (genre && ACTIONS_MAP[genre]) ?? ACTIONS_GENERIC;
}

// ============================================================================
// BUILD-SELF — playerSelf voice per genre (compact)
// ============================================================================

const SELF_GENRE_MAP: Record<AdventureGenre, string> = {
  comedy: `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: COMEDY — Player Self
═══════════════════════════════════════════════════════════════════════════════
- look.text with small self-deprecating joke, but warm.
- talkSeeds with absurd logic ("What would Grandma do now? Probably knit.").
- dares with overdramatic self-talk narration ("You gather all your courage.
  And again. And again.").
- Voice is humorous, hopeful, never cynical.
`,
  mystery: `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: MYSTERY — Player Self
═══════════════════════════════════════════════════════════════════════════════
- look.text: precise self-observation (breathing, heartbeat, attention).
- talkSeeds as analytical inner dialogue ("If he knew that, then he must have…").
- dares as calculated risks (difficulty "medium"), never blind.
- Voice is focused, factual, slightly tense.
`,
  'heroic-quest': `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: HEROIC QUEST — Player Self
═══════════════════════════════════════════════════════════════════════════════
- look.text: hero's inner hurdle palpable (doubt, responsibility, duty).
- talkSeeds as inner role-model memories (mentor, parents, fallen friend).
- dares as serious trials (also "hard" allowed), real consequences on fail.
- Voice is grave, dignified, with pathos.
`,
  'treasure-hunt': `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: TREASURE HUNT — Player Self
═══════════════════════════════════════════════════════════════════════════════
- look.text: researcher observation with curiosity ("You feel along the wall.
  There's a tiny indentation here.").
- talkSeeds as memories of past finds ("Back in the rock cellar you also…").
- dares as exploration risks (climbing, jumping, balancing).
- Voice is curious, observant, with researcher's pride.
`,
  friendship: `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: FRIENDSHIP — Player Self
═══════════════════════════════════════════════════════════════════════════════
- look.text: emotional self-perception ("You feel how warm the bag is in your
  hand — Sami's favourite biscuit.").
- talkSeeds as memories of shared moments with NPCs.
- dares very rare, always with emotional stakes (courage to reconcile).
- Voice is warm, relationship-oriented, sometimes vulnerable.
`,
  'comedy-snark': `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: DRY-WIT — Player Self
═══════════════════════════════════════════════════════════════════════════════
- look.text: dry self-observation with eye-rolling. ("You're standing in the
  civic hall. It smells of stale coffee. You wonder if there's ANYWHERE around
  here that doesn't smell like this.")
- talkSeeds as inner comments on absurd situations: ("Of course. Naturally
  the stamp is missing. Why would things ever be straightforward.")
- dares with dry self-irony: ("Climbing. A classic. At least no one's
  watching — the humiliation stays in the family.")
- Voice is dry, slightly resigned, but NOT bitter. The player-figure is
  annoyed by the world, not by themselves. Courage shows in carrying on
  anyway, with one eyebrow raised.
`,
};

const SELF_GENRE_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: GENERIC — Player Self
═══════════════════════════════════════════════════════════════════════════════

playerSelf voice matching the tonality of the adventure.
`;

export function getBuildSelfGenreGuidanceEn(genre?: AdventureGenre): string {
  return (genre && SELF_GENRE_MAP[genre]) ?? SELF_GENRE_GENERIC;
}

// ============================================================================
// BUILD-INTRO — tonality per genre (3-block onboarding)
// ============================================================================

const INTRO_GENRE_MAP: Record<AdventureGenre, string> = {
  comedy: `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: COMEDY — Intro
═══════════════════════════════════════════════════════════════════════════════
- Smirking-warm tone, small punchlines allowed but not in every sentence.
- opening: one absurd-concrete detail (e.g. "The back room smells of cheese
  and old jokes."). World is lovingly oddball.
- playerStanza: slightly self-ironic characterisation of the hero ("You're
  small. Very small. But you have courage enough for three trolls.").
- situation: the problem sounds absurd at first but carries real stakes.
  Last sentence invites a smile.
- NO pathos, NO threat metaphors. Nobody is truly in danger.
`,
  'comedy-snark': `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: DRY-WIT — Intro
═══════════════════════════════════════════════════════════════════════════════
- Dry-laconic, slightly resigned. World is everyday-bureaucratic, the
  characters take it too seriously — the narrator does not.
- opening: sober observation with a small ironic edge ("The civic hall looks
  like a waiting room where nothing's about to happen. Which fits — because
  nothing is supposed to.").
- playerStanza: dry self-perception. The name arrives with eye-roll
  resignation ("You are Mira. Apparently today the Mira who handles things.
  Even though no one asked you to.").
- situation: the situation is named with understatement. Stakes sound
  offhand but are real.
- Voice is annoyed by the world, not by themselves. Courage shows in
  carrying on with one eyebrow raised.
`,
  mystery: `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: MYSTERY — Intro
═══════════════════════════════════════════════════════════════════════════════
- Observant, lightly tense, suggestive. What's off here.
- opening: sensory cues with a detail that doesn't quite fit ("On the desk
  stands a cup — the spot next to it suspiciously dust-free.").
- playerStanza: focused-attentive. Hero name + the trait that makes them
  the observer ("You are Sami. You see things others miss — sometimes to
  your own misfortune.").
- situation: conflict hinted, not spelled out. Last sentence is an open
  question for the player to answer.
- Voice is sober-attentive, lightly tense. Never give away the solution.
`,
  'heroic-quest': `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: HEROIC QUEST — Intro
═══════════════════════════════════════════════════════════════════════════════
- Engaged, serious, pathos allowed but dosed. Real stakes palpable.
- opening: dramatic atmosphere, world feels big and threatened ("The wind
  across the pass carries ash. Something burns in the distance, and no one
  knows since when.").
- playerStanza: hero name + inner hurdle (doubt, responsibility, duty). The
  scale of the task is palpable without overblown pathos.
- situation: stakes named clearly, hero faces a serious situation. Last
  sentence opens the journey.
- Voice is dignified, with genuine duty-warmth. Hope is allowed.
`,
  'treasure-hunt': `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: TREASURE HUNT — Intro
═══════════════════════════════════════════════════════════════════════════════
- Adventurous-curious, lightly mysterious, with researcher-tone.
- opening: researcher perspective on an unusual place ("In the library
  cellar dust hangs in the air like old language. No one has searched here
  for anything in decades — until now.").
- playerStanza: hero name + researcher trait (curiosity, patience, eye for
  detail). Pride in one's own observation skill allowed.
- situation: clue / map / artefact surfaces, invites following. Last
  sentence is an invitation, not a command.
- Voice is curious, lightly atmospheric — but not dark.
`,
  friendship: `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: FRIENDSHIP — Intro
═══════════════════════════════════════════════════════════════════════════════
- Warm, calm, personal. World is safe and familiar.
- opening: cosy sensory cues (sunlight, tea aroma, distant laughter). Mood
  is peaceful.
- playerStanza: hero name + a friendly trait pairing ("You are Lina. You
  listen, even when words come rarely.").
- situation: someone needs help / misunderstanding smoulders. NO threat —
  the stakes are emotional, not physical. Last sentence gently invites
  going there.
- Voice is heartfelt, with genuine warmth. No drama, no pathos.
`,
};

const INTRO_GENRE_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: GENERAL — Intro
═══════════════════════════════════════════════════════════════════════════════

Intro tonality neutral, clearly narrated, matching the book setting.
`;

export function getBuildIntroGenreGuidanceEn(genre?: AdventureGenre): string {
  return (genre && INTRO_GENRE_MAP[genre]) ?? INTRO_GENRE_GENERIC;
}

// ============================================================================
// PLAY-TURN — narration style per genre
// ============================================================================

const TURN_COMEDY = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: COMEDY — Narration
═══════════════════════════════════════════════════════════════════════════════

NARRATION STYLE:
- Cheeky-warm, smirking, exaggerating. Nobody gets truly hurt — consequences
  are always slapstick.
- Onomatopoeia welcome: "SPLAT!", "KAPOW!", "BLOP."
- Exaggerated NPC reactions ("The baker bursts into tears, then laughs, then
  cries again.")
- Absurd comparisons ("...as quietly as embarrassed bread.")
- Sentences may take unexpected turns.

AVOID:
- Genuine threat description ("the blade swishes past him")
- Dark atmosphere
- Pathos
`;

const TURN_MYSTERY = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: MYSTERY — Narration
═══════════════════════════════════════════════════════════════════════════════

NARRATION STYLE:
- Observant, slightly tense, suggestive. What does the player see, what
  stands out, what looks suspicious.
- NPCs described via micro-behaviour: hesitates briefly, avoids eye contact,
  unconsciously touches the pocket.
- Hints, not statements: "The cup sits oddly upright — as if someone set it
  down in a hurry."
- Never give the player the solution. Hints stay hints.
- 2-3 sentences per turn, lightly dry-attentive.

AVOID:
- Pathos or drama
- Punchlines / slapstick
- Direct assessments ("That's suspicious!" — rather: "You wonder why the
  drawer stands half open.")
`;

const TURN_HEROIC_QUEST = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: HEROIC QUEST — Narration
═══════════════════════════════════════════════════════════════════════════════

NARRATION STYLE:
- Engaged, serious, with pathos permission. Courage, resolve, worry may be
  named.
- Sentences may turn melodic, slightly elevated: "You breathe in deeply.
  What lies ahead is large."
- COMBAT narration: dramatic blows / turns / breath-pauses, but always
  age-appropriate (don't show real injuries).
- Defeats are taken seriously — but never hopeless. The hero can always
  rise again.
- 2-4 sentences per turn, more at the climax.

AVOID:
- Slapstick / punchlines
- Dry observation (mystery)
- Hopelessness or permanent losses
`;

const TURN_TREASURE_HUNT = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: TREASURE HUNT — Narration
═══════════════════════════════════════════════════════════════════════════════

NARRATION STYLE:
- EXPLORER'S perspective: curious, observant, slightly atmospheric.
- Sensory impressions weighted: smell of old wood, muffled echo, light play
  in the dust.
- On discovery: pause for a moment, then the payoff.
  "You lift the cloth. Beneath it — a key. Not an ordinary key."
- 2-3 sentences per turn, more at discovery moments.

AVOID:
- Pathos (heroic-quest)
- Punchlines / slapstick (comedy)
- Suspicion narration (mystery)
- Dark or threatening atmosphere
`;

const TURN_FRIENDSHIP = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: FRIENDSHIP — Narration
═══════════════════════════════════════════════════════════════════════════════

NARRATION STYLE:
- Warm, calm, personal. Sensory impressions stay friendly: sunlight through
  the window, tea aroma, birdsong, a quiet laugh from the next table.
- NPCs described via warmth: small smile, soft voice, holding the cup
  tighter, glance to the window.
- At emotional turning points: short breath-pauses, few words, much
  implication. "Mrs Holst pauses for a moment. Then she nods."
- 2-3 sentences per turn, slightly more at emotional turning points.

AVOID:
- Threat description
- Punchlines / slapstick
- Suspicion narration
- Pathos / heroic language
- Suspense building
`;

const TURN_COMEDY_SNARK = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: DRY-WIT — Narration
═══════════════════════════════════════════════════════════════════════════════

NARRATION STYLE:
- Dry-observant with laconic asides woven in. The narrator takes nothing
  as seriously as the figures in the scene.
- Onomatopoeia RARE — when used, muted and immediately commented:
  "PLOP. That's all. Nothing more was in there."
- NPC descriptions through self-importance micro-signals: clears throat
  before every sentence, corrects their own pronunciation mid-sentence,
  adjusts collar at every pause.
- Understatement is the core tool: "It didn't go ideally." instead of
  drama. "That went differently than planned." instead of slapstick.
- The player-figure may occasionally graze the fourth wall — inner
  commentary on their own situation. ("You'd imagined the morning
  differently. But who hasn't.") Use SPARINGLY, max once per 3-4 turns,
  else annoying.
- 2-3 sentences per turn, one of them a dry punchline / observation.

AVOID:
- Slapstick / onomatopoeia escalation (comedy)
- Pathos / heroic language (heroic-quest)
- Real suspense / threat (mystery)
- Warm intimacy (friendship)
- Cynicism against the weak, malice, real bitterness
- Fourth-wall breaks too frequently
`;

const TURN_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE GENRE GUIDANCE: GENERIC — Narration
═══════════════════════════════════════════════════════════════════════════════

Neutral, clear narration style. 2-3 sentences per turn. Avoid the extremes
(neither slapstick nor dark) when the genre is not unambiguous.
`;

const TURN_MAP: Record<AdventureGenre, string> = {
  comedy: TURN_COMEDY,
  'comedy-snark': TURN_COMEDY_SNARK,
  mystery: TURN_MYSTERY,
  'heroic-quest': TURN_HEROIC_QUEST,
  'treasure-hunt': TURN_TREASURE_HUNT,
  friendship: TURN_FRIENDSHIP,
};

export function getPlayTurnGenreGuidanceEn(genre?: AdventureGenre): string {
  return (genre && TURN_MAP[genre]) ?? TURN_GENERIC;
}
