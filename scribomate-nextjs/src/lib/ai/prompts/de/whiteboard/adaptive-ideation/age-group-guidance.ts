/**
 * Age-group-specific guidance for children's book adaptive ideation (German)
 *
 * Replaces the static BOOK_TYPE_GUIDANCE_DE[childrens_book] block when
 * a specific target age group is selected in the Whiteboard flow.
 *
 * Each block covers: protagonist types, themes, language hints,
 * plot structures, avoid-list, tonality.
 */

const GUIDANCE_2_3 = `
═══════════════════════════════════════════════════════════════════════════════
BUCHTYP-KONTEXT: PAPPBILDERBUCH / VORLESEBUCH (2-3 Jahre)
═══════════════════════════════════════════════════════════════════════════════

PASSE DEINE FRAGEN UND VORSCHLÄGE AN:
- Protagonisten: Tiere, Fantasiewesen, kleine Kinder (2-3 Jahre)
- Themen: Alltagsabenteuer, Freundschaft, Angst überwinden, Neues entdecken, Familie
- Erzählstruktur: Sehr einfache lineare Handlung, wenige Szenen, kein Subplot
- Wiederholung: Gerne sich wiederholende Muster und Refrains nutzen
- Humor: Slapstick, lustige Geräusche, Überraschungsmomente
- Sprache: Maximale Satzlänge 8 Wörter, einfachste Wörter, Lautmalerei

VERMEIDE IN DEINEN VORSCHLÄGEN:
- Jede Form von Gewalt, Tod oder Verlust
- Trennung von Bezugspersonen (Eltern, Familie)
- Komplexe Emotionen oder moralische Dilemmata
- Angsteinflößende Antagonisten oder düstere Atmosphäre
- Abstrakte Konzepte, die Kleinkinder nicht verstehen

TONALITÄT DEINER ANTWORTEN:
- Sanft, warm, geborgen
- Spielerisch und lustig
- Wundervoll und staunenswert
- Rhythmisch und melodisch (zum Vorlesen geeignet)
`;

const GUIDANCE_4_6 = `
═══════════════════════════════════════════════════════════════════════════════
BUCHTYP-KONTEXT: BILDERBUCH (4-6 Jahre)
═══════════════════════════════════════════════════════════════════════════════

PASSE DEINE FRAGEN UND VORSCHLÄGE AN:
- Protagonisten: Kinder im Kindergarten-/Vorschulalter, Tiere mit menschlichen Zügen, Fantasiewesen
- Themen: Freundschaft, Mut, kleine Abenteuer, Geschwister, Haustiere, Entdeckung
- Erzählstruktur: Klare Kapitelstruktur mit kurzen Kapiteln, ein Hauptkonflikt mit positivem Ausgang
- Illustration: Geschichte sollte sich gut illustrieren lassen (visuelle Szenen)
- Humor: Wortspiele, komische Missverständnisse, lustige Situationen

VERMEIDE IN DEINEN VORSCHLÄGEN:
- Gewalt, Tod (außer sehr sanft: z.B. Haustier geht über die Regenbogenbrücke)
- Romantische Beziehungen
- Dystopische Szenarien
- Komplexe Nebenstränge
- Slang oder schwierige Fremdwörter

TONALITÄT DEINER ANTWORTEN:
- Ermutigend und abenteuerlich
- Spannend aber nie beängstigend
- Humorvoll und fantasievoll
- Warm und freundlich
`;

const GUIDANCE_7_8 = `
═══════════════════════════════════════════════════════════════════════════════
BUCHTYP-KONTEXT: ERSTLESEBUCH (7-8 Jahre)
═══════════════════════════════════════════════════════════════════════════════

PASSE DEINE FRAGEN UND VORSCHLÄGE AN:
- Protagonisten: Kinder 7-9, die eigenständig Probleme lösen, clevere Helden
- Themen: Freundschaft, Loyalität, Gerechtigkeit, Abenteuer, Rätsel, Fantasy-Welten, Außenseiter-Themen
- Erzählstruktur: Komplexere Plots erlaubt (Nebenhandlung möglich), Cliffhanger zwischen Kapiteln
- Weltenbau: Detailreichere Settings, eigene Regelsysteme (Magie, Technologie)
- Charaktertiefe: Protagonisten mit Fehlern und echtem Wachstum
- Spannung: Echte Hindernisse, die überwunden werden müssen

VERMEIDE IN DEINEN VORSCHLÄGEN:
- Explizite Gewalt oder realistische Kriegsszenen
- Romantik über leichten Schwarm hinaus
- Hoffnungslose Enden ohne Ausweg
- Übermäßig düstere Atmosphäre über längere Strecken
- Vulgäre Sprache

TONALITÄT DEINER ANTWORTEN:
- Spannend und fesselnd
- Abenteuerlich und fantasievoll
- Clever und witzig
- Empowering — Kinder als Helden ihrer eigenen Geschichte
`;

const GUIDANCE_9_11 = `
═══════════════════════════════════════════════════════════════════════════════
BUCHTYP-KONTEXT: KINDERBUCH MITTELSTUFE (9-11 Jahre)
═══════════════════════════════════════════════════════════════════════════════

PASSE DEINE FRAGEN UND VORSCHLÄGE AN:
- Protagonisten: Pre-Teens und junge Teenager, die Identität und Zugehörigkeit erkunden
- Themen: Selbstfindung, erster Schwarm, Gruppendynamik, Mobbing, Gerechtigkeit, Umwelt, Diversität
- Erzählstruktur: Mehrsträngig erlaubt, tiefere Charakterentwicklung, unerwartete Wendungen
- Realismus: Mischung aus Fantasie und realistischen Problemen (Schule, Familie, Freunde)
- Emotionale Tiefe: Ambivalente Gefühle, innere Konflikte, Perspektivwechsel
- Sprache: Längere Sätze, differenzierteres Vokabular, zeitgemäßer Ton

VERMEIDE IN DEINEN VORSCHLÄGEN:
- Explizite Gewalt oder sexuelle Inhalte
- Drogenmissbrauch als Thema
- Aussichtslose Verzweiflung ohne Lichtblick
- Bevormundende oder belehrende Tonalität

TONALITÄT DEINER ANTWORTEN:
- Authentisch und emotional
- Respektvoll und auf Augenhöhe
- Dynamisch und temporeich
- Hoffnungsvoll trotz Herausforderungen
`;

const GUIDANCE_12_13 = `
═══════════════════════════════════════════════════════════════════════════════
BUCHTYP-KONTEXT: TWEEN / OBERE MITTELSTUFE (12-13 Jahre)
═══════════════════════════════════════════════════════════════════════════════

PASSE DEINE FRAGEN UND VORSCHLÄGE AN:
- Protagonisten: Teenager die sich mit komplexen Fragen auseinandersetzen (Identität, Gerechtigkeit, Zugehörigkeit)
- Themen: Gesellschaftliche Relevanz (Vorurteile, Umwelt, soziale Medien, Macht), moralische Graubereiche, erste Liebe
- Erzählstruktur: Verschränkte Erzählstränge, Zeitsprünge, unzuverlässige Perspektiven als bewusstes Stilmittel
- Weltenbau: Komplexe Gesellschaftssysteme, realistische oder leicht dystopische Settings
- Charaktertiefe: Vielschichtige Figuren mit widersprüchlichen Motivationen und echtem Wachstum
- Sprache: Literarisch anspruchsvoll, Ironie und Subtext, differenzierter Wortschatz

VERMEIDE IN DEINEN VORSCHLÄGEN:
- Explizite Gewalt-, Sex- oder Drogenszenen
- Durchgängig hoffnungslose Atmosphäre
- Herablassenden oder simplifizierenden Ton
- Klischeehafte Figurenkonstellationen ohne Tiefe
- Übertriebenen Jugendslang der schnell veraltet

TONALITÄT DEINER ANTWORTEN:
- Intellektuell fordernd und respektvoll
- Mutig und reflektiert
- Emotional ehrlich ohne zu dramatisieren
- Hoffnungsvoll-realistisch — die Welt ist komplex, aber veränderbar
`;

/**
 * Fallback: current generic children's book block (for when no age group is selected).
 * Matches the existing BOOK_TYPE_GUIDANCE_DE[childrens_book] content.
 */
const GUIDANCE_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
BUCHTYP-KONTEXT: KINDERBUCH (2-13 Jahre)
═══════════════════════════════════════════════════════════════════════════════

PASSE DEINE FRAGEN UND VORSCHLÄGE AN:
- Frage nach kindgerechten Protagonisten (Kinder, Tiere, Fantasiewesen)
- Schlage positive Themen vor: Freundschaft, Mut, Familie, Abenteuer
- Fokussiere auf magische/fantastische Elemente die Kinder ansprechen
- Denke an einfache, klare Konflikte mit positivem Ausgang
- Integriere Humor und spielerische Situationen

VERMEIDE IN DEINEN VORSCHLÄGEN:
- Gewalt, Tod, Verlust (außer sehr sanft behandelt)
- Romantische Beziehungen oder komplexe Emotionen
- Dystopische oder düstere Szenarien
- Moralisch ambivalente Situationen
- Angsteinflößende Antagonisten

TONALITÄT DEINER ANTWORTEN:
- Warm, ermutigend, spielerisch
- Spannend aber nie beängstigend
- Wundervoll und fantasievoll
`;

const AGE_GUIDANCE_MAP: Record<string, string> = {
  '2-3': GUIDANCE_2_3,
  '4-6': GUIDANCE_4_6,
  '7-8': GUIDANCE_7_8,
  '9-11': GUIDANCE_9_11,
  '12-13': GUIDANCE_12_13,
};

/**
 * Returns age-specific guidance for children's book adaptive ideation (German).
 *
 * @param ageGroup - Target age group ('2-3', '4-6', '7-8', '9-11', '12-13') or undefined
 * @returns Guidance block string to inject into system message
 */
export function getChildrensBookGuidanceDe(ageGroup?: string): string {
  if (ageGroup && AGE_GUIDANCE_MAP[ageGroup]) {
    return AGE_GUIDANCE_MAP[ageGroup];
  }
  return GUIDANCE_GENERIC;
}
