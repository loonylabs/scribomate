import { BookType } from '@/shared/config/book-types.config';
import { LEGACY_DEFAULT_NARRATOR_PROMPTS, LEGACY_NARRATOR_PRESETS } from './legacyNarratorPresets';
import { getDefaultSingleVoiceStylePrompt } from './stylePromptDefaults';

export interface StylePreset {
  label: string;
  prompt: string;
}

type Locale = 'de' | 'en';

/**
 * Narrator style presets for the single-voice path (Gemini 3.8: sent as
 * `speechMetadata.style`, a delivery direction — not text in front of the transcript).
 *
 * Gender-free on purpose: Google's guide says not to put age, gender or names in the
 * style (the voice fixes them; a style that contradicts the voice makes the model
 * drift) — so one list serves male and female voices, and there is no "weibliche"/
 * "männlicher". Recipe: mood + "wie eine professionelle … Erzählstimme" + "jede
 * Nuance … perfekt interpretierend". The first preset of a book type is the default
 * (`childrens_book` / first = listening-tested on the Kore voice).
 *
 * German is listening-tested only for the children's-book default; the English
 * wording follows the same recipe and has NOT been listened to.
 */
export const NARRATOR_STYLE_PRESETS: Record<BookType, Record<Locale, StylePreset[]>> = {
  childrens_book: {
    de: [
      { label: 'Professionell', prompt: 'Warm und lebendig wie eine professionelle Kindergeschichten-Erzählstimme, jede Nuance der Szene perfekt interpretierend' },
      { label: 'Witzig',        prompt: 'Fröhlich und verspielt wie eine witzige Kindergeschichten-Erzählstimme, jede Pointe und jede Figur lebendig interpretierend' },
      { label: 'Ruhig',         prompt: 'Sanft und beruhigend wie eine Gutenacht-Erzählstimme, ruhiges Tempo, jede Nuance der Szene warm interpretierend' },
    ],
    en: [
      { label: 'Professional', prompt: "Warm and lively like a professional children's-story narrator voice, interpreting every nuance of the scene perfectly" },
      { label: 'Playful',      prompt: "Cheerful and playful like a funny children's-story narrator voice, bringing every punchline and character to life" },
      { label: 'Calm',         prompt: 'Gentle and soothing like a bedtime-story narrator voice, calm pace, interpreting every nuance of the scene warmly' },
    ],
  },

  young_adult: {
    de: [
      { label: 'Spannend',    prompt: 'Spannungsgeladen wie eine professionelle Erzählstimme für Jugendromane, Dramatik aufbauend und jede Szene intensivierend' },
      { label: 'Dialogstark', prompt: 'Klar und lebendig wie eine professionelle Erzählstimme für Jugendromane, Dialoge authentisch und jede Figur unterscheidbar interpretierend' },
      { label: 'Mitreißend',  prompt: 'Emotional und packend wie eine professionelle Erzählstimme für Jugendromane, die Zuhörenden tief in die Geschichte ziehend' },
    ],
    en: [
      { label: 'Suspenseful', prompt: 'Tense and gripping like a professional narrator voice for young-adult novels, building drama and intensifying every scene' },
      { label: 'Dialogue',    prompt: 'Clear and lively like a professional narrator voice for young-adult novels, performing dialogue authentically and keeping every character distinct' },
      { label: 'Gripping',    prompt: 'Emotional and compelling like a professional narrator voice for young-adult novels, drawing the listener deep into the story' },
    ],
  },

  novel: {
    de: [
      { label: 'Professionell', prompt: 'Souverän und präzise wie eine professionelle Hörbuch-Erzählstimme eines Romans, jede Nuance des Textes perfekt interpretierend' },
      { label: 'Dynamisch',     prompt: 'Ausdrucksstark wie eine professionelle Erzählstimme, Stimmungen fließend wechselnd, Tempo und Intensität dem Inhalt anpassend' },
      { label: 'Ruhig',         prompt: 'Ruhig und souverän wie eine professionelle Hörbuch-Erzählstimme, mit gleichmäßiger Tiefe, dem Text Raum und Gewicht gebend' },
      { label: 'Achtsam',       prompt: 'Achtsam wie eine professionelle Erzählstimme, jedes Wort bewusst setzend und den emotionalen Subtext spürbar machend' },
    ],
    en: [
      { label: 'Professional', prompt: 'Composed and precise like a professional audiobook narrator voice for a novel, interpreting every nuance of the text perfectly' },
      { label: 'Dynamic',      prompt: 'Expressive like a professional narrator voice, shifting moods fluidly and adapting pace and intensity to the content' },
      { label: 'Calm',         prompt: 'Calm and composed like a professional audiobook narrator voice, with steady depth, giving the text room and weight' },
      { label: 'Mindful',      prompt: 'Mindful like a professional narrator voice, placing every word deliberately and making the emotional subtext palpable' },
    ],
  },
};

export function getStylePromptPresets(
  bookType: BookType | null,
  language: 'de' | 'en',
): StylePreset[] {
  if (!bookType) return [];
  return NARRATOR_STYLE_PRESETS[bookType]?.[language] ?? [];
}

/**
 * A book may still store one of the retired gender-specific presets as its
 * `audioNarratorStylePrompt` (saved by the dialog or by the old voice-gender
 * auto-swap). Left alone, a male voice would be told "weibliche …". An exact match
 * with a retired preset is mapped to its successor; any other text (the user's own)
 * is returned unchanged.
 */
export function resolveNarratorStylePrompt(
  stored: string | null | undefined,
  bookType: BookType | null,
  language: 'de' | 'en',
): string | null {
  if (!stored) return null;
  // The retired generic defaults (no book type): successor = generic gender-free default.
  if (LEGACY_DEFAULT_NARRATOR_PROMPTS.has(stored)) return getDefaultSingleVoiceStylePrompt(language);
  // hasOwn: the stored text is user input — "constructor" must not hit Object.prototype.
  if (!Object.hasOwn(LEGACY_NARRATOR_PRESETS, stored)) return stored;
  const legacy = LEGACY_NARRATOR_PRESETS[stored];
  // Prefer the book's own type/language; the retired text carries both as a fallback.
  const type = (bookType ?? legacy.bookType) as BookType;
  const lang = bookType ? language : legacy.locale;
  // A retired preset must never survive (it names a gender): if the book's current type
  // has no preset at that position (type changed since it was saved), use the type's
  // default — or the generic one.
  return (
    NARRATOR_STYLE_PRESETS[type]?.[lang]?.[legacy.index]?.prompt ??
    NARRATOR_STYLE_PRESETS[type]?.[lang]?.[0]?.prompt ??
    getDefaultSingleVoiceStylePrompt(lang)
  );
}

/**
 * The style a book is actually narrated with: its own text (a retired preset mapped to
 * its successor), else the book type's default preset, else a generic narrator style.
 * Single source for the synthesis route and the voice picker (which must preview exactly
 * what the export will use).
 */
export function resolveEffectiveNarratorStyle(
  stored: string | null | undefined,
  bookType: BookType | null,
  language: 'de' | 'en',
): string {
  return (
    resolveNarratorStylePrompt(stored, bookType, language) ||
    getStylePromptPresets(bookType, language)[0]?.prompt ||
    getDefaultSingleVoiceStylePrompt(language)
  );
}
