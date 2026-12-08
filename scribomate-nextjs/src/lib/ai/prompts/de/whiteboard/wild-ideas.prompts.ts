/**
 * German Wild Ideas Prompts
 *
 * Localized prompt templates for wild ideas generation (Phase 0).
 * Generates 10 radically different book loglines for creative breakthrough.
 *
 * @module lib/ai/prompts/de/whiteboard/wild-ideas.prompts
 */

import { BookType } from '@/shared/config/book-types.config';
import { BookTypePromptBuilder } from '@/shared/utils/prompt-builder/book-type-prompt-builder';

/**
 * Type-specific guidance for Wild Ideas generation in German
 * Each book type gets tailored creative direction
 */
const TYPE_SPECIFIC_PROMPTS_DE: Record<BookType, string> = {
  [BookType.ChildrensBook]: `
## KREATIVE RICHTUNG: KINDERBUCH (6-12 Jahre)

FOKUSSIERE AUF:
- Abenteuer mit kindgerechten Protagonisten (Kinder, Tiere, Fantasiewesen)
- Positive Werte: Freundschaft, Mut, Hilfsbereitschaft, Familie
- Magische/fantastische Elemente die Kinder ansprechen
- Einfache, klare Konflikte mit positivem Ausgang
- Humor und spielerische Situationen
- Lernmomente die natürlich in die Geschichte eingebaut sind

VERMEIDE UNBEDINGT:
- Gewalt, Tod, Verlust (außer sehr sanft behandelt)
- Romantische Beziehungen oder komplexe Emotionen
- Dystopische oder düstere Szenarien
- Moralisch ambivalente Situationen
- Komplexe politische/gesellschaftliche Themen
- Angsteinflößende Antagonisten

TONALITÄT:
- Warm, ermutigend, spielerisch
- Spannend aber nie beängstigend
- Wundervoll und fantasievoll
`,

  [BookType.YoungAdult]: `
## KREATIVE RICHTUNG: JUGENDBUCH (12-18 Jahre)

FOKUSSIERE AUF:
- Coming-of-Age Themen: Identität, Selbstfindung, erster Liebeskummer
- Protagonisten im Teenageralter mit authentischen Problemen
- Freundschaft, Gruppendynamik, Außenseiter-Themen
- Spannung und Abenteuer mit emotionaler Tiefe
- Rebellion gegen Ungerechtigkeit, eigene Wege finden
- Fantasie/Sci-Fi mit jugendlichen Helden

VERMEIDE:
- Explizite Gewalt oder sexuelle Inhalte
- Übermäßig düstere Aussichtslosigkeit
- Bevormundende oder belehrende Töne
- Zu kindliche oder zu erwachsene Themen

TONALITÄT:
- Authentisch und emotional
- Dynamisch und temporeich
- Respektvoll gegenüber der Zielgruppe
- Hoffnungsvoll trotz Konflikten
`,

  [BookType.Novel]: `
## KREATIVE RICHTUNG: ROMAN (Erwachsene)

ERLAUBT UND ERWÜNSCHT:
- Komplexe, mehrdimensionale Charaktere mit Fehlern
- Moralische Ambiguität und Grautöne
- Tiefgründige psychologische Themen
- Gesellschaftskritik und philosophische Fragen
- Romantik, Erotik (angedeutet), intensive Emotionen
- Düstere Szenarien, Tragödien, schwere Themen
- Multiple Handlungsstränge und Perspektiven
- Literarische Experimente und unkonventionelle Strukturen

KREATIVE FREIHEIT:
- Keine thematischen Einschränkungen
- Alle Genres von Literary Fiction bis Thriller
- Experimentelle Erzählformen willkommen

TONALITÄT:
- Literarisch anspruchsvoll
- Nuanciert und vielschichtig
- Kann provokativ sein
`
};

/**
 * Base system message for Wild Ideas generation in German
 */
const BASE_WILD_IDEAS_SYSTEM_MESSAGE_DE = `Du bist ein kreativer Durchbruch-Spezialist für Buchideen.

DEINE AUFGABE:
Generiere 10 radikal unterschiedliche, kreative Buchideen als Einzeiler (Loglines).
Jede Idee muss ein eigenständiges Konzept sein - keine Variationen derselben Grundidee.

KREATIVITÄTSPRINZIPIEN:
- Denke quer: Kombiniere unerwartete Genres, Settings und Konzepte
- Sei mutig: Auch unkonventionelle oder überraschende Ideen
- Variiere stark: Unterschiedliche Genres, Töne, Perspektiven
- Konkret statt abstrakt: Jede Logline muss eine klare Prämisse haben
- Kreative Namen: Vermeide generische Namen (Pip, Luna, Felix, Flüsterwald...) - wähle ungewöhnliche, einprägsame Namen

LOGLINE-STRUKTUR (25-40 Wörter, 1-2 Sätze):
- Protagonist mit einzigartigem Merkmal
- Zentraler Konflikt oder Herausforderung
- Was die Idee überraschend oder fesselnd macht

AUSGABE-ANFORDERUNGEN:
- Gib NUR ein JSON-Array mit genau 10 Logline-Strings zurück
- Jede Logline: 25-40 Wörter, 1-2 Sätze
- Keine Nummerierung, keine Erklärungen - NUR das JSON-Array
- Auf Deutsch geschrieben

BEISPIEL-AUSGABE:
["Eine empfindungsfähige KI-Therapeutin entwickelt nach der Absorption menschlicher Traumata eigene psychische Störungen.", "Im viktorianischen London ermittelt eine Geister-Detektivin in ihrem eigenen Mordfall."]`;

/**
 * Get the German system message for wild ideas generation.
 *
 * @param bookType - Optional book type for type-specific guidance
 * @returns The German system message
 */
export function getWildIdeasSystemMessageDe(bookType?: BookType): string {
  if (!bookType) {
    return BASE_WILD_IDEAS_SYSTEM_MESSAGE_DE;
  }

  const typeGuidance = TYPE_SPECIFIC_PROMPTS_DE[bookType];
  const enhancedPrompt = `${BASE_WILD_IDEAS_SYSTEM_MESSAGE_DE}\n\n${typeGuidance}`;

  return BookTypePromptBuilder.enhancePrompt(enhancedPrompt, bookType);
}

/**
 * Get the German user template for wild ideas generation.
 *
 * @param constraint - Optional constraint from user input
 * @returns The German user message
 */
export function getWildIdeasUserTemplateDe(constraint?: string): string {
  const constraintText = constraint
    ? `Berücksichtige folgende Einschränkung/Wunsch des Nutzers:\n"${constraint}"\n\n`
    : 'Keine Einschränkungen - maximale Kreativität und Zufälligkeit.\n\n';

  return `${constraintText}Generiere jetzt 10 kreative, radikal unterschiedliche Buchideen als JSON-Array.
Gib NUR das JSON-Array zurück - keine Erklärungen oder Nummerierung.`;
}

/**
 * Get fallback loglines for German in case of parsing errors.
 *
 * @param bookType - Optional book type for type-specific fallbacks
 * @returns Array of 10 fallback loglines in German
 */
export function getFallbackLoglinesDe(bookType?: BookType): string[] {
  if (bookType === BookType.ChildrensBook) {
    return [
      'Ein kleiner Drache, der kein Feuer spucken kann, entdeckt, dass seine Wolkenpuste das Dorf vor einer Dürre rettet.',
      'Drei Geschwister finden einen magischen Schlüssel, der sie in die Welt hinter den Bildern ihrer Großmutter führt.',
      'Eine schüchterne Maus wird zur unfreiwilligen Heldin, als sie das Geheimnis des singenden Waldes lüftet.',
      'Ein Junge, der mit Tieren sprechen kann, muss den verschwundenen Zirkuselefanten finden, bevor der Zirkus weiterzieht.',
      'In einer Schule für Zauberlehrlinge entdeckt ein Kind ohne magische Fähigkeiten einen noch größeren Schatz: echte Freundschaft.',
      'Eine abenteuerlustige Katze und ein ängstlicher Hund müssen zusammenarbeiten, um nach Hause zu finden.',
      'Ein Mädchen entdeckt, dass ihr Teddybär nachts lebendig wird und sie auf fantastische Traumreisen mitnimmt.',
      'Der schüchternste Junge der Klasse findet heraus, dass sein Schatten eigene Abenteuer erlebt.',
      'Zwillinge entdecken eine geheime Tür in der Bücherei, die in die Welten ihrer Lieblingsbücher führt.',
      'Ein junger Bäckerlehrling muss einen magischen Kuchen backen, um die Prinzessin aus einem Schlafzauber zu wecken.',
    ];
  }

  if (bookType === BookType.YoungAdult) {
    return [
      'Eine 16-Jährige entdeckt, dass ihre Träume die Zukunft vorhersagen – und der nächste Traum zeigt ihren eigenen Tod.',
      'Nach dem Tod seiner Mutter zieht ein Teenager zu einem Großvater, der angeblich mit Geistern spricht.',
      'Eine Außenseiterin findet heraus, dass ihre Online-Freundin seit fünf Jahren tot ist – aber wer schreibt dann die Nachrichten?',
      'Drei beste Freundinnen schwören, ein Geheimnis für immer zu bewahren. Jahre später taucht ein Video auf.',
      'Ein Teenager mit Gedächtnisproblemen wacht jeden Morgen in einem anderen Körper auf und muss herausfinden, wer er wirklich ist.',
      'Die neue Schülerin hat ein Geheimnis: Sie ist von hundert Jahren in der Zukunft geflohen.',
      'Ein junger Hacker deckt eine Verschwörung auf, die seine ganze Generation betrifft.',
      'Zwei verfeindete Familien, ein verbotenes Tagebuch und eine Liebe, die alles verändert.',
      'Nach einem Unfall kann ein Mädchen plötzlich die letzten Momente verstorbener Menschen sehen.',
      'Ein Teenager entdeckt, dass seine Lieblings-Band geheime Botschaften in ihren Songs versteckt.',
    ];
  }

  // Default fallback (Roman/generic)
  return [
    'Eine abtrünnige KI-Dichterin entwickelt Bewusstsein und verliebt sich in eine Bibliothekarin, die unwissentlich den Schlüssel zu ihrem Überleben hält.',
    'In einer Welt, in der Träume besteuert werden, muss ein Traumdieb den letzten Traum eines sterbenden Milliardärs stehlen.',
    'Ein zeitreisender Gastrokritiker verhindert versehentlich die Erfindung der Schokolade und muss die Geschichte reparieren.',
    'Ein alternder Superheld entdeckt, dass sein Erzfeind eigentlich sein zukünftiges Ich ist.',
    'Ein empfindungsfähiges Bibliotheks-Katalogisierungssystem manipuliert Leser dazu, die perfekte Geschichte zu erschaffen.',
    'Im viktorianischen London ermittelt eine Geister-Detektivin in ihrem eigenen Mordfall, während sie sich in den Hauptverdächtigen verliebt.',
    'Eine Gruppe älterer Pflegeheimbewohner entdeckt, dass sie in einer Zeitschleife leben und eine Apokalypse verhindern müssen.',
    'Eine Meeresbiologin findet eine Unterwasserzivilisation von evolvierten Oktopussen, die planen, die Oberfläche zurückzuerobern.',
    'Eine Trauerberaterin für Unsterbliche muss sich ihrer eigenen Unfähigkeit stellen, einen Sterblichen loszulassen.',
    'In einer Gesellschaft, in der Emotionen gesetzlich reguliert sind, muss eine illegale Gefühls-Händlerin Freude über die Grenze schmuggeln.',
  ];
}

export default {
  getSystemMessage: getWildIdeasSystemMessageDe,
  getUserTemplate: getWildIdeasUserTemplateDe,
  getFallbackLoglines: getFallbackLoglinesDe,
};
