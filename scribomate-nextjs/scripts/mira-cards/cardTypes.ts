/**
 * Story Spark — Cards-mode shared types for the image-generation scripts.
 * Mirrors the subset of cards.json the scripts need.
 */

export type CardArchetype = 'hero' | 'setting' | 'conflict' | 'object' | 'virtue';

/** Persona block per locale — optional, present on all archetypes except `special`.
 *  Mirrors the runtime CardPersona type but trimmed to what the scripts need. */
export interface CardPersona {
  name?: string;
  pronoun?: string;
  strength: string;
  weakness: string;
  bio: string;
}

export interface CardEntry {
  id: string;
  archetype: CardArchetype;
  symbol: string;
  tone: string;
  /** Storage-bucket-relative path, e.g. "cards/hero-unicorn-senna.webp".
   *  Drives the output filename via path.basename — keeps IDs stable for DB
   *  references while letting the bucket filename carry the persona name. */
  image_path: string;
  i18n: Record<'de' | 'en', { name: string; whisper: string; persona?: CardPersona }>;
}

export interface CardsFile {
  version: number;
  lastUpdated: string;
  cards: CardEntry[];
}
