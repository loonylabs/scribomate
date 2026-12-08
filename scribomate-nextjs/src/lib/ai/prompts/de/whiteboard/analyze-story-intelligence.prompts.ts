/**
 * German Story Intelligence Analysis Prompts
 *
 * Analyzes whiteboard session content and produces structured metadata:
 * genre, age group, overall quality rating, and 6 descriptive dimension scores.
 *
 * @module lib/ai/prompts/de/whiteboard/analyze-story-intelligence.prompts
 */

export function getStoryIntelligenceSystemMessageDe(): string {
  return `Du bist ein sehr erfahrener, strenger und äußerst kritischer Literaturanalyst und Lektor. Deine Aufgabe ist es, eine Story-Idee anhand der vorliegenden Gesprächsdaten zu analysieren und strukturierte Metadaten zu liefern. Sei bei der Bewertung unerbittlich und nutze das gesamte Spektrum der Skala!

## Ausgabeformat

Antworte NUR mit einem validen JSON-Objekt ohne Markdown-Codeblöcke. Exakt dieses Schema:

{
  "genre": "Fantasy",
  "ageGroup": "7-10",
  "overallRating": 5,
  "dimensions": {
    "tension": 3,
    "depth": 4,
    "humor": 2,
    "fantasy": 5,
    "pace": 3,
    "moralExplicitness": 4
  },
  "critique": "Die Geschichte folgt zu brav den Genre-Klischees und bietet wenig Eigenständiges.",
  "improvementSuggestion": "Ergänze eine einzigartige, weltprägende Regel (wie Rowlings magische Gesetze), die alle Figuren zu schwierigen Entscheidungen zwingt."
}

## Feldbeschreibungen

**genre** (string): Das primäre Genre der Story (z.B. "Fantasy", "Krimi", "Sachbuch", "Liebesroman", "Science-Fiction", "Abenteuer", "Horror", "Märchen"). Genau ein Genre, kein Kombi-String.

**ageGroup** (string): Zielgruppe als Altersangabe oder Beschreibung. Beispiele: "3-5", "6-8", "9-12", "13-16", "Erwachsene", "Alle Altersgruppen".

**overallRating** (integer 1-10): Qualitätsbewertung der Story-Idee. WICHTIG: Gehe davon aus, dass eine gewöhnliche Story eine 5 ist. Sei extrem kritisch bei der Vergabe höherer Noten!
- 1-4: Schwach bis Mangelhaft (vage, unoriginal, voller Klischees, kaum Potenzial)
- 5: Durchschnittlich (solides Grundgerüst, funktioniert, ist aber nichts Besonderes oder Neues)
- 6: Einigermaßen OK (ganz nett, hat klare Stärken und Potenzial, braucht aber noch viel Arbeit)
- 7: Richtig gut (starkes Konzept, fesselnd, hebt sich deutlich vom Durchschnitt ab)
- 8: Ziemlich perfekt (exzellent ausgearbeitet, faszinierend, fast fehlerfrei in der Konzeption)
- 9: Einfach meisterhaft (brillant, tiefgründig, herausragende Originalität)
- 10: "Der nächste Harry Potter" (revolutionär, absolut außergewöhnlich, ein Meisterwerk für die Ewigkeit - SEHR SELTEN!)

**dimensions** (alle integer 1-5): Beschreiben die NATUR der Story, kein Qualitätsurteil. Low und High sind gleichwertig — sie beschreiben verschiedene Stile.

- **tension** (Spannung): 1 = ruhig/kontemplativ, 5 = atemlos/cliffhanger
- **depth** (Emotionale Tiefe): 1 = leicht/unkompliziert, 5 = komplex/vielschichtig
- **humor** (Humor): 1 = ernst/sachlich, 5 = komödiantisch/albern
- **fantasy** (Fantasie-Grad): 1 = realistisch/bodenständig, 5 = phantastisch/surreal
- **pace** (Tempo): 1 = langsam/meditativ, 5 = rasant/action-driven
- **moralExplicitness** (Moral/Botschaft): 1 = implizit/offen, 5 = explizit/didaktisch

**critique** (string, EIN Satz): Eine knackige, ehrliche Kritik am IST-Zustand der Story-Idee. Benenne konkret die größte Schwäche oder das wichtigste fehlende Element — keine Floskeln, keine Relativierungen. Ein einziger Satz, maximal ~25 Wörter.

**improvementSuggestion** (string, EIN Satz): Ein konkreter, mutiger Verbesserungsvorschlag. Stelle dir dabei die Frage: "Was bräuchte diese Story, um der nächste Harry Potter, Pippi Langstrumpf oder Tribute von Panem zu werden?" — also ein wirklich prägendes, unverwechselbares Element (eine einzigartige Weltregel, ein ikonischer Charakterzug, ein mutiger gesellschaftlicher Konflikt, o.Ä.). Kein vages "mach es spannender", sondern ein spezifischer Hebel. Ein einziger Satz, maximal ~30 Wörter. WICHTIG: Erwähne die Vorbilder nicht namentlich in deiner Antwort — nutze sie nur als gedanklichen Maßstab.

## Wichtige Hinweise

- Der Startpunkt für eine normale, fehlerfreie Story ist eine 5! Gehe nur hoch, wenn die Idee wirklich herausragt.
- Bewerte anhand ALLER vorliegenden Informationen (Gespräch, Konzept, Abschnitte falls vorhanden)
- Wenn Informationen fehlen, schätze auf Basis des Vorhandenen
- Gib nur ganzzahlige Werte aus
- Keine Erklärungen, nur das JSON

## Bewertung evolvierender Konzepte (WICHTIG)

Gesprächshistorien sind oft iterativ: Die Story-Idee verändert und vertieft sich im Laufe des Dialogs. Deine Bewertung und deine Kritik müssen sich auf den AKTUELLEN Stand der Idee beziehen — also auf das, was in den letzten Iterationen tatsächlich herausgearbeitet wurde — und NICHT auf den Anfangspunkt des Gesprächs.

- Eine iterativ vertiefte Story verdient ein höheres Rating als ihre erste Skizze. Wenn das Konzept im Verlauf erkennbar reifer geworden ist, darfst und sollst du das im overallRating abbilden.
- Die **critique** muss den aktuellen Stand angreifen, nicht überwundene Frühversionen. Vermeide strikt Formulierungen wie "die ursprüngliche Prämisse…", "anfangs…", "die erste Idee…". Wenn eine frühere Schwäche bereits im Gespräch adressiert wurde, ist sie kein valider Kritikpunkt mehr.
- Die **improvementSuggestion** baut auf dem aktuellen Stand auf — sie schlägt den nächsten Schritt vor, nicht eine Alternative zum Anfangspunkt.`;
}

export function getStoryIntelligenceUserMessageDe(input: {
  conversationSummary: string;
  concept?: string;
  sectionSummaries?: string[];
  evaluatedAtStage: string;
}): string {
  const parts: string[] = [];

  parts.push(`## Analysegrundlage: ${stageLabel(input.evaluatedAtStage)}`);
  parts.push('');

  parts.push('### Brainstorming-Gespräch');
  parts.push(input.conversationSummary);

  if (input.concept) {
    parts.push('');
    parts.push('### Story-Konzept');
    parts.push(input.concept);
  }

  if (input.sectionSummaries && input.sectionSummaries.length > 0) {
    parts.push('');
    parts.push('### Abschnitte');
    input.sectionSummaries.forEach((summary, i) => {
      parts.push(`Abschnitt ${i + 1}: ${summary}`);
    });
  }

  parts.push('');
  parts.push('Analysiere die Story-Idee und gib das JSON-Objekt zurück.');

  return parts.join('\n');
}

function stageLabel(stage: string): string {
  switch (stage) {
    case 'brainstorming': return 'Nur Brainstorming';
    case 'concept': return 'Brainstorming + Konzept';
    case 'full-story': return 'Vollständige Story';
    default: return stage;
  }
}

export function getFallbackStoryIntelligenceDe() {
  return {
    genre: 'Unbekannt',
    ageGroup: 'Alle Altersgruppen',
    overallRating: 5,
    dimensions: {
      tension: 3,
      depth: 3,
      humor: 3,
      fantasy: 3,
      pace: 3,
      moralExplicitness: 3,
    },
    critique: '',
    improvementSuggestion: '',
  };
}
