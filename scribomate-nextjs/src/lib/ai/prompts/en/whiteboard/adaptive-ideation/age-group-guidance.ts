/**
 * Age-group-specific guidance for children's book adaptive ideation (English)
 *
 * Replaces the static BOOK_TYPE_GUIDANCE_EN[childrens_book] block when
 * a specific target age group is selected in the Whiteboard flow.
 *
 * Each block covers: protagonist types, themes, language hints,
 * plot structures, avoid-list, tonality.
 */

const GUIDANCE_2_3 = `
═══════════════════════════════════════════════════════════════════════════════
BOOK TYPE CONTEXT: BOARD BOOK / READ-ALOUD (Ages 2-3)
═══════════════════════════════════════════════════════════════════════════════

TAILOR YOUR QUESTIONS AND SUGGESTIONS TO:
- Protagonists: Animals, fantasy creatures, young children (ages 2-3)
- Themes: Everyday adventures, friendship, overcoming fears, discovering new things, family
- Story structure: Very simple linear plot, few scenes, no subplot
- Repetition: Use repeating patterns and refrains
- Humor: Slapstick, funny sounds, surprise moments
- Language: Maximum sentence length 8 words, simplest vocabulary, onomatopoeia

AVOID IN YOUR SUGGESTIONS:
- Any form of violence, death, or loss
- Separation from caregivers (parents, family)
- Complex emotions or moral dilemmas
- Frightening antagonists or dark atmosphere
- Abstract concepts that toddlers cannot understand

TONE OF YOUR RESPONSES:
- Gentle, warm, secure
- Playful and funny
- Wonderful and awe-inspiring
- Rhythmic and melodic (suitable for reading aloud)
`;

const GUIDANCE_4_6 = `
═══════════════════════════════════════════════════════════════════════════════
BOOK TYPE CONTEXT: PICTURE BOOK (Ages 4-6)
═══════════════════════════════════════════════════════════════════════════════

TAILOR YOUR QUESTIONS AND SUGGESTIONS TO:
- Protagonists: Kindergarten/preschool-age children, animals with human traits, fantasy creatures
- Themes: Friendship, courage, small adventures, siblings, pets, discovery
- Story structure: Clear chapter structure with short chapters, one main conflict with positive outcome
- Illustration: Story should be easy to illustrate (visual scenes)
- Humor: Wordplay, funny misunderstandings, humorous situations

AVOID IN YOUR SUGGESTIONS:
- Violence, death (except very gently: e.g., pet crossing the rainbow bridge)
- Romantic relationships
- Dystopian scenarios
- Complex subplots
- Slang or difficult foreign words

TONE OF YOUR RESPONSES:
- Encouraging and adventurous
- Exciting but never scary
- Humorous and imaginative
- Warm and friendly
`;

const GUIDANCE_7_8 = `
═══════════════════════════════════════════════════════════════════════════════
BOOK TYPE CONTEXT: EARLY READER (Ages 7-8)
═══════════════════════════════════════════════════════════════════════════════

TAILOR YOUR QUESTIONS AND SUGGESTIONS TO:
- Protagonists: Children ages 7-9 who independently solve problems, clever heroes
- Themes: Friendship, loyalty, justice, adventure, mysteries, fantasy worlds, outsider themes
- Story structure: More complex plots allowed (subplot possible), cliffhangers between chapters
- World-building: More detailed settings, rule systems (magic, technology)
- Character depth: Protagonists with flaws and real growth
- Tension: Real obstacles that must be overcome

AVOID IN YOUR SUGGESTIONS:
- Explicit violence or realistic war scenes
- Romance beyond a light crush
- Hopeless endings with no way out
- Excessively dark atmosphere for extended stretches
- Vulgar language

TONE OF YOUR RESPONSES:
- Exciting and gripping
- Adventurous and imaginative
- Clever and witty
- Empowering — children as heroes of their own story
`;

const GUIDANCE_9_11 = `
═══════════════════════════════════════════════════════════════════════════════
BOOK TYPE CONTEXT: MIDDLE GRADE (Ages 9-11)
═══════════════════════════════════════════════════════════════════════════════

TAILOR YOUR QUESTIONS AND SUGGESTIONS TO:
- Protagonists: Pre-teens and young teenagers exploring identity and belonging
- Themes: Self-discovery, first crush, group dynamics, bullying, justice, environment, diversity
- Story structure: Multiple strands allowed, deeper character development, unexpected twists
- Realism: Mix of fantasy and real-world problems (school, family, friends)
- Emotional depth: Ambivalent feelings, inner conflicts, perspective shifts
- Language: Longer sentences, more differentiated vocabulary, contemporary tone

AVOID IN YOUR SUGGESTIONS:
- Explicit violence or sexual content
- Drug abuse as a theme
- Hopeless despair without a glimmer of hope
- Condescending or preachy tone

TONE OF YOUR RESPONSES:
- Authentic and emotional
- Respectful and on equal terms
- Dynamic and fast-paced
- Hopeful despite challenges
`;

const GUIDANCE_12_13 = `
═══════════════════════════════════════════════════════════════════════════════
BOOK TYPE CONTEXT: TWEEN / UPPER MIDDLE GRADE (Ages 12-13)
═══════════════════════════════════════════════════════════════════════════════

TAILOR YOUR QUESTIONS AND SUGGESTIONS TO:
- Protagonists: Teenagers grappling with complex questions (identity, justice, belonging)
- Themes: Social relevance (prejudice, environment, social media, power), moral gray areas, first love
- Story structure: Interwoven narrative strands, time jumps, unreliable perspectives as deliberate device
- World-building: Complex social systems, realistic or mildly dystopian settings
- Character depth: Multi-dimensional characters with contradictory motivations and real growth
- Language: Literarily ambitious, irony and subtext, differentiated vocabulary

AVOID IN YOUR SUGGESTIONS:
- Explicit violence, sexual, or drug scenes
- Pervasively hopeless atmosphere
- Condescending or simplistic tone
- Clichéd character constellations without depth
- Excessive teen slang that quickly becomes dated

TONE OF YOUR RESPONSES:
- Intellectually challenging and respectful
- Bold and reflective
- Emotionally honest without overdramatizing
- Hopefully realistic — the world is complex but changeable
`;

/**
 * Fallback: current generic children's book block (for when no age group is selected).
 * Matches the existing BOOK_TYPE_GUIDANCE_EN[childrens_book] content.
 */
const GUIDANCE_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
BOOK TYPE CONTEXT: CHILDREN'S BOOK (Ages 2-13)
═══════════════════════════════════════════════════════════════════════════════

TAILOR YOUR QUESTIONS AND SUGGESTIONS TO:
- Ask about child-appropriate protagonists (children, animals, fantasy creatures)
- Suggest positive themes: friendship, courage, family, adventure
- Focus on magical/fantastical elements that appeal to children
- Think about simple, clear conflicts with positive outcomes
- Incorporate humor and playful situations

AVOID IN YOUR SUGGESTIONS:
- Violence, death, loss (except very gently handled)
- Romantic relationships or complex emotions
- Dystopian or dark scenarios
- Morally ambiguous situations
- Frightening antagonists

TONE OF YOUR RESPONSES:
- Warm, encouraging, playful
- Exciting but never scary
- Wonderful and imaginative
`;

const AGE_GUIDANCE_MAP: Record<string, string> = {
  '2-3': GUIDANCE_2_3,
  '4-6': GUIDANCE_4_6,
  '7-8': GUIDANCE_7_8,
  '9-11': GUIDANCE_9_11,
  '12-13': GUIDANCE_12_13,
};

/**
 * Returns age-specific guidance for children's book adaptive ideation (English).
 *
 * @param ageGroup - Target age group ('2-3', '4-6', '7-8', '9-11', '12-13') or undefined
 * @returns Guidance block string to inject into system message
 */
export function getChildrensBookGuidanceEn(ageGroup?: string): string {
  if (ageGroup && AGE_GUIDANCE_MAP[ageGroup]) {
    return AGE_GUIDANCE_MAP[ageGroup];
  }
  return GUIDANCE_GENERIC;
}
