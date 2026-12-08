/**
 * Age-group-specific guidance for children's book section writing (German)
 *
 * Replaces the generic BOOK_TYPE_GUIDANCE[childrens_book] block in the
 * section generation system message when a specific target age group is selected.
 *
 * Focus: Prose style — sentence length, vocabulary, narration techniques,
 * descriptions, avoid-list.
 * Does NOT constrain dialog proportion (default 15-25% unless explicitly
 * discussed in the whiteboard conversation).
 */

const GUIDANCE_2_3 = `
═══════════════════════════════════════════════════════════════════════════════
BUCHTYP-KONTEXT: PAPPBILDERBUCH / VORLESEBUCH (2-3 Jahre)
═══════════════════════════════════════════════════════════════════════════════

SCHREIBSTIL FÜR DIESE ALTERSGRUPPE:
- Kurze Sätze (maximal ca. 8 Wörter), einfachste Satzstrukturen
- Grundwortschatz, Lautmalerei (platsch, rums, piep), gerne Phrasen-Wiederholungen (Refrains, wiederkehrende Sätze)
- Wiederholende Muster und Refrains nutzen — bei Namensnennungen stattdessen Pronomen (er/sie) einsetzen
- Beschreibungen sensorisch einfach: Farben, Geräusche, Texturen
- Rhythmisch und melodisch schreiben (zum Vorlesen geeignet)

VERMEIDE BEIM SCHREIBEN:
- Verschachtelte Sätze oder Nebensätze
- Abstrakte Beschreibungen oder Metaphern
- Beängstigende oder düstere Passagen
- Passivkonstruktionen
`;

const GUIDANCE_4_6 = `
═══════════════════════════════════════════════════════════════════════════════
BUCHTYP-KONTEXT: BILDERBUCH (4-6 Jahre)
═══════════════════════════════════════════════════════════════════════════════

SCHREIBSTIL FÜR DIESE ALTERSGRUPPE:
- Kurze bis mittellange Sätze, einfaches und klares Vokabular
- Show-don't-tell auf einfachem Niveau, Überraschungsmomente einbauen
- Farbenfroh und visuell beschreiben, gut vorstellbare Szenen
- Humor willkommen: Missverständnisse, lustige Situationen, Slapstick

VERMEIDE BEIM SCHREIBEN:
- Lange Beschreibungspassagen ohne Handlung
- Komplexe Verschachtelungen oder Rückblenden
- Düstere oder beängstigende Atmosphäre
- Belehrende oder moralisierende Passagen
`;

const GUIDANCE_7_8 = `
═══════════════════════════════════════════════════════════════════════════════
BUCHTYP-KONTEXT: ERSTLESEBUCH (7-8 Jahre)
═══════════════════════════════════════════════════════════════════════════════

SCHREIBSTIL FÜR DIESE ALTERSGRUPPE:
- Variable Satzlänge — kurze Sätze für Spannung, längere für Beschreibungen
- Differenziertes Vokabular, darf neue Begriffe einführen wenn der Kontext sie erklärt
- Cliffhanger am Kapitelende, Spannungsaufbau nutzen
- Atmosphärisch und detailliert beschreiben
- Echte Gefühle zeigen, Protagonist darf Angst und Zweifel haben und überwinden

VERMEIDE BEIM SCHREIBEN:
- Explizite Gewaltbeschreibungen
- Übermäßig düstere Passagen ohne Hoffnungsschimmer
- Zynische oder nihilistische Untertöne
- Vulgäre Sprache
`;

const GUIDANCE_9_11 = `
═══════════════════════════════════════════════════════════════════════════════
BUCHTYP-KONTEXT: KINDERBUCH MITTELSTUFE (9-11 Jahre)
═══════════════════════════════════════════════════════════════════════════════

SCHREIBSTIL FÜR DIESE ALTERSGRUPPE:
- Freie, variable Satzlänge, literarische Strukturen erlaubt
- Anspruchsvolles Vokabular, zeitgemäßer Ton
- Innerer Monolog, Metaphern, Perspektivwechsel und Tempovariationen nutzen
- Vielschichtige Beschreibungen, symbolische Ebenen erlaubt
- Ambivalente Gefühle und innere Konflikte darstellen

VERMEIDE BEIM SCHREIBEN:
- Explizite Gewalt- oder Sexualszenen
- Verharmlosung von Drogenmissbrauch
- Aussichtslose Verzweiflung ohne Lichtblick
- Bevormundenden oder belehrenden Ton
- Übertriebenen Jugendslang der schnell veraltet
`;

const GUIDANCE_12_13 = `
═══════════════════════════════════════════════════════════════════════════════
BUCHTYP-KONTEXT: TWEEN / OBERE MITTELSTUFE (12-13 Jahre)
═══════════════════════════════════════════════════════════════════════════════

SCHREIBSTIL FÜR DIESE ALTERSGRUPPE:
- Literarisch anspruchsvolle Prosa, bewusste Stilmittel (Ironie, Understatement, Foreshadowing)
- Komplexe Satzgefüge erlaubt, rhythmischer Wechsel zwischen kurzen und langen Passagen
- Unzuverlässiger Erzähler, Stream-of-Consciousness und Zeitsprünge als erzählerische Mittel
- Differenzierter Wortschatz auf dem Niveau aktueller Jugendliteratur
- Intensive Innenperspektive: Gedankenströme, Selbstzweifel, Identitätssuche authentisch abbilden
- Gesellschaftliche Themen (Gerechtigkeit, Vorurteile, Umwelt) dürfen die Handlung durchziehen

VERMEIDE BEIM SCHREIBEN:
- Explizite Gewalt-, Sex- oder Drogenszenen
- Durchgängig hoffnungslose oder nihilistische Atmosphäre
- Herablassenden, belehrenden oder moralisierenden Ton
- Übertriebenen Jugendslang der schnell veraltet
- Klischeehafte Figurenzeichnung ohne Tiefe
`;

const GUIDANCE_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
BUCHTYP-KONTEXT: KINDERBUCH (2-13 Jahre)
═══════════════════════════════════════════════════════════════════════════════

SCHREIBSTIL FÜR KINDERBUCH:
- Einfache, klare Sätze bevorzugen
- Lebhafte, bildliche Beschreibungen
- Positive, ermutigende Sprache
- Aktive Verben

VERMEIDE BEIM SCHREIBEN:
- Beängstigende oder düstere Passagen
- Übermäßig komplexe Satzstrukturen
- Moralisierende oder belehrende Passagen
`;

const AGE_GUIDANCE_MAP: Record<string, string> = {
  '2-3': GUIDANCE_2_3,
  '4-6': GUIDANCE_4_6,
  '7-8': GUIDANCE_7_8,
  '9-11': GUIDANCE_9_11,
  '12-13': GUIDANCE_12_13,
};

/**
 * Returns age-specific guidance for children's book section writing (German).
 *
 * @param ageGroup - Target age group ('2-3', '4-6', '7-8', '9-11', '12-13') or undefined
 * @returns Guidance block string to inject into system message
 */
export function getSectionAgeGuidanceDe(ageGroup?: string): string {
  if (ageGroup && AGE_GUIDANCE_MAP[ageGroup]) {
    return AGE_GUIDANCE_MAP[ageGroup];
  }
  return GUIDANCE_GENERIC;
}
