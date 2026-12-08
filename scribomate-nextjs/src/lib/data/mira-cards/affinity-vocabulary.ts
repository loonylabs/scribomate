/**
 * Mira Cards — affinity tag vocabulary (curated list, 30 tags).
 *
 * Single source of truth for all affinity tags maintained per card in
 * cards.json (3–5 tags per card). Used by the lore injection service to pick
 * "Schimmer" (shimmer) cards based on tag overlap with the chosen cast.
 *
 * Deliberately omitted: creature tags (drache/vogel/säugetier — dragon/bird/
 * mammal) — affinity should connect via atmosphere, place and the character's
 * inner life, not via species. Two dragons in one story are rarely a good
 * lore match narratively.
 *
 * Tags are German strings and NEVER reach the user or the LLM — purely an
 * internal match key.
 */

/**
 * Three loose groups (place / atmosphere / inner life) — only a cheat sheet
 * when authoring cards. The match algorithm treats all tags equally.
 */
export const AFFINITY_TAGS_BY_GROUP = {
  ort: [
    'wald',
    'berg',
    'wasser',
    'höhle-tief',
    'himmel',
    'zuhause-stadt',
    'werkstatt-bau',
    'traum-jenseits',
  ],
  atmosphaere: [
    'gemütlich',
    'magisch',
    'geheimnisvoll',
    'still-leise',
    'verspielt',
    'melancholisch',
    'mutig-heldenhaft',
    'traumhaft',
    'licht-strahlend',
    'nebel-dämmer',
    'klang-musik',
  ],
  innenleben: [
    'schüchtern',
    'klug-weise',
    'neugierig',
    'mutig',
    'freundlich',
    'eigensinnig',
    'kreativ',
    'geduldig',
    'schalkhaft',
    'fürsorglich',
    'aussenseiter',
  ],
} as const;

/** Flat list of all allowed tags. */
export const AFFINITY_TAGS = [
  ...AFFINITY_TAGS_BY_GROUP.ort,
  ...AFFINITY_TAGS_BY_GROUP.atmosphaere,
  ...AFFINITY_TAGS_BY_GROUP.innenleben,
] as const;

export type AffinityTag = (typeof AFFINITY_TAGS)[number];

/** Set for O(1) validation. */
export const AFFINITY_TAGS_SET: ReadonlySet<string> = new Set(AFFINITY_TAGS);

/** Min/max tags per card. */
export const TAGS_PER_CARD_MIN = 3;
export const TAGS_PER_CARD_MAX = 5;
