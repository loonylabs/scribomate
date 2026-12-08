/**
 * Retired gender-specific narrator presets (the 40 texts that were in
 * stylePromptPresets.ts until 2026-11-02), mapped to the index of their gender-free
 * successor in the same book type and locale. Data only — used by
 * `resolveNarratorStylePrompt()` so a book that stored one of them keeps working with
 * either voice gender. Never edit these texts: they must equal what is stored in books.
 *
 * Novel / male "Erfahren" ("tiefe, erfahrene Stimme") maps to Professionell: a deep
 * voice is a voice trait, not a style.
 */
/**
 * Retired texts without a position in today's lists; the successor is the generic gender-free
 * default for the language. Two groups, both name a gender:
 *  - the four texts the old `getDefaultSingleVoiceStylePrompt(voice, language)` produced (the
 *    dialog saved them via `currentPrompt ?? defaultPrompt` when a book had no book-type preset);
 *  - the twelve presets of the removed `short_story` book type (until commit d2b459151,
 *    2026-05-15) — a book of that type may have been re-typed since, or still carry the text.
 * Found by walking every historical version of stylePromptPresets.ts / stylePromptDefaults.ts in git
 * (2026-11-02); a new retired text belongs here the day it is retired.
 */
export const LEGACY_DEFAULT_NARRATOR_PROMPTS: ReadonlySet<string> = new Set([
  'Erzähle den folgenden Text als männlicher Geschichtenerzähler mit einer tiefen, erfahrenen Stimme:',
  'Erzähle den folgenden Text als weibliche Geschichtenerzählerin:',
  'Narrate the following as a male storyteller with a deep, experienced voice:',
  'Narrate the following as a female storyteller:',
  'Erzähle den folgenden Text als atmosphärischer männlicher Erzähler, der mit wenigen Worten eine dichte Stimmung aufbaut:',
  'Erzähle den folgenden Text als präziser männlicher Erzähler mit klarer, gemessener Diktion, jede Formulierung für sich wirken lassend:',
  'Erzähle den folgenden Text als eindringlicher männlicher Erzähler, der die emotionale Verdichtung der Geschichte spürbar macht:',
  'Erzähle den folgenden Text als atmosphärische weibliche Erzählerin, die mit wenigen Worten eine dichte Stimmung aufbaut:',
  'Erzähle den folgenden Text als präzise weibliche Erzählerin mit klarer, gemessener Diktion, jede Formulierung für sich wirken lassend:',
  'Erzähle den folgenden Text als eindringliche weibliche Erzählerin, die die emotionale Verdichtung der Geschichte spürbar macht:',
  'Narrate the following as an atmospheric male narrator who builds a dense mood with just a few words:',
  'Narrate the following as a precise male narrator with clear, measured diction, letting each phrase land with weight:',
  'Narrate the following as an intense male narrator who makes the emotional density of the story felt:',
  'Narrate the following as an atmospheric female narrator who builds a dense mood with just a few words:',
  'Narrate the following as a precise female narrator with clear, measured diction, letting each phrase land with weight:',
  'Narrate the following as an intense female narrator who makes the emotional density of the story felt:',
]);

export const LEGACY_NARRATOR_PRESETS: Record<string, { bookType: string; locale: 'de' | 'en'; index: number }> = {
  "Erzähle den folgenden Text als kuratierter männlicher Kindergeschichtenerzähler, jede Nuance des Textes perfekt interpretierend:":
    {bookType:"childrens_book",locale:"de",index:0},
  "Erzähle den folgenden Text als fröhlicher männlicher Vorleser mit einer witzigen, spielerischen Stimme, als würdest du Kindern eine Geschichte erzählen:":
    {bookType:"childrens_book",locale:"de",index:1},
  "Erzähle den folgenden Text als sanfter männlicher Vorleser mit einer warmen, beruhigenden Stimme, wie ein Gutenacht-Geschichtenerzähler:":
    {bookType:"childrens_book",locale:"de",index:2},
  "Erzähle den folgenden Text als kuratierte weibliche Kindergeschichtenerzählerin, jede Nuance des Textes perfekt interpretierend:":
    {bookType:"childrens_book",locale:"de",index:0},
  "Erzähle den folgenden Text als fröhliche weibliche Vorleserin mit einer witzigen, spielerischen Stimme, als würdest du Kindern eine Geschichte erzählen:":
    {bookType:"childrens_book",locale:"de",index:1},
  "Erzähle den folgenden Text als sanfte weibliche Vorleserin mit einer warmen, beruhigenden Stimme, wie eine Gutenacht-Geschichtenerzählerin:":
    {bookType:"childrens_book",locale:"de",index:2},
  "Narrate the following as a curated male children's storyteller, interpreting every nuance of the text with precision:":
    {bookType:"childrens_book",locale:"en",index:0},
  "Narrate the following as a cheerful male storyteller with a playful, humorous voice, as if telling a story to children:":
    {bookType:"childrens_book",locale:"en",index:1},
  "Narrate the following as a gentle male narrator with a warm, soothing voice, like a bedtime storyteller:":
    {bookType:"childrens_book",locale:"en",index:2},
  "Narrate the following as a curated female children's storyteller, interpreting every nuance of the text with precision:":
    {bookType:"childrens_book",locale:"en",index:0},
  "Narrate the following as a cheerful female storyteller with a playful, humorous voice, as if telling a story to children:":
    {bookType:"childrens_book",locale:"en",index:1},
  "Narrate the following as a gentle female narrator with a warm, soothing voice, like a bedtime storyteller:":
    {bookType:"childrens_book",locale:"en",index:2},
  "Erzähle den folgenden Text als männlicher Erzähler mit spannungsgeladener Stimme, Dramatik aufbauend und jede Szene intensivierend:":
    {bookType:"young_adult",locale:"de",index:0},
  "Erzähle den folgenden Text als männlicher Erzähler mit klarer Charakterdifferenzierung, Dialoge lebendig und authentisch interpretierend:":
    {bookType:"young_adult",locale:"de",index:1},
  "Erzähle den folgenden Text als mitreißender männlicher Erzähler, emotional und packend, den Zuhörer tief in die Geschichte ziehend:":
    {bookType:"young_adult",locale:"de",index:2},
  "Erzähle den folgenden Text als weibliche Erzählerin mit spannungsgeladener Stimme, Dramatik aufbauend und jede Szene intensivierend:":
    {bookType:"young_adult",locale:"de",index:0},
  "Erzähle den folgenden Text als weibliche Erzählerin mit klarer Charakterdifferenzierung, Dialoge lebendig und authentisch interpretierend:":
    {bookType:"young_adult",locale:"de",index:1},
  "Erzähle den folgenden Text als mitreißende weibliche Erzählerin, emotional und packend, die Zuhörerin tief in die Geschichte ziehend:":
    {bookType:"young_adult",locale:"de",index:2},
  "Narrate the following as a male narrator with a suspense-filled voice, building tension and intensifying every scene:":
    {bookType:"young_adult",locale:"en",index:0},
  "Narrate the following as a male narrator with clear character differentiation, bringing dialogues to life with authentic delivery:":
    {bookType:"young_adult",locale:"en",index:1},
  "Narrate the following as a captivating male narrator, emotional and gripping, drawing the listener deep into the story:":
    {bookType:"young_adult",locale:"en",index:2},
  "Narrate the following as a female narrator with a suspense-filled voice, building tension and intensifying every scene:":
    {bookType:"young_adult",locale:"en",index:0},
  "Narrate the following as a female narrator with clear character differentiation, bringing dialogues to life with authentic delivery:":
    {bookType:"young_adult",locale:"en",index:1},
  "Narrate the following as a captivating female narrator, emotional and gripping, drawing the listener deep into the story:":
    {bookType:"young_adult",locale:"en",index:2},
  "Erzähle den folgenden Text als kuratierter männlicher Hörbuchsprecher eines Romans, jede Nuance des Textes souverän und präzise interpretierend:":
    {bookType:"novel",locale:"de",index:0},
  "Erzähle den folgenden Text als männlicher Geschichtenerzähler mit dynamischer, variationsreicher Stimme, Tempo und Intensität dem Inhalt anpassend:":
    {bookType:"novel",locale:"de",index:1},
  "Erzähle den folgenden Text als männlicher Geschichtenerzähler mit einer tiefen, erfahrenen Stimme, die Szenerie souverän interpretierend:":
    {bookType:"novel",locale:"de",index:0},
  "Erzähle den folgenden Text als männlicher Geschichtenerzähler mit präziser Betonung, jede Bedeutungsnuance bewusst herausarbeitend:":
    {bookType:"novel",locale:"de",index:3},
  "Erzähle den folgenden Text als kuratierte weibliche Hörbuchsprecherin eines Romans, jede Nuance des Textes souverän und präzise interpretierend:":
    {bookType:"novel",locale:"de",index:0},
  "Erzähle den folgenden Text als weibliche Erzählerin mit ausdrucksstarker, dynamischer Stimme, Stimmungen fließend wechselnd:":
    {bookType:"novel",locale:"de",index:1},
  "Erzähle den folgenden Text als ruhige, souveräne weibliche Erzählerin mit gleichmäßiger Tiefe, dem Text Raum und Gewicht gebend:":
    {bookType:"novel",locale:"de",index:2},
  "Erzähle den folgenden Text als achtsame weibliche Erzählerin, jedes Wort bewusst setzend und den emotionalen Subtext spürbar machend:":
    {bookType:"novel",locale:"de",index:3},
  "Narrate the following as a curated male audiobook narrator of a novel, interpreting every nuance of the text with authority and precision:":
    {bookType:"novel",locale:"en",index:0},
  "Narrate the following as a male storyteller with a dynamic, varied voice, adapting pace and intensity to the content:":
    {bookType:"novel",locale:"en",index:1},
  "Narrate the following as a male storyteller with a deep, experienced voice, interpreting the scenery with authority:":
    {bookType:"novel",locale:"en",index:0},
  "Narrate the following as a male storyteller with precise emphasis, bringing out every nuance of meaning:":
    {bookType:"novel",locale:"en",index:3},
  "Narrate the following as a curated female audiobook narrator of a novel, interpreting every nuance of the text with authority and precision:":
    {bookType:"novel",locale:"en",index:0},
  "Narrate the following as a female narrator with a dynamic, expressive voice, transitioning fluidly between moods:":
    {bookType:"novel",locale:"en",index:1},
  "Narrate the following as a calm, composed female narrator with steady depth, giving the text room to breathe:":
    {bookType:"novel",locale:"en",index:2},
  "Narrate the following as a mindful female narrator, placing each word deliberately, making the emotional subtext palpable:":
    {bookType:"novel",locale:"en",index:3},
};
