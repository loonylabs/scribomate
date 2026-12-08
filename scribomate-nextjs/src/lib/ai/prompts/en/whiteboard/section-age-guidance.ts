/**
 * Age-group-specific guidance for children's book section writing (English)
 *
 * Replaces the generic BOOK_TYPE_GUIDANCE[childrens_book] block in the
 * section generation system message when a specific target age group is selected.
 *
 * Focus: Prose style — sentence length, vocabulary, narration techniques,
 * descriptions, avoid-list.
 * Does NOT constrain dialog proportion (default 15-25% unless explicitly
 * discussed in the whiteboard conversation).
 */

const GUIDANCE_2_3 = `
═══════════════════════════════════════════════════════════════════════════════
BOOK TYPE CONTEXT: BOARD BOOK / READ-ALOUD (Ages 2-3)
═══════════════════════════════════════════════════════════════════════════════

WRITING STYLE FOR THIS AGE GROUP:
- Short sentences (approximately 8 words maximum), simplest sentence structures
- Basic vocabulary, onomatopoeia (splash, boom, peep), phrase repetitions welcome (refrains, recurring sentences)
- Use repeating patterns and refrains — for character names, use pronouns (he/she) instead of repeating
- Descriptions sensory and simple: colors, sounds, textures
- Write rhythmically and melodically (suitable for reading aloud)

AVOID IN WRITING:
- Nested sentences or subordinate clauses
- Abstract descriptions or metaphors
- Frightening or dark passages
- Passive constructions
`;

const GUIDANCE_4_6 = `
═══════════════════════════════════════════════════════════════════════════════
BOOK TYPE CONTEXT: PICTURE BOOK (Ages 4-6)
═══════════════════════════════════════════════════════════════════════════════

WRITING STYLE FOR THIS AGE GROUP:
- Short to medium sentences, simple and clear vocabulary
- Show-don't-tell at a basic level, build in surprise moments
- Describe colorfully and visually, easily imaginable scenes
- Humor welcome: misunderstandings, funny situations, slapstick

AVOID IN WRITING:
- Long descriptive passages without action
- Complex nesting or flashbacks
- Dark or frightening atmosphere
- Preachy or moralizing passages
`;

const GUIDANCE_7_8 = `
═══════════════════════════════════════════════════════════════════════════════
BOOK TYPE CONTEXT: EARLY READER (Ages 7-8)
═══════════════════════════════════════════════════════════════════════════════

WRITING STYLE FOR THIS AGE GROUP:
- Variable sentence length — short sentences for tension, longer ones for descriptions
- Differentiated vocabulary, may introduce new terms when context explains them
- Use cliffhangers at chapter endings, build suspense
- Describe atmospherically and in detail
- Show real emotions, protagonist may experience fear and doubt and overcome them

AVOID IN WRITING:
- Explicit depictions of violence
- Excessively dark passages without a glimmer of hope
- Cynical or nihilistic undertones
- Vulgar language
`;

const GUIDANCE_9_11 = `
═══════════════════════════════════════════════════════════════════════════════
BOOK TYPE CONTEXT: MIDDLE GRADE (Ages 9-11)
═══════════════════════════════════════════════════════════════════════════════

WRITING STYLE FOR THIS AGE GROUP:
- Free, variable sentence length, literary structures allowed
- Sophisticated vocabulary, contemporary tone
- Use inner monologue, metaphors, perspective shifts, and tempo variations
- Multi-layered descriptions, symbolic levels allowed
- Portray ambivalent feelings and inner conflicts

AVOID IN WRITING:
- Explicit violence or sexual scenes
- Trivialization of drug abuse
- Hopeless despair without a glimmer of hope
- Condescending or preachy tone
- Excessive teen slang that quickly becomes dated
`;

const GUIDANCE_12_13 = `
═══════════════════════════════════════════════════════════════════════════════
BOOK TYPE CONTEXT: TWEEN / UPPER MIDDLE GRADE (Ages 12-13)
═══════════════════════════════════════════════════════════════════════════════

WRITING STYLE FOR THIS AGE GROUP:
- Literarily ambitious prose, deliberate stylistic devices (irony, understatement, foreshadowing)
- Complex sentence structures allowed, rhythmic alternation between short and long passages
- Unreliable narrator, stream-of-consciousness, and time jumps as narrative tools
- Differentiated vocabulary at the level of current young adult literature
- Intense inner perspective: thought streams, self-doubt, identity exploration rendered authentically
- Social themes (justice, prejudice, environment) may permeate the narrative

AVOID IN WRITING:
- Explicit violence, sexual, or drug scenes
- Pervasively hopeless or nihilistic atmosphere
- Condescending, preachy, or moralizing tone
- Excessive teen slang that quickly becomes dated
- Clichéd character portrayals without depth
`;

const GUIDANCE_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
BOOK TYPE CONTEXT: CHILDREN'S BOOK (Ages 2-13)
═══════════════════════════════════════════════════════════════════════════════

WRITING STYLE FOR CHILDREN'S BOOK:
- Prefer simple, clear sentences
- Vivid, visual descriptions
- Positive, encouraging language
- Active verbs

AVOID IN WRITING:
- Frightening or dark passages
- Overly complex sentence structures
- Preachy or moralizing passages
`;

const AGE_GUIDANCE_MAP: Record<string, string> = {
  '2-3': GUIDANCE_2_3,
  '4-6': GUIDANCE_4_6,
  '7-8': GUIDANCE_7_8,
  '9-11': GUIDANCE_9_11,
  '12-13': GUIDANCE_12_13,
};

/**
 * Returns age-specific guidance for children's book section writing (English).
 *
 * @param ageGroup - Target age group ('2-3', '4-6', '7-8', '9-11', '12-13') or undefined
 * @returns Guidance block string to inject into system message
 */
export function getSectionAgeGuidanceEn(ageGroup?: string): string {
  if (ageGroup && AGE_GUIDANCE_MAP[ageGroup]) {
    return AGE_GUIDANCE_MAP[ageGroup];
  }
  return GUIDANCE_GENERIC;
}
