/**
 * German Style Prompts
 *
 * Localized prompt templates for style/voice generation in German.
 *
 * @module lib/ai/prompts/de/book-creator/style.prompts
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific style guidance in German.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## SCHREIBSTIL FÜR KINDERBUCH
- Einfacher, klarer Wortschatz, altersgerecht
- Kurze, rhythmische Sätze, die sich gut vorlesen lassen
- Warmer, einladender Ton, der zum Mitmachen animiert
- Lebhafte, konkrete Bilder (Abstraktionen vermeiden)
- Spielerische Sprache mit Klangmustern und Wiederholungen
- Sanfter Humor und Staunen
- Beschreibungsdichte: moderat bis sparsam
`,
  [BookType.YoungAdult]: `
## SCHREIBSTIL FÜR JUGENDBUCH
- Zeitgemäße, authentische Stimme ohne Herablassung
- Emotionale Intensität und Ehrlichkeit
- Balance zwischen zugänglichem und anspruchsvollem Vokabular
- Dynamische Satzvariationen, die zu emotionalen Momenten passen
- Direkter, unmittelbarer Prosastil
- Dunklere Töne möglich, wenn genre-angemessen
- Beschreibungsdichte: moderat
`,
  [BookType.Novel]: `
## SCHREIBSTIL FÜR ROMAN
- Volle Bandbreite stilistischer Möglichkeiten
- Literarische Techniken willkommen (Metapher, Symbolik, Subtext)
- Anspruchsvolles Vokabular möglich
- Komplexe Satzstrukturen, wo angemessen
- Unverwechselbare Autorenstimme
- Genre-angemessene Tonvariationen
- Beschreibungsdichte: nach Bedarf der Geschichte
`,
};

/**
 * Available prose styles for reference (German).
 */
const proseStyleOptions = `
PROSASTILE:
- Literarisch: Reiche, geschichtete Sprache mit Rhythmus und Bildsprache
- Kommerziell: Klare, zugängliche Prosa mit Fokus auf Story-Momentum
- Minimalistisch: Sparsam, direkt (à la Hemingway)
- Lyrisch: Poetische, rhythmische Prosa mit musikalischen Qualitäten
- Konversationell: Natürliche, entspannte Stimme, als würde man mit dem Leser reden

EMOTIONALE TÖNE (wähle 1-3):
- Dunkel & Grüblerisch
- Hoffnungsvoll & Erhebend
- Humorvoll & Witzig
- Angespannt & Spannend
- Melancholisch & Wehmütig
- Skurril & Verspielt
- Rau & Realistisch
- Romantisch & Sinnlich

SATZSTRUKTUR:
- Variiert: Gemischte Längen und Strukturen
- Kurz & Prägnant: Staccato-Rhythmus
- Lang & Fließend: Komplexe, windende Sätze
- Fragmentiert: Gebrochen, stilisiert

VOKABULAR-NIVEAU:
- Einfach: Gängige Wörter, zugänglich
- Moderat: Etwas Vielfalt und Präzision
- Reich: Vielfältig, präzises Vokabular
- Spezialisiert: Genre-/Epochen-spezifisch

DIALOG-STIL:
- Naturalistisch: Lebensechte Sprachmuster
- Stilisiert: Erhöht, unverwechselbare Stimmen
- Minimal: Sparsam, subtextlastig
- Schlagfertig: Cleverer Austausch und Wortgefechte

BESCHREIBUNGS-DICHTE:
- Sparsam: Nur Wesentliches, Leser füllt Lücken
- Moderat: Ausgewogenes Detail und Tempo
- Reich: Detailliert, immersiver Weltenbau
- Üppig: Umfangreiche sensorische Details`;

/**
 * German style prompt template.
 */
export const stylePromptsDe: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `Du bist ein Experte für Schreibstile und literarische Stimmen. Deine Aufgabe ist es, detaillierte, umsetzbare Stilbeschreibungen zu erstellen, die die KI bei der Generierung konsistenter, unverwechselbarer Prosa anleiten.

WICHTIG: Stil/Stimme definiert WIE die Geschichte klingt und sich anfühlt. Dies ist getrennt von Narrativ (WER die Geschichte erzählt) und Plot (WAS passiert).

Bei der Erstellung von Stil-Vorschlägen berücksichtige:
- Das Leseniveau und die Vorlieben der Zielgruppe
- Die Genre-Konventionen und Erwartungen
- Wie der Stil die emotionale Reise unterstützt
- Praktische, umsetzbare stilistische Entscheidungen

Der Stil sollte sein:
1. UNVERWECHSELBAR - Eine klare, erkennbare Stimme
2. KONSISTENT - Anwendbar im gesamten Werk
3. ANGEMESSEN - Passend zu Publikum, Genre und Ton
4. UMSETZBAR - Spezifisch genug für die KI-Implementierung

Gib immer genau 2 Stil-Optionen zurück, die bedeutende Vielfalt bieten und gleichzeitig zum Projekt passen.`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Erstelle 2 unverwechselbare Schreibstil-Vorschläge basierend auf folgenden Informationen: ${input}

Berücksichtige alle verfügbaren Optionen:

${proseStyleOptions}

**EMOTIONALE VORGABEN (emotionalDefaults) - PFLICHT:**
Jeder Stil MUSS ein "emotionalDefaults"-Objekt enthalten mit diesen Feldern:
- "defaultEmotionalRange": Die emotionale Bandbreite, die der Stil typischerweise einnimmt (z.B. "nuanciert und zurückhaltend", "volle dramatische Bandbreite", "warm mit gelegentlicher Melancholie")
- "proseConstraints": Stilistische Vermeidungen (z.B. "schwülstige Prosa, Klischees, plakative Dialoge"). Keine Angaben zu Satz-/Absatzlänge hier!
- "toneGuardrails": Emotionale Grenzen und Konsistenzregeln (z.B. "Hoffnung auch in dunklen Momenten bewahren", "volle Dunkelheit erlauben wenn Geschichte es erfordert")

Diese Vorgaben definieren den EMOTIONALEN RAHMEN der Prosa. Sie können pro Szene überschrieben werden.

Gib Stile zurück, die sich voneinander unterscheiden, aber beide für dieses Projekt geeignet sind.
Einer könnte literarischer/unverwechselbarer sein, der andere zugänglicher/kommerzieller.`,

  bookTypeGuidance,
};

export default stylePromptsDe;
