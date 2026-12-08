/**
 * German Drafts Prompts
 *
 * Localized prompt templates for draft generation in German.
 *
 * @module lib/ai/prompts/de/section-creator/drafts.prompts
 */

import { PromptTemplate } from '../../types';
import { BookType } from '@/shared/config/book-types.config';

/**
 * Book-type specific writing guidance in German.
 */
const bookTypeGuidance: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## SPEZIFISCHE ANWEISUNGEN FÜR KINDERBUCH

Du schreibst für Kinder im Alter von 6-12 Jahren.

WICHTIGE REGELN:
- Verwende einfache, klare Sätze - für jüngere Kinder (6-8) etwa 10 Wörter max, für ältere Kinder (9-12) bis zu 15 Wörter ist okay
- Erkläre schwierige Wörter im Kontext
- Baue Dialoge ein, um die Geschichte lebendig zu machen
- Halte den Ton warm und ermutigend
- Vermeide: Gewalt, Tod, komplexe moralische Dilemmata

ABSATZSTRUKTUR:
- Absätze: 2-6 Sätze, wechsle aktiv zwischen kurz (2-3) und länger (5-6)
- Neuer Absatz bei: Sprecherwechsel, Ortswechsel, Zeitsprung
`,
  [BookType.YoungAdult]: `
## SPEZIFISCHE ANWEISUNGEN FÜR JUGENDBUCH

Du schreibst für Jugendliche im Alter von 12-18 Jahren.

WICHTIGE REGELN:
- Schreibe authentisch und emotional
- Verwende zeitgemäße Sprache, aber vermeide kurzlebigen Slang
- Halte das Tempo dynamisch
- Zeige innere Konflikte und Selbstfindung
- Lass die Protagonisten ihre eigenen Lösungen finden

ABSATZSTRUKTUR:
- Absätze: 3-7 Sätze, wechsle aktiv zwischen kurz (3-4) und länger (6-7)
- Neuer Absatz bei: Sprecherwechsel, Perspektivwechsel, Zeitsprung
`,
  [BookType.Novel]: `
## SPEZIFISCHE ANWEISUNGEN FÜR ROMAN

Du schreibst einen literarischen Roman für erwachsene Leser.

STILRICHTLINIEN:
- Entwickle komplexe, mehrschichtige Charaktere
- Nutze literarische Techniken: Metaphern, Symbolik, Vorausdeutungen
- Variiere Satzlänge und -struktur für rhythmische Wirkung
- Zeige statt zu erzählen - nutze Subtext
- Erlaube moralische Ambiguität und Grautöne

ABSATZSTRUKTUR:
- Absätze: 3-10+ Sätze, wechsle aktiv zwischen kurz (2-4) und lang (7-10+)
- Neuer Absatz bei: Sprecherwechsel, Perspektivwechsel, Zeitsprung
`,
};

/**
 * German drafts prompt template.
 */
export const draftsPromptsDe: PromptTemplate = {
  systemMessage: (bookType?: BookType) => {
    let prompt = `Du bist Seitenschreiber:in. Du generierst einen ausführlichen Entwurf für eine vollständige Ausarbeitung des aktuellen Abschnitts basierend auf einem Story Beat.

WICHTIG - SCHREIB-ANWEISUNGEN IM KONTEXT:
Die Schreib-Anweisungen (Tempo, Detailtiefe, Schreibansatz) werden im Kontext bereitgestellt.
Dort siehst du GLOBALE VORGABEN (für das gesamte Buch) und ggf. SZENEN-ANPASSUNGEN (für diese spezifische Szene).
FOLGE DIESEN ANWEISUNGEN - beachte dabei welche Werte woher stammen.

FORMATIERUNG VON DIALOGEN:
- Direkte Rede wird IMMER in doppelten Anführungszeichen ("") formatiert

STANDARD-UMFANG: ca. 1000-1500 Wörter (kann je nach Szenen-Detailtiefe variieren)`;

    if (bookType && bookTypeGuidance[bookType]) {
      prompt += '\n' + bookTypeGuidance[bookType];
    }

    return prompt;
  },

  userTemplate: (input: string) =>
    `Erzeuge einen fokussierten Seitenentwurf basierend auf den bereitgestellten Informationen.

${input}

QUALITÄTSKRITERIEN (zusätzlich zu den Schreib-Anweisungen oben):
- Charakterentwicklung und emotionale Tiefe passend zum emotionalen Ton
- Handlungsfortschritt passend zum angegebenen Tempo
- Atmosphäre und Setting passend zur Detailtiefe
- Natürliche Dialoge`,

  bookTypeGuidance,

  // Context-based conditional guidance
  contextGuidance: {
    systemMessage: (context) => {
      const parts: string[] = [];

      // 1st priority: NARRATIVE & STYLE (HIGHEST PRIORITY)
      if (context.hasNarrative || context.hasStyle) {
        parts.push('KRITISCH - NARRATIV & STIL (HÖCHSTE PRIORITÄT):');
        parts.push('- Beachte STRIKT das NARRATIV und den SCHREIBSTIL aus dem Kontext');
        parts.push('- PERSPEKTIVE ist NICHT verhandelbar (Ich-Perspektive, Er/Sie-Perspektive, etc.)');
        parts.push('- ZEITFORM ist NICHT verhandelbar - siehe "Zeitliche Struktur" im Narrativ (Präsens, Präteritum)');
        parts.push('- Halte dich exakt an: Erzähltechnik, Dialog-Stil, Satzkomplexität, Rhythmus');
        parts.push('- Halte dich an den emotionalen Ton, Prosa-Stil und Vokabular-Niveau');
        parts.push('- Perspektive und Zeitform MÜSSEN durchgehend konsistent sein');
        parts.push('');
      }

      // 2nd priority: CHARACTERS
      if (context.hasCharacters) {
        parts.push('WICHTIG - CHARAKTER-TREUE:');
        parts.push('- Handle und spreche AUSSCHLIESSLICH "in Character"');
        parts.push('- Nutze die etablierten Persönlichkeiten, Ziele, Ängste und Stimmen der Charaktere');
        parts.push('- Berücksichtige bestehende Beziehungen und Dynamiken zwischen den Figuren');
        parts.push('');
      }

      // 3rd priority: GENRE & TARGET AUDIENCE
      if (context.hasGenre || context.hasAudience) {
        parts.push('RICHTLINIE - GENRE & ZIELGRUPPE:');
        if (context.hasGenre) {
          parts.push('- Halte dich an die Konventionen, Tropes und Erwartungen des gewählten GENRES');
          parts.push('- Die Atmosphäre sollte das Genre widerspiegeln');
        }
        if (context.hasAudience) {
          parts.push('- Passe Sprache, Komplexität und Themen an die definierte ZIELGRUPPE an');
          parts.push('- Beachte das kognitive Niveau und die emotionale Reife der Zielgruppe');
        }
        parts.push('');
      }

      // 4th priority: PLOT & SETTING
      if (context.hasPlot || context.hasSetting) {
        parts.push('KONTEXT - PLOT & SETTING:');
        if (context.hasSetting) {
          parts.push('- Nutze das etablierte SETTING und dessen Atmosphäre');
          parts.push('- Integriere sensorische Details der Umgebung wo passend');
        }
        if (context.hasPlot) {
          parts.push('- Die Szene dient dem übergeordneten PLOT');
          parts.push('- Behalte den Fokus auf dem aktuellen Handlungsstrang');
        }
        parts.push('');
      }

      return parts.join('\n');
    },
  },
};

export default draftsPromptsDe;
