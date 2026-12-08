/**
 * Adventure-Mode genre-specific guidance (German)
 *
 * The adventure genre colours the adventure structurally and stylistically:
 * beat distribution, NPC style, USE-combo logic, narration style. Mechanics
 * (verbs, D6, combat counter) stay identical across all genres — only the way
 * they are used changes.
 *
 * Pattern follows `src/lib/ai/prompts/de/adventure/age-guidance.ts`:
 * Map<genre, block> + getter with GENERIC fallback. Injected into the build
 * UseCase prompt alongside the age guidance.
 *
 * On age-vs-genre conflicts, age wins — the corresponding instruction lives
 * in the system message of the respective build UseCase, not here.
 *
 * One function per UseCase:
 *   - getExtractGenreCatalogDe         — catalog block for the EXTRACT choice
 *   - getBuildBeatsGenreGuidanceDe     — beat distribution / COMBAT frequency
 *   - getBuildCastGenreGuidanceDe      — NPC quirks, status distribution
 *   - getBuildMapGenreGuidanceDe       — world style, location character
 *   - getBuildActionsGenreGuidanceDe   — item style, USE-combo logic, DARE
 *   - getPlayTurnGenreGuidanceDe       — narration word choice
 */

import type { AdventureGenre } from '@/shared/types/adventure.types';

// ============================================================================
// EXTRACT — genre catalog (maturity-aware: comedy-snark only from '12-13' / '14+')
// ============================================================================

const COMEDY_SNARK_LINE_DE = `  • comedy-snark  — Greg's Tagebuch, Lemony Snicket, Tiffany Aching.
                    Trocken-sarkastisch, augenrollend-selbstironisch.
                    Erzähler und Spielfigur kommentieren Quest-Quatsch
                    lakonisch. NPCs nehmen sich zu ernst, Spieler weiß
                    mehr. KEIN Mobbing gegen Schwächere, KEIN Nihilismus.
                    Passt zu: Büchern mit ironisch-distanziertem Erzähler-
                    Ton, Kindern die von Erwachsenen-Logik genervt sind.
`;

function buildExtractGenreCatalogDe(maturity?: string): string {
  const showSnark = maturity === '12-13' || maturity === '14+';
  const genreCount = showSnark ? 6 : 5;
  return `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-KATALOG (wähle je Hook ein Genre — passend zum Buch-Stoff)
═══════════════════════════════════════════════════════════════════════════════

Du hast ${genreCount} Genre-Optionen für jeden Hook. Wähle das Genre, das aus dem konkreten
Buchmaterial wirklich ableitbar ist — lieber 1 starker Hook als 3 gequälte.

  • comedy        — Monkey Island, Asterix-Light. Absurde USE-Combos, schräge NPCs,
                    warmer Slapstick, kein Kampf. Konflikte werden ausgetrickst,
                    nicht bekämpft. Niemand wird wirklich verletzt.
                    Passt zu: Slapstick-Stoffen, schrulligen Tierfiguren,
                    Bilderbuch-mit-Witz.
${showSnark ? COMEDY_SNARK_LINE_DE : ''}  • mystery       — Sherlock Light, Drei Fragezeichen. Beweise sammeln,
                    Verhöre, Knowledge-Triggers. NPCs haben Geheimnisse.
                    Passt zu: Krimi-Bücher, Schul-Mysterium, vermisste Dinge.
  • heroic-quest  — Klassisches Quest-Adventure. Insignien sammeln, Verbündete
                    finden, COMBAT-Climax (kann verbaler Showdown / Mutprobe
                    sein). Pathos erlaubt.
                    Passt zu: Drachenfantasy, epischer Konflikt, Mut-Bögen.
  • treasure-hunt — Goonies, Indiana Jones light. Karten, versteckte Items,
                    mehrstufige Rätsel-Pfade. Kein klassischer Antagonist —
                    der "Gegner" ist das Geheimnis selbst.
                    Passt zu: Schatz-Plots, alte Karten, Forscher-Geschichten.
  • friendship    — Slice-of-Life. NPC-Beziehungen aufbauen, helfen, zuhören.
                    Keine Kämpfe, kaum DARE. TALK ist Hauptmechanik.
                    Passt zu: Schul-Slice-of-Life, gefühlvolle Tiergeschichten,
                    Bücher über Zusammenhalt.

Hinweis: Bei Hooks mit unterschiedlichen Genres aus demselben Buch entsteht
echte Spielvielfalt. Wenn der Buch-Stoff nur eines hergibt, ist 1 Hook besser
als mehrere mit erzwungenen Genres.
`;
}

export function getExtractGenreCatalogDe(maturity?: string): string {
  return buildExtractGenreCatalogDe(maturity);
}

// ============================================================================
// BUILD-BEATS — beat distribution per genre
// ============================================================================

const BEATS_COMEDY = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: KOMÖDIE — Beat-Struktur
═══════════════════════════════════════════════════════════════════════════════

BEAT-DESIGN:
- KEINE COMBAT-Beats. Konflikte werden ausgetrickst, geredet, oder durch List
  gelöst.
- Antagonisten sind aufgeblasene Figuren, keine Bedrohungen (eitle Wachen,
  beleidigte Bäcker).
- Bevorzuge OBSTACLE-Beats mit kreativ-absurden Lösungen (Item-Combos oder
  NPC-Überlist).
- DISCOVERY-Beats: jede Entdeckung ist eine kleine Pointe, kein ernster
  Wendepunkt.
- HELP-Beats: NPCs helfen aus schrägen Gründen (will eine Banane statt Geld,
  sucht ein verlorenes Lied).
- CLIMAX: absurde Auflösung — der "Gegner" wird ausgetrickst, blamiert, oder
  umarmt, nie bekämpft.

VERMEIDE:
- Kämpfe, echte Bedrohungen, Tod, Verlust
- Düstere Beat-Übergänge ("alles ist verloren"-Momente)
- Mehrstufig-ernste Discovery ("die schreckliche Wahrheit")
`;

const BEATS_MYSTERY = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: DETEKTIV — Beat-Struktur
═══════════════════════════════════════════════════════════════════════════════

BEAT-DESIGN:
- DISCOVERY-lastig. Mindestens 3 DISCOVERY-Beats mit \`has-knowledge\`-Triggern.
- OBSTACLE-Beats sind Verhöre, Alibi-Prüfungen, Verdächtige entlarven — keine
  körperlichen Hindernisse.
- HELP-Beats: NPCs liefern Hinweise wenn sie zum Reden überredet werden
  (\`npc-status\` flip via TALK/GIVE).
- CLIMAX: Konfrontation des Täters mit zusammengetragenen Beweisen.
  \`all-of\`-Trigger über mehrere has-knowledge + has-item (Beweisstücke).
- KEINE COMBAT-Beats. Detektive besiegen nicht — sie entlarven.
- \`any-of\`-Trigger willkommen: mehrere Lösungspfade (Geständnis ODER
  Beweis-Stapel).

VERMEIDE:
- Körperliche Hindernisse als Hauptbeats
- COMBAT
- Klare gut/böse-Verhältnisse vom Start an (jeder ist erst mal verdächtig)
`;

const BEATS_HEROIC_QUEST = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: HELDENREISE — Beat-Struktur
═══════════════════════════════════════════════════════════════════════════════

BEAT-DESIGN:
- KLASSISCHE Quest-Struktur: HOOK (Bedrohung) → DISCOVERY (was muss getan
  werden) → OBSTACLE (Werkzeuge sammeln, Verbündete finden) → HELP (Mentor /
  Sidekick) → COMBAT (Climax) → RESOLUTION (Sieg + Heimkehr).
- COMBAT-Beat als CLIMAX ist erwünscht. Der Held tritt dem Antagonisten direkt
  gegenüber.
- COMBAT muss nicht physisch sein — kann ein Wettstreit, Mutprobe, oder
  verbaler Showdown sein. Mechanik (D6, requiredSuccesses) bleibt gleich.
- Item-Gathering ist Kernschleife: Held sammelt 2-3 Werkzeuge / Insignien, die
  im Climax zusammenwirken (CLIMAX = all-of mit has-item-Triggern).
- HELP-Beat: 1 Mentor der prüft, ob der Held bereit ist (npc-status flip nach
  Probe).

VERMEIDE:
- Quest ohne Climax (das ist Schatzsuche oder Freundschaft)
- Reine DISCOVERY-Ketten ohne Action (das ist Detektiv)
- Quest die in Slapstick endet (Komödie)
`;

const BEATS_TREASURE_HUNT = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: SCHATZSUCHE — Beat-Struktur
═══════════════════════════════════════════════════════════════════════════════

BEAT-DESIGN:
- HOOK = Karte / Legende / verlorenes Artefakt taucht auf.
- DISCOVERY-Beats für Hinweis-/Fragment-Sammlung (\`has-knowledge\` oder
  \`has-item\` für Karten-Stücke).
- OBSTACLE-Beats sind RÄTSEL und mechanische Hindernisse: verschlossene Truhen,
  geheime Mechanismen, Symbol-Codes — keine Verhöre, kein Combat.
- CLIMAX: Schatzkammer öffnen / Artefakt bergen — \`all-of\` über mehrere
  has-item + has-knowledge-Triggers (Karten-Stücke zusammengefügt + Code
  geknackt).
- KEIN COMBAT-Beat. Falls Wache im Weg → austricksen oder umgehen, nicht
  bekämpfen.
- HELP-Beat optional: alter Schatzsucher / weise Bibliothekarin gibt ein
  Karten-Fragment nach passender Aktion.

VERMEIDE:
- Antagonist-getriebene Quest (Heldenreise)
- Personen-Verhöre als Hauptbeats (Detektiv)
- COMBAT-Climax
`;

const BEATS_FRIENDSHIP = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: FREUNDSCHAFT — Beat-Struktur
═══════════════════════════════════════════════════════════════════════════════

BEAT-DESIGN:
- HOOK: jemand braucht Hilfe / Misverständnis im Freundeskreis / NPC wirkt
  bedrückt und niemand weiß warum.
- DISCOVERY-Beats erforschen nicht "die Wahrheit über einen Täter", sondern
  "warum NPC X gerade so ist wie er ist" (\`has-knowledge\` über kleine,
  persönliche Wahrheiten).
- HELP-Beats sind ZENTRAL und häufig — die Hauptarbeit ist NPCs zu unterstützen
  (npc-status flip neutral → friendly).
- OBSTACLE-Beats sind SOZIALER Natur: Missverständnis aufklären, vergessenes
  Geschenk wiederfinden, zwei Streitende zur Versöhnung bewegen.
- CLIMAX: NPC-Status-Verbund — \`all-of\` über mehrere npc-status "friendly".
  Mehrere Menschen wieder verbunden, niemand bleibt allein.
- KEIN COMBAT-Beat. KEIN Antagonist im klassischen Sinn.

VERMEIDE:
- Epische Bögen (Heldenreise)
- Konfliktorientierte Beats
- Klare gut/böse-Verteilungen
`;

const BEATS_COMEDY_SNARK = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: TROCKENER WITZ — Beat-Struktur
═══════════════════════════════════════════════════════════════════════════════

BEAT-DESIGN:
- KEINE klassischen COMBAT-Beats. Konflikte werden durch Logik-Demontage oder
  genervtes Abnicken gelöst, nicht durch Kampf. Ein verbaler Showdown (Spieler
  entlarvt Selbstwichtigkeit des Gegners) kann mechanisch als COMBAT-Beat
  abgebildet werden — Mechanik bleibt gleich, Narration ist dialog-fokussiert.
- OBSTACLE-Beats: Hindernisse entstehen meist durch Erwachsenen-Quatsch
  (Bürokratie, Selbstüberschätzung, Sturheit, Ritus-Hingabe). Der Spieler
  ent-eskaliert, statt zu überzeugen.
- DISCOVERY-Beats: jede Entdeckung kommt mit innerem "Natürlich. Wie sonst."
  Der Spieler erkennt absurde Zusammenhänge bevor NPCs sie verstehen.
- HELP-Beats: ironisch-konditional. Ein NPC hilft, aber unter umständlichen
  Bedingungen die er ernst nimmt und der Spieler nicht (Formular muss zuerst
  abgestempelt sein, Reim muss aufgesagt werden, etc.).
- CLIMAX: Auflösung durch trockene Konfrontation. Der "Antagonist" wird
  entlarvt als jemand der sich selbst zu wichtig nimmt — und gibt entweder
  beleidigt nach oder lacht (zum ersten Mal echt) über sich selbst.

VERMEIDE:
- Physische Kämpfe, echte Bedrohung
- Pathos / Heldenpose
- Slapstick-Pointen (comedy-Territorium)
- Sarkasmus gegen Schwächere — der Witz richtet sich gegen Selbstüberzeugte
`;

const BEATS_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: ALLGEMEIN — Beat-Struktur
═══════════════════════════════════════════════════════════════════════════════

Halte Beat-Distribution ausgewogen, COMBAT optional als Climax, mindestens
1 OBSTACLE-Beat. Bei Unsicherheit gestalte die Struktur als milde Heldenreise
oder Schatzsuche.
`;

const BEATS_MAP: Record<AdventureGenre, string> = {
  comedy: BEATS_COMEDY,
  'comedy-snark': BEATS_COMEDY_SNARK,
  mystery: BEATS_MYSTERY,
  'heroic-quest': BEATS_HEROIC_QUEST,
  'treasure-hunt': BEATS_TREASURE_HUNT,
  friendship: BEATS_FRIENDSHIP,
};

export function getBuildBeatsGenreGuidanceDe(genre?: AdventureGenre): string {
  return (genre && BEATS_MAP[genre]) ?? BEATS_GENERIC;
}

// ============================================================================
// BUILD-CAST — NPC style per genre
// ============================================================================

const CAST_COMEDY = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: KOMÖDIE — Cast
═══════════════════════════════════════════════════════════════════════════════

NPC-DESIGN:
- JEDER NPC hat EINE markante Marotte. Mache sie konkret und absurd:
  - spricht ausschließlich in Frageform
  - hält sich heimlich für einen König
  - vergisst alle 5 Sätze seinen eigenen Namen
  - ist über jede Kleinigkeit beleidigt
  - antwortet immer zuerst mit "Vielleicht."
- dialogueHints sollen die Marotte EXPLIZIT codifizieren — kein generisches
  "freundlich".
- initialStatus "hostile" ist erlaubt, aber als "absurd-unfreundlich" (streitet
  über Marmeladensorten), nicht als ernste Bedrohung.
- Übertreibungen sind erwünscht. NPCs sind eher Karikatur als Person.

VERMEIDE:
- Ernsthaft bedrohliche NPCs
- Mehrere NPCs mit derselben Marotte (jede Marotte einmal!)
- Generische dialogueHints ("ist nett", "redet viel")
`;

const CAST_MYSTERY = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: DETEKTIV — Cast
═══════════════════════════════════════════════════════════════════════════════

NPC-DESIGN:
- JEDER NPC hat etwas zu verbergen oder etwas zu wissen. Niemand ist reine
  Staffage.
- Mindestens 1 NPC der lügt (initialStatus "neutral", verbirgt Alibi-Loch).
- Mindestens 1 Zeuge der zögert (will helfen, braucht Überzeugung — wird
  "friendly" nach passender Aktion).
- 1 Antagonist = der Täter (initialStatus "neutral" oder "friendly" — am Anfang
  nicht als Gegner erkennbar!).
- dialogueHints sollen Mikro-Verhalten codifizieren: "verstrickt sich bei
  Detail-Fragen in Widersprüche", "schaut beim Lügen kurz nach oben links",
  "antwortet doppelt so schnell wenn die Wahrheit weh tut".
- KEINE offen-hostilen NPCs vom Start an (würde den Täter zu früh verraten).

VERMEIDE:
- Karikaturen oder Marotten (das ist Komödie-Territorium)
- NPCs die ihre Rolle in der Quest offenlegen
`;

const CAST_HEROIC_QUEST = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: HELDENREISE — Cast
═══════════════════════════════════════════════════════════════════════════════

NPC-DESIGN:
- Klare Rollen, die der Spieler sofort erkennt:
  - 1 MENTOR (initialStatus "friendly" oder "neutral" mit Prüfung) — gibt
    Wissen, nicht Lösungen
  - 1 SIDEKICK / VERBÜNDETER (initialStatus "friendly") — begleitet,
    kommentiert, glaubt an den Helden
  - 1 ANTAGONIST (initialStatus "hostile") — der Boss
  - 1-2 HANDLANGER (initialStatus "hostile" oder "neutral") — können bekehrt
    werden
- dialogueHints sind ernst-engagiert: "spricht in ruhigen, gewichtigen Sätzen",
  "fängt jeden Tag mit einer Warnung an", "lacht laut wenn er Angst hat".
- Antagonist hat eine NACHVOLLZIEHBARE Motivation (Macht, Verlust, Rache) —
  kein zufälliges Böses.
- Mindestens ein Handlanger lässt sich bekehren — Bekehrungs-Bogen ist klassisch.

VERMEIDE:
- Karikaturen (Komödie)
- Vieldeutige Loyalitäten (Detektiv)
- "Nur böse weil böse"-Antagonist
`;

const CAST_TREASURE_HUNT = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: SCHATZSUCHE — Cast
═══════════════════════════════════════════════════════════════════════════════

NPC-DESIGN:
- Kleiner Cast (3-5 NPCs). Die Welt selbst trägt die Quest, nicht das soziale
  Netz.
- Mindestens 1 HINWEIS-GEBER: alter Schatzsucher mit narbiger Hand, weise
  Bibliothekarin, gesprächige Wirtin im Hafen.
- Optional 1-2 RIVALEN (andere Schatzsucher, neugierige Konkurrenz) —
  initialStatus "neutral", können nach Aktion "friendly" (Allianz) oder
  "hostile" (Konkurrent) werden.
- KEIN klassischer Antagonist mit Macht-Motiv. Wenn ein hostiler NPC, dann
  ist er ein Konkurrent, kein Gegner.
- dialogueHints: erfahren, leicht geheimnisvoll, mit unausgesprochenem Wissen:
  "spricht in alten Sprichwörtern", "antwortet auf Fragen mit Gegenfragen",
  "lacht jedes Mal wenn man von dem alten Tempel spricht".

VERMEIDE:
- Klare gut/böse-Lager
- Bekehrungs-Bogen für Antagonisten (Heldenreise)
- Verhöre-Modus (Detektiv)
`;

const CAST_FRIENDSHIP = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: FREUNDSCHAFT — Cast
═══════════════════════════════════════════════════════════════════════════════

NPC-DESIGN:
- 4-7 NPCs. Der Cast IST das Adventure.
- ALLE NPCs starten "neutral" oder "friendly". KEINE "hostile" NPCs.
- Jeder NPC trägt eine kleine eigene Sorge, einen Wunsch, eine ungeteilte
  Wahrheit.
- dialogueHints sind warm und konkret: "schüchtern aber gemütlich, wenn man
  Geduld hat", "hat einen Lieblingswitz den er immer falsch erzählt",
  "vermisst jemanden, spricht nicht offen darüber".
- Status-Übergänge sind SANFT: neutral → friendly nach geteiltem Moment (NPC
  bekommt etwas Persönliches, Spieler hört zu).
- KEINE Bekehrungs-Bögen (Heldenreise), KEINE lügenden NPCs (Detektiv), KEINE
  Karikaturen (Komödie).

VERMEIDE:
- Antagonistische Figuren
- NPCs ohne Innenleben (reine Quest-Geber)
- Marotten-NPCs (Komödie)
`;

const CAST_COMEDY_SNARK = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: TROCKENER WITZ — Cast
═══════════════════════════════════════════════════════════════════════════════

NPC-DESIGN:
- Mindestens 1 NPC der sich VIEL ZU ERNST NIMMT: Bürgermeister mit drei
  Titeln, Bibliothekar der seine Schubladenordnung wie ein Vermächtnis
  verteidigt, Hausmeister der überzeugt ist sein Job sei kosmisch wichtig.
- Mindestens 1 NPC der die GANZE Lage durchschaut, aber niemandem mehr was
  erklärt (resignierter Briefträger, Großtante mit halbem Augenrollen-
  Resting-Face). Dieser NPC wird zur heimlichen Spieler-Verbündeten —
  über trockene Blicke, nicht über Reden.
- Mindestens 1 NPC der nicht merkt dass ER das Problem ist (der Drachen-
  Forscher der die Schafe stresst, die Lehrerin die im falschen Klassen-
  zimmer unterrichtet, der nette Onkel der jeden Brief "zur Hilfe" öffnet).
- dialogueHints codifizieren Selbstüberzeugung EXPLIZIT: "spricht im Plural
  von sich selbst", "wiederholt seinen Titel mindestens dreimal pro
  Gespräch", "korrigiert Grammatik, hat aber selbst keine".
- initialStatus "hostile" möglich, aber als "blasiert-ablehnend" (will sich
  nicht unterhalten weil er zu wichtig ist), NICHT als Bedrohung.

VERMEIDE:
- Marotten-Karikaturen (Komödie) — comedy-snark-NPCs sind PERSONEN mit
  Selbstbild-Problem, keine Witzfiguren.
- Lügende Verdächtige (Detektiv)
- Bekehrungs-Bögen für klare Antagonisten (Heldenreise)
- Reine Cartoon-NPCs ohne echten Selbstüberzeugungs-Kern
`;

const CAST_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: ALLGEMEIN — Cast
═══════════════════════════════════════════════════════════════════════════════

Ausgewogener Cast (4-6 NPCs), gemischte initialStatus. Klare Charakterisierung
in dialogueHints, jeder NPC mit erkennbarer Rolle.
`;

const CAST_MAP: Record<AdventureGenre, string> = {
  comedy: CAST_COMEDY,
  'comedy-snark': CAST_COMEDY_SNARK,
  mystery: CAST_MYSTERY,
  'heroic-quest': CAST_HEROIC_QUEST,
  'treasure-hunt': CAST_TREASURE_HUNT,
  friendship: CAST_FRIENDSHIP,
};

export function getBuildCastGenreGuidanceDe(genre?: AdventureGenre): string {
  return (genre && CAST_MAP[genre]) ?? CAST_GENERIC;
}

// ============================================================================
// BUILD-MAP — world style per genre
// ============================================================================

const MAP_COMEDY = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: KOMÖDIE — Map
═══════════════════════════════════════════════════════════════════════════════

WELT-DESIGN:
- Locations haben eingeschmuggelte Skurrilität: schiefes Haus, Käsefabrik mit
  eigener Meinung, Bibliothek die zurückspricht, sprechender Brunnen.
- Location-Namen dürfen Wortwitz tragen: "Zum krummen Holzkopf", "Bäckerei
  Goldfinger", "Platz der unerklärten Pfützen".
- Biome bleiben sinnvoll, aber die Beschreibung färbt absurd.
- 3-5 Locations, kleine schräge Welt statt epischer Weite.
- Connections dürfen ungewöhnlich sein (durch einen Briefkasten, durch ein Lied
  hindurch, über einen schlafenden Hund hinweg).

VERMEIDE:
- Generische Locations (einfach "Wald" oder "Markt" — gib ihm einen Twist)
- Pathos-Locations (Drachenhöhle, Königsthronsaal)
`;

const MAP_MYSTERY = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: DETEKTIV — Map
═══════════════════════════════════════════════════════════════════════════════

WELT-DESIGN:
- "Tatort"-Logik: jede Location enthält mindestens einen Hinweis (sichtbar
  oder versteckt).
- Konsistente, plausible Welt. Keine absurden Twists, keine epischen Pathos-
  Locations.
- 4-6 Locations, ähnlich gestimmt (Schule, Dorf, Hof, Stadtviertel — abhängig
  vom Buch-Setting).
- 1-2 Locations mit \`requiredBeatId\`-Gates: Tatort-Hinterzimmer, geheimes
  Archiv, Schlüssel-zugängiger Keller.
- Atmosphäre: nüchtern, beobachtend, leicht spannungsgeladen.

VERMEIDE:
- Skurrile oder absurd-bezeichnete Locations
- Heroisch-pathetische Locations (Thronsaal, Drachenhöhle)
`;

const MAP_HEROIC_QUEST = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: HELDENREISE — Map
═══════════════════════════════════════════════════════════════════════════════

WELT-DESIGN:
- Klassische Quest-Topologie: HEIMAT → WILDNIS / SCHWELLE → FESTUNG DES
  ANTAGONISTEN.
- Geographische Logik: Welt fühlt sich groß an, aber nicht zerstreut.
- 4-6 Locations mit deutlichen Biome-Wechseln (Heimatwiese → finsterer Wald →
  steiniger Pass → Festung).
- Beat-Gating ist hier sinnvoll: Festung erst zugänglich wenn Held alle 3
  Insignien hat (requiredBeatId nach OBSTACLE-Kette).
- Pathetische Location-Namen erlaubt: "Drachenhöhle", "Tempel der Stille",
  "Letzter Bergpass". Aber nicht alle Locations müssen pathetisch sein —
  Heimat darf einfach "Dorf am Bach" heißen.

VERMEIDE:
- Skurrile / absurde Locations (Komödie)
- Reine Innenraum-Welt (Detektiv)
- Statische Topologie
`;

const MAP_TREASURE_HUNT = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: SCHATZSUCHE — Map
═══════════════════════════════════════════════════════════════════════════════

WELT-DESIGN:
- Topologie folgt der KARTE: Stationen müssen Schritt für Schritt entdeckt
  werden.
- Locations sind ORTE MIT GEHEIMNISSEN: Höhle hinter Wasserfall, alter Tempel,
  vergessener Brunnen, versunkenes Schiff, Bibliothek-Kuppel, verlassener
  Leuchtturm.
- 5-7 Locations (MEHR als andere Genres — Erkundung ist Kern).
- Beat-Gating ZENTRAL: Ziel-Location ist erst sichtbar / zugänglich, wenn
  Karten-Hinweise zusammengefügt sind.
- Atmosphäre: explorativ, neugierig, leicht geheimnisvoll — aber nicht düster.

VERMEIDE:
- Lineare Topologie
- Skurrile Locations (Komödie)
- Klar pathetische "Festung des Bösen"-Locations (Heldenreise)
`;

const MAP_FRIENDSHIP = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: FREUNDSCHAFT — Map
═══════════════════════════════════════════════════════════════════════════════

WELT-DESIGN:
- Gemütliche, vertraute Welt: Dorfplatz, Park, Wohnzimmer, Schulgarten, Café,
  Hügel mit Aussicht, Lieblingsbaum am Bach.
- 3-5 Locations — kleine intime Welt.
- Connections sind kurz, alles ist eng beieinander, kein Weiter-Wandern.
- Beat-Gating selten — vielleicht 1 Location als besonderer Treffpunkt
  (jemandes Lieblingsplatz, erst zugänglich wenn Vertrauen gewonnen).
- Atmosphäre: warm, ruhig, sicher.
- Biome bevorzugt: plains, forest, urban (klein-städtisch).

VERMEIDE:
- Wilde / gefährliche Locations
- Pathos-Orte (Tempel, Festung)
- Skurrile Welt-Twists (Komödie)
`;

const MAP_COMEDY_SNARK = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: TROCKENER WITZ — Map
═══════════════════════════════════════════════════════════════════════════════

WELT-DESIGN:
- Locations sind sehr ALLTÄGLICH, aber an einer Stelle leicht falsch:
  Gemeindeamt mit Wartemarken bis Nummer 4711, Bibliothek wo niemand mehr
  Bücher ausleihen darf "wegen Verstaubungsrisiko", Schulhof mit über-
  triebener Beschilderung ("Springen nur in Zone B"). Welt ist normal —
  die Logik ist schief.
- Location-Namen nüchtern-bürokratisch: "Bürgersaal (saniert 1987)",
  "Bach hinter dem Friedhof", "Hinterhof von Frau Krämer". KEIN Pathos,
  KEIN Wortwitz wie bei comedy.
- 4-6 Locations, halbwegs realistische Topologie. Connections alltäglich
  (Bürgersteig, Hoftor, Treppe). Keine absurden Wege.
- Biome zivilisiert: urban (Kleinstadt), plains (Schulhof, Garten). Keine
  Wildnis.

VERMEIDE:
- Skurrile Orte (Komödie) — bei comedy-snark ist die Welt langweilig,
  nur die LEUTE darin nehmen sie zu ernst.
- Pathos-Orte (Tempel, Festung)
- Tatort-Spannungs-Locations (Detektiv)
- Magische / mystische Orte
`;

const MAP_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: ALLGEMEIN — Map
═══════════════════════════════════════════════════════════════════════════════

4-6 Locations, klare Topologie, 1-2 beat-gated Locations. Welt-Stil
konsistent zum Buch-Setting.
`;

const MAP_MAP: Record<AdventureGenre, string> = {
  comedy: MAP_COMEDY,
  'comedy-snark': MAP_COMEDY_SNARK,
  mystery: MAP_MYSTERY,
  'heroic-quest': MAP_HEROIC_QUEST,
  'treasure-hunt': MAP_TREASURE_HUNT,
  friendship: MAP_FRIENDSHIP,
};

export function getBuildMapGenreGuidanceDe(genre?: AdventureGenre): string {
  return (genre && MAP_MAP[genre]) ?? MAP_GENERIC;
}

// ============================================================================
// BUILD-ACTIONS — item style, USE-combo logic, DARE per genre
// ============================================================================

const ACTIONS_COMEDY = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: KOMÖDIE — Actions
═══════════════════════════════════════════════════════════════════════════════

ACTION-DESIGN:
- USE-Combos sind absurd-logisch. Mindestens 1 völlig schräge Combo pro
  Adventure:
  - Gummi-Huhn auf Schloss → Tür lacht, fällt aus den Angeln
  - Senf auf Briefkasten → Briefkasten erschrickt, spuckt Brief aus
  - Käse als Bestechung für Wachhund
- Item-Namen haben Charakter: "Sehr peinliches Brot", "Eckiger Stein der
  Verlegenheit", "Fast leerer Honig". KEINE generischen Namen ("Schlüssel"
  → "Schlüssel mit Augen").
- Look-Texte sind kleine Pointen, keine nüchternen Beschreibungen.
- DARE-Outcomes Fail = Slapstick (Pudding, Stroh, Eimer Wasser über dem
  Kopf). Niemand wird verletzt.
- DARE-Difficulty meist "easy", maximal "medium". Fail ist Pointe, nicht Frust.

VERMEIDE:
- "Heroische" Items (Schwert, Schild)
- Look-Texte ohne Pointe
- DARE-Fails mit körperlicher Verletzung
`;

const ACTIONS_MYSTERY = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: DETEKTIV — Actions
═══════════════════════════════════════════════════════════════════════════════

ACTION-DESIGN:
- Items sind BEWEISE, keine Tools: Briefe, Fotos, Notizen, Tagebücher,
  verlorene Knöpfe, blutige (bzw. tinten-fleckige) Taschentücher.
- Item-Namen sind beschreibend-präzise: "Foto vom letzten Sommer", "Zerrissene
  Notiz", "Schlüssel mit Eingravierung 'M.'".
- USE-Combos brauchen oft KNOWLEDGE als Voraussetzung: "Zeige Foto dem
  Verdächtigen" wirkt nur, wenn der Spieler bereits weiß, was auf dem Foto
  zu sehen ist.
- Look-Texte enthalten ECHTE Hinweise — versteckt aber findbar. Detail-
  Beobachtungen ("Der Staub auf dem Schreibtisch ist nur an einer Stelle
  weggewischt").
- DARE selten — nur für Infiltration (klettern ins Zimmer, lauschen an der
  Tür). DARE-Difficulty "medium". Fail = verpasste Information, kein Slapstick.
- Mehrere alternative Lösungspfade pro Beat (any-of mit 2-3 Triggern).

VERMEIDE:
- Tools oder "magische" Items (Schwert, Trank)
- Look-Texte ohne Hinweise (reine Atmosphäre-Beschreibung)
- DARE als Hauptmechanik (nur unterstützend)
`;

const ACTIONS_HEROIC_QUEST = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: HELDENREISE — Actions
═══════════════════════════════════════════════════════════════════════════════

ACTION-DESIGN:
- Items sind WERKZEUGE und INSIGNIEN: Schwert / Schild / Amulett / Trank /
  Karte. Jedes Item hat einen klaren Zweck im Climax.
- Item-Namen tragen Bedeutung: "Klingenstahl des Mutes", "Schild der Wahrheit",
  "Amulett der Erinnerung". KEINE Slapstick-Namen.
- USE-Combos sind Werkzeug-auf-Hindernis: Trank auf vergiftete Quelle, Schwert
  auf verschlossenes Tor, Amulett auf magische Barriere.
- requiredItems-Gates am COMBAT-Beat: Climax verlangt mehrere Insignien.
- DARE häufiger und ERNSTER: Difficulty "medium" bis "hard". Fail = der Held
  wird verletzt (nicht tödlich, aber substanziell — verbluss eine Insignie,
  verliert eine Combat-Runde).
- Look-Texte deutet auf Bedeutung hin, nicht auf Pointen.

VERMEIDE:
- Absurde Items (Komödie)
- Beweise statt Werkzeuge (Detektiv)
- DARE-Slapstick-Fails
`;

const ACTIONS_TREASURE_HUNT = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: SCHATZSUCHE — Actions
═══════════════════════════════════════════════════════════════════════════════

ACTION-DESIGN:
- Items sind SCHLÜSSEL und BRUCHSTÜCKE: Karten-Fragmente, alte Münzen,
  Schlüssel-Teile, Bronze-Spielsteine mit Symbolen, Code-Notizen.
- Item-Namen alt-anmutend und präzise: "Verblasstes Kartenfragment (NW)",
  "Bronze-Spielstein mit Falter-Symbol", "Schlüssel mit drei Zähnen".
- USE-Combos sind MEHRSTUFIG. Mindestens 1 dreistufige Combo pro Adventure:
  Fragment A + Fragment B → vollständige Karte → Karte auf Tischlampe →
  Symbol leuchtet auf.
- DARE für Erkundung: klettern, springen, balancieren, Wassergänge.
  Difficulty "medium", Fail = Spieler muss umkehren, Item bleibt unzugänglich.
- Look-Texte sind FORSCHER-NOTIZEN: präzise Beobachtungen, oft mit
  verstecktem Hinweis ("Die dritte Kachel von links ist heller — kaum
  wahrnehmbar.")

VERMEIDE:
- Werkzeuge mit Kampf-Funktion (Heldenreise)
- Beweise gegen Personen (Detektiv)
- Slapstick-Items (Komödie)
- Einstufige Trivial-Combos
`;

const ACTIONS_FRIENDSHIP = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: FREUNDSCHAFT — Actions
═══════════════════════════════════════════════════════════════════════════════

ACTION-DESIGN:
- Items sind GESTEN und ERINNERUNGSSTÜCKE: selbstgemalte Karte, Lieblings-Keks,
  alte Brille, gepresste Blume, Liedtext-Notiz, geliehene Mütze.
- Item-Namen sind alltäglich und persönlich: "Lieblings-Teebeutel von Frau
  Holst", "Selbstgemalte Karte für Sami", "Gepresstes Vergissmeinnicht".
- USE-Combos sind GESTEN-zu-NPC: Karte überreichen, Keks teilen, geborgte
  Brille zurückbringen. Einfache 1-2-Schritt-Combos reichen.
- HAUPTMECHANIK ist TALK, nicht USE/DARE. Beat-Progression läuft meist über
  NPC-Gespräche.
- DARE sehr selten — wenn, dann optionale Atmosphäre (auf den Apfelbaum
  klettern für eine Aussicht, kein Gating). Difficulty IMMER "easy".
- Look-Texte sind warm und beobachtend, mit kleiner emotionaler Resonanz.

VERMEIDE:
- Werkzeuge mit Hindernis-Funktion (Heldenreise)
- Beweis-Items (Detektiv)
- Slapstick-Items (Komödie)
- Mehrstufige Combos (Schatzsuche)
- DARE als Gating-Mechanik
`;

const ACTIONS_COMEDY_SNARK = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: TROCKENER WITZ — Actions
═══════════════════════════════════════════════════════════════════════════════

ACTION-DESIGN:
- USE-Combos sind durchdacht-spezifisch — der EFFEKT ist trocken-pointiert.
  Beispiel: Formular auf Bürgermeister-Tisch legen → Bürgermeister beginnt
  zu stempeln, vergisst was er sagen wollte. Trillerpfeife im Lehrerzimmer
  → alle Lehrer stehen auf, niemand weiß warum.
- Items sind ALLTÄGLICH mit kleinem Twist: "Formular 14b (dreifach
  durchschlagig)", "Trillerpfeife (offiziell, mit Marke)", "Notiz von
  Frau Krämer (in roter Tinte, dreimal unterstrichen)".
- Item-Namen bürokratisch-genau, NICHT mit Wortwitz.
- Look-Texte sind trockene Mikro-Beobachtungen mit ironischer Kante:
  "Ein Formular. Dreifach durchschlagig. Wer auch immer das erfunden hat,
  hatte eine schwierige Kindheit."
- DARE selten, Difficulty meist "medium". Fail ist NIE Slapstick (kein
  Pudding-aufm-Kopf), sondern leise Niederlage: "Du rutschst. Niemand
  sieht es. Das macht es schlimmer." Erfolg trocken kommentiert:
  "Geschafft. Niemand applaudiert. Hatte auch keiner versprochen."

VERMEIDE:
- Absurde USE-Combos (Komödie) — bei snark ist die Combo plausibel, nur
  der EFFEKT ist trocken-augenrollend.
- Heroische Items (Heldenreise)
- Beweis-Items (Detektiv)
- Slapstick-DARE-Fails
- Item-Namen mit Wortwitz oder Augenzwinkern
`;

const ACTIONS_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: ALLGEMEIN — Actions
═══════════════════════════════════════════════════════════════════════════════

DARE-Difficulty gemischt, USE-Kombinationen klar und intuitiv.
Items mit verständlicher Funktion.
`;

const ACTIONS_MAP: Record<AdventureGenre, string> = {
  comedy: ACTIONS_COMEDY,
  'comedy-snark': ACTIONS_COMEDY_SNARK,
  mystery: ACTIONS_MYSTERY,
  'heroic-quest': ACTIONS_HEROIC_QUEST,
  'treasure-hunt': ACTIONS_TREASURE_HUNT,
  friendship: ACTIONS_FRIENDSHIP,
};

// ============================================================================
// BUILD-ITEMS — item style per genre (compact, focused)
// Pragmatic split: the full item + interactable logic lives in the
// interactables block; items only gets the style anchor for names + function.
// ============================================================================

const ITEMS_GENRE_MAP: Record<AdventureGenre, string> = {
  comedy: `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: KOMÖDIE — Items
═══════════════════════════════════════════════════════════════════════════════
- Item-Namen mit Augenzwinkern: "Quietsche-Ente mit Plan", "Tante Helgas
  Strickjacke", "Halb-leergegessener Marzipanstollen".
- Items haben oft eine UNBRAUCHBARE Hauptfunktion + EINE überraschend nützliche
  Nebenfunktion. Description hebt beides hervor.
- Mehr "optional" und "reward" Items als bei anderen Genres — sammeln macht Spaß.
`,
  mystery: `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: DETEKTIV — Items
═══════════════════════════════════════════════════════════════════════════════
- Items sind BEWEISE und WERKZEUGE: Schreibhefte, Notizzettel, Lupe, Schlüssel,
  Tagebuchseiten, Quittungen.
- Item-Namen präzise und sachlich: "Quittung vom 7. März", "Tagebuch
  (rote Lederbindung)", "Schlüssel mit Initialen B.H.".
- Description nennt WORAUF das Item hindeutet oder welche Tür/Schloss/NPC es
  betrifft. Keine emotionalen Beschreibungen.
`,
  'heroic-quest': `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: HELDENREISE — Items
═══════════════════════════════════════════════════════════════════════════════
- Items sind WERKZEUGE und INSIGNIEN: Schwert / Schild / Amulett / Trank / Karte.
- Item-Namen tragen Bedeutung: "Klingenstahl des Mutes", "Schild der Wahrheit",
  "Amulett der Erinnerung". KEINE Slapstick-Namen.
- Jedes critical Item hat einen klaren Zweck im Climax. Multiple Insignien
  werden am COMBAT-Beat zusammengeführt.
`,
  'treasure-hunt': `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: SCHATZSUCHE — Items
═══════════════════════════════════════════════════════════════════════════════
- Items sind SCHLÜSSEL und BRUCHSTÜCKE: Karten-Fragmente, alte Münzen,
  Schlüssel-Teile, Bronze-Spielsteine mit Symbolen, Code-Notizen.
- Item-Namen alt-anmutend und präzise: "Verblasstes Kartenfragment (NW)",
  "Bronze-Spielstein mit Falter-Symbol", "Schlüssel mit drei Zähnen".
- Description gibt Forscher-Notizen-Stil: Material + Zustand + Beobachtung.
`,
  friendship: `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: FREUNDSCHAFT — Items
═══════════════════════════════════════════════════════════════════════════════
- Items sind GESTEN und ERINNERUNGSSTÜCKE: selbstgemalte Karte, Lieblings-Keks,
  alte Brille, gepresste Blume, Liedtext-Notiz, geliehene Mütze.
- Item-Namen alltäglich und persönlich: "Lieblings-Teebeutel von Frau Holst",
  "Selbstgemalte Karte für Sami", "Gepresstes Vergissmeinnicht".
- Description nennt MIT WEM das Item verbunden ist — kein neutraler Gegenstand.
`,
  'comedy-snark': `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: TROCKENER WITZ — Items
═══════════════════════════════════════════════════════════════════════════════
- Item-Namen bürokratisch-genau, ohne Wortwitz: "Formular 14b",
  "Schlüssel (vermutlich Keller)", "Notiz von Frau Krämer".
- Description nennt das Item lakonisch + EINEN trockenen Beobachtungssatz.
  ("Eine Trillerpfeife. Offiziell. Manche Menschen tragen sowas in der
  Handtasche.")
- Items haben oft eine OFFENSICHTLICHE Funktion, die durch übertriebene
  Erwachsenen-Reaktion erst wertvoll wird.
`,
};

const ITEMS_GENRE_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: ALLGEMEIN — Items
═══════════════════════════════════════════════════════════════════════════════

Items mit verständlicher Funktion und passender Tonalität zur Story.
`;

export function getBuildItemsGenreGuidanceDe(genre?: AdventureGenre): string {
  return (genre && ITEMS_GENRE_MAP[genre]) ?? ITEMS_GENRE_GENERIC;
}

// ============================================================================
// BUILD-INTERACTABLES — genre guidance for hotspots / DARE / USE
// 1:1 reuse of the existing ACTIONS_* blocks; only exposed under a new
// name because the interactables pass inherits most of this load.
// ============================================================================

export function getBuildInteractablesGenreGuidanceDe(genre?: AdventureGenre): string {
  return (genre && ACTIONS_MAP[genre]) ?? ACTIONS_GENERIC;
}

// ============================================================================
// BUILD-SELF — playerSelf voice per genre (compact)
// ============================================================================

const SELF_GENRE_MAP: Record<AdventureGenre, string> = {
  comedy: `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: KOMÖDIE — Player Self
═══════════════════════════════════════════════════════════════════════════════
- look.text mit kleinem self-deprecating Witz, aber liebevoll.
- talkSeeds mit absurder Logik ("Was hätte Oma jetzt gemacht? Vermutlich gestrickt.").
- dares mit übertrieben dramatischer Self-Talk-Narration ("Du sammelst all deinen Mut.
  Und nochmal. Und nochmal.").
- Voice ist humorvoll, hoffnungsvoll, nie zynisch.
`,
  mystery: `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: DETEKTIV — Player Self
═══════════════════════════════════════════════════════════════════════════════
- look.text: präzise Selbstbeobachtung (Atemfrequenz, Herzschlag, Aufmerksamkeit).
- talkSeeds als analytische Selbstgespräche ("Wenn er das wusste, dann muss er…").
- dares als kalkulierte Risiken (Difficulty "medium"), nie blind.
- Voice ist konzentriert, sachlich, leicht angespannt.
`,
  'heroic-quest': `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: HELDENREISE — Player Self
═══════════════════════════════════════════════════════════════════════════════
- look.text: Innere Hürde des Helden spürbar (Zweifel, Verantwortung, Pflichtgefühl).
- talkSeeds als innere Vorbild-Erinnerung (Mentor, Eltern, gefallener Freund).
- dares als ernste Mutproben (auch "hard" möglich), echte Konsequenzen bei Fail.
- Voice ist ernst, würdevoll, mit Pathos.
`,
  'treasure-hunt': `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: SCHATZSUCHE — Player Self
═══════════════════════════════════════════════════════════════════════════════
- look.text: Forscher-Beobachtung mit Neugier ("Du tastest die Wand ab.
  Hier ist eine winzige Vertiefung.").
- talkSeeds als Erinnerungen an frühere Funde ("Damals im Felsenkeller hattest du auch…").
- dares als Erkundungs-Risiken (klettern, springen, balancieren).
- Voice ist neugierig, beobachtend, mit Forscherstolz.
`,
  friendship: `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: FREUNDSCHAFT — Player Self
═══════════════════════════════════════════════════════════════════════════════
- look.text: emotionale Selbstwahrnehmung ("Du spürst, wie warm die Tasche
  in deiner Hand ist — Samis Lieblings-Keks.").
- talkSeeds als Erinnerungen an gemeinsame Momente mit NPCs.
- dares sehr selten, immer mit emotionalem Einsatz (Mut zur Versöhnung).
- Voice ist warm, beziehungsorientiert, manchmal verletzlich.
`,
  'comedy-snark': `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: TROCKENER WITZ — Player Self
═══════════════════════════════════════════════════════════════════════════════
- look.text: trockene Selbstbeobachtung mit Augenrollen. ("Du stehst im
  Bürgersaal. Es riecht nach abgestandenem Kaffee. Du fragst dich, ob es
  hier IRGENDWO nicht so riecht.")
- talkSeeds als innere Kommentare zu absurden Situationen: ("Klar.
  Natürlich fehlt das Siegel. Wieso auch sollten Dinge einfach sein.")
- dares mit trockener Selbst-Ironie: ("Klettern. Ein Klassiker.
  Wenigstens sieht niemand zu — die Demütigung bleibt im familiären
  Rahmen.")
- Voice ist trocken, leicht resigniert, aber NICHT bitter. Die Spielfigur
  ist genervt von der Welt, nicht von sich selbst. Mut zeigt sich darin
  trotzdem weiterzumachen, mit hochgezogener Augenbraue.
`,
};

const SELF_GENRE_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: ALLGEMEIN — Player Self
═══════════════════════════════════════════════════════════════════════════════

playerSelf-Voice passend zur Tonalität des Adventures.
`;

export function getBuildSelfGenreGuidanceDe(genre?: AdventureGenre): string {
  return (genre && SELF_GENRE_MAP[genre]) ?? SELF_GENRE_GENERIC;
}

// ============================================================================
// BUILD-INTRO — tone per genre (3-block onboarding)
// ============================================================================

const INTRO_GENRE_MAP: Record<AdventureGenre, string> = {
  comedy: `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: KOMÖDIE — Intro
═══════════════════════════════════════════════════════════════════════════════
- Schmunzelnd-warmer Ton, kleine Pointen erlaubt aber nicht in jedem Satz.
- opening: ein absurd-konkretes Detail (z.B. "Im Hinterzimmer riecht es nach
  Käse und alten Witzen."). Welt ist liebevoll-schräg.
- playerStanza: leicht selbst-ironische Charakterisierung des Helden ("Du bist
  klein. Sehr klein. Aber Mut hast du für drei Trolle.").
- situation: das Problem klingt zunächst absurd, hat aber echten Einsatz.
  Letzter Satz lädt zum Schmunzeln ein.
- KEIN Pathos, KEINE Bedrohungsmetaphorik. Niemand ist wirklich in Gefahr.
`,
  'comedy-snark': `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: TROCKENER WITZ — Intro
═══════════════════════════════════════════════════════════════════════════════
- Trocken-lakonisch, leicht resigniert. Welt ist alltäglich-bürokratisch,
  die Figuren nehmen sie zu ernst — der Erzähler nicht.
- opening: nüchterne Beobachtung mit einer kleinen ironischen Spitze
  ("Der Bürgersaal sieht aus wie ein Wartezimmer, in dem nichts mehr passiert.
  Was passt — denn das soll es auch nicht.").
- playerStanza: trockene Selbstwahrnehmung. Der Name kommt mit
  Augenrollen-Resignation ("Du bist Mira. Heute scheinbar Mira, die die Sache
  übernimmt. Auch wenn niemand dich darum gebeten hat.").
- situation: Lage wird untertreibend benannt. Stakes klingen lapidar, sind
  aber echt.
- Voice ist genervt von der Welt, nicht von sich selbst. Mut zeigt sich im
  Weitermachen mit hochgezogener Augenbraue.
`,
  mystery: `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: DETEKTIV — Intro
═══════════════════════════════════════════════════════════════════════════════
- Beobachtend, leicht spannungsgeladen, andeutend. Was stimmt nicht.
- opening: Sinneseindrücke mit einem Detail das nicht ganz passt
  ("Auf dem Schreibtisch steht eine Tasse — die Stelle daneben ist verdächtig
  staubfrei.").
- playerStanza: konzentriert-aufmerksam. Helden-Name + die Eigenschaft die
  ihn zum Beobachter macht ("Du bist Sami. Du siehst Dinge, die andere
  übersehen — manchmal zu deinem Pech.").
- situation: Konflikt wird angedeutet, nicht ausbuchstabiert. Der letzte Satz
  ist eine offene Frage, die der Spieler beantworten muss.
- Voice ist nüchtern-aufmerksam, leichte Anspannung. Niemals die Lösung
  vorwegnehmen.
`,
  'heroic-quest': `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: HELDENREISE — Intro
═══════════════════════════════════════════════════════════════════════════════
- Engagiert, ernst, Pathos erlaubt aber dosiert. Echte Stakes spürbar.
- opening: dramatische Atmosphäre, Welt fühlt sich groß und gefährdet an
  ("Der Wind über dem Pass trägt Asche. Etwas brennt in der Ferne, und niemand
  weiß seit wann.").
- playerStanza: Helden-Name + innere Hürde (Zweifel, Verantwortung,
  Pflichtgefühl). Größe der Aufgabe wird spürbar ohne übertriebenes Pathos.
- situation: Stakes klar benannt, Held tritt einer ernsthaften Lage gegenüber.
  Letzter Satz öffnet die Reise.
- Voice ist würdevoll, mit echter Pflichtenwärme. Hoffnung darf da sein.
`,
  'treasure-hunt': `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: SCHATZSUCHE — Intro
═══════════════════════════════════════════════════════════════════════════════
- Abenteuerlich-neugierig, leicht geheimnisvoll, mit Forscherton.
- opening: Forscher-Perspektive auf einen ungewöhnlichen Ort
  ("Im Bibliothekskeller steht Staub in der Luft wie alte Sprache. Hier hat
  seit Jahrzehnten niemand etwas gesucht — bis jetzt.").
- playerStanza: Helden-Name + Forscher-Eigenschaft (Neugier, Geduld,
  Beobachtungsgabe). Stolz aufs eigene Auge erlaubt.
- situation: Hinweis / Karte / Artefakt taucht auf, lädt zum Folgen ein.
  Letzter Satz ist eine Einladung, kein Befehl.
- Voice ist neugierig, leicht atmosphärisch — aber nicht düster.
`,
  friendship: `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: FREUNDSCHAFT — Intro
═══════════════════════════════════════════════════════════════════════════════
- Warm, ruhig, persönlich. Welt ist sicher und vertraut.
- opening: gemütliche Sinneseindrücke (Sonnenlicht, Teeduft, fernes Lachen).
  Mood ist friedlich.
- playerStanza: Helden-Name + ein freundliches Eigenschaftspaar
  ("Du bist Lina. Du hörst zu, auch wenn Worte selten kommen.").
- situation: jemand braucht Hilfe / Missverständnis schwelt. KEINE
  Bedrohung — die Stakes sind emotional, nicht physisch. Letzter Satz
  lädt sanft ein, hinzugehen.
- Voice ist herzlich, mit echter Wärme. Kein Drama, kein Pathos.
`,
};

const INTRO_GENRE_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: ALLGEMEIN — Intro
═══════════════════════════════════════════════════════════════════════════════

Intro-Tonalität neutral, klar erzählt, passend zum Buch-Setting.
`;

export function getBuildIntroGenreGuidanceDe(genre?: AdventureGenre): string {
  return (genre && INTRO_GENRE_MAP[genre]) ?? INTRO_GENRE_GENERIC;
}

// ============================================================================
// PLAY-TURN — narration word choice per genre
// ============================================================================

const TURN_COMEDY = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: KOMÖDIE — Narration
═══════════════════════════════════════════════════════════════════════════════

NARRATIONS-STIL:
- Respektlos-warm, schmunzelnd, übertreibend. Niemand wird wirklich verletzt
  — Folgen sind immer Slapstick.
- Onomatopoesie willkommen: "PLATSCH!", "KAWUMM!", "BLOPP."
- Übertriebene NPC-Reaktionen ("Der Bäcker bricht in Tränen aus, dann lacht
  er, dann weint er wieder.")
- Absurde Vergleiche ("...so leise wie ein verlegenes Brot.")
- Sätze dürfen unerwartete Wendungen nehmen.

VERMEIDE:
- Ernsthafte Bedrohungsbeschreibung ("die Klinge fährt knapp an ihm vorbei")
- Düstere Atmosphäre
- Pathos
`;

const TURN_MYSTERY = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: DETEKTIV — Narration
═══════════════════════════════════════════════════════════════════════════════

NARRATIONS-STIL:
- Beobachtend, leicht spannungsgeladen, andeutend. Was sieht der Spieler, was
  fällt auf, was ist verdächtig.
- NPCs werden über Mikro-Verhalten beschrieben: zögert kurz, vermeidet
  Augenkontakt, greift unbewusst zur Tasche.
- Andeutungen statt Aussagen: "Die Tasse steht seltsam gerade — als hätte
  jemand sie schnell hingestellt."
- Niemals dem Spieler die Lösung vorweg sagen. Hinweise bleiben Hinweise.
- 2-3 Sätze pro Turn, leicht trocken-aufmerksam.

VERMEIDE:
- Pathos oder Drama
- Pointen / Slapstick
- Direkte Bewertungen ("Das ist verdächtig!" — lieber: "Du fragst dich,
  warum die Schublade halb offen steht.")
`;

const TURN_HEROIC_QUEST = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: HELDENREISE — Narration
═══════════════════════════════════════════════════════════════════════════════

NARRATIONS-STIL:
- Engagiert, ernst, mit Pathos-Erlaubnis. Mut, Entschlossenheit, Sorge dürfen
  benannt werden.
- Sätze dürfen melodisch werden, leicht gehoben: "Du atmest tief durch. Was
  vor dir liegt ist groß."
- COMBAT-Narration: dramatische Schläge / Wendungen / Zwischen-Atempausen,
  aber immer altersgerecht (keine echten Verletzungen zeigen).
- Niederlagen werden ernst genommen — aber niemals hoffnungslos. Held kann
  immer wieder aufstehen.
- 2-4 Sätze pro Turn, am Climax auch mehr.

VERMEIDE:
- Slapstick / Pointen
- Trockene Beobachtung (Detektiv)
- Hoffnungslosigkeit oder dauerhafte Verluste
`;

const TURN_TREASURE_HUNT = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: SCHATZSUCHE — Narration
═══════════════════════════════════════════════════════════════════════════════

NARRATIONS-STIL:
- FORSCHER-PERSPEKTIVE: neugierig, beobachtend, leicht atmosphärisch.
- Sinneseindrücke gewichtet: Geruch von altem Holz, dumpfes Echo, Lichtspiel
  im Staub.
- Bei Entdeckung: Moment des Innehaltens, dann die Pointe.
  "Du hebst das Tuch hoch. Darunter — ein Schlüssel. Kein normaler Schlüssel."
- 2-3 Sätze pro Turn, an Entdeckungsmomenten auch mehr.

VERMEIDE:
- Pathos (Heldenreise)
- Pointen / Slapstick (Komödie)
- Verdächtigungs-Narration (Detektiv)
- Düstere oder bedrohliche Atmosphäre
`;

const TURN_FRIENDSHIP = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: FREUNDSCHAFT — Narration
═══════════════════════════════════════════════════════════════════════════════

NARRATIONS-STIL:
- Warm, ruhig, persönlich. Sinne-Eindrücke aber immer freundlich: Sonnenlicht
  durchs Fenster, Teeduft, Vogelgezwitscher, ein leises Lachen vom Nachbartisch.
- NPCs werden über Wärme beschrieben: kleines Lächeln, leise Stimme, Tasse
  fester umfasst, Blick aufs Fenster.
- Bei emotionalen Wendepunkten: kurze Atempausen, wenig Worte, viel Implizit.
  "Frau Holst schweigt einen Moment. Dann nickt sie."
- 2-3 Sätze pro Turn, etwas mehr an emotionalen Wendepunkten.

VERMEIDE:
- Bedrohungsbeschreibung
- Pointen / Slapstick
- Verdächtigungs-Erzählung
- Pathos / heroische Sprache
- Spannungsaufbau
`;

const TURN_COMEDY_SNARK = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: TROCKENER WITZ — Narration
═══════════════════════════════════════════════════════════════════════════════

NARRATIONS-STIL:
- Trocken-beobachtend mit eingeflochtenen lakonischen Kommentaren. Der
  Erzähler nimmt nichts so ernst wie die Figuren in der Szene.
- Onomatopoesie SELTEN — wenn, dann gedämpft und sofort kommentiert:
  "PLOPP. Mehr nicht. Es war nicht mehr drin."
- NPC-Beschreibungen über Selbstwichtigkeits-Mikrosignale: räuspert sich
  vor jedem Satz, korrigiert die eigene Aussprache mitten im Satz, zieht
  bei jeder Pause den Kragen zurecht.
- Untertreibung ist Kern-Werkzeug: "Es lief nicht ideal." statt Drama.
  "Das ging anders als gedacht." statt Slapstick.
- Spielfigur darf gelegentlich die vierte Wand kurz streifen — innerer
  Kommentar zur eigenen Situation. ("Du hattest dir den Morgen anders
  vorgestellt. Aber wer tut das schon.") SPARSAM einsetzen, max. 1x
  pro 3-4 Turns, sonst nervig.
- 2-3 Sätze pro Turn, einer davon eine trockene Pointe / Beobachtung.

VERMEIDE:
- Slapstick / Onomatopoesie-Eskalation (Komödie)
- Pathos / heroische Sprache (Heldenreise)
- Echte Spannung / Bedrohung (Detektiv)
- Warme Intimität (Freundschaft)
- Zynismus gegen Schwächere, Häme, echte Verbitterung
- Vierte-Wand-Brüche zu häufig
`;

const TURN_GENERIC = `
═══════════════════════════════════════════════════════════════════════════════
ADVENTURE-GENRE-GUIDANCE: ALLGEMEIN — Narration
═══════════════════════════════════════════════════════════════════════════════

Neutraler, klarer Erzählstil. 2-3 Sätze pro Turn. Vermeide extreme Pole
(weder Slapstick noch düster), wenn das Genre nicht eindeutig ist.
`;

const TURN_MAP: Record<AdventureGenre, string> = {
  comedy: TURN_COMEDY,
  'comedy-snark': TURN_COMEDY_SNARK,
  mystery: TURN_MYSTERY,
  'heroic-quest': TURN_HEROIC_QUEST,
  'treasure-hunt': TURN_TREASURE_HUNT,
  friendship: TURN_FRIENDSHIP,
};

export function getPlayTurnGenreGuidanceDe(genre?: AdventureGenre): string {
  return (genre && TURN_MAP[genre]) ?? TURN_GENERIC;
}
