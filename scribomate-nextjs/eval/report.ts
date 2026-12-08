/**
 * Eval report — aggregates results/eval-history.jsonl into results/leaderboard.md.
 * Per use case: ranking by mean score, quality per €, segment breakdown.
 * Anchor records serve only the drift check (not part of the ranking).
 *
 * Run: `npm run eval:report` (reads the JSONL, writes the Markdown).
 */
import { promises as fs } from 'fs';
import path from 'path';
import { EVAL_USECASES, ANCHOR_DRIFT_THRESHOLD, RUBRIC_VERSION, CANDIDATES, type EvalUseCase } from './config';
import { RUBRICS, type EvalRecord } from './types';

/** Models that work ONLY with reasoning (mandatory reasoning tokens → included in cost). */
const REASONING_REQUIRED = new Set(CANDIDATES.filter((c) => c.reasoningRequired).map((c) => c.id));
/** Candidates declared as reasoning models (config flag) → 🧠 marker. */
const REASONING = new Set(CANDIDATES.filter((c) => c.reasoning).map((c) => c.id));
/** Models excluded for product/cost reasons (id → reason). Marked in the leaderboard. */
const EXCLUDED = new Map(CANDIDATES.filter((c) => c.excludedReason).map((c) => [c.id, c.excludedReason!]));

const RESULTS_DIR = path.join(process.cwd(), 'eval', 'results');
const HISTORY = path.join(RESULTS_DIR, 'eval-history.jsonl');
const OUT = path.join(RESULTS_DIR, 'leaderboard.md');

function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}
function fmt(n: number, d = 2): string {
  return Number.isFinite(n) ? n.toFixed(d) : '–';
}

async function readRecords(): Promise<EvalRecord[]> {
  let raw: string;
  try {
    raw = await fs.readFile(HISTORY, 'utf8');
  } catch {
    return [];
  }
  return raw
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as EvalRecord);
}

/** Group key: one entry per (usecase, model). */
function aggregate(records: EvalRecord[], usecase: EvalUseCase) {
  // Only records of the current rubric version (scale/prompt change ⇒ do not mix).
  const filtered = records.filter((r) => r.usecase === usecase && r.rubricVersion === RUBRIC_VERSION && !r.anchor && !r.error);
  // Dedupe per genId — the NEWEST judge pass wins (a re-judge replaces the old score).
  const byGen = new Map<string, EvalRecord>();
  for (const r of filtered) byGen.set(r.genId, r);
  const rows = [...byGen.values()];
  const byModel = new Map<string, EvalRecord[]>();
  for (const r of rows) {
    if (!byModel.has(r.model)) byModel.set(r.model, []);
    byModel.get(r.model)!.push(r);
  }
  return [...byModel.entries()].map(([model, rs]) => {
    const blended = mean(rs.map((r) => r.blended));
    const costs = rs.map((r) => r.costUsd).filter((c): c is number => c != null);
    const avgCost = costs.length ? mean(costs) : null;
    const qualityPerDollar = avgCost && avgCost > 0 ? blended / avgCost : null;
    const avgOutTokens = mean(rs.map((r) => r.outputTokens));
    const avgReasoningTokens = mean(rs.map((r) => r.reasoningTokens ?? 0));
    const lt = rs.map((r) => r.langtoolErrorsPer1k).filter((x): x is number => x != null);
    const dimMeans: Record<string, number> = {};
    for (const dim of RUBRICS[usecase]) {
      dimMeans[dim.key] = mean(rs.map((r) => r.dimScores[dim.key] ?? 0));
    }
    // Segment breakdown: mean score per segment
    const segs = new Map<string, number[]>();
    for (const r of rs) {
      if (!segs.has(r.segment)) segs.set(r.segment, []);
      segs.get(r.segment)!.push(r.blended);
    }
    const segScores = [...segs.entries()].map(([seg, xs]) => `${seg}: ${fmt(mean(xs))}`).join(' · ');
    return {
      model, provider: rs[0].provider, blended, avgCost, qualityPerDollar, avgOutTokens, avgReasoningTokens,
      reasoning: REASONING.has(model), reasoningRequired: REASONING_REQUIRED.has(model),
      langtool: lt.length ? mean(lt) : null, dimMeans, segScores, n: rs.length,
    };
  }).sort((a, b) => b.blended - a.blended);
}

function driftReport(records: EvalRecord[]): string {
  const anchors = records.filter((r) => r.anchor && !r.error);
  if (!anchors.length) return '_Kein Anker-Set vorhanden._';
  const byKey = new Map<string, number[]>();
  for (const a of anchors) {
    const k = `${a.usecase}/${a.segment}/${a.model}`;
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k)!.push(a.blended);
  }
  const lines: string[] = [];
  for (const [k, xs] of byKey) {
    const range = Math.max(...xs) - Math.min(...xs);
    const flag = range > ANCHOR_DRIFT_THRESHOLD ? ' ⚠️ DRIFT' : '';
    lines.push(`- ${k}: Spanne ${fmt(range)} (n=${xs.length})${flag}`);
  }
  return lines.join('\n');
}

export async function generateReport() {
  const records = await readRecords();
  if (!records.length) {
    console.log(`Keine Records in ${HISTORY}. Erst \`npm run eval:run\` ausführen.`);
    return;
  }
  const meta = records[records.length - 1];
  const out: string[] = [
    '# Eval-Leaderboard',
    '',
    `Judge: \`${meta.judgeModel}\` (${meta.judgeVersion}) · Rubrik ${meta.rubricVersion} · Test-Set ${meta.testSetVersion}`,
    `Records: ${records.length}`,
    '',
    '> Score = Ø der Rubrik-Dimensionen (0–10). „Q/€" = Score ÷ Ø-Kosten (USD) — höher = mehr Qualität pro Dollar.',
    '>',
    '> 🧠 = Modell erzeugt Reasoning-Tokens · 🧠⁺ = Reasoning **zwingend** (nicht abschaltbar → Kostentreiber).',
    '> Hinweis: Gemini-Flash reasont **per Default** (auch ohne Konfig-Flag) → bekommt ebenfalls 🧠.',
    '> Praktisch reasonen hier fast alle Modelle; der echte Unterschied steckt in der „Ø Rsn-Tok"-Höhe.',
    '>',
    '> Kosten sind reasoning-fair: Reasoning-Tokens zählen zum **Output-Preis**.',
    '> „Ø Out-Tok" = sichtbarer Output. „Ø Rsn-Tok" = Reasoning-Tokens (separat).',
    '> `↳out` = Provider faltet Reasoning in den Output (alles außer Vertex/Azure) → nicht separat messbar;',
    '> deren „Ø Out-Tok" enthält das Reasoning bereits. Gesamt-Output-Kosten = Out + Rsn.',
    '',
  ];

  for (const uc of EVAL_USECASES) {
    const agg = aggregate(records, uc);
    if (!agg.length) continue;
    out.push(`## ${uc}`, '');
    out.push('| Modell | Provider | 🧠 | Score | Q/€ | Ø-Kosten $ | Ø Out-Tok | Ø Rsn-Tok | LT-Fehler/1k | n |');
    out.push('|---|---|---|---|---|---|---|---|---|---|');
    for (const a of agg) {
      const separable = a.provider === 'vertex' || a.provider === 'azure';
      // 🧠 = model ACTUALLY reasons: separately reported Rsn-Tok (Vertex/Azure) OR declared as a
      // reasoning model on a fold provider (Rsn sits inside the output). 🧠⁺ = reasoning
      // MANDATORY/cannot be switched off. This keeps the marker consistent with the Rsn-Tok column
      // (Gemini Flash reasons by default → gets 🧠 even though reasoning:false is configured).
      const reasons = a.avgReasoningTokens >= 1 || (a.reasoning && !separable);
      const brain = a.reasoningRequired ? '🧠⁺' : reasons ? '🧠' : '–';
      // Rsn-Tok: only Vertex/Azure report reasoning separately; otherwise folded into Out-Tok ⇒ "↳out".
      const rsn = a.avgReasoningTokens >= 1 ? Math.round(a.avgReasoningTokens).toString() : (a.reasoning && !separable ? '↳out' : '–');
      out.push(
        `| ${a.model}${EXCLUDED.has(a.model) ? ' ⛔' : ''} | ${a.provider} | ${brain} | ${fmt(a.blended)} | ${a.qualityPerDollar != null ? fmt(a.qualityPerDollar, 1) : '–'} | ${a.avgCost != null ? fmt(a.avgCost, 5) : '–'} | ${a.avgOutTokens ? Math.round(a.avgOutTokens) : '–'} | ${rsn} | ${a.langtool != null ? fmt(a.langtool, 1) : '–'} | ${a.n} |`,
      );
    }
    out.push('', '**Segment-Breakdown (Ø-Score):**', '');
    for (const a of agg) out.push(`- ${a.model} — ${a.segScores}`);
    out.push('');
  }

  // Excluded models (no longer tested) — documents the decision
  // even without run data. ⛔ in the tables above marks models with old data.
  out.push('## Ausgeschlossen (⛔ — nicht weiter getestet)', '');
  if (EXCLUDED.size) {
    out.push('| Modell | Provider | Grund |', '|---|---|---|');
    for (const c of CANDIDATES.filter((c) => c.excludedReason)) {
      out.push(`| ${c.id} | ${c.provider} | ${c.excludedReason} |`);
    }
  } else {
    out.push('_Keine._');
  }
  out.push('');

  out.push('## Drift-Check (Anker-Set)', '', driftReport(records), '');

  await fs.mkdir(RESULTS_DIR, { recursive: true });
  await fs.writeFile(OUT, out.join('\n'), 'utf8');
  console.log(`Leaderboard geschrieben: ${OUT}`);
}

if (process.env.EVAL_RUN === '1') {
  generateReport().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
}
