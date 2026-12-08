/**
 * Adventure-Mode age-group guidance (English)
 *
 * English mirror of `prompts/de/adventure/age-guidance.ts`. Same structure,
 * same eligibility (7-8, 9-11, 12-13 — younger groups fall to GENERIC).
 *
 * Five getters, one per UseCase. Inject the returned block into the
 * user-message of the corresponding adventure-build / play-turn prompt.
 */

// ============================================================================
// EXTRACT — playability assessment + estimatedDifficulty
// ============================================================================

const EXTRACT_7_8 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE EXTRACT GUIDANCE: EARLY READER (ages 7-8)
═══════════════════════════════════════════════════════════════════════════════

HOOK ASSESSMENT GOALS:
- A story is playable already with 1 clear hero + 1 clear obstacle + 1 location
- Be generous with isPlayable — young players prefer small, short quests
- estimatedDifficulty: max 2 (1=trivial, 2=easy). NEVER 3+ for this age.
- estimatedBeatCount: 3 to max 5 (shorter quest = faster sense of achievement)
- tone: prefer "peaceful", "adventurous", "humorous". Avoid "spooky".

ADDITIONAL FILTERS:
- No central death, no permanent loss of a caregiver
- No war / no realistic violence
- Ignore subplots — focus on the main thread
`;

const EXTRACT_9_11 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE EXTRACT GUIDANCE: MIDDLE-GRADE (ages 9-11)
═══════════════════════════════════════════════════════════════════════════════

HOOK ASSESSMENT GOALS:
- Playable when: 1+ hero, multiple obstacles, at least 2 locations, supporting characters
- estimatedDifficulty: 2 to 3 (medium depth). 1 only for very simple stories; avoid 4+.
- estimatedBeatCount: 5 to 7
- tone: full spectrum (peaceful, mysterious, adventurous, spooky, humorous)
- Multi-strand plots are okay — extracting a subquest from the book is allowed

FILTERS:
- Explicit violence not playable (too intense)
- Hopeless despair as quest theme → isPlayable=false
`;

const EXTRACT_12_13 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE EXTRACT GUIDANCE: TWEEN (ages 12-13)
═══════════════════════════════════════════════════════════════════════════════

HOOK ASSESSMENT GOALS:
- Playable when: complex character constellations, multiple obstacles, moral ambivalence
- estimatedDifficulty: 3 to 4 (demanding). 5 only for genuinely puzzling stories.
- estimatedBeatCount: 6 to 9 (full range)
- tone: full spectrum, "mysterious" and "spooky" especially suitable
- Multiple parallel quest hooks welcome — extract up to 3

FILTERS:
- Content with explicitly adult themes (sex, hard drugs) → isPlayable=false
- Otherwise generous
`;

const EXTRACT_14_PLUS = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE EXTRACT GUIDANCE: ADULT (14+ — YoungAdult / Novel)
═══════════════════════════════════════════════════════════════════════════════

HOOK ASSESSMENT GOALS:
- Playable when: complex character constellations, multi-layered conflict, moral ambivalence, subtext.
- estimatedDifficulty: 3 to 5 (full range — adult material sustains demanding puzzles and hard DARE).
- estimatedBeatCount: 7 to 10 (long attention span, larger worlds possible).
- tone: full spectrum allowed; "mysterious", "spooky", and "tense" welcome.
- Multiple parallel quest hooks welcome — extract up to 4.

FILTERS:
- Explicitly youth-endangering content (graphic sex, hard-drug glorification, excessive gore) → isPlayable=false.
- Realistic violence in the source material may be thematized in the adventure but never mechanically celebrated (no Combat-Beat that produces murder-glorification narration).
- Otherwise very generous — adult material carries subtext and ambiguity.
`;

const EXTRACT_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE EXTRACT GUIDANCE: GENERAL
═══════════════════════════════════════════════════════════════════════════════

Keep estimatedDifficulty medium (2-3), estimatedBeatCount in the 3-7 range.
Avoid explicit violence, sex, or drugs as quest themes. Otherwise be
generous with isPlayable.
`;

const EXTRACT_MAP: Record<string, string> = {
  '7-8': EXTRACT_7_8,
  '9-11': EXTRACT_9_11,
  '12-13': EXTRACT_12_13,
  '14+': EXTRACT_14_PLUS,
};

export function getExtractHooksAgeGuidanceEn(ageGroup?: string): string {
  return (ageGroup && EXTRACT_MAP[ageGroup]) ?? EXTRACT_GENERIC;
}

// ============================================================================
// BUILD-BEATS — Beat complexity + completion-trigger depth
// ============================================================================

const BEATS_7_8 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE BEAT GUIDANCE: EARLY READER (ages 7-8)
═══════════════════════════════════════════════════════════════════════════════

BEAT DESIGN FOR THIS AGE:
- 3-5 beats (shorter quest, faster sense of achievement)
- Completion triggers SIMPLE: primarily has-item OR visited-location OR npc-status
- NO deeply nested all-of / any-of (max 1 nesting level)
- Beats are clearly separated, no subplot
- COMBAT beats, if at all: requiredSuccesses=2, maxAttempts=5 (difficulty is set code-side)
- At most 1 COMBAT beat per adventure

AVOID:
- Ambiguous win conditions
- Multiple parallel solution paths (any-of with 3+ triggers) — confuses young players
- Dark tonality, loss themes
- Beat transitions with complex has-knowledge requirements
`;

const BEATS_9_11 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE BEAT GUIDANCE: MIDDLE-GRADE (ages 9-11)
═══════════════════════════════════════════════════════════════════════════════

BEAT DESIGN FOR THIS AGE:
- 5-7 beats
- Completion triggers medium: has-item, has-knowledge, npc-status, freely combined
- all-of / any-of with up to 2 sub-triggers allowed (1 nesting level)
- 1-2 alternative solution paths (any-of with 2 triggers) for more agency
- COMBAT beats: requiredSuccesses=2-3, maxAttempts=5 (difficulty is set code-side)
- 1-2 COMBAT beats per adventure possible

RECOMMENDED:
- DISCOVERY beats with has-knowledge triggers (detective work)
- OBSTACLE beats with item-combination requirements
`;

const BEATS_12_13 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE BEAT GUIDANCE: TWEEN (ages 12-13)
═══════════════════════════════════════════════════════════════════════════════

BEAT DESIGN FOR THIS AGE:
- 6-9 beats (full range)
- Completion triggers complex: deeply nested all-of / any-of allowed (up to 2 levels)
- Multiple parallel solution paths (any-of with 3+ triggers) for maximum agency
- COMBAT beats: requiredSuccesses=3, maxAttempts=5 (difficulty is set code-side)
- 2-3 COMBAT beats per adventure possible, ideally one CLIMAX COMBAT at the end
- Moral choices in beat transitions allowed (npc-status with alternative states)

RECOMMENDED:
- CLIMAX beat with all-of over multiple has-knowledge + has-item
- At least 1 OBSTACLE beat with any-of (2-3 solution paths)
`;

const BEATS_14_PLUS = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE BEAT GUIDANCE: ADULT (14+)
═══════════════════════════════════════════════════════════════════════════════

BEAT DESIGN FOR THIS AGE:
- Beat count 7-10 — full substance, parallel storylines welcome.
- Completion triggers freely nestable: all-of / any-of up to 3 levels deep.
- Multiple parallel solution paths (any-of with 3-5 triggers) are encouraged.
- COMBAT-beats: requiredSuccesses=3-4, maxAttempts=5 (difficulty is set code-side). Up to 3 per adventure.
- When adventureGenre='comedy-snark', the CLIMAX may be a verbal showdown — the player dismantles the antagonist's self-importance through logic. Mechanics (D6, requiredSuccesses) stay the same, only narration and fail-outcomes are dialogue-focused.
- Moral choice points in beat transitions explicitly welcome (npc-status with alternative states, multiple possible winners).

RECOMMENDED:
- CLIMAX-beat with all-of condition over 3+ has-knowledge + has-item.
- At least 2 OBSTACLE-beats with any-of (3-4 solution paths).
- Ambivalent resolution allowed (player solves the quest but something is lost).
`;

const BEATS_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE BEAT GUIDANCE: GENERAL
═══════════════════════════════════════════════════════════════════════════════

Beat count 4-7, completion triggers simple to medium, at most 2 COMBAT-beats
per adventure (difficulty is set code-side).
`;

const BEATS_MAP: Record<string, string> = {
  '7-8': BEATS_7_8,
  '9-11': BEATS_9_11,
  '12-13': BEATS_12_13,
  '14+': BEATS_14_PLUS,
};

export function getBuildBeatsAgeGuidanceEn(ageGroup?: string): string {
  return (ageGroup && BEATS_MAP[ageGroup]) ?? BEATS_GENERIC;
}

// ============================================================================
// BUILD-CAST — NPC count, dialogue depth, status distribution
// ============================================================================

const CAST_7_8 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE CAST GUIDANCE: EARLY READER (ages 7-8)
═══════════════════════════════════════════════════════════════════════════════

CAST DESIGN FOR THIS AGE:
- 3-5 NPCs total, dialogueHints VERY SIMPLE ("friendly, speaks slowly and clearly")
- initialStatus: prefer "friendly" or "neutral", max 1 "hostile" NPC

AVOID:
- NPCs with dialogueHints like "manipulative", "double-meaning", "ulterior motives"
- More than 1 "hostile" NPC
`;

const CAST_9_11 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE CAST GUIDANCE: MIDDLE-GRADE (ages 9-11)
═══════════════════════════════════════════════════════════════════════════════

CAST DESIGN FOR THIS AGE:
- 5-8 NPCs, dialogueHints more nuanced ("suspicious at first, warms up to gifts")
- NPC status: 1-2 "hostile" for conflict is fine

RECOMMENDED:
- 1 "hostile" or "neutral" NPC who becomes "friendly" via a quest action (redemption arc)
`;

const CAST_12_13 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE CAST GUIDANCE: TWEEN (ages 12-13)
═══════════════════════════════════════════════════════════════════════════════

CAST DESIGN FOR THIS AGE:
- 7-12 NPCs, dialogueHints may be morally ambivalent ("pretends to help, has own agenda")
- Multiple "hostile" NPCs possible, also shifting status (friendly → hostile on betrayal)
- NPC constellations with real social dynamics (feuds, alliances among NPCs)
`;

const CAST_14_PLUS = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE CAST GUIDANCE: ADULT (14+)
═══════════════════════════════════════════════════════════════════════════════

CAST DESIGN FOR THIS AGE:
- 7-14 NPCs, dialogueHints psychologically deep and ambivalent ("competent and resigned, helps from duty not warmth").
- Multiple "hostile" NPCs possible, fluid status transitions (friendly → hostile → friendly with the right action).
- NPCs may be unreliable narrators — what they say need not be true.
- Social dynamics between NPCs are visible (alliances, rivalries, old wounds).
- At least 1 NPC with unspoken, half-visible backstory (never fully revealed but shapes their behavior).

RECOMMENDED:
- 1-2 NPCs with unresolvable ambivalence (no "right" or "wrong" — player picks a reading).
- An antagonist with comprehensible inner logic (no "evil because evil").
`;

const CAST_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE CAST GUIDANCE: GENERAL
═══════════════════════════════════════════════════════════════════════════════

5-8 NPCs, dialogueHints clearly worded. Max 2 "hostile" NPCs.
`;

const CAST_MAP: Record<string, string> = {
  '7-8': CAST_7_8,
  '9-11': CAST_9_11,
  '12-13': CAST_12_13,
  '14+': CAST_14_PLUS,
};

export function getBuildCastAgeGuidanceEn(ageGroup?: string): string {
  return (ageGroup && CAST_MAP[ageGroup]) ?? CAST_GENERIC;
}

// ============================================================================
// BUILD-MAP — location topology + NPC placement
// ============================================================================

// NOTE: Concrete location counts no longer come from age-guidance — the
// dynamic `minLocations` floor (see sizing.ts) collided with the age numbers
// and the LLM kept picking the lower one. Age-guidance now only carries
// topology + complexity hints; the concrete floor lives in the map prompt
// itself (PFLICHT block).

const MAP_7_8 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE MAP GUIDANCE: EARLY READER (ages 7-8)
═══════════════════════════════════════════════════════════════════════════════

MAP DESIGN FOR THIS AGE:
- Small, easily grasped world. Each location has 1-2 direct connections.
- No complex hub topologies.
- Use requiredBeatId gates SPARINGLY (at most 1 gated location).

AVOID:
- Nested rooms (cave IN mountain IN forest — too complex).
`;

const MAP_9_11 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE MAP GUIDANCE: MIDDLE-GRADE (ages 9-11)
═══════════════════════════════════════════════════════════════════════════════

MAP DESIGN FOR THIS AGE:
- Hub-and-spoke topologies allowed.
- 1-2 requiredBeatId gates for hidden / later locations.
- Locations can have narrative depth (one location may be a hub with 3-4 spokes).
`;

const MAP_12_13 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE MAP GUIDANCE: TWEEN (ages 12-13)
═══════════════════════════════════════════════════════════════════════════════

MAP DESIGN FOR THIS AGE:
- More complex topologies (loops, multiple hubs allowed).
- 2-3 requiredBeatId gates for deeper secrets.
`;

const MAP_14_PLUS = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE MAP GUIDANCE: ADULT (14+)
═══════════════════════════════════════════════════════════════════════════════

MAP DESIGN FOR THIS AGE:
- Complex topologies allowed: loops, multiple hubs, branched sub-networks.
- 3-4 requiredBeatId gates for deep secrets and late reveals.
- Locations may have multiple "aggregate states" (same location, different atmosphere after a story beat).
- Atmosphere may be consistently dark, melancholic, or ironically resigned.
`;

const MAP_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE MAP GUIDANCE: GENERAL
═══════════════════════════════════════════════════════════════════════════════

Clear topology. 1-2 beat-gated locations.
`;

const MAP_MAP: Record<string, string> = {
  '7-8': MAP_7_8,
  '9-11': MAP_9_11,
  '12-13': MAP_12_13,
  '14+': MAP_14_PLUS,
};

export function getBuildMapAgeGuidanceEn(ageGroup?: string): string {
  return (ageGroup && MAP_MAP[ageGroup]) ?? MAP_GENERIC;
}

// ============================================================================
// BUILD-ITEMS — item distribution per age (split from BUILD-ACTIONS)
// ============================================================================

const ITEMS_7_8 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE ITEMS GUIDANCE: EARLY READER (ages 7-8)
═══════════════════════════════════════════════════════════════════════════════

ITEM DESIGN FOR THIS AGE:
- Item descriptions VERY CLEAR what the item does (1 sentence, concrete).
- 1 critical item per beat is enough; max 1 "reward" item overall.
- Item names simple and familiar ("Red Key", "Acorn Hat", not "Enchanted Relic Totem").
- "optional" items sparingly — young players should focus on the critical ones.
`;

const ITEMS_9_11 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE ITEMS GUIDANCE: MIDDLE-GRADE (ages 9-11)
═══════════════════════════════════════════════════════════════════════════════

ITEM DESIGN FOR THIS AGE:
- Several "optional" and "reward" items for exploration appeal.
- Items with clear function, but room for 1-2 nested solutions
  (e.g. hammer + stone = bridge).
- Item descriptions with a small narrative bonus, not just function
  ("A gnarled walking staff, older than any tree here.").
`;

const ITEMS_12_13 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE ITEMS GUIDANCE: TWEEN (ages 12-13)
═══════════════════════════════════════════════════════════════════════════════

ITEM DESIGN FOR THIS AGE:
- Items with multi-use (e.g. rope as climbing AND tying).
- At least 1 item needed for a 3+-step puzzle (with beat-gate in between).
- Several "optional" and "reward" items, some with their own mini-lore hint
  in the description.
`;

const ITEMS_14_PLUS = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE ITEMS GUIDANCE: ADULT (14+)
═══════════════════════════════════════════════════════════════════════════════

ITEM DESIGN FOR THIS AGE:
- Items with genuine multi-use across multiple beats.
- At least 1 item used in a 4+-step puzzle (with beat-gates between steps).
- Multiple "optional" and "reward" items with mini-lore in description (hint at backstory, don't spell it out).
- Item names may be precise-specific ("notebook with a glued-in postcard from Trieste, 1962").
- Descriptions with literary observation, not pure function ("glasses with lenses missing where tears have eaten the coating away").
`;

const ITEMS_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE ITEMS GUIDANCE: GENERAL
═══════════════════════════════════════════════════════════════════════════════

Items with understandable function, clear names, concise descriptions.
`;

const ITEMS_MAP: Record<string, string> = {
  '7-8': ITEMS_7_8,
  '9-11': ITEMS_9_11,
  '12-13': ITEMS_12_13,
  '14+': ITEMS_14_PLUS,
};

export function getBuildItemsAgeGuidanceEn(ageGroup?: string): string {
  return (ageGroup && ITEMS_MAP[ageGroup]) ?? ITEMS_GENERIC;
}

// ============================================================================
// BUILD-INTERACTABLES — hotspots / DARE / USE-combos (split from BUILD-ACTIONS)
// ============================================================================

const INTERACTABLES_7_8 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE INTERACTABLES GUIDANCE: EARLY READER (ages 7-8)
═══════════════════════════════════════════════════════════════════════════════

HOTSPOT DESIGN FOR THIS AGE:
- USE combinations INTUITIVE (key on lock, water on plant) — no creative riddles.
- Look texts short (1-2 sentences), no hidden clues.
- defaultGateMessage warm and encouraging (no "you can't do this.").

AVOID:
- USE combinations with 2+ steps (build item A from B + C, then use on D).
- Hidden items only reachable via DARE climbing.
`;

const INTERACTABLES_9_11 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE INTERACTABLES GUIDANCE: MIDDLE-GRADE (ages 9-11)
═══════════════════════════════════════════════════════════════════════════════

HOTSPOT DESIGN FOR THIS AGE:
- USE combinations slightly clever (item A + item B → item C, then on hotspot D).
- Look texts may contain hints toward solution paths (hidden but findable).
- defaultGateMessage may carry a small hint at what would fit instead.

RECOMMENDED:
- 1-2 nested item solutions per adventure (e.g. hammer + stone = bridge).
`;

const INTERACTABLES_12_13 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE INTERACTABLES GUIDANCE: TWEEN (ages 12-13)
═══════════════════════════════════════════════════════════════════════════════

HOTSPOT DESIGN FOR THIS AGE:
- USE combinations demanding, multi-step, with knowledge prerequisites.
- Look texts with REAL clues derivable via world logic.
- defaultGateMessage may be dry/matter-of-fact — the tween voice can take it.

RECOMMENDED:
- At least 1 puzzle with 3+ steps (item combination with beat gate in between).
`;

const INTERACTABLES_14_PLUS = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE INTERACTABLES GUIDANCE: ADULT (14+)
═══════════════════════════════════════════════════════════════════════════════

HOTSPOT DESIGN FOR THIS AGE:
- USE combinations demanding, multi-step, with knowledge AND item prerequisites combined.
- Look texts denser, more literary, with subtext (what is NOT said matters as much).
- defaultGateMessage may be dry, slightly resigned, or ironic.

RECOMMENDED:
- At least 2 puzzles with 4+ steps (item combination with multiple beat-gates between steps).
- DARE fail-outcomes with real consequences (items damaged, NPC status shifted, knowledge lost).
`;

const INTERACTABLES_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE INTERACTABLES GUIDANCE: GENERAL
═══════════════════════════════════════════════════════════════════════════════

USE combinations intuitive. Look texts clear and short.
`;

const INTERACTABLES_MAP: Record<string, string> = {
  '7-8': INTERACTABLES_7_8,
  '9-11': INTERACTABLES_9_11,
  '12-13': INTERACTABLES_12_13,
  '14+': INTERACTABLES_14_PLUS,
};

export function getBuildInteractablesAgeGuidanceEn(ageGroup?: string): string {
  return (ageGroup && INTERACTABLES_MAP[ageGroup]) ?? INTERACTABLES_GENERIC;
}

// ============================================================================
// BUILD-SELF — playerSelf voice + reflection (new: never had age-specific text)
// ============================================================================

const SELF_7_8 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE SELF GUIDANCE: EARLY READER (ages 7-8)
═══════════════════════════════════════════════════════════════════════════════

PLAYER SELF FOR THIS AGE:
- look.text: 1-2 very short sentences, what the player feels in themselves
  ("You take a deep breath. Your hands tingle with excitement.").
- talkSeeds: 1 entry is enough. Content: simple memory of mom/dad/friend.
- dares: max 1. Content: cheering yourself on. (difficulty is set code-side)
- useCombinations: may stay empty. If used: only ONE intuitive knowledge:-key.
- Voice is warm, encouraging, child-appropriate.
`;

const SELF_9_11 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE SELF GUIDANCE: MIDDLE-GRADE (ages 9-11)
═══════════════════════════════════════════════════════════════════════════════

PLAYER SELF FOR THIS AGE:
- look.text: 1-2 sentences with a small inner detail
  ("You take a deep breath, your hands tremble slightly — but your gaze is clear.").
- talkSeeds: 1-2 entries. Content: inner voice / memory of a role model / courage line.
- dares: 0-1. Content: convincing yourself to be brave. (difficulty is set code-side)
- useCombinations: 1-2 knowledge:-keys for inner monologue (memory as tool).
- Voice is reflective but positive. No cynical undertones.
`;

const SELF_12_13 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE SELF GUIDANCE: TWEEN (ages 12-13)
═══════════════════════════════════════════════════════════════════════════════

PLAYER SELF FOR THIS AGE:
- look.text: 1-3 sentences, may be ironic or self-annoyed
  ("You swallow. Who does this kind of thing? You, apparently.").
- talkSeeds: 2-3 entries. Content: inner conflict, ambiguous memories,
  self-doubts the player must sort through.
- dares: 1-2 entries with real internal hurdles (courage, pride, honesty). (difficulty is set code-side)
- useCombinations: 2-3 entries — either an item-id as key, or "knowledge:<factId>".
  Outcome is ONLY { narration, events } — no extra fields (no triggerCondition,
  no item_id, no outcome wrapper). See the JSON template at the bottom.
- Voice may carry sarcasm or bitter observations, but stays hopeful at its core.
`;

const SELF_14_PLUS = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE SELF GUIDANCE: ADULT (14+)
═══════════════════════════════════════════════════════════════════════════════

PLAYER-SELF FOR THIS AGE:
- look.text: 2-4 sentences with genuine self-reflection. Inner observation may be ambivalent, ironic, or uncomfortable
  ("You exhale. What you're about to do isn't heroic. Maybe heroic is a word from a simpler time anyway.").
- talkSeeds: 3-4 entries with real inner conflict — moral grey zones, old guilt, unresolved relationships.
- dares: 1-3 entries with inner hurdles + real stakes (honesty, admission, sacrifice). (difficulty is set code-side)
- useCombinations: 3-5 entries — item IDs or "knowledge:<factId>", with narrative depth.
- Voice may be dry-sarcastic (especially when adventureGenre='comedy-snark'), melancholic, or quietly resigned — but never nihilistic or self-destructive.
`;

const SELF_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE SELF GUIDANCE: GENERAL
═══════════════════════════════════════════════════════════════════════════════

playerSelf with clear voice, 1-2 talkSeeds, 0-1 dares.
Voice appropriate to the adventure's tonality.
`;

const SELF_MAP: Record<string, string> = {
  '7-8': SELF_7_8,
  '9-11': SELF_9_11,
  '12-13': SELF_12_13,
  '14+': SELF_14_PLUS,
};

export function getBuildSelfAgeGuidanceEn(ageGroup?: string): string {
  return (ageGroup && SELF_MAP[ageGroup]) ?? SELF_GENERIC;
}

// ============================================================================
// BUILD-INTRO — narrative onboarding (3 blocks at adventure start)
// ============================================================================

const INTRO_7_8 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE INTRO GUIDANCE: EARLY READER (ages 7-8)
═══════════════════════════════════════════════════════════════════════════════

INTRO TEXT FOR THIS AGE:
- Very short sentences (6-12 words). Simple vocabulary.
- opening: 2-3 very clear sentences. Concrete sensory cues (smell, sound,
  light). Friendly tension, no horror, no dark mood.
- playerStanza: 2-3 sentences. The hero's name appears in the first sentence.
  Character trait CONCRETE ("You are brave, even when your knees shake.").
- situation: 2-3 sentences. ONE clear problem, no parallel conflicts. The
  last sentence hints gently at a first option ("Maybe somewhere here a clue
  is waiting.").
- Voice is warm, encouraging. No irony, no subtext.

AVOID:
- Threat vocabulary, dark atmosphere, loss themes
- Multiple parallel conflicts — ONE clear problem
- Subordinate clauses
`;

const INTRO_9_11 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE INTRO GUIDANCE: MIDDLE-GRADE (ages 9-11)
═══════════════════════════════════════════════════════════════════════════════

INTRO TEXT FOR THIS AGE:
- Variable sentence length. Richer vocabulary, new words welcome.
- opening: 3-4 sentences. Atmospheric sensory cues (metaphor allowed: "The
  air tastes of old paper."). Stakes palpable but not overwhelming.
- playerStanza: 2-3 sentences. Name + 1 emotional anchor (what moves the
  hero RIGHT NOW, not just who they are in general). Real emotions
  (excitement, quiet fear, determination).
- situation: 2-3 sentences. Conflict named clearly with recognisable stakes.
  Last sentence raises a question the player can answer through action.
- Voice is engaged, with genuine emotional resonance.

RECOMMENDED:
- Cliffhanger feel in the last sentence of situation
- At least 1 sensory cue per block (see, hear, smell, feel)
`;

const INTRO_12_13 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE INTRO GUIDANCE: TWEEN (ages 12-13)
═══════════════════════════════════════════════════════════════════════════════

INTRO TEXT FOR THIS AGE:
- Variable sentence length, more literarily dense. Complex sentences with
  sub-clauses are fine.
- opening: 3-4 sentences with real atmosphere. Subtext allowed — what is
  not said also counts. Mood may be ambiguous (tense-curious,
  hopeful-hesitant).
- playerStanza: 3 sentences. Name + inner tension (what's contradicting
  itself in the character right now?). Self-observation, ideally with a
  small inner conflict.
- situation: 3 sentences. Conflict with layers — what's obviously at stake
  AND what hangs unspoken in the air. Last sentence opens a space of
  possibility without resolving it.
- Voice may carry irony, subtext, ambiguity. No "child-like" simplification.
`;

const INTRO_14_PLUS = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE INTRO GUIDANCE: ADULT (14+)
═══════════════════════════════════════════════════════════════════════════════

INTRO TEXT FOR THIS AGE:
- Variable sentence length, literary density. Long sentences with inserts
  allowed.
- opening: 3-5 sentences. Atmosphere through metaphorically working sensory
  cues. Subtext is mandatory, not optional. Mood may be melancholic, ironic,
  or unsettled — depending on book tonality.
- playerStanza: 3-4 sentences. Name + genuine interior (what the character
  doesn't admit, what they avoid, what they carry). Ambivalence allowed.
- situation: 3-4 sentences. Conflict with real complexity — no simple
  adversary, more a situation. Last sentence leaves open whether the right
  thing is even knowable.
- Voice may be dry, melancholic, quietly resigned — but never nihilistic.

RECOMMENDED:
- When adventureGenre='comedy-snark': laconic understatement as primary
  tool, occasional dry comment on the player's own situation.
- Atmosphere through subtext, not through adjective accumulation.
`;

const INTRO_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE INTRO GUIDANCE: GENERAL
═══════════════════════════════════════════════════════════════════════════════

3 blocks (opening / playerStanza / situation), 2nd-person "you" strictly.
Clear vocabulary, medium sentence length, one sensory cue per block.
`;

const INTRO_MAP: Record<string, string> = {
  '7-8': INTRO_7_8,
  '9-11': INTRO_9_11,
  '12-13': INTRO_12_13,
  '14+': INTRO_14_PLUS,
};

export function getBuildIntroAgeGuidanceEn(ageGroup?: string): string {
  return (ageGroup && INTRO_MAP[ageGroup]) ?? INTRO_GENERIC;
}

// ============================================================================
// PLAY-TURN — narration style per turn
// ============================================================================

const TURN_7_8 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE TURN GUIDANCE: EARLY READER (ages 7-8)
═══════════════════════════════════════════════════════════════════════════════

NARRATION FOR THIS AGE:
- Very short sentences (5-10 words)
- Simple vocabulary, new words only when explained by context
- 1-2 sentences per turn narration, MAX 3
- Repeat important info clearly (what did the player just do?)
- Praise on success: warm and concrete ("Great! You found the key.")
- No italicised words, no double meanings

AVOID:
- Sentences over 12 words
- Subordinate clauses
- Irony or subtext
- Dark or ambiguous atmosphere
`;

const TURN_9_11 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE TURN GUIDANCE: MIDDLE-GRADE (ages 9-11)
═══════════════════════════════════════════════════════════════════════════════

NARRATION FOR THIS AGE:
- Variable sentence length, build tension with short sentences in action moments
- Vocabulary differentiated, new terms welcome
- 2-3 sentences per turn, in important moments up to 4
- Descriptions may convey atmosphere
- Show real emotions — fear, relief, triumph

RECOMMENDED:
- Cliffhanger-like transitions at beat boundaries
- Sensory details (sound, smell, light)
`;

const TURN_12_13 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE TURN GUIDANCE: TWEEN (ages 12-13)
═══════════════════════════════════════════════════════════════════════════════

NARRATION FOR THIS AGE:
- Variable sentence length, denser prose
- Vocabulary rich, no "childish" simplification
- 2-4 sentences per turn, more at key moments
- Subtext, irony, ambiguous atmosphere allowed
- NPC voices clearly distinguishable (idiolect, tempo)

RECOMMENDED:
- Hint at the protagonist's inner reflection at key moments
- Setting atmosphere with real depth (light, smell, background sounds)
`;

const TURN_14_PLUS = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE TURN GUIDANCE: ADULT (14+)
═══════════════════════════════════════════════════════════════════════════════

NARRATION FOR THIS AGE:
- Variable sentence length, literary density. Long sentences with sub-clauses and insertions welcome.
- Vocabulary rich, precise, no simplification. Terminology fitting the setting allowed.
- 3-5 sentences per turn, more at key moments.
- Subtext, irony, ambiguity fully allowed — almost expected.
- NPC voices with distinct idiolects (word choice, tempo, pause-patterns).
- Inner reflection by the player may be directly woven in, not just hinted at.

RECOMMENDED:
- Build atmosphere through sensory impressions that work metaphorically (light as a mirror of emotional state).
- When adventureGenre='comedy-snark': dry-laconic understatement as primary tool, occasional fourth-wall breaks allowed (max 1 per 3-4 turns).
`;

const TURN_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE TURN GUIDANCE: GENERAL
═══════════════════════════════════════════════════════════════════════════════

2-3 sentences per turn, medium sentence length, clear vocabulary. Avoid
subtext and dark atmosphere when the age group is not clearly defined.
`;

const TURN_MAP: Record<string, string> = {
  '7-8': TURN_7_8,
  '9-11': TURN_9_11,
  '12-13': TURN_12_13,
  '14+': TURN_14_PLUS,
};

export function getPlayTurnAgeGuidanceEn(ageGroup?: string): string {
  return (ageGroup && TURN_MAP[ageGroup]) ?? TURN_GENERIC;
}
