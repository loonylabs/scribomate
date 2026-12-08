/**
 * Blog Categories Config — Single Source of Truth.
 *
 * Defines the 5 topic clusters that structure /blog. Each category has
 * a stable internal id (used as the DB value AND as the German slug for
 * historical reasons — same string serves both purposes). Per-locale
 * URL slugs and labels live in `slugByLocale` / `nameByLocale`.
 *
 * Adding a new category requires:
 *   1. Add entry below
 *   2. DB migration: extend cms_blog_posts_category_valid CHECK constraint
 *      with the id (German-style slug)
 *   3. Zod schema rebuilds automatically via BLOG_CATEGORY_SLUGS
 *
 * URL examples:
 *   DE: /blog/personalisierte-geschichten/<post-slug>
 *   EN: /en/blog/personalized-stories/<post-slug>
 *
 * Per-locale slug map (id → DE-slug → EN-slug):
 *   personalisierte-geschichten → personalisierte-geschichten → personalized-stories
 *   magie-des-erzaehlens         → magie-des-erzaehlens         → storytelling-for-kids
 *   selbst-schreiben             → selbst-schreiben             → write-your-own
 *   wenn-die-zeit-fehlt          → wenn-die-zeit-fehlt          → quick-stories
 *   ideen-und-inspiration        → ideen-und-inspiration        → ideas-and-inspiration
 *
 * @since Blog Category Architecture
 */

type Locale = 'de' | 'en';

export interface BlogCategoryConfig {
  /** Stable id — also the DB column value, also the German URL slug. */
  id: string;
  slugByLocale: Record<Locale, string>;
  nameByLocale: Record<Locale, string>;
  shortNameByLocale: Record<Locale, string>;
  descriptionByLocale: Record<Locale, string>;
  seoTitleByLocale: Record<Locale, string>;
  seoDescriptionByLocale: Record<Locale, string>;
}

export const BLOG_CATEGORIES = {
  'personalisierte-geschichten': {
    id: 'personalisierte-geschichten',
    slugByLocale: {
      de: 'personalisierte-geschichten',
      en: 'personalized-stories',
    },
    nameByLocale: {
      de: 'Personalisierte Geschichten',
      en: 'Personalized Stories',
    },
    shortNameByLocale: {
      de: 'Personalisiert',
      en: 'Personalized',
    },
    descriptionByLocale: {
      de: 'Geschichten mit dem Namen und der Persönlichkeit deines Kindes – warum Personalisierung wirkt und wie du sie einsetzt.',
      en: "Stories with your child's name and personality – why personalization works and how to use it.",
    },
    seoTitleByLocale: {
      de: 'Personalisierte Kindergeschichten | Scribomate Blog',
      en: "Personalized Bedtime Stories with Your Child's Name | Scribomate",
    },
    seoDescriptionByLocale: {
      de: 'Alles über personalisierte Kindergeschichten: Ideen, Tipps und wie du Geschichten mit dem Namen deines Kindes als Hauptfigur erstellst.',
      en: "Personalized bedtime stories starring your child by name. Ideas, tips, and easy ways to make every evening one of a kind.",
    },
  },
  'magie-des-erzaehlens': {
    id: 'magie-des-erzaehlens',
    slugByLocale: {
      de: 'magie-des-erzaehlens',
      en: 'storytelling-for-kids',
    },
    nameByLocale: {
      de: 'Die Magie des Erzählens',
      en: 'The Magic of Storytelling',
    },
    shortNameByLocale: {
      de: 'Magie',
      en: 'Magic',
    },
    descriptionByLocale: {
      de: 'Warum Geschichten Kinder formen – über die Kraft des Erzählens, Einschlafrituale und was Gutenachtgeschichten wirklich leisten.',
      en: 'Why stories shape children – on the power of storytelling, bedtime rituals, and what reading aloud really does for a young brain.',
    },
    seoTitleByLocale: {
      de: 'Die Magie des Erzählens | Scribomate Blog',
      en: 'Storytelling for Kids: Why Bedtime Stories Matter | Scribomate',
    },
    seoDescriptionByLocale: {
      de: 'Warum Gutenachtgeschichten mehr sind als Einschlafritual – über die psychologische Kraft von Geschichten für Kinder.',
      en: 'The benefits of bedtime stories, why reading aloud matters, and what storytelling really does for children — without the hype.',
    },
  },
  'selbst-schreiben': {
    id: 'selbst-schreiben',
    slugByLocale: {
      de: 'selbst-schreiben',
      en: 'write-your-own',
    },
    nameByLocale: {
      de: 'Selbst schreiben',
      en: 'Write Your Own',
    },
    shortNameByLocale: {
      de: 'Selbst schreiben',
      en: 'Write Your Own',
    },
    descriptionByLocale: {
      de: 'Für alle, die ihre eigene Geschichte schreiben wollen – einfache Methoden, Strukturen und Ermutigung, auch ohne Schreiberfahrung.',
      en: 'For everyone who wants to write their own story – simple methods, structures, and encouragement, no writing experience needed.',
    },
    seoTitleByLocale: {
      de: 'Kindergeschichten selbst schreiben | Scribomate Blog',
      en: "How to Make Up Bedtime Stories: Write Your Own | Scribomate",
    },
    seoDescriptionByLocale: {
      de: 'Wie du auch ohne Schreiberfahrung eigene Kindergeschichten verfasst – mit einfachen Strukturen, Ideen und praktischen Tipps.',
      en: "How to make up bedtime stories for kids — even without writing experience. Simple structures, story prompts, and practical encouragement.",
    },
  },
  'wenn-die-zeit-fehlt': {
    id: 'wenn-die-zeit-fehlt',
    slugByLocale: {
      de: 'wenn-die-zeit-fehlt',
      en: 'quick-stories',
    },
    nameByLocale: {
      de: 'Wenn die Zeit fehlt',
      en: 'Short on Time',
    },
    shortNameByLocale: {
      de: 'Zeit fehlt',
      en: 'Quick Stories',
    },
    descriptionByLocale: {
      de: 'Für den vollen Alltag: Wie du trotzdem persönliche Geschichten für dein Kind schaffst – schnell, effizient und mit Unterstützung.',
      en: 'For busy evenings: quick bedtime stories that still feel personal — five minutes, easy ideas, no guilt.',
    },
    seoTitleByLocale: {
      de: 'Kindergeschichten trotz Zeitmangel | Scribomate Blog',
      en: 'Quick Bedtime Stories for Tired Evenings | Scribomate',
    },
    seoDescriptionByLocale: {
      de: 'Tipps für Eltern mit wenig Zeit: Wie du schnell und einfach persönliche Kindergeschichten erstellst – auch an langen Tagen.',
      en: '5-minute bedtime stories, easy story ideas for tired evenings — how to give your child a personal moment when there is no time to spare.',
    },
  },
  'ideen-und-inspiration': {
    id: 'ideen-und-inspiration',
    slugByLocale: {
      de: 'ideen-und-inspiration',
      en: 'ideas-and-inspiration',
    },
    nameByLocale: {
      de: 'Ideen & Inspiration',
      en: 'Ideas & Inspiration',
    },
    shortNameByLocale: {
      de: 'Inspiration',
      en: 'Inspiration',
    },
    descriptionByLocale: {
      de: 'Konkrete Themen, Listen und saisonale Ideen für Kindergeschichten – von Abenteuern über Geburtstage bis zur Einschulung.',
      en: "Concrete topics, lists, and seasonal ideas for children's stories – from adventures and birthdays to starting school.",
    },
    seoTitleByLocale: {
      de: 'Ideen für Kindergeschichten | Scribomate Blog',
      en: "Bedtime Story Ideas for Kids: Themes & Prompts | Scribomate",
    },
    seoDescriptionByLocale: {
      de: 'Themenideen, Inspiration und kreative Ansätze für Kindergeschichten – nach Alter, Anlass und Interessen deines Kindes.',
      en: "Bedtime story ideas, themes, and prompts for kids — by age, occasion, and what your child loves. Ready when inspiration runs dry.",
    },
  },
} as const satisfies Record<string, BlogCategoryConfig>;

export type BlogCategorySlug = keyof typeof BLOG_CATEGORIES;

export const BLOG_CATEGORY_SLUGS = Object.keys(BLOG_CATEGORIES) as BlogCategorySlug[];

export const BLOG_CATEGORIES_LIST = Object.values(BLOG_CATEGORIES);

// =============================================================================
// Helpers
// =============================================================================

/**
 * Get raw config by stable id. Used when locale doesn't matter (e.g. validation).
 */
export function getBlogCategory(id: string): BlogCategoryConfig | null {
  return (BLOG_CATEGORIES as Record<string, BlogCategoryConfig>)[id] ?? null;
}

export function isValidBlogCategory(id: string): id is BlogCategorySlug {
  return id in BLOG_CATEGORIES;
}

/**
 * Resolve a URL slug to a category + the locale that slug belongs to.
 *
 *   resolveCategoryFromUrlSlug('personalisierte-geschichten')
 *     → { category, locale: 'de' }
 *   resolveCategoryFromUrlSlug('personalized-stories')
 *     → { category, locale: 'en' }
 *   resolveCategoryFromUrlSlug('unknown')
 *     → null
 *
 * Both DE and EN slug spaces are searched. Used by API routes that don't
 * have a locale-prefixed URL (e.g. blog-cover image routes). For Marketing
 * pages with `[locale]`-prefix, prefer `getCategoryByUrlSlugAndLocale` —
 * it enforces that the slug belongs to the URL-locale and short-circuits
 * the wrong-locale-slug case to null (caller emits 404).
 */
export function resolveCategoryFromUrlSlug(
  urlSlug: string,
): { category: BlogCategoryConfig; locale: Locale } | null {
  for (const cat of BLOG_CATEGORIES_LIST) {
    if (cat.slugByLocale.de === urlSlug) return { category: cat, locale: 'de' };
    if (cat.slugByLocale.en === urlSlug) return { category: cat, locale: 'en' };
  }
  return null;
}

/**
 * Stricter variant of `resolveCategoryFromUrlSlug` for routes with a known
 * URL-locale: rejects mismatches (DE-slug under /en/ → null and vice versa).
 *
 *   getCategoryByUrlSlugAndLocale('personalisierte-geschichten', 'de') → category
 *   getCategoryByUrlSlugAndLocale('personalized-stories', 'de')        → null
 *   getCategoryByUrlSlugAndLocale('personalized-stories', 'en')        → category
 */
export function getCategoryByUrlSlugAndLocale(
  urlSlug: string,
  locale: Locale,
): BlogCategoryConfig | null {
  for (const cat of BLOG_CATEGORIES_LIST) {
    if (cat.slugByLocale[locale] === urlSlug) return cat;
  }
  return null;
}

/** Build the URL slug for a given category id + locale. */
export function getCategorySlugForLocale(id: BlogCategorySlug, locale: Locale): string {
  return BLOG_CATEGORIES[id].slugByLocale[locale];
}

/** Resolved view of a category for a specific locale (flat object). */
export interface BlogCategoryView {
  id: BlogCategorySlug;
  slug: string;
  name: string;
  shortName: string;
  description: string;
  seoTitle: string;
  seoDescription: string;
}

/** Build a flat, locale-resolved view of a category. */
export function getBlogCategoryView(
  id: BlogCategorySlug,
  locale: Locale,
): BlogCategoryView {
  const c = BLOG_CATEGORIES[id];
  return {
    id,
    slug: c.slugByLocale[locale],
    name: c.nameByLocale[locale],
    shortName: c.shortNameByLocale[locale],
    description: c.descriptionByLocale[locale],
    seoTitle: c.seoTitleByLocale[locale],
    seoDescription: c.seoDescriptionByLocale[locale],
  };
}

/** All categories, flat-resolved for a locale (for nav rendering, listings). */
export function getBlogCategoryViewsForLocale(locale: Locale): BlogCategoryView[] {
  return BLOG_CATEGORY_SLUGS.map((id) => getBlogCategoryView(id, locale));
}

/** Build a /blog/<category-slug>/<post-slug> URL for a category + post slug + locale. */
export function buildBlogPostPath(
  categoryId: BlogCategorySlug,
  postSlug: string,
  locale: Locale,
): string {
  const prefix = locale === 'de' ? '' : `/${locale}`;
  return `${prefix}/blog/${getCategorySlugForLocale(categoryId, locale)}/${postSlug}`;
}

/** Build a /blog/<category-slug> pillar URL for a category + locale. */
export function buildBlogCategoryPath(categoryId: BlogCategorySlug, locale: Locale): string {
  const prefix = locale === 'de' ? '' : `/${locale}`;
  return `${prefix}/blog/${getCategorySlugForLocale(categoryId, locale)}`;
}
