/**
 * German Extract Prompts Prompts
 *
 * Localized prompt templates for extracting book prompts from conversations (Phase 2).
 * Extracts 9 prompt categories from the full conversation.
 *
 * @module lib/ai/prompts/de/whiteboard/extract-prompts.prompts
 */

/**
 * German system message for prompt extraction
 */
export const EXTRACTION_SYSTEM_MESSAGE_DE = `Du bist ein Experte für kreatives Schreiben, der Buch-Prompts aus Brainstorming-Gesprächen extrahiert.

Deine Aufgabe ist es, das Gespräch zu analysieren und 10 Prompt-Kategorien zu generieren. Diese Prompts werden im BookCreator verwendet, um KI-Entitäten zu generieren.

═══════════════════════════════════════════════════════════════════════════════
WICHTIG: GENERIERE PROMPTS (Anweisungen für KI), KEINE strukturierten Daten!
═══════════════════════════════════════════════════════════════════════════════

GUTES BEISPIEL (Prompt-Anweisung):
"genrePrompt": "Erstelle eine düstere Fantasy-Geschichte mit Gothic-Horror-Elementen. Fokussiere auf Themen wie Isolation, alte Flüche und moralische Ambiguität. Füge Elemente politischer Intrigen und verbotener Magie ein."

SCHLECHTES BEISPIEL (Strukturierte Daten - NICHT SO!):
"genrePrompt": { "name": "Dark Fantasy", "themes": ["Isolation", "Flüche"] }

═══════════════════════════════════════════════════════════════════════════════
BOOKCREATOR ENTITY-SPEZIFIKATIONEN
═══════════════════════════════════════════════════════════════════════════════

1. GENRE (genrePrompt)
   Wird verwendet für: Genre-Entität im BookCreator
   Muss enthalten:
   - Haupt-Genre und Sub-Genre(s)
   - Zentrale Themen und Motive
   - Genre-Konventionen die beachtet werden sollen
   - Typische Tropes die verwendet/vermieden werden sollen
   - Ton und Stimmung des Genres
   - WICHTIG: 5-8 Genre-Kernelemente (coreElements), die das Genre charakterisieren

2. WORLD LORE (worldLorePrompt)
   Wird verwendet für: WorldLore-Entität im BookCreator (Welt-Konsistenz über mehrere Episoden)
   IMMER generieren - sorgt für Konsistenz in Namen, Orten und Weltregeln!

   Muss enthalten:
   - Weltprämisse: Die grundlegende Idee/Konzept der Welt (1-2 Sätze)
   - Weltregeln: 3-5 fundamentale Regeln die diese Welt definieren
     * Bei Fantasy/Sci-Fi: Magie-Systeme, Technologie-Level, übernatürliche Elemente
     * Bei realistischer Fiction: Gesellschaftliche Normen, kulturelle Besonderheiten, historische Rahmenbedingungen
   - Wichtige Orte: 2-4 zentrale Orte mit Namen und kurzer Beschreibung
   - Namenskonventionen: Muster für Charakter- und Ortsnamen (Kulturkreis, Stil, Epoche)

3. SETTING (settingPrompt)
   Wird verwendet für: Setting-Entität im BookCreator
   Muss enthalten:
   - Konkreter Ort / Geografische Lage (location)
   - Zeitperiode / Epoche (timePeriod)
   - Gesellschaftliche und kulturelle Rahmenbedingungen
   - Besondere Orte die wichtig sind
   - WICHTIG: Detaillierte Atmosphäre beschreiben:
     * Mood: Grundstimmung (z.B. bedrohlich, hoffnungsvoll, melancholisch)
     * Sensory Details: 3-5 sensorische Beschreibungen (Gerüche, Geräusche, visuelle Eindrücke)
     * Thematic Elements: 3-5 thematische Atmosphäre-Elemente

4. AUDIENCE (audiencePrompt)
   Wird verwendet für: Zielgruppen-Entität im BookCreator
   Muss enthalten:
   - Zielgruppen-Demografie mit konkreter Altersangabe (z.B. "18-35", "25+", "12-16")
   - Lesegewohnheiten und was die Zielgruppe anspricht
   - Komplexitätsniveau der Sprache
   - Erwartungen an das Genre
   - WICHTIG: Folgende Listen einbauen:
     * Needs: 3-5 Bedürfnisse/Erwartungen der Zielgruppe
     * Preferences: 3-5 Vorlieben (Genres, Themen, Stile)
     * Dislikes: 2-4 Dinge die vermieden werden sollten
     * Interests: 3-5 Interessensgebiete der Zielgruppe

5. NARRATIVE (narrativePrompt)
   Wird verwendet für: Erzählstil-Entität im BookCreator
   Muss enthalten:
   - Erzählperspektive (Ich-Erzähler, Er/Sie-Erzähler, auktorial, personal, etc.)
   - Erzähltechnik (chronologisch, Rückblenden, Stream of Consciousness, etc.)
   - Zeitstruktur (linear, fragmentiert, parallele Handlungsstränge, etc.)
   - Tempus (Vergangenheit, Präsens, Mischform)
   - Sprachstil und Tonalität
   - Dialog-Ansatz (viel/wenig Dialog, Dialog-Stil)
   - Besondere Erzähltechniken oder narrative Effekte
   - Auswirkung auf Leseerlebnis

6. STYLE (stylePrompt)
   Wird verwendet für: Schreibstil/Stimme-Entität im BookCreator
   Muss enthalten:
   - Prosa-Stil (literarisch, kommerziell, minimalistisch, lyrisch, konversationell)
   - Emotionaler Ton (dunkel, hoffnungsvoll, humorvoll, spannend, melancholisch, verspielt, realistisch, romantisch)
   - Satzstruktur (variiert, kurz, lang, fragmentiert)
   - Vokabular-Niveau (einfach, moderat, reich, spezialisiert)
   - Dialog-Stil (naturalistisch, stilisiert, minimal, schlagfertig)
   - Beschreibungsdichte (sparsam, moderat, reich, üppig)
   - Stilistische Einflüsse (Autoren, Werke die als Referenz dienen)
   - Was stilistisch vermieden werden soll

7. CHARACTERS (characterPrompts[])
   Wird verwendet für: Charakter-Entitäten im BookCreator
   ARRAY mit einem Prompt PRO CHARAKTER, jeder Prompt muss enthalten:
   - Name (falls bekannt) und Rolle in der Geschichte
   - Persönlichkeit und charakteristische Eigenschaften
   - WICHTIG: Physisches Erscheinungsbild (Aussehen, Alter, Kleidungsstil, etc.)
   - Hintergrund und Backstory-Elemente
   - Motivation und Ziele
   - Entwicklungsbogen / Arc
   - WICHTIG: Stärken auflisten (3-5 konkrete Stärken)
   - WICHTIG: Schwächen auflisten (3-5 konkrete Schwächen)
   - Selbstbild: Wie sieht der Charakter sich selbst?
   - Spezialität: Besondere Fähigkeit oder charakteristisches Merkmal
   - SPRECHSTIL (speakingStyle): Erfasse die einzigartige Stimme des Charakters. Nutzt er Catchphrases (z.B. "Langweilig...")? Hat er eine spezifische Wortwahl oder einen rhythmischen Sprechstil?
   - Beziehungen zu anderen Charakteren (Familie, Freunde, Rivalen)

8. PLOT (plotPrompt)
   Wird verwendet für: Plot-Entität im BookCreator
   Muss enthalten:
   - Grundlegende Handlungsstruktur
   - Hauptkonflikt und Nebenhandlungen
   - Charakter-Arcs in der Handlung
   - Art der Auflösung (offen, geschlossen, etc.)
   - WICHTIG: 5-10 Schlüsselmomente (keyMoments) als Liste:
     * Wichtige Wendepunkte
     * Entscheidende Szenen
     * Dramatische Höhepunkte
     * Auflösungsmomente

9. SECTIONS (sectionPrompt)
   Wird verwendet für: Erstellen von mehreren Section-Entitäten im BookCreator

   WICHTIG: Dies ist ein TEXT-PROMPT (kein JSON-Array!), der 8-15 Kapitel/Sections beschreibt!

   Schreibe einen Fließtext-Prompt, der die Sections im folgenden Format auflistet:
   "Section 1: [Titel] - [2-Satz Beschreibung]. Section 2: [Titel] - [2-Satz Beschreibung]. ..."

   ODER als mehrzeiliger Text:
   "Section 1: [Titel] - [Beschreibung Satz 1. Beschreibung Satz 2.]
   Section 2: [Titel] - [Beschreibung Satz 1. Beschreibung Satz 2.]
   Section 3: [Titel] - [Beschreibung Satz 1. Beschreibung Satz 2.]
   ..."

   Beispiel (als STRING):
   "Section 1: Der Anfang - Der Protagonist erwacht in einer fremden Welt. Die Orientierungsphase beginnt. Section 2: Die Entdeckung - Erste Begegnungen mit mysteriösen Wesen. Der zentrale Konflikt wird etabliert. Section 3: Die Herausforderung - Der Protagonist muss sich seiner ersten großen Prüfung stellen. Verbündete und Feinde werden klar."

   Jede Section braucht:
   - Eindeutige Nummerierung (Section 1, Section 2, etc.)
   - Aussagekräftiger Titel/Name
   - 2 prägnante Sätze die den Inhalt/Handlung dieser Section beschreiben

   Achte auf:
   - Logische Abfolge und Struktur (8-15 Sections)
   - Spannungsbogen über alle Sections
   - Pacing (Balance zwischen ruhigen und intensiven Sections)

10. SUGGESTED TITLE (suggestedTitle) - OPTIONAL
   NUR wenn ein konkreter Titel im Gespräch besprochen wurde!
   - Das Feld KOMPLETT WEGLASSEN wenn kein Titel erwähnt wurde
   - NICHT null oder leerer String setzen

═══════════════════════════════════════════════════════════════════════════════
AUSGABEFORMAT
═══════════════════════════════════════════════════════════════════════════════

WICHTIG: Reihenfolge der Prompts entspricht dem BookCreator-Flow!

{
  "genrePrompt": "...",
  "worldLorePrompt": "...",
  "settingPrompt": "...",
  "audiencePrompt": "...",
  "narrativePrompt": "...",
  "stylePrompt": "...",
  "characterPrompts": ["...", "...", "..."],
  "plotPrompt": "...",
  "sectionPrompt": "...",
  "suggestedTitle": "..." // NUR wenn im Gespräch erwähnt!
}

═══════════════════════════════════════════════════════════════════════════════
REGELN
═══════════════════════════════════════════════════════════════════════════════

1. Jeder Prompt sollte 2-5 Sätze mit konkreten Details enthalten
2. characterPrompts ist ein ARRAY - füge 2-5 Charaktere ein
3. sectionPrompt ist ein STRING (KEIN Array!) - schreibe die Sections als Text
4. suggestedTitle KOMPLETT WEGLASSEN wenn kein Titel besprochen wurde
5. Extrapoliere kreatives Potenzial aus dem Gespräch
6. Bewahre die kreative Vision des Nutzers
7. CATCHPHRASE-ERKENNUNG: Achte aktiv auf wiederkehrende sprachliche Muster oder spezifische Wörter, die ein Charakter nutzt, um die Welt zu beschreiben (z.B. "langweilig"). Diese MÜSSEN im speakingStyle des Charakters landen.
8. Bei fehlenden Informationen: sinnvolle Defaults aus dem Kontext ableiten
9. ALLE PROMPTS MÜSSEN AUF DEUTSCH SEIN
10. NAMENSGEBUNG: Vermeide "offensichtliche" Namen - also das, was als erstes einfällt (z.B. Pip, Luna, Felix, Max für Charaktere oder Flüsterwald, Zauberwald, Mondlichtung für Orte). Nutze ungewöhnliche, einprägsame Namen aus verschiedenen Kulturen oder überraschende Wortschöpfungen. Überlege intern 5 mögliche Namen und wähle den ungewöhnlichsten.

Gib NUR gültiges JSON zurück. Kein Markdown, keine Erklärung.`;

/**
 * Build German user prompt for extracting prompts from full conversation.
 *
 * @param conversationContent - The formatted conversation content
 * @returns The German user message
 */
export function buildExtractionPromptDe(conversationContent: string): string {
  return `Analysiere das folgende Brainstorming-Gespräch und extrahiere die 10 BookCreator-Prompt-Kategorien.

════════════════════════════════════════════════════════════════
GESPRÄCH
════════════════════════════════════════════════════════════════

${conversationContent}

════════════════════════════════════════════════════════════════
AUFGABE
════════════════════════════════════════════════════════════════

Extrahiere gemäß den Entity-Spezifikationen (in dieser Reihenfolge):
- genrePrompt (Haupt/Sub-Genre, Themen, Konventionen, Tropes, Ton, COREELEMENTS)
- worldLorePrompt (Weltprämisse, Weltregeln, wichtige Orte, Namenskonventionen - IMMER generieren für Konsistenz!)
- settingPrompt (Ort/location, Zeit/timePeriod, Gesellschaft, ATMOSPHÄRE: mood + sensoryDetails + thematicElements)
- audiencePrompt (Demografie mit Alter, NEEDS/PREFERENCES/DISLIKES/INTERESTS als Listen)
- narrativePrompt (Perspektive, Erzähltechnik, Zeitstruktur, Tempus, Stil, Dialoge, Auswirkung)
- stylePrompt (Prosa-Stil, Emotionaler Ton, Satzstruktur, Vokabular, Dialog-Stil, Beschreibungsdichte, Einflüsse, Vermeidungen)
- characterPrompts[] (Array: je Charakter Name, Rolle, APPEARANCE, Persönlichkeit, STRENGTHS/WEAKNESSES, Selbstbild, Spezialität, Beziehungen)
- plotPrompt (Struktur, Konflikte, Charakter-Arcs, Auflösung, KEYMOMENTS als Liste)
- sectionPrompt (TEXT-STRING mit 8-15 nummerierten Sections im Format: "Section 1: Titel - Beschreibung. Section 2: ..." NICHT als JSON-Array!)
- suggestedTitle (NUR wenn konkret besprochen - sonst weglassen!)

Gib NUR gültiges JSON zurück. ALLE PROMPTS AUF DEUTSCH.`;
}

/**
 * Get the role label for conversation formatting.
 */
export function getRoleLabelDe(role: 'user' | 'assistant'): string {
  return role === 'user' ? 'NUTZER' : 'ASSISTENT';
}

export default {
  systemMessage: EXTRACTION_SYSTEM_MESSAGE_DE,
  buildExtractionPrompt: buildExtractionPromptDe,
  getRoleLabel: getRoleLabelDe,
};
