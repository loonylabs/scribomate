/**
 * LanguageTool client — objective grammar/style error count for German
 * section texts. Returns errors per 1000 words (deterministic, no LLM).
 *
 * Expects a local LanguageTool server:
 *   docker run -d -p 8010:8010 erikvl87/languagetool
 *   LANGUAGETOOL_URL=http://localhost:8010/v2/check
 */

const LT_URL = process.env.LANGUAGETOOL_URL || 'http://localhost:8010/v2/check';

export interface LangToolResult {
  errors: number;
  words: number;
  errorsPer1k: number;
}

function countWords(text: string): number {
  const m = text.trim().match(/\S+/g);
  return m ? m.length : 0;
}

/**
 * Checks German text against LanguageTool and returns the error density.
 * Does NOT throw — on a server error it returns `null`, so a missing LT server
 * does not abort the eval run (section grammar then stays empty).
 */
export async function checkGerman(text: string): Promise<LangToolResult | null> {
  const words = countWords(text);
  if (words === 0) return { errors: 0, words: 0, errorsPer1k: 0 };

  const body = new URLSearchParams({
    text,
    language: 'de-DE',
    // Keep only real grammar/spelling — no style/typography picks,
    // which produce noise on creative prose (e.g. WHITESPACE_RULE).
    disabledCategories: 'TYPOGRAPHY,REDUNDANCY,STYLE',
  });

  try {
    const res = await fetch(LT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { matches?: unknown[] };
    const errors = Array.isArray(data.matches) ? data.matches.length : 0;
    return { errors, words, errorsPer1k: (errors / words) * 1000 };
  } catch {
    return null;
  }
}
