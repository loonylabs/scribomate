/**
 * Age-group-specific guidance for children's book concept generation (German)
 *
 * Replaces the generic BOOK_TYPE_GUIDANCE[childrens_book] block in the
 * concept generation system message when a specific target age group is selected.
 *
 * Focus: Story architecture — plot complexity, conflict, tone, avoid-list.
 * Does NOT prescribe protagonist types, themes or settings (those come from the conversation).
 */

const GUIDANCE_2_3 = `
═══════════════════════════════════════════════════════════════════════════════
BUCHTYP-KONTEXT: PAPPBILDERBUCH / VORLESEBUCH (2-3 Jahre)
═══════════════════════════════════════════════════════════════════════════════

STRUKTURIERE DAS KONZEPT ALTERSGERECHT:
- Sehr einfache lineare Handlung, wenige Szenen, kein Subplot
- Sanfter Konflikt der sich positiv auflöst, keine echte Bedrohung
- Wenige Charaktere, klar unterscheidbar
- Überschaubare Anzahl an Schauplatzwechseln
- Ton: Spielerisch, warm, wundervoll

VERMEIDE IM KONZEPT:
- Gewalt, Tod oder Verlust jeder Art
- Trennung von Bezugspersonen
- Komplexe moralische Dilemmata
- Angsteinflößende Antagonisten
`;

const GUIDANCE_4_6 = `
═══════════════════════════════════════════════════════════════════════════════
BUCHTYP-KONTEXT: BILDERBUCH (4-6 Jahre)
═══════════════════════════════════════════════════════════════════════════════

STRUKTURIERE DAS KONZEPT ALTERSGERECHT:
- Ein klarer Hauptkonflikt mit positiver Auflösung
- Übersichtliche Struktur ohne komplexe Nebenstränge
- Konflikt wird durch Einfallsreichtum oder Zusammenhalt gelöst
- Ton: Ermutigend, humorvoll, abenteuerlich

VERMEIDE IM KONZEPT:
- Gewalt, Tod (außer sehr sanft behandelt)
- Romantische Beziehungen
- Dystopische Szenarien
- Hoffnungslose Situationen
`;

const GUIDANCE_7_8 = `
═══════════════════════════════════════════════════════════════════════════════
BUCHTYP-KONTEXT: ERSTLESEBUCH (7-8 Jahre)
═══════════════════════════════════════════════════════════════════════════════

STRUKTURIERE DAS KONZEPT ALTERSGERECHT:
- Komplexerer Handlungsbogen erlaubt, Nebenhandlung und Cliffhanger möglich
- Echte Hindernisse die überwunden werden müssen
- Charaktere dürfen Fehler haben und daran wachsen
- Auflösung darf bittersüße Elemente enthalten
- Ton: Spannend, fesselnd, clever

VERMEIDE IM KONZEPT:
- Explizite Gewalt oder realistische Kriegsszenen
- Romantik über leichten Schwarm hinaus
- Hoffnungslose Enden ohne Ausweg
- Übermäßig düstere Atmosphäre über längere Strecken
`;

const GUIDANCE_9_11 = `
═══════════════════════════════════════════════════════════════════════════════
BUCHTYP-KONTEXT: KINDERBUCH MITTELSTUFE (9-11 Jahre)
═══════════════════════════════════════════════════════════════════════════════

STRUKTURIERE DAS KONZEPT ALTERSGERECHT:
- Mehrsträngige Handlung erlaubt, unerwartete Wendungen möglich
- Emotionale Tiefe: Ambivalente Gefühle, innere Konflikte, Perspektivwechsel
- Auflösung darf offene Fragen lassen, muss aber hoffnungsvoll sein
- Ton: Authentisch, dynamisch, respektvoll auf Augenhöhe

VERMEIDE IM KONZEPT:
- Explizite Gewalt oder sexuelle Inhalte
- Drogenmissbrauch als Thema
- Aussichtslose Verzweiflung ohne Lichtblick
- Bevormundende oder belehrende Tonalität
`;

const GUIDANCE_12_13 = `
═══════════════════════════════════════════════════════════════════════════════
BUCHTYP-KONTEXT: TWEEN / OBERE MITTELSTUFE (12-13 Jahre)
═══════════════════════════════════════════════════════════════════════════════

STRUKTURIERE DAS KONZEPT ALTERSGERECHT:
- Vielschichtige Handlung mit verschränkten Erzählsträngen und bewussten Zeitsprüngen
- Moralisch komplexe Situationen ohne einfache Schwarz-Weiß-Lösungen
- Gesellschaftlich relevante Themen (Gerechtigkeit, Vorurteile, Umwelt, Identität) dürfen die Geschichte tragen
- Unzuverlässige Perspektiven und Plottwists als Strukturelemente
- Auflösung darf ambivalent sein, muss aber Handlungsfähigkeit der Protagonisten zeigen
- Ton: Mutig, reflektiert, intellektuell fordernd, nie belehrend

VERMEIDE IM KONZEPT:
- Explizite Gewalt-, Sex- oder Drogenszenen
- Durchgängig hoffnungslose Atmosphäre ohne Lichtblick
- Herablassende oder simplifizierende Behandlung komplexer Themen
- Klischeehafte Figurenkonstellationen
`;

const GUIDANCE_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
BUCHTYP-KONTEXT: KINDERBUCH (2-13 Jahre)
═══════════════════════════════════════════════════════════════════════════════

STRUKTURIERE DAS KONZEPT KINDGERECHT:
- Klarer Handlungsbogen mit positivem oder hoffnungsvollem Ausgang
- Altersgerechte Konflikte, nicht übermäßig bedrohlich
- Humor und spielerische Elemente integrieren
- Ton: Warm, ermutigend, fantasievoll

VERMEIDE IM KONZEPT:
- Gewalt, Tod, Verlust (außer sehr sanft behandelt)
- Dystopische oder düstere Szenarien
- Angsteinflößende Antagonisten
`;

const AGE_GUIDANCE_MAP: Record<string, string> = {
  '2-3': GUIDANCE_2_3,
  '4-6': GUIDANCE_4_6,
  '7-8': GUIDANCE_7_8,
  '9-11': GUIDANCE_9_11,
  '12-13': GUIDANCE_12_13,
};

/**
 * Returns age-specific guidance for children's book concept generation (German).
 *
 * @param ageGroup - Target age group ('2-3', '4-6', '7-8', '9-11', '12-13') or undefined
 * @returns Guidance block string to inject into system message
 */
export function getConceptAgeGuidanceDe(ageGroup?: string): string {
  if (ageGroup && AGE_GUIDANCE_MAP[ageGroup]) {
    return AGE_GUIDANCE_MAP[ageGroup];
  }
  return GUIDANCE_GENERIC;
}
