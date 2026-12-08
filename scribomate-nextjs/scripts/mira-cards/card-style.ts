/**
 * Story Spark — Card Image Style (Cards Mode)
 *
 * Separate style template from the Pitch images. Cards-mode is a tarot-style
 * ritual: 3 cards are drawn, flipped, and woven by the LLM into a 1-sentence
 * pitch. The visual language is intentionally different from Tonight pitches:
 *   - Pitches    = full storybook-cover scenes (princess + dragon + forest)
 *   - Cards      = iconic single-subject card art (just the dragon, floating)
 *
 * Why different: cards combine. Each card stands alone, then the LLM weaves
 * meaning from the 3-card draw. If each card looked like a finished scene,
 * the combination would feel cluttered. Iconic single-subject art reads as
 * "this is a card" — a tarot-style game piece, not a story preview.
 *
 * Format: 3:4 portrait matches the mock card-form (96×140px in DCardStack).
 */

import type { CardArchetype } from './cardTypes';

const EDGE_TO_EDGE_PREFIX =
  'Full bleed illustration that fills the entire canvas to all edges with no white borders, margins or vignette. ';

/**
 * Default style template for hero / object / virtue / conflict / special.
 * Replace `{{SUBJECT}}` and `{{ARCHETYPE_HINT}}` per card.
 * Anchored on dark linen-edged background (matches mock card stock #1a1815).
 */
const STYLE_TEMPLATE =
  'Centered iconic single-subject card art of {{SUBJECT}}, {{ARCHETYPE_HINT}}, ' +
  'soft glowing aura behind the subject, painterly CGI background fading to deep dark linen-textured edges, ' +
  'subtle radial spotlight from above, feature-animation-quality character and object rendering, ' +
  'perfect readable silhouette even at small thumbnail sizes, magical ceremonial tarot-card atmosphere, ' +
  'single subject focus with no scene narrative, vibrant but harmonious colors, smooth gradients, ' +
  'soft highlights and subtle shading, no photorealism, no gritty textures, ' +
  'stylised 3D animated feature meets high-end game UI style, clean shapes with refined details, ' +
  'no text, no numbers, 3:4 portrait format for tarot card display';

export const CARD_BASE_STYLE = EDGE_TO_EDGE_PREFIX + STYLE_TEMPLATE;

/**
 * Settings need a separate template — the default "Centered iconic
 * single-subject" wording reliably tricks Imagen into inserting a central
 * human figure, even with strong "no characters" negation in the scene.
 * Settings reframe: the LANDSCAPE is the only subject, no figure to center on.
 */
const SETTING_STYLE_TEMPLATE =
  'Wide atmospheric environmental scene of {{SUBJECT}}, {{ARCHETYPE_HINT}}, ' +
  'the landscape itself is the only subject, no central character or figure to focus on, ' +
  'the scene fills the entire frame completely edge-to-edge with absolutely no border vignette frame or dark margin, ' +
  'environment extending naturally past all four image boundaries, ' +
  'painterly CGI background with strong depth into the scene, ' +
  'soft ambient lighting from natural sources within the scene like sky lanterns or magical glows, ' +
  'feature-animation-quality environment rendering, perfect readable silhouette of the location at small thumbnail sizes, ' +
  'magical tarot-card atmosphere, no figures of any kind no people no humans no children no creatures no animals, ' +
  'vibrant but harmonious colors, smooth gradients, soft highlights and subtle shading, ' +
  'no photorealism, no gritty textures, stylised 3D animated feature meets high-end game UI style, ' +
  'clean shapes with refined details, no text, no numbers, 3:4 portrait format';

export const CARD_SETTING_STYLE = EDGE_TO_EDGE_PREFIX + SETTING_STYLE_TEMPLATE;

/**
 * Per-archetype atmosphere hint. Steers Imagen toward the right
 * card-category-appropriate composition without leaving abstract cards
 * (virtues, conflicts, specials) up to chance.
 */
export const CARD_ARCHETYPE_HINT: Record<CardArchetype, string> = {
  hero:
    'centered character portrait standing firmly grounded against a soft dark backdrop, character facing forward with kind expressive eyes, warm spotlight from above',
  setting:
    'wide expansive environmental shot with strong depth into the location, no central focal subject',
  conflict:
    'dramatic but gentle symbolic moment, abstract metaphor of the problem rendered visually, no scary or violent imagery',
  object:
    'single object floating in soft museum-spotlight, the item rendered as a precious magical artifact with subtle glow',
  virtue:
    'luminous abstract symbol composition with ethereal glow, no human figures unless essential, allegorical visualization of the virtue as light shape and color',
};

export function buildCardPrompt(subject: string, archetype: CardArchetype): string {
  const template = archetype === 'setting' ? CARD_SETTING_STYLE : CARD_BASE_STYLE;
  return template
    .replace('{{SUBJECT}}', subject.trim())
    .replace('{{ARCHETYPE_HINT}}', CARD_ARCHETYPE_HINT[archetype]);
}
