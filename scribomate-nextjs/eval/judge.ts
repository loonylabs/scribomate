/**
 * LLM-as-a-judge — grades a use-case output in absolute terms (0–10 per dimension).
 *
 * Each use case has its own context-rich system message (role + WHAT is graded +
 * scale + rules). The user message supplies the SEGMENT YARDSTICK by reusing the
 * EXISTING age/book-type guidance of the generators — so the judge grades against
 * the same yardstick the texts were produced with.
 *
 * Primary judge = Gemini 3.5 Flash (native Vertex); secondary (Claude via Requesty)
 * only for Gemini candidates, against self-bias.
 */
import { llmService, LLMProvider } from '@loonylabs/llm-middleware';
import { JUDGE, type EvalUseCase } from './config';
import { RUBRICS, USECASE_CONTEXT, SCALE_GUIDE, type JudgeScore } from './types';
import { BookType } from '@/shared/config/book-types.config';
import { getConceptAgeGuidanceDe } from '@/lib/ai/prompts/de/whiteboard/concept-age-guidance';
import { critiquePromptsDe } from '@/lib/ai/prompts/de/section-creator/critique.prompts';

function providerEnum(p: 'vertex' | 'requesty'): LLMProvider {
  return p === 'vertex' ? LLMProvider.VERTEX_AI : LLMProvider.REQUESTY;
}

export interface JudgeContext {
  segmentLabel: string;
  ageTarget: string;
  bookType: string;
}

// Eval segment age → age-guidance band of the generators (same yardstick).
const AGE_BAND: Record<string, string> = { '3-6': '4-6', '7-9': '7-8', '10-13': '9-11' };

/** The grading yardstick for this segment — reused from the real generator prompts. */
function segmentGuidance(ctx: JudgeContext): string {
  if (ctx.bookType === BookType.ChildrensBook) return getConceptAgeGuidanceDe(AGE_BAND[ctx.ageTarget]).trim();
  if (ctx.bookType === BookType.YoungAdult) return critiquePromptsDe.bookTypeGuidance?.[BookType.YoungAdult]?.trim() ?? '';
  if (ctx.bookType === BookType.Novel) return critiquePromptsDe.bookTypeGuidance?.[BookType.Novel]?.trim() ?? '';
  return '';
}

function systemMessage(usecase: EvalUseCase): string {
  return [
    'Du bist eine erfahrene, kritische Verlags-Lektorin für deutschsprachige Kinder-, Jugend- und Belletristik-Literatur.',
    '',
    USECASE_CONTEXT[usecase],
    '',
    SCALE_GUIDE,
    '',
    'REGELN:',
    '- Bewerte AUSSCHLIESSLICH den markierten Text, gemessen am genannten Zielalter/Segment.',
    '- Ignoriere die LÄNGE (kürzer ist nicht schlechter, länger nicht besser).',
    '- Unterscheide klar — vergib NICHT reflexhaft 9–10; begründe streng am Segment-Maßstab.',
    '- Antworte NUR mit reinem JSON (ohne Markdown-Fences), Format:',
    '  {"dimScores":{"<key>":<0-10 ganze Zahl>,...},"rationale":"<1-2 Sätze: was trägt, was schwächt>"}',
  ].join('\n');
}

function userMessage(usecase: EvalUseCase, ctx: JudgeContext, output: string): string {
  const dims = RUBRICS[usecase].map((d) => `- "${d.key}" (${d.label}): ${d.def}`).join('\n');
  return [
    `ZIEL-SEGMENT: ${ctx.segmentLabel} — Booktype ${ctx.bookType}, Zielalter ${ctx.ageTarget}.`,
    '',
    'MASSSTAB FÜR DIESES SEGMENT (so SOLL eine Geschichte für dieses Alter sein — bewerte dagegen):',
    segmentGuidance(ctx),
    '',
    'BEWERTE DIESE DIMENSIONEN (jeweils 0–10):',
    dims,
    '',
    '────────── ZU BEWERTENDER TEXT ──────────',
    output,
    '────────── ENDE ──────────',
    '',
    'Liefere für JEDE Dimension einen 0–10-Score + eine knappe rationale — als reines JSON.',
  ].join('\n');
}

function parseScores(usecase: EvalUseCase, content: string): JudgeScore {
  let clean = content.trim();
  if (clean.startsWith('```json')) clean = clean.slice(7);
  if (clean.startsWith('```')) clean = clean.slice(3);
  if (clean.endsWith('```')) clean = clean.slice(0, -3);
  const parsed = JSON.parse(clean.trim()) as { dimScores?: Record<string, number>; rationale?: string };

  const dimScores: Record<string, number> = {};
  for (const dim of RUBRICS[usecase]) {
    const raw = Number(parsed.dimScores?.[dim.key]);
    if (!Number.isFinite(raw)) throw new Error(`Judge fehlt Dimension "${dim.key}"`);
    dimScores[dim.key] = Math.min(10, Math.max(0, Math.round(raw)));
  }
  const vals = Object.values(dimScores);
  const blended = vals.reduce((a, b) => a + b, 0) / vals.length;
  return { dimScores, blended, rationale: parsed.rationale };
}

/** Grades `output`. `useSecondary=true` → Claude second judge (for Gemini candidates). */
export async function judge(
  usecase: EvalUseCase,
  output: string,
  ctx: JudgeContext,
  useSecondary = false,
): Promise<{ score: JudgeScore; judgeLabel: string }> {
  const j = useSecondary ? JUDGE.secondaryForGemini : JUDGE.primary;
  const res = await llmService.callWithSystemMessage(userMessage(usecase, ctx, output), systemMessage(usecase), {
    provider: providerEnum(j.provider),
    model: j.model,
    temperature: 0,
    maxTokens: 1500,
    reasoningEffort: 'none',
    ...(j.provider === 'vertex' ? { region: 'eu' } : {}),
  });
  const content = res?.message?.content ?? '';
  if (!content) throw new Error(`Judge ${j.label} lieferte leere Antwort`);
  return { score: parseScores(usecase, content), judgeLabel: j.label };
}
