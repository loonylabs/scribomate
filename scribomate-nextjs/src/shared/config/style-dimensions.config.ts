/**
 * Style Dimension Defaults Configuration
 *
 * Defines default values for all style dimensions (global and scene-specific)
 * per BookType. These serve as fallbacks when Narrative/Style/Beat don't
 * provide specific values.
 *
 * Architecture:
 * - Global dimensions: Apply to entire book (from Narrative/Style)
 * - Scene dimensions: Apply per scene (from Beat), can override global defaults
 *
 * Priority hierarchy:
 * 1. Beat (scene-specific) - highest priority
 * 2. Narrative/Style (global)
 * 3. BookType defaults (this file)
 * 4. Generic defaults (fallback)
 *
 * @module shared/config/style-dimensions.config
 */

import { BookType } from './book-types.config';

/**
 * Global style dimensions - apply to entire book
 * Set in Narrative and Style entities
 */
export interface GlobalStyleDimensions {
  /** How scenes are written - show (immersive) vs tell (summary) balance */
  defaultSceneApproach: string;
  /** Base pacing tendency for the book */
  defaultPacing: string;
  /** Default level of detail in scene descriptions */
  defaultDetailLevel: string;
  /** Default emotional intensity range */
  defaultEmotionalRange: string;
  /** What the prose should consistently avoid */
  proseConstraints: string;
  /** Emotional boundaries that should be maintained */
  toneGuardrails: string;
}

/**
 * Scene-specific style dimensions - apply per scene
 * Set in Beat entity, can override global defaults
 */
export interface SceneStyleDimensions {
  /** Pacing for this specific scene */
  scenePacing: string;
  /** Detail level for this specific scene */
  sceneDetailLevel: string;
  /** Emotional tone for this specific scene */
  sceneEmotionalTone: string;
  /** Show/tell approach for this specific scene */
  sceneApproach: string;
  /** Primary focus of this scene (dialogue, action, introspection, description) */
  sceneFocus: string;
  /** Prose style for this scene (sentence structure, language rhythm, vocabulary) */
  sceneProseStyle: string;
}

/**
 * Combined style dimensions for a book type
 */
export interface BookTypeStyleDefaults {
  global: GlobalStyleDimensions;
  scene: SceneStyleDimensions;
}

/**
 * BookType-specific default values for all style dimensions (ENGLISH).
 */
const BOOK_TYPE_STYLE_DEFAULTS_EN: Record<BookType, BookTypeStyleDefaults> = {
  [BookType.ChildrensBook]: {
    global: {
      defaultSceneApproach: 'balanced scenic with clear narrative bridges',
      defaultPacing: 'brisk and engaging, short scenes',
      defaultDetailLevel: 'moderate, focused on key visual moments',
      defaultEmotionalRange: 'warm and safe, clear emotional cues',
      proseConstraints: 'avoid complex metaphors, ambiguous morals, scary imagery without resolution',
      toneGuardrails: 'maintain warmth and encouragement, conflicts resolve positively',
    },
    scene: {
      scenePacing: 'quick, keep momentum',
      sceneDetailLevel: 'selective key details, avoid overwhelming',
      sceneEmotionalTone: 'clear and accessible',
      sceneApproach: 'scenic with action, show feelings through behavior',
      sceneFocus: 'balanced action and dialogue',
      sceneProseStyle: 'simple, rhythmic sentences with clear vocabulary',
    },
  },

  [BookType.YoungAdult]: {
    global: {
      defaultSceneApproach: 'immersive scenic with emotional depth',
      defaultPacing: 'dynamic, varies with emotional beats',
      defaultDetailLevel: 'rich emotional landscape, moderate physical detail',
      defaultEmotionalRange: 'intense and authentic, full emotional spectrum',
      proseConstraints: 'avoid condescension, overly simple explanations, dated references',
      toneGuardrails: 'authentic emotional honesty, hope present even in darkness',
    },
    scene: {
      scenePacing: 'emotionally driven',
      sceneDetailLevel: 'focus on internal experience',
      sceneEmotionalTone: 'raw and authentic',
      sceneApproach: 'deep immersion in character perspective',
      sceneFocus: 'internal experience with external catalyst',
      sceneProseStyle: 'flowing, emotionally charged prose with contemporary voice',
    },
  },

  [BookType.Novel]: {
    global: {
      defaultSceneApproach: 'fully immersive, literary scenic writing',
      defaultPacing: 'varied and deliberate, serves the narrative',
      defaultDetailLevel: 'rich and layered, rewards close reading',
      defaultEmotionalRange: 'nuanced, complex, morally ambiguous allowed',
      proseConstraints: 'avoid clichés, on-the-nose dialogue, telling over showing',
      toneGuardrails: 'maintain narrative voice consistency, allow darkness with purpose',
    },
    scene: {
      scenePacing: 'serves the scene purpose',
      sceneDetailLevel: 'rich, multi-sensory',
      sceneEmotionalTone: 'layered and complex',
      sceneApproach: 'full scene immersion, subtext over text',
      sceneFocus: 'scene-appropriate, typically character-driven',
      sceneProseStyle: 'literary, varied sentence structure with rich vocabulary',
    },
  },
};

/**
 * BookType-specific default values for all style dimensions (GERMAN).
 */
const BOOK_TYPE_STYLE_DEFAULTS_DE: Record<BookType, BookTypeStyleDefaults> = {
  [BookType.ChildrensBook]: {
    global: {
      defaultSceneApproach: 'ausgewogene szenische Darstellung mit klaren erzählerischen Brücken',
      defaultPacing: 'flott und mitreißend, kurze Szenen',
      defaultDetailLevel: 'moderat, fokussiert auf zentrale visuelle Momente',
      defaultEmotionalRange: 'warm und sicher, klare emotionale Signale',
      proseConstraints: 'komplexe Metaphern vermeiden, keine mehrdeutigen Moralvorstellungen, keine beängstigenden Bilder ohne Auflösung',
      toneGuardrails: 'Wärme und Ermutigung bewahren, Konflikte lösen sich positiv auf',
    },
    scene: {
      scenePacing: 'schnell, Schwung beibehalten',
      sceneDetailLevel: 'ausgewählte Schlüsseldetails, nicht überwältigen',
      sceneEmotionalTone: 'klar und zugänglich',
      sceneApproach: 'szenisch mit Handlung, Gefühle durch Verhalten zeigen',
      sceneFocus: 'ausgewogene Handlung und Dialog',
      sceneProseStyle: 'einfache, rhythmische Sätze mit klarem Vokabular',
    },
  },

  [BookType.YoungAdult]: {
    global: {
      defaultSceneApproach: 'immersive szenische Darstellung mit emotionaler Tiefe',
      defaultPacing: 'dynamisch, variiert mit emotionalen Beats',
      defaultDetailLevel: 'reiche emotionale Landschaft, moderate physische Details',
      defaultEmotionalRange: 'intensiv und authentisch, volles emotionales Spektrum',
      proseConstraints: 'Herablassung vermeiden, keine übermäßig einfachen Erklärungen, keine veralteten Referenzen',
      toneGuardrails: 'authentische emotionale Ehrlichkeit, Hoffnung auch in dunklen Momenten',
    },
    scene: {
      scenePacing: 'emotional getrieben',
      sceneDetailLevel: 'Fokus auf innere Erfahrung',
      sceneEmotionalTone: 'roh und authentisch',
      sceneApproach: 'tiefes Eintauchen in die Charakterperspektive',
      sceneFocus: 'innere Erfahrung mit äußerem Auslöser',
      sceneProseStyle: 'fließende, emotional aufgeladene Prosa mit zeitgenössischer Stimme',
    },
  },

  [BookType.Novel]: {
    global: {
      defaultSceneApproach: 'vollständig immersiv, literarisches szenisches Schreiben',
      defaultPacing: 'variiert und bedacht, dient der Erzählung',
      defaultDetailLevel: 'reich und vielschichtig, belohnt aufmerksames Lesen',
      defaultEmotionalRange: 'nuanciert, komplex, moralische Ambiguität erlaubt',
      proseConstraints: 'Klischees vermeiden, keine plumpen Dialoge, Zeigen statt Erzählen',
      toneGuardrails: 'narrative Stimmkonsistenz bewahren, Dunkelheit mit Zweck erlauben',
    },
    scene: {
      scenePacing: 'dient dem Szenenzweck',
      sceneDetailLevel: 'reich, multisensorisch',
      sceneEmotionalTone: 'vielschichtig und komplex',
      sceneApproach: 'volle Szenen-Immersion, Subtext über Text',
      sceneFocus: 'szenengerecht, typischerweise charaktergetrieben',
      sceneProseStyle: 'literarisch, variierte Satzstruktur mit reichem Vokabular',
    },
  },
};

/**
 * Generic fallback defaults when no BookType is specified (ENGLISH)
 */
const GENERIC_STYLE_DEFAULTS_EN: BookTypeStyleDefaults = {
  global: {
    defaultSceneApproach: 'scenic writing, show events as they happen',
    defaultPacing: 'varied, appropriate to content',
    defaultDetailLevel: 'moderate, balanced',
    defaultEmotionalRange: 'full range, appropriate to story',
    proseConstraints: 'avoid info dumps, maintain consistency',
    toneGuardrails: 'maintain established tone throughout',
  },
  scene: {
    scenePacing: 'appropriate to scene content',
    sceneDetailLevel: 'balanced detail',
    sceneEmotionalTone: 'scene-appropriate',
    sceneApproach: 'immersive scenic writing',
    sceneFocus: 'serves the narrative',
    sceneProseStyle: 'as globally defined',
  },
};

/**
 * Generic fallback defaults when no BookType is specified (GERMAN)
 */
const GENERIC_STYLE_DEFAULTS_DE: BookTypeStyleDefaults = {
  global: {
    defaultSceneApproach: 'szenisches Schreiben, Ereignisse so zeigen wie sie passieren',
    defaultPacing: 'variiert, dem Inhalt angemessen',
    defaultDetailLevel: 'moderat, ausgewogen',
    defaultEmotionalRange: 'volles Spektrum, der Geschichte angemessen',
    proseConstraints: 'Info-Dumps vermeiden, Konsistenz bewahren',
    toneGuardrails: 'etablierten Ton durchgehend beibehalten',
  },
  scene: {
    scenePacing: 'dem Szeneninhalt angemessen',
    sceneDetailLevel: 'ausgewogene Details',
    sceneEmotionalTone: 'szenengerecht',
    sceneApproach: 'immersives szenisches Schreiben',
    sceneFocus: 'dient der Erzählung',
    sceneProseStyle: 'wie global definiert',
  },
};

/**
 * @deprecated Use getStyleDefaults with locale parameter instead
 * Kept for backwards compatibility - returns English defaults
 */
export const BOOK_TYPE_STYLE_DEFAULTS = BOOK_TYPE_STYLE_DEFAULTS_EN;

/**
 * @deprecated Use getStyleDefaults with locale parameter instead
 * Kept for backwards compatibility - returns English defaults
 */
export const GENERIC_STYLE_DEFAULTS = GENERIC_STYLE_DEFAULTS_EN;

/**
 * Get style defaults for a given BookType and locale
 * Falls back to generic defaults if BookType is not specified
 *
 * @param bookType - The book type to get defaults for
 * @param locale - The locale ('de' or 'en'), defaults to 'en'
 */
export function getStyleDefaults(bookType?: BookType | string, locale: 'de' | 'en' = 'en'): BookTypeStyleDefaults {
  const defaults = locale === 'de' ? BOOK_TYPE_STYLE_DEFAULTS_DE : BOOK_TYPE_STYLE_DEFAULTS_EN;
  const genericDefaults = locale === 'de' ? GENERIC_STYLE_DEFAULTS_DE : GENERIC_STYLE_DEFAULTS_EN;

  if (bookType && bookType in defaults) {
    return defaults[bookType as BookType];
  }
  return genericDefaults;
}

/**
 * Get a specific global dimension with fallback hierarchy
 * Priority: provided value > bookType default > generic default
 */
export function getGlobalDimension(
  dimension: keyof GlobalStyleDimensions,
  providedValue: string | undefined,
  bookType?: BookType | string
): string {
  if (providedValue) return providedValue;
  const defaults = getStyleDefaults(bookType);
  return defaults.global[dimension];
}

/**
 * Get a specific scene dimension with full fallback hierarchy
 * Priority: beat value > narrative/style default > bookType default > generic default
 */
export function getSceneDimension(
  dimension: keyof SceneStyleDimensions,
  beatValue: string | undefined,
  globalDefault: string | undefined,
  bookType?: BookType | string
): string {
  if (beatValue) return beatValue;
  if (globalDefault) return globalDefault;
  const defaults = getStyleDefaults(bookType);
  return defaults.scene[dimension];
}

/**
 * Maps scene dimension keys to their corresponding global default keys
 */
export const SCENE_TO_GLOBAL_DIMENSION_MAP: Record<keyof SceneStyleDimensions, keyof GlobalStyleDimensions> = {
  scenePacing: 'defaultPacing',
  sceneDetailLevel: 'defaultDetailLevel',
  sceneEmotionalTone: 'defaultEmotionalRange',
  sceneApproach: 'defaultSceneApproach',
  sceneFocus: 'defaultDetailLevel', // No direct mapping, uses detailLevel as proxy
  sceneProseStyle: 'proseConstraints', // No direct mapping, uses proseConstraints as proxy
};
