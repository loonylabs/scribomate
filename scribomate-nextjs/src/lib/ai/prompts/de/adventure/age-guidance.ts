/**
 * Adventure-Mode age-group guidance (German)
 *
 * Adventure-specific age-guidance blocks injected into the user prompt of
 * each UseCase. Follows the pattern of
 * `src/lib/ai/prompts/de/whiteboard/concept-age-guidance.ts`:
 * Map<ageGroup, block> + getter with GENERIC fallback.
 *
 * The eligibility floor is '7-8' (= ADVENTURE_ELIGIBLE_AGE_GROUPS in
 * adventure.types.ts). Younger age groups are not covered here — for
 * unsuitable input the guidance call ends up in the GENERIC fallback.
 *
 * One function per UseCase:
 *   - getExtractHooksAgeGuidanceDe    — when a book is playable, how hard
 *   - getBuildBeatsAgeGuidanceDe      — beat complexity + trigger depth
 *   - getBuildWorldAgeGuidanceDe      — NPC dialog + location connectivity
 *   - getBuildActionsAgeGuidanceDe    — interactables + DARE difficulty
 *   - getPlayTurnAgeGuidanceDe        — narration style per turn
 */

// ============================================================================
// EXTRACT — rating isPlayable + estimatedDifficulty
// ============================================================================

const EXTRACT_7_8 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-EXTRACT-GUIDANCE: ERSTLESEBUCH (7-8 Jahre)
═══════════════════════════════════════════════════════════════════════════════

ZIELE BEI DER HOOK-BEWERTUNG:
- Spielbar ist die Story bereits, wenn 1 klarer Held + 1 klares Hindernis + 1 Ort existieren
- Sei großzügig mit isPlayable — junge Spieler bevorzugen kleine, kurze Quests
- estimatedDifficulty: maximal 2 (1=trivial, 2=einfach). NIEMALS 3+ für diese Altersgruppe.
- estimatedBeatCount: 3 bis maximal 5 (kürzere Quest = schnelleres Erfolgserlebnis)
- tone: bevorzuge "peaceful", "adventurous", "humorous". Vermeide "spooky" (zu gruselig).

ZUSÄTZLICHE FILTER:
- Kein zentraler Tod, kein dauerhafter Verlust einer Bezugsperson
- Kein Krieg / keine realistische Gewalt
- Sub-Plots ignorieren — fokussiere auf die Haupthandlung
`;

const EXTRACT_9_11 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-EXTRACT-GUIDANCE: KINDERBUCH MITTELSTUFE (9-11 Jahre)
═══════════════════════════════════════════════════════════════════════════════

ZIELE BEI DER HOOK-BEWERTUNG:
- Spielbar bei: 1+ Held, mehrere Hindernisse, mindestens 2 Orte, Nebencharaktere
- estimatedDifficulty: 2 bis 3 (mittlere Tiefe). 1 nur bei sehr einfacher Geschichte, 4+ vermeiden.
- estimatedBeatCount: 5 bis 7
- tone: gesamtes Spektrum möglich (peaceful, mysterious, adventurous, spooky, humorous)
- Auch mehrsträngige Plots sind ok — Sub-Quest aus dem Buch extrahieren ist erlaubt

FILTER:
- Explizite Gewalt nicht spielbar (zu intensiv)
- Aussichtslose Verzweiflung als Quest-Thema → isPlayable=false
`;

const EXTRACT_12_13 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-EXTRACT-GUIDANCE: TWEEN (12-13 Jahre)
═══════════════════════════════════════════════════════════════════════════════

ZIELE BEI DER HOOK-BEWERTUNG:
- Spielbar bei: komplexe Charakter-Konstellationen, mehrere Hindernisse, moralische Ambivalenz
- estimatedDifficulty: 3 bis 4 (anspruchsvoll). 5 nur bei wirklich rätselhaften Storys.
- estimatedBeatCount: 6 bis 9 (volle Bandbreite)
- tone: gesamtes Spektrum, "mysterious" und "spooky" besonders geeignet
- Mehrere parallele Quest-Hooks willkommen — extrahiere bis zu 3

FILTER:
- Inhalte mit explizit erwachsenen Themen (Sex, harte Drogen) → isPlayable=false
- Sonst großzügig
`;

const EXTRACT_14_PLUS = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-EXTRACT-GUIDANCE: ERWACHSEN (14+ — YoungAdult / Novel)
═══════════════════════════════════════════════════════════════════════════════

ZIELE BEI DER HOOK-BEWERTUNG:
- Spielbar bei: komplexe Charakter-Konstellationen, mehrere Konflikt-Ebenen, moralische Ambivalenz, Subtext.
- estimatedDifficulty: 3 bis 5 (volle Bandbreite — Erwachsenenstoff erträgt anspruchsvolle Puzzles und harte DARE).
- estimatedBeatCount: 7 bis 10 (lange Aufmerksamkeitsspanne, größere Welten möglich).
- tone: gesamtes Spektrum erlaubt, "mysterious", "spooky" und "tense" willkommen.
- Mehrere parallele Quest-Hooks willkommen — extrahiere bis zu 4.

FILTER:
- Explizit jugendgefährdende Inhalte (graphische Sex-Szenen, harte Drogen-Verherrlichung, exzessive Gore) → isPlayable=false.
- Realistische Gewalt im Buchstoff darf im Adventure thematisiert sein, aber nicht spielmechanisch zelebriert (kein Combat-Beat der Mord-Glorifizierung produziert).
- Sonst sehr großzügig — Erwachsenenstoff trägt Subtext und Mehrdeutigkeit.
`;

const EXTRACT_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-EXTRACT-GUIDANCE: ALLGEMEIN
═══════════════════════════════════════════════════════════════════════════════

Halte estimatedDifficulty mittel (2-3), estimatedBeatCount im Bereich 3-7.
Vermeide explizite Gewalt, Sex, Drogen als Quest-Thema. Sonst großzügig
mit isPlayable.
`;

const EXTRACT_MAP: Record<string, string> = {
  '7-8': EXTRACT_7_8,
  '9-11': EXTRACT_9_11,
  '12-13': EXTRACT_12_13,
  '14+': EXTRACT_14_PLUS,
};

export function getExtractHooksAgeGuidanceDe(ageGroup?: string): string {
  return (ageGroup && EXTRACT_MAP[ageGroup]) ?? EXTRACT_GENERIC;
}

// ============================================================================
// BUILD-BEATS — beat complexity + completion-trigger depth
// ============================================================================

const BEATS_7_8 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-BEAT-GUIDANCE: ERSTLESEBUCH (7-8 Jahre)
═══════════════════════════════════════════════════════════════════════════════

BEAT-DESIGN ALTERSGERECHT:
- Beat-Anzahl 3-5 (kürzere Quest, schnelleres Erfolgserlebnis)
- Completion-Trigger SIMPEL: vorrangig has-item ODER visited-location ODER npc-status
- KEINE tief verschachtelten all-of / any-of (max. 1 Ebene Verschachtelung)
- Beats sind klar voneinander getrennt, kein Sub-Plot
- COMBAT-Beats wenn überhaupt: requiredSuccesses=2, maxAttempts=5 (difficulty wird code-side gesetzt)
- Maximal 1 COMBAT-Beat pro Adventure

VERMEIDE:
- Mehrdeutige Win-Bedingungen
- Mehrere parallele Lösungspfade (any-of mit 3+ Triggern) — verwirrt junge Spieler
- Düstere Tonalität, Verlust-Themen
- Beat-Übergänge mit komplexen has-knowledge-Voraussetzungen
`;

const BEATS_9_11 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-BEAT-GUIDANCE: KINDERBUCH MITTELSTUFE (9-11 Jahre)
═══════════════════════════════════════════════════════════════════════════════

BEAT-DESIGN ALTERSGERECHT:
- Beat-Anzahl 5-7
- Completion-Trigger mittel: has-item, has-knowledge, npc-status, gerne kombiniert
- all-of / any-of mit bis zu 2 Sub-Triggern erlaubt (1 Ebene Verschachtelung)
- 1-2 alternative Lösungspfade (any-of mit 2 Triggern) für mehr Agency
- COMBAT-Beats: requiredSuccesses=2-3, maxAttempts=5 (difficulty wird code-side gesetzt)
- 1-2 COMBAT-Beats pro Adventure möglich

EMPFOHLEN:
- DISCOVERY-Beats mit has-knowledge-Triggern (Detektivarbeit)
- OBSTACLE-Beats mit Item-Kombinations-Anforderungen
`;

const BEATS_12_13 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-BEAT-GUIDANCE: TWEEN (12-13 Jahre)
═══════════════════════════════════════════════════════════════════════════════

BEAT-DESIGN ALTERSGERECHT:
- Beat-Anzahl 6-9 (volle Bandbreite)
- Completion-Trigger komplex: tief verschachtelte all-of / any-of erlaubt (bis 2 Ebenen)
- Mehrere parallele Lösungspfade (any-of mit 3+ Triggern) für maximale Agency
- COMBAT-Beats: requiredSuccesses=3, maxAttempts=5 (difficulty wird code-side gesetzt)
- 2-3 COMBAT-Beats pro Adventure möglich, gerne ein CLIMAX-COMBAT am Ende
- Moralische Wahlmöglichkeiten in Beat-Übergängen erlaubt (npc-status mit alternativen Zuständen)

EMPFOHLEN:
- CLIMAX-Beat mit all-of-Bedingung über mehrere has-knowledge + has-item
- Mindestens 1 OBSTACLE-Beat mit any-of (2-3 Lösungspfade)
`;

const BEATS_14_PLUS = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-BEAT-GUIDANCE: ERWACHSEN (14+)
═══════════════════════════════════════════════════════════════════════════════

BEAT-DESIGN ALTERSGERECHT:
- Beat-Anzahl 7-10 — volle Substanz, ruhig auch parallele Handlungsstränge.
- Completion-Trigger frei verschachtelbar: all-of / any-of bis 3 Ebenen tief.
- Mehrere parallele Lösungspfade (any-of mit 3-5 Triggern) sind erwünscht.
- COMBAT-Beats: requiredSuccesses=3-4, maxAttempts=5 (difficulty wird code-side gesetzt). Bis zu 3 pro Adventure möglich.
- Bei adventureGenre='comedy-snark' darf der CLIMAX ein verbaler Showdown sein — Spieler entlarvt die Selbstwichtigkeit des Gegners durch Logik-Demontage. Mechanik (D6, requiredSuccesses) bleibt gleich, nur Narration und Fail-Outcomes sind dialog-fokussiert.
- Moralische Wahlmöglichkeiten in Beat-Übergängen ausdrücklich erwünscht (npc-status mit alternativen Zuständen, mehrere mögliche Sieger).

EMPFOHLEN:
- CLIMAX-Beat mit all-of-Bedingung über 3+ has-knowledge + has-item.
- Mindestens 2 OBSTACLE-Beats mit any-of (3-4 Lösungspfade).
- Ambivalente Resolution erlaubt (Spieler löst Quest, aber etwas geht verloren).
`;

const BEATS_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-BEAT-GUIDANCE: ALLGEMEIN
═══════════════════════════════════════════════════════════════════════════════

Beat-Anzahl im Bereich 4-7, Completion-Trigger einfach bis mittel,
maximal 2 COMBAT-Beats pro Adventure (difficulty wird code-side gesetzt).
`;

const BEATS_MAP: Record<string, string> = {
  '7-8': BEATS_7_8,
  '9-11': BEATS_9_11,
  '12-13': BEATS_12_13,
  '14+': BEATS_14_PLUS,
};

export function getBuildBeatsAgeGuidanceDe(ageGroup?: string): string {
  return (ageGroup && BEATS_MAP[ageGroup]) ?? BEATS_GENERIC;
}

// ============================================================================
// BUILD-CAST — NPC count, dialog depth, status distribution
// ============================================================================

const CAST_7_8 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-CAST-GUIDANCE: ERSTLESEBUCH (7-8 Jahre)
═══════════════════════════════════════════════════════════════════════════════

CAST-DESIGN ALTERSGERECHT:
- 3-5 NPCs gesamt, dialogueHints SEHR EINFACH ("freundlich, redet langsam und deutlich")
- initialStatus: bevorzugt "friendly" oder "neutral", maximal 1 "hostile" NPC

VERMEIDE:
- NPCs mit dialogueHints wie "manipulativ", "doppeldeutig", "böse Hintergedanken"
- Mehr als 1 "hostile" NPC
`;

const CAST_9_11 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-CAST-GUIDANCE: KINDERBUCH MITTELSTUFE (9-11 Jahre)
═══════════════════════════════════════════════════════════════════════════════

CAST-DESIGN ALTERSGERECHT:
- 5-8 NPCs, dialogueHints differenzierter ("misstrauisch erst, taut bei Geschenken auf")
- NPC-Status: gerne 1-2 "hostile" für Konflikt

EMPFOHLEN:
- 1 "hostile" oder "neutral" NPC, der durch eine Quest-Aktion zu "friendly" wird (Bekehrungs-Bogen)
`;

const CAST_12_13 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-CAST-GUIDANCE: TWEEN (12-13 Jahre)
═══════════════════════════════════════════════════════════════════════════════

CAST-DESIGN ALTERSGERECHT:
- 7-12 NPCs, dialogueHints können moralisch ambivalent sein ("vorgibt zu helfen, hat eigene Agenda")
- Mehrere "hostile" NPCs möglich, auch wechselnde Status (friendly → hostile bei Verrat)
- NPC-Konstellationen mit echter sozialer Dynamik (Feindschaften, Bündnisse zwischen NPCs)
`;

const CAST_14_PLUS = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-CAST-GUIDANCE: ERWACHSEN (14+)
═══════════════════════════════════════════════════════════════════════════════

CAST-DESIGN ALTERSGERECHT:
- 7-14 NPCs, dialogueHints psychologisch tief und ambivalent ("kompetent und resigniert, hilft aus Pflicht nicht aus Wärme").
- Mehrere "hostile" NPCs möglich, fließende Status-Übergänge (friendly → hostile → friendly bei richtiger Aktion).
- NPCs dürfen unzuverlässige Erzähler sein — was sie sagen muss nicht stimmen.
- Soziale Dynamik zwischen NPCs ist sichtbar (Allianzen, Konkurrenzen, alte Verletzungen).
- Mindestens 1 NPC mit ungesagter, durchscheinender Backstory (kommt nie raus, aber prägt das Verhalten).

EMPFOHLEN:
- 1-2 NPCs mit unauflösbarer Ambivalenz (kein "richtig" oder "falsch" — Spieler wählt eine Lesart).
- Ein Antagonist mit nachvollziehbarer Innenlogik (kein "böse weil böse").
`;

const CAST_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-CAST-GUIDANCE: ALLGEMEIN
═══════════════════════════════════════════════════════════════════════════════

5-8 NPCs, dialogueHints klar formuliert. Maximal 2 "hostile" NPCs.
`;

const CAST_MAP: Record<string, string> = {
  '7-8': CAST_7_8,
  '9-11': CAST_9_11,
  '12-13': CAST_12_13,
  '14+': CAST_14_PLUS,
};

export function getBuildCastAgeGuidanceDe(ageGroup?: string): string {
  return (ageGroup && CAST_MAP[ageGroup]) ?? CAST_GENERIC;
}

// ============================================================================
// BUILD-MAP — Location-Topology + NPC-Placement
// ============================================================================

// NOTE: Concrete location counts NO LONGER come from age-guidance — the
// dynamic `minLocations` floor (see sizing.ts) used to collide with the
// age-guidance and the LLM picked the lower number. The age-guidance now
// only gives topology + complexity hints; the concrete floor lives in the
// map prompt itself (mandatory block).

const MAP_7_8 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-MAP-GUIDANCE: ERSTLESEBUCH (7-8 Jahre)
═══════════════════════════════════════════════════════════════════════════════

MAP-DESIGN ALTERSGERECHT:
- Kleine Welt, leicht überschaubar. Jede Location 1-2 direkte Connections.
- Keine komplexen Hub-Topologien.
- requiredBeatId-Gates VORSICHTIG einsetzen (höchstens 1 gated location).

VERMEIDE:
- Verschachtelte Räume (Höhle IN Berg IN Wald — zu komplex).
`;

const MAP_9_11 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-MAP-GUIDANCE: KINDERBUCH MITTELSTUFE (9-11 Jahre)
═══════════════════════════════════════════════════════════════════════════════

MAP-DESIGN ALTERSGERECHT:
- Hub-and-Spoke-Topologien erlaubt.
- 1-2 requiredBeatId-Gates für versteckte / spätere Locations.
- Locations dürfen narrative Tiefe haben (z.B. eine ausgewählte Location darf ein Hub mit 3-4 Spokes sein).
`;

const MAP_12_13 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-MAP-GUIDANCE: TWEEN (12-13 Jahre)
═══════════════════════════════════════════════════════════════════════════════

MAP-DESIGN ALTERSGERECHT:
- Komplexere Topologien (Schleifen, mehrere Hubs erlaubt).
- 2-3 requiredBeatId-Gates für tieferliegende Geheimnisse.
`;

const MAP_14_PLUS = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-MAP-GUIDANCE: ERWACHSEN (14+)
═══════════════════════════════════════════════════════════════════════════════

MAP-DESIGN ALTERSGERECHT:
- Komplexe Topologien erlaubt: Schleifen, mehrere Hubs, verzweigte Sub-Netze.
- 3-4 requiredBeatId-Gates für tieferliegende Geheimnisse und späte Reveals.
- Locations dürfen verschiedene "Aggregate-Zustände" haben (selbe Location, andere Atmosphäre nach einem Story-Beat).
- Atmosphäre darf konsistent düster, melancholisch oder ironisch-resigniert sein.
`;

const MAP_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-MAP-GUIDANCE: ALLGEMEIN
═══════════════════════════════════════════════════════════════════════════════

Klare Topologie. 1-2 beat-gated Locations.
`;

const MAP_MAP: Record<string, string> = {
  '7-8': MAP_7_8,
  '9-11': MAP_9_11,
  '12-13': MAP_12_13,
  '14+': MAP_14_PLUS,
};

export function getBuildMapAgeGuidanceDe(ageGroup?: string): string {
  return (ageGroup && MAP_MAP[ageGroup]) ?? MAP_GENERIC;
}

// ============================================================================
// BUILD-ITEMS — item distribution per age group (split from BUILD-ACTIONS)
// ============================================================================

const ITEMS_7_8 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-ITEMS-GUIDANCE: ERSTLESEBUCH (7-8 Jahre)
═══════════════════════════════════════════════════════════════════════════════

ITEM-DESIGN ALTERSGERECHT:
- Item-Beschreibungen SEHR KLAR, was das Item kann (1 Satz, konkret).
- 1 critical Item pro Beat ausreichend; maximal 1 "reward"-Item insgesamt.
- Item-Namen einfach und vertraut ("Roter Schlüssel", "Eichelhut", nicht "Verzauberter Reliquientotem").
- "optional" Items sparsam — junge Spieler sollen sich an critical orientieren.
`;

const ITEMS_9_11 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-ITEMS-GUIDANCE: KINDERBUCH MITTELSTUFE (9-11 Jahre)
═══════════════════════════════════════════════════════════════════════════════

ITEM-DESIGN ALTERSGERECHT:
- Mehrere "optional" und "reward" Items für Erkundungslust.
- Items mit klarer Funktion, aber Raum für 1-2 verschachtelte Lösungen
  (z.B. Hammer + Stein = Brücke).
- Item-Beschreibungen mit kleinem narrativen Bonus, nicht nur Funktion
  ("Ein knorriger Wanderstab, älter als jeder Baum hier.").
`;

const ITEMS_12_13 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-ITEMS-GUIDANCE: TWEEN (12-13 Jahre)
═══════════════════════════════════════════════════════════════════════════════

ITEM-DESIGN ALTERSGERECHT:
- Items mit Mehrfachnutzen (z.B. Seil als Klettern UND als Bindung).
- Mindestens 1 Item, das für ein 3+-Schritte-Puzzle gebraucht wird
  (mit Beat-Gate dazwischen).
- Mehrere "optional"- und "reward"-Items, einige mit eigenem Mini-Lore-Hint
  in der Beschreibung.
`;

const ITEMS_14_PLUS = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-ITEMS-GUIDANCE: ERWACHSEN (14+)
═══════════════════════════════════════════════════════════════════════════════

ITEM-DESIGN ALTERSGERECHT:
- Items mit echter Mehrfachnutzung über mehrere Beats hinweg.
- Mindestens 1 Item, das in einem 4+-Schritte-Puzzle gebraucht wird (mit Beat-Gates zwischen den Schritten).
- Mehrere "optional"- und "reward"-Items mit Mini-Lore in der Beschreibung (Backstory andeuten, nicht ausbuchstabieren).
- Item-Namen dürfen präzise-spezifisch sein ("Notizbuch mit eingeklebter Postkarte aus Triest, 1962").
- Beschreibungen mit literarischer Beobachtung statt reiner Funktion ("Eine Brille, deren Gläser dort fehlen, wo Tränen sie zerätzt haben").
`;

const ITEMS_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-ITEMS-GUIDANCE: ALLGEMEIN
═══════════════════════════════════════════════════════════════════════════════

Items mit verständlicher Funktion, klaren Namen, knapper Beschreibung.
`;

const ITEMS_MAP: Record<string, string> = {
  '7-8': ITEMS_7_8,
  '9-11': ITEMS_9_11,
  '12-13': ITEMS_12_13,
  '14+': ITEMS_14_PLUS,
};

export function getBuildItemsAgeGuidanceDe(ageGroup?: string): string {
  return (ageGroup && ITEMS_MAP[ageGroup]) ?? ITEMS_GENERIC;
}

// ============================================================================
// BUILD-INTERACTABLES — Hotspots / DARE / USE-Combos (split from BUILD-ACTIONS)
// ============================================================================

const INTERACTABLES_7_8 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-INTERACTABLES-GUIDANCE: ERSTLESEBUCH (7-8 Jahre)
═══════════════════════════════════════════════════════════════════════════════

HOTSPOT-DESIGN ALTERSGERECHT:
- USE-Kombinationen INTUITIV (Schlüssel auf Schloss, Wasser auf Pflanze) — keine kreativen Rätsel.
- Look-Texte kurz (1-2 Sätze), keine versteckten Hinweise.
- defaultGateMessage warm und ermutigend (kein "Du kannst das nicht.").

VERMEIDE:
- USE-Kombinationen mit 2+ Schritten (Item A bauen aus Item B + C, dann auf D).
- Versteckte Items, die nur durch DARE klettern erreichbar sind.
`;

const INTERACTABLES_9_11 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-INTERACTABLES-GUIDANCE: KINDERBUCH MITTELSTUFE (9-11 Jahre)
═══════════════════════════════════════════════════════════════════════════════

HOTSPOT-DESIGN ALTERSGERECHT:
- USE-Kombinationen leicht clever (Item A + Item B → Item C, dann auf Hotspot D).
- Look-Texte dürfen Hinweise auf Lösungspfade enthalten (versteckt aber findbar).
- defaultGateMessage darf kleinen Hinweis enthalten, was stattdessen passt.

EMPFOHLEN:
- 1-2 verschachtelte Item-Lösungen pro Adventure (z.B. Hammer + Stein = Brücke).
`;

const INTERACTABLES_12_13 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-INTERACTABLES-GUIDANCE: TWEEN (12-13 Jahre)
═══════════════════════════════════════════════════════════════════════════════

HOTSPOT-DESIGN ALTERSGERECHT:
- USE-Kombinationen anspruchsvoll, mehrstufig, mit Knowledge-Voraussetzungen.
- Look-Texte mit ECHTEN Hinweisen, die durch Welt-Logik erschließbar sind.
- defaultGateMessage darf trocken/sachlich sein — Tween-Stimme erträgt das.

EMPFOHLEN:
- Mindestens 1 Puzzle mit 3+ Schritten (Item-Kombination mit Beat-Gate dazwischen).
`;

const INTERACTABLES_14_PLUS = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-INTERACTABLES-GUIDANCE: ERWACHSEN (14+)
═══════════════════════════════════════════════════════════════════════════════

HOTSPOT-DESIGN ALTERSGERECHT:
- USE-Kombinationen anspruchsvoll, mehrstufig, mit Knowledge- UND Item-Voraussetzungen kombiniert.
- Look-Texte dichter, literarischer, mit Subtext (was nicht gesagt wird ist genauso wichtig).
- defaultGateMessage darf trocken, leicht resigniert oder ironisch sein.

EMPFOHLEN:
- Mindestens 2 Puzzles mit 4+ Schritten (Item-Kombination mit mehreren Beat-Gates dazwischen).
- DARE-Fail-Outcomes mit echten Konsequenzen (Items beschädigt, NPC-Status verschoben, Knowledge verloren).
`;

const INTERACTABLES_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-INTERACTABLES-GUIDANCE: ALLGEMEIN
═══════════════════════════════════════════════════════════════════════════════

USE-Kombinationen intuitiv. Look-Texte klar und kurz.
`;

const INTERACTABLES_MAP: Record<string, string> = {
  '7-8': INTERACTABLES_7_8,
  '9-11': INTERACTABLES_9_11,
  '12-13': INTERACTABLES_12_13,
  '14+': INTERACTABLES_14_PLUS,
};

export function getBuildInteractablesAgeGuidanceDe(ageGroup?: string): string {
  return (ageGroup && INTERACTABLES_MAP[ageGroup]) ?? INTERACTABLES_GENERIC;
}

// ============================================================================
// BUILD-SELF — playerSelf-Voice + Reflexion (new: never had age-specific text)
// ============================================================================

const SELF_7_8 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-SELF-GUIDANCE: ERSTLESEBUCH (7-8 Jahre)
═══════════════════════════════════════════════════════════════════════════════

PLAYER-SELF ALTERSGERECHT:
- look.text: 1-2 sehr kurze Sätze, was der Spieler an sich selbst spürt
  ("Du atmest tief durch. Deine Hände kribbeln vor Aufregung.").
- talkSeeds: 1 Eintrag reicht. Inhalt: einfache Erinnerung an Mama/Papa/Freund.
- dares: max. 1. Inhalt: sich selbst aufmuntern. (difficulty wird code-side gesetzt)
- useCombinations: kann leer bleiben. Wenn doch: nur EIN intuitives knowledge:-Key.
- Voice ist warm, ermutigend, kindgerecht.
`;

const SELF_9_11 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-SELF-GUIDANCE: KINDERBUCH MITTELSTUFE (9-11 Jahre)
═══════════════════════════════════════════════════════════════════════════════

PLAYER-SELF ALTERSGERECHT:
- look.text: 1-2 Sätze mit kleinem inneren Detail
  ("Du atmest tief durch, deine Hände zittern leicht — aber dein Blick ist klar.").
- talkSeeds: 1-2 Einträge. Inhalt: innere Stimme / Erinnerung an Vorbild / Mut-Spruch.
- dares: 0-1. Inhalt: sich selbst überzeugen, mutig zu sein. (difficulty wird code-side gesetzt)
- useCombinations: 1-2 knowledge:-Keys für Selbstgespräche (Erinnerung als Werkzeug).
- Voice ist nachdenklich, aber positiv. Keine zynischen Untertöne.
`;

const SELF_12_13 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-SELF-GUIDANCE: TWEEN (12-13 Jahre)
═══════════════════════════════════════════════════════════════════════════════

PLAYER-SELF ALTERSGERECHT:
- look.text: 1-3 Sätze, kann auch ironisch oder genervt-mit-sich-selbst sein
  ("Du schluckst. Wer macht so was? Du anscheinend.").
- talkSeeds: 2-3 Einträge. Inhalt: innere Konflikte, mehrdeutige Erinnerungen,
  Selbstzweifel die der Spieler sortieren muss.
- dares: 1-2 Stück mit echten inneren Hürden (Mut, Stolz, Ehrlichkeit). (difficulty wird code-side gesetzt)
- useCombinations: 2-3 Einträge — entweder eine Item-ID als Key, oder "knowledge:<factId>".
  Outcome ist NUR { narration, events } — keine zusätzlichen Felder (kein triggerCondition,
  kein item_id, kein outcome-Wrapper). Schau ins JSON-Template ganz unten.
- Voice darf Sarkasmus oder bittere Beobachtungen enthalten, bleibt aber im Kern hoffnungsvoll.
`;

const SELF_14_PLUS = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-SELF-GUIDANCE: ERWACHSEN (14+)
═══════════════════════════════════════════════════════════════════════════════

PLAYER-SELF ALTERSGERECHT:
- look.text: 2-4 Sätze mit echter Selbst-Reflexion. Innere Beobachtung darf ambivalent, ironisch, oder unbequem sein
  ("Du atmest aus. Was du jetzt tun wirst, ist nicht heroisch. Vielleicht ist heroisch sowieso eine Vokabel aus einer einfacheren Zeit.").
- talkSeeds: 3-4 Einträge mit echten inneren Konflikten — moralische Grauzonen, alte Schuld, ungelöste Beziehungen.
- dares: 1-3 Stück mit innerer Hürde + echtem Einsatz (Ehrlichkeit, Eingeständnis, Verzicht). (difficulty wird code-side gesetzt)
- useCombinations: 3-5 Einträge — Item-IDs oder "knowledge:<factId>", mit narrativer Tiefe.
- Voice darf trocken-sarkastisch (insbesondere bei adventureGenre='comedy-snark'), melancholisch, oder leicht resigniert sein — aber nicht nihilistisch oder selbstzerstörerisch.
`;

const SELF_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-SELF-GUIDANCE: ALLGEMEIN
═══════════════════════════════════════════════════════════════════════════════

playerSelf mit klarer Voice, 1-2 talkSeeds, 0-1 dares.
Voice angemessen zur Tonalität des Adventures.
`;

const SELF_MAP: Record<string, string> = {
  '7-8': SELF_7_8,
  '9-11': SELF_9_11,
  '12-13': SELF_12_13,
  '14+': SELF_14_PLUS,
};

export function getBuildSelfAgeGuidanceDe(ageGroup?: string): string {
  return (ageGroup && SELF_MAP[ageGroup]) ?? SELF_GENERIC;
}

// ============================================================================
// BUILD-INTRO — narrative onboarding (3 blocks at game start)
// ============================================================================

const INTRO_7_8 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-INTRO-GUIDANCE: ERSTLESEBUCH (7-8 Jahre)
═══════════════════════════════════════════════════════════════════════════════

INTRO-TEXT ALTERSGERECHT:
- Sehr kurze Sätze (6-12 Wörter). Einfaches Vokabular.
- opening: 2-3 sehr klare Sätze. Konkrete Sinneseindrücke (Geruch, Geräusch,
  Licht). Freundliche Spannung, kein Grusel, keine düstere Stimmung.
- playerStanza: 2-3 Sätze. Der Name des Helden steht im ersten Satz.
  Charaktereigenschaft KONKRET ("Du bist mutig, auch wenn deine Knie zittern.").
- situation: 2-3 Sätze. Das Problem ist EINS, klar benennbar. Letzter Satz
  deutet zart auf eine erste Möglichkeit ("Vielleicht wartet hier irgendwo
  ein Hinweis.").
- Voice ist warm, ermutigend. Keine Ironie, kein Subtext.

VERMEIDE:
- Bedrohungs-Wortschatz, düstere Atmosphäre, Verlust-Themen
- Mehrere Konflikte parallel — EIN klares Problem
- Untergeordnete Nebensätze
`;

const INTRO_9_11 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-INTRO-GUIDANCE: KINDERBUCH MITTELSTUFE (9-11 Jahre)
═══════════════════════════════════════════════════════════════════════════════

INTRO-TEXT ALTERSGERECHT:
- Variable Satzlänge. Reicheres Vokabular, neue Begriffe willkommen.
- opening: 3-4 Sätze. Atmosphärische Sinneseindrücke (auch metaphorisch: "Die
  Luft schmeckt nach altem Papier."). Stakes spürbar, aber nicht überwältigend.
- playerStanza: 2-3 Sätze. Name + 1 emotionaler Anker (was bewegt den Helden
  GERADE, nicht nur was er allgemein ist). Echte Emotionen (Aufregung, leise
  Angst, Entschlossenheit).
- situation: 2-3 Sätze. Konflikt klar benannt, mit erkennbarem Einsatz. Letzter
  Satz wirft eine Frage auf, die der Spieler durch Action beantworten kann.
- Voice ist engagiert, mit echter emotionaler Resonanz.

EMPFOHLEN:
- Cliffhanger-Anmutung im letzten Satz von situation
- Mindestens 1 Sinneseindruck pro Block (sehen, hören, riechen, fühlen)
`;

const INTRO_12_13 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-INTRO-GUIDANCE: TWEEN (12-13 Jahre)
═══════════════════════════════════════════════════════════════════════════════

INTRO-TEXT ALTERSGERECHT:
- Variable Satzlänge, literarisch dichter. Komplexe Sätze mit Sub-Klauseln OK.
- opening: 3-4 Sätze mit echter Atmosphäre. Subtext, Andeutung erlaubt — was
  nicht gesagt wird zählt mit. Mood darf mehrdeutig sein (gespannt-neugierig,
  hoffnungsvoll-zögerlich).
- playerStanza: 3 Sätze. Name + innere Spannung (was widerspricht sich gerade
  in der Figur?). Selbstbeobachtung, gerne mit kleinem inneren Konflikt.
- situation: 3 Sätze. Konflikt mit Schichten — was offensichtlich auf dem Spiel
  steht UND was unausgesprochen mitschwingt. Letzter Satz öffnet einen
  Möglichkeitsraum, ohne ihn aufzulösen.
- Voice darf Ironie, Subtext, Mehrdeutigkeit tragen. Kein "kindliches"
  Vereinfachen.
`;

const INTRO_14_PLUS = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-INTRO-GUIDANCE: ERWACHSEN (14+)
═══════════════════════════════════════════════════════════════════════════════

INTRO-TEXT ALTERSGERECHT:
- Variable Satzlänge, literarische Dichte. Auch lange Sätze mit Einschüben.
- opening: 3-5 Sätze. Atmosphäre über metaphorisch arbeitende Sinneseindrücke.
  Subtext ist Pflicht, nicht Option. Stimmung darf melancholisch, ironisch,
  oder unruhig sein — je nach Buch-Tonalität.
- playerStanza: 3-4 Sätze. Name + echter Innenraum (was die Figur sich
  selbst nicht zugibt, was sie umgeht, was sie trägt). Ambivalenz erlaubt.
- situation: 3-4 Sätze. Konflikt mit echter Komplexität — keine simple
  Gegnerschaft, eher eine Lage. Letzter Satz lässt offen ob das Richtige
  überhaupt zu wissen ist.
- Voice darf trocken, melancholisch, leicht resigniert sein — aber nicht
  nihilistisch.

EMPFOHLEN:
- Bei adventureGenre='comedy-snark': lakonische Untertreibung als
  Hauptwerkzeug, gelegentlicher Kommentar zur eigenen Lage.
- Atmosphäre über Subtext, nicht über Adjektiv-Häufung.
`;

const INTRO_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-INTRO-GUIDANCE: ALLGEMEIN
═══════════════════════════════════════════════════════════════════════════════

3 Blöcke (opening / playerStanza / situation), 2. Person Du strikt.
Klares Vokabular, mittlere Satzlänge, ein Sinneseindruck pro Block.
`;

const INTRO_MAP: Record<string, string> = {
  '7-8': INTRO_7_8,
  '9-11': INTRO_9_11,
  '12-13': INTRO_12_13,
  '14+': INTRO_14_PLUS,
};

export function getBuildIntroAgeGuidanceDe(ageGroup?: string): string {
  return (ageGroup && INTRO_MAP[ageGroup]) ?? INTRO_GENERIC;
}

// ============================================================================
// PLAY-TURN — narration style per turn
// ============================================================================

const TURN_7_8 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-TURN-GUIDANCE: ERSTLESEBUCH (7-8 Jahre)
═══════════════════════════════════════════════════════════════════════════════

NARRATION ALTERSGERECHT:
- Sehr kurze Sätze (5-10 Wörter)
- Einfaches Vokabular, neue Wörter nur wenn aus Kontext erklärt
- 1-2 Sätze pro Turn-Narration, MAXIMAL 3
- Wiederhole wichtige Informationen klar (was hat der Spieler gerade gemacht?)
- Lob bei Erfolg: warm und konkret ("Toll! Du hast den Schlüssel gefunden.")
- Keine kursiven Wörter, keine doppelten Bedeutungen

VERMEIDE:
- Sätze über 12 Wörter
- Untergeordnete Nebensätze
- Ironie oder Subtext
- Düstere oder mehrdeutige Atmosphäre
`;

const TURN_9_11 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-TURN-GUIDANCE: KINDERBUCH MITTELSTUFE (9-11 Jahre)
═══════════════════════════════════════════════════════════════════════════════

NARRATION ALTERSGERECHT:
- Variable Satzlänge, Spannungsaufbau durch kurze Sätze in actionreichen Momenten
- Vokabular differenziert, neue Begriffe willkommen
- 2-3 Sätze pro Turn, bei wichtigen Momenten bis 4
- Beschreibungen können Atmosphäre transportieren
- Echte Emotionen zeigen — Angst, Erleichterung, Triumph

EMPFOHLEN:
- Cliffhanger-artige Übergänge an Beat-Grenzen
- Sinneseindrücke (Geräusch, Geruch, Lichtspiel)
`;

const TURN_12_13 = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-TURN-GUIDANCE: TWEEN (12-13 Jahre)
═══════════════════════════════════════════════════════════════════════════════

NARRATION ALTERSGERECHT:
- Variable Satzlänge, literarisch dichter
- Vokabular reichhaltig, kein "kindliches" Vereinfachen
- 2-4 Sätze pro Turn, an Schlüsselmomenten auch mehr
- Subtext, Ironie, mehrdeutige Atmosphäre erlaubt
- NPC-Stimmen klar voneinander unterscheidbar (Idiolekt, Tempo)

EMPFOHLEN:
- Innere Reflexion des Protagonisten in Schlüsselmomenten andeuten
- Schauplatz-Atmosphäre mit echter Tiefe (z.B. Lichtstimmung, Geruch, Nebengeräusche)
`;

const TURN_14_PLUS = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-TURN-GUIDANCE: ERWACHSEN (14+)
═══════════════════════════════════════════════════════════════════════════════

NARRATION ALTERSGERECHT:
- Variable Satzlänge, literarische Dichte. Auch lange Sätze mit Sub-Klauseln und Einschüben.
- Vokabular reichhaltig, präzise, kein Vereinfachen. Fachsprache passend zum Setting erlaubt.
- 3-5 Sätze pro Turn, an Schlüsselmomenten auch mehr.
- Subtext, Ironie, Mehrdeutigkeit voll erlaubt — eher Pflicht als Option.
- NPC-Stimmen mit echtem Idiolekt (Wortwahl, Tempo, Pausen-Verhalten).
- Innere Reflexion des Spielers darf direkt eingeflochten werden, nicht nur angedeutet.

EMPFOHLEN:
- Atmosphäre über Sinneseindrücke aufbauen, die metaphorisch arbeiten (Lichtstimmung als Spiegel des emotionalen Zustands).
- Bei adventureGenre='comedy-snark': trocken-lakonische Untertreibung als Hauptwerkzeug, gelegentliche 4te-Wand-Brüche erlaubt (max. 1 pro 3-4 Turns).
`;

const TURN_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-TURN-GUIDANCE: ALLGEMEIN
═══════════════════════════════════════════════════════════════════════════════

2-3 Sätze pro Turn, mittlere Satzlänge, klares Vokabular. Vermeide
Subtext und düstere Atmosphäre, wenn die Altersgruppe nicht eindeutig
ist.
`;

const TURN_MAP: Record<string, string> = {
  '7-8': TURN_7_8,
  '9-11': TURN_9_11,
  '12-13': TURN_12_13,
  '14+': TURN_14_PLUS,
};

export function getPlayTurnAgeGuidanceDe(ageGroup?: string): string {
  return (ageGroup && TURN_MAP[ageGroup]) ?? TURN_GENERIC;
}
