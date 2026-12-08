/**
 * Age-group-specific guidance for children's book concept generation (English)
 *
 * Replaces the generic BOOK_TYPE_GUIDANCE[childrens_book] block in the
 * concept generation system message when a specific target age group is selected.
 *
 * Focus: Story architecture — plot complexity, conflict, tone, avoid-list.
 * Does NOT prescribe protagonist types, themes or settings (those come from the conversation).
 */

const GUIDANCE_2_3 = `
═══════════════════════════════════════════════════════════════════════════════
BOOK TYPE CONTEXT: BOARD BOOK / READ-ALOUD (Ages 2-3)
═══════════════════════════════════════════════════════════════════════════════

STRUCTURE THE CONCEPT AGE-APPROPRIATELY:
- Very simple linear plot, few scenes, no subplot
- Gentle conflict that resolves positively, no real threat
- Few characters, clearly distinguishable
- Manageable number of location changes
- Tone: Playful, warm, wonderful

AVOID IN THE CONCEPT:
- Violence, death, or loss of any kind
- Separation from caregivers
- Complex moral dilemmas
- Frightening antagonists
`;

const GUIDANCE_4_6 = `
═══════════════════════════════════════════════════════════════════════════════
BOOK TYPE CONTEXT: PICTURE BOOK (Ages 4-6)
═══════════════════════════════════════════════════════════════════════════════

STRUCTURE THE CONCEPT AGE-APPROPRIATELY:
- One clear main conflict with positive resolution
- Clear structure without complex subplots
- Conflict is resolved through ingenuity or teamwork
- Tone: Encouraging, humorous, adventurous

AVOID IN THE CONCEPT:
- Violence, death (except handled very gently)
- Romantic relationships
- Dystopian scenarios
- Hopeless situations
`;

const GUIDANCE_7_8 = `
═══════════════════════════════════════════════════════════════════════════════
BOOK TYPE CONTEXT: EARLY READER (Ages 7-8)
═══════════════════════════════════════════════════════════════════════════════

STRUCTURE THE CONCEPT AGE-APPROPRIATELY:
- More complex story arcs allowed, subplots and cliffhangers possible
- Real obstacles that must be overcome
- Characters may have flaws and grow from them
- Resolution may contain bittersweet elements
- Tone: Exciting, gripping, clever

AVOID IN THE CONCEPT:
- Explicit violence or realistic war scenes
- Romance beyond a light crush
- Hopeless endings with no way out
- Excessively dark atmosphere for extended stretches
`;

const GUIDANCE_9_11 = `
═══════════════════════════════════════════════════════════════════════════════
BOOK TYPE CONTEXT: MIDDLE GRADE (Ages 9-11)
═══════════════════════════════════════════════════════════════════════════════

STRUCTURE THE CONCEPT AGE-APPROPRIATELY:
- Multi-strand plots allowed, unexpected twists possible
- Emotional depth: Ambivalent feelings, inner conflicts, perspective shifts
- Resolution may leave open questions but must be hopeful
- Tone: Authentic, dynamic, respectful and on equal terms

AVOID IN THE CONCEPT:
- Explicit violence or sexual content
- Drug abuse as a theme
- Hopeless despair without a glimmer of hope
- Condescending or preachy tone
`;

const GUIDANCE_12_13 = `
═══════════════════════════════════════════════════════════════════════════════
BOOK TYPE CONTEXT: TWEEN / UPPER MIDDLE GRADE (Ages 12-13)
═══════════════════════════════════════════════════════════════════════════════

STRUCTURE THE CONCEPT AGE-APPROPRIATELY:
- Multi-layered plot with interwoven narrative strands and deliberate time jumps
- Morally complex situations without simple black-and-white solutions
- Socially relevant themes (justice, prejudice, environment, identity) may carry the story
- Unreliable perspectives and plot twists as structural elements
- Resolution may be ambivalent but must show protagonists' agency
- Tone: Bold, reflective, intellectually challenging, never preachy

AVOID IN THE CONCEPT:
- Explicit violence, sexual, or drug scenes
- Pervasively hopeless atmosphere without a glimmer of hope
- Condescending or simplistic treatment of complex themes
- Clichéd character constellations
`;

const GUIDANCE_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
BOOK TYPE CONTEXT: CHILDREN'S BOOK (Ages 2-13)
═══════════════════════════════════════════════════════════════════════════════

STRUCTURE THE CONCEPT CHILD-APPROPRIATELY:
- Clear story arc with positive or hopeful resolution
- Age-appropriate conflicts, not excessively threatening
- Integrate humor and playful elements
- Tone: Warm, encouraging, imaginative

AVOID IN THE CONCEPT:
- Violence, death, loss (except handled very gently)
- Dystopian or dark scenarios
- Frightening antagonists
`;

const AGE_GUIDANCE_MAP: Record<string, string> = {
  '2-3': GUIDANCE_2_3,
  '4-6': GUIDANCE_4_6,
  '7-8': GUIDANCE_7_8,
  '9-11': GUIDANCE_9_11,
  '12-13': GUIDANCE_12_13,
};

/**
 * Returns age-specific guidance for children's book concept generation (English).
 *
 * @param ageGroup - Target age group ('2-3', '4-6', '7-8', '9-11', '12-13') or undefined
 * @returns Guidance block string to inject into system message
 */
export function getConceptAgeGuidanceEn(ageGroup?: string): string {
  if (ageGroup && AGE_GUIDANCE_MAP[ageGroup]) {
    return AGE_GUIDANCE_MAP[ageGroup];
  }
  return GUIDANCE_GENERIC;
}
