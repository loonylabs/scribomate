/**
 * Narrator style used when a book has neither a custom prompt nor a book-type preset.
 * Gender-free (the voice fixes the gender; see stylePromptPresets.ts) — same recipe as
 * the presets: delivery + "wie eine professionelle … Erzählstimme" + "jede Nuance …".
 */
export function getDefaultSingleVoiceStylePrompt(bookLanguage: 'de' | 'en'): string {
  return bookLanguage === 'en'
    ? 'Warm and lively like a professional storyteller voice, interpreting every nuance of the scene perfectly'
    : 'Warm und lebendig wie eine professionelle Geschichten-Erzählstimme, jede Nuance der Szene perfekt interpretierend';
}
