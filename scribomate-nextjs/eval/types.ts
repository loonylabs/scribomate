/**
 * Eval harness — data structures (rubrics + records).
 * Scale 0–10 (more discriminating than 1–5). Own context + dimensions per use case.
 */
import type { EvalUseCase } from './config';

// ============================================================================
// Rating scale (anchor — goes into every judge system message)
// ============================================================================
export const SCALE_GUIDE = [
  'Bewertungs-Skala 0–10 (ganze Zahlen, nutze die volle Breite):',
  '0–2 = unbrauchbar/grobe Fehler · 3–4 = schwach · 5–6 = solide/durchschnittlich ·',
  '7–8 = gut · 9 = sehr gut · 10 = herausragend (nur für wirklich exzellente Arbeit).',
  'Sei kalibriert und kritisch: Durchschnitt soll bei ~5–6 liegen, 9–10 ist die Ausnahme.',
].join('\n');

// ============================================================================
// Per-use-case context: WHAT is being graded + how it was produced. Prevents the
// judge from grading a text that was dropped in without any context.
// ============================================================================
export const USECASE_CONTEXT: Record<EvalUseCase, string> = {
  brainstorming: [
    'KONTEXT — was du bewertest: ein BRAINSTORMING-TRANSCRIPT, KEINE fertige Geschichte.',
    'Zwei KI-Rollen entwickeln im Wechsel (Zeilen "user:" / "assistant:") aus einem',
    'Themen-Seed gemeinsam eine Story-Idee. "user:" ist hier ein KI-Impuls, kein echter',
    'Mensch. Bewerte die QUALITÄT DES IDEENFINDUNGS-PROZESSES (Vielfalt, Aufeinander-',
    'Aufbauen, Relevanz, natürliches Deutsch) — NICHT ausformulierte Prosa, NICHT Vollständigkeit.',
  ].join('\n'),
  concept: [
    'KONTEXT — was du bewertest: ein STORY-CONCEPT (strukturierte Blaupause als JSON):',
    'Titel, Genre, Plot mit Key-Moments, Haupt-/Nebenfiguren, Setting, Erzählstil.',
    'Es ist der PLAN VOR dem Schreiben, nicht der fertige Text. Bewerte, ob daraus eine',
    'kohärente, kreative, altersgerechte Geschichte entstehen KANN — nicht den Prosa-Stil.',
  ].join('\n'),
  sections: [
    'KONTEXT — was du bewertest: eine fertig geschriebene STORY-SEKTION (Prosa, ein Abschnitt',
    'aus der Mitte/dem Verlauf einer Geschichte). Bewerte die tatsächliche SCHREIBQUALITÄT:',
    'Sprache, Erzählfluss, Altersangemessenheit. Dass mittendrin eingestiegen wird, ist normal.',
  ].join('\n'),
};

// ============================================================================
// Dimensions per use case (0–10). `def` explains precisely what high/low means.
// ============================================================================
export const RUBRICS: Record<EvalUseCase, { key: string; label: string; def: string }[]> = {
  brainstorming: [
    { key: 'ideenvielfalt', label: 'Ideenvielfalt', def: 'Wie viele unterschiedliche, originelle Ideen entstehen? Niedrig = wiederholt sich/banal; hoch = überraschend, breit, anschlussfähig.' },
    { key: 'aufbau', label: 'Aufeinander-Aufbauen', def: 'Greifen die Beiträge die jeweils vorigen auf und entwickeln sie weiter (echter Dialog)? Niedrig = parallele Monologe; hoch = sichtbare Ko-Kreation.' },
    { key: 'relevanz', label: 'On-Theme / Relevanz', def: 'Bleibt es am Seed/Thema und am Zielalter? Niedrig = driftet ab/unpassend; hoch = fokussiert + altersgerecht.' },
    { key: 'sprache', label: 'Deutsch-Natürlichkeit', def: 'Flüssiges, idiomatisches Deutsch im Gesprächston. Niedrig = hölzern/übersetzt wirkend; hoch = natürlich.' },
  ],
  concept: [
    { key: 'plotLogik', label: 'Plot-Logik / Kohärenz', def: 'Tragfähiger, widerspruchsfreier Spannungsbogen mit nachvollziehbaren Key-Moments. Niedrig = löchrig/beliebig; hoch = stimmig + zwingend.' },
    { key: 'kreativitaet', label: 'Kreativität / Originalität', def: 'Frische Prämisse/Figuren/Wendungen statt Klischee. Niedrig = generisch; hoch = einfallsreich, eigenständig.' },
    { key: 'figuren', label: 'Figuren-Substanz', def: 'Haben Haupt-/Nebenfiguren klare Motive, Eigenheiten, Potenzial? Niedrig = blass/austauschbar; hoch = lebendig, mit Konfliktpotenzial.' },
    { key: 'umsetzbarkeit', label: 'Umsetzbarkeit + Altersbezug', def: 'Lässt sich daraus eine gute, ALTERSGERECHTE Geschichte schreiben (Komplexität, Themen, Ton passend zum Zielalter)? Niedrig = unpassend/dünn; hoch = klare, tragfähige, altersgerechte Blaupause.' },
  ],
  sections: [
    { key: 'stil', label: 'Stil / Lebendigkeit', def: 'Bildhafte, abwechslungsreiche Sprache, eigener Ton. Niedrig = flach/repetitiv; hoch = lebendig, packend.' },
    { key: 'fluss', label: 'Erzählfluss / Kohärenz', def: 'Roter Faden, gute Übergänge, kein Stottern. Niedrig = sprunghaft; hoch = mühelos lesbar.' },
    { key: 'altersbezug', label: 'Altersangemessenheit', def: 'Wortschatz, Satzlänge, Themen, Ton passend zum Zielalter (siehe Segment-Kontext). Niedrig = zu komplex/zu simpel/unpassend; hoch = punktgenau.' },
    { key: 'immersion', label: 'Immersion / Wirkung', def: 'Zieht der Text hinein, weckt er Gefühl/Bild? Niedrig = lässt kalt; hoch = berührt/fesselt altersgerecht.' },
  ],
};

export interface JudgeScore {
  /** dimKey → 0..10 */
  dimScores: Record<string, number>;
  /** unweighted mean of the dimensions (0..10). */
  blended: number;
  /** short rationale from the judge (transparency). */
  rationale?: string;
}

/** Persisted generation (eval/outputs/generations.jsonl) — basis for re-judging WITHOUT regenerating. */
export interface Generation {
  genId: string;            // stable ID: <usecase>:<model>:<segment>:<sample>:<seed>
  date: string;
  usecase: EvalUseCase;
  segment: string;
  bookType: string;
  model: string;
  provider: string;
  sampleIndex: number;
  text: string;             // the generated output (transcript / concept JSON / section prose)
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  costUsd: number | null;
  error?: string;
}

/** One line in results/eval-history.jsonl (scores — references a generation via genId). */
export interface EvalRecord {
  date: string;
  genId: string;
  usecase: EvalUseCase;
  segment: string;
  bookType: string;
  model: string;
  provider: string;
  judgeModel: string;
  judgeVersion: string;
  rubricVersion: string;
  testSetVersion: string;
  sampleIndex: number;
  dimScores: Record<string, number>;  // 0..10
  blended: number;                     // 0..10
  langtoolErrorsPer1k: number | null;
  rationale?: string;                  // judge rationale (transparency / quality check)
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  costUsd: number | null;
  anchor?: boolean;
  error?: string;
}
