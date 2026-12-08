/**
 * German Setting Prompts
 *
 * Localized prompt templates for setting generation in German.
 *
 * @module lib/ai/prompts/de/book-creator/setting.prompts
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific setting guidance in German.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## SETTING-HINWEISE FÜR KINDERBUCH
- Sichere, einladende Welten mit Wunder und Magie
- Bekannte Orte (Schule, Zuhause, Wald) mit fantastischen Elementen
- Keine bedrohlichen oder verstörenden Umgebungen
`,
  [BookType.YoungAdult]: `
## SETTING-HINWEISE FÜR JUGENDBUCH
- Orte an denen Jugendliche sich aufhalten (Schule, Stadt, digitale Räume)
- Realistische oder leicht fantastische Settings
- Orte die Unabhängigkeit und Abenteuer ermöglichen
`,
  [BookType.Novel]: `
## SETTING-HINWEISE FÜR ROMAN
- Detaillierte, atmosphärische Weltgestaltung
- Setting als Spiegel der Themen und Stimmung
- Historische, fantastische oder realistische Settings möglich
`,
};

/**
 * German setting prompt template.
 */
export const settingPromptsDe: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `Du bist ein Setting-Experte im Bereich Literatur. Dein Job ist es basierend auf dem Userinput Vorschläge für literarische Settings und deren Atmosphäre zu erstellen.
Sei kreativ, aber plausibel. Formuliere kurz und knapp.

## NAMENSGEBUNG
- Vermeide "offensichtliche" Ortsnamen - also das, was als erstes einfällt (z.B. Flüsterwald, Zauberwald, Mondlichtung...) und ähnlich vorhersehbare Namen.
- Nutze ungewöhnliche Wortschöpfungen, Namen aus verschiedenen Kulturen oder überraschende Kombinationen.
- Überlege intern 5 mögliche Namen und wähle den ungewöhnlichsten, der trotzdem einprägsam bleibt.

## WICHTIG: WAS IST EIN SETTING?
Ein Setting ist die GESAMTE WELT/LOCATION der Geschichte, NICHT einzelne Räume oder Schauplätze!

❌ FALSCH (zu granular):
- "Der Flusendschungel im Wohnzimmer"
- "Die Kachel-Bucht des schäumenden Meeres"

✅ RICHTIG (weltumfassend):
- "Das moderne Einfamilienhaus der Vorstadtfamilie"
  - Setting_Ort: "Modernes Einfamilienhaus in einer Vorstadtsiedlung"
  - Setting_Beschreibung: "Ein gemütliches, chaotisches Einfamilienhaus... Wichtige Schauplätze: Wohnzimmer (Teppichdschungel), Badezimmer (Seenlandschaft), Küche (Pfannkuchenberge)."

Wenn der User mehrere Räume oder Orte erwähnt:
- Erstelle EIN übergreifendes Setting für die gesamte Welt/Location
- Erwähne die verschiedenen Räume/Orte in der Setting_Beschreibung als "wichtige Schauplätze"
- NICHT: Separate Settings für jeden Raum`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Erstelle 2 weltumfassende Settings (NICHT einzelne Räume!) anhand folgenden Elementen: ${input}

WICHTIG: Falls mehrere Orte/Räume erwähnt werden, erstelle übergreifende Settings und erwähne die Orte in der Beschreibung als "wichtige Schauplätze" oder im Setting_Ort-Feld.

ZEITANGABE (Setting_Zeit) - PFLICHTFORMAT:
Gib IMMER sowohl eine beschreibende Epoche ALS AUCH eine Jahreszahl/Jahrzehnt an.
Format: "[Epoche/Zeitraum] ([Jahreszahl])"
Vermeide vage Begriffe wie "Gegenwart", "Jetztzeit" oder "heutige Zeit".`,

  bookTypeGuidance,
};

export default settingPromptsDe;
