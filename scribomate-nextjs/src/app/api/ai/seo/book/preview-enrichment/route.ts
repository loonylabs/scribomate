/**
 * GET /api/ai/seo/book/preview-enrichment
 *
 * Non-destructive preview of what `enrichSeoPromptKeywords` would
 * feed into the SEO LLM for a given book. Used by the Transparenz-
 * Panel in the Export Studio so users can see — BEFORE they click
 * "Generate SEO" — which keywords will be treated as mandatory and
 * which will be suggested.
 *
 * Read-only. No LLM calls, no credit consumption, no writes.
 *
 * Query params:
 *   - bookId (uuid, required)
 *   - contentType ('video' | 'audio' | 'book', optional — falls back
 *                  to the user's stored lens, then to 'video')
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { handleAPIError } from '@/lib/api';
import { logger } from '@/lib/logging';
import { z } from 'zod';
import { enrichSeoPromptKeywords } from '@/lib/keyword-intelligence/enrichment';
import { contentTypeLensSchema } from '@/lib/api/schemas/keyword-intelligence.schema';
import type { ContentTypeLens, KeywordLanguage } from '@/lib/keyword-intelligence/types';
import type { ScribomateBookData, SeoKeywordSelection } from '@/types/ScribomateBookData';

const querySchema = z.object({
  bookId: z.string().uuid(),
  contentType: contentTypeLensSchema.optional(),
});

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const sp = new URL(request.url).searchParams;
    const parsed = querySchema.safeParse({
      bookId: sp.get('bookId'),
      contentType: sp.get('contentType') ?? undefined,
    });

    if (!parsed.success) {
      // Fail soft — the Transparenz-Panel should never flash a 4xx
      // error at the user for a partially-typed URL.
      return NextResponse.json({ mandatory: [], suggested: [] });
    }

    // Load the book metadata we need for the lookup.
    const { data: book, error } = await supabase
      .from('cnt_books')
      .select('title, book_data')
      .eq('id', parsed.data.bookId)
      .eq('user_id', user.id)
      .single() as {
        data: { title: string; book_data: ScribomateBookData | null } | null;
        error: unknown;
      };

    if (error || !book) {
      return NextResponse.json({ error: 'Book not found' }, { status: 404 });
    }

    const bookDataFull = (book.book_data ?? {}) as ScribomateBookData;
    const bookData = bookDataFull.book ?? {};
    const userKeywords = bookData.seoKeywords as SeoKeywordSelection | undefined;
    const language = ((bookData.language ?? 'de') as KeywordLanguage);

    // Derivation order: explicit query param > stored lens on seoKeywords > 'video'.
    const contentType: ContentTypeLens =
      parsed.data.contentType ?? userKeywords?.contentType ?? 'video';

    const genreStr =
      [bookData.genre?.name, bookData.genre?.description].filter(Boolean).join(' — ') || undefined;
    const audienceStr =
      [bookData.audience?.name, bookData.audience?.description]
        .filter(Boolean)
        .join(' — ') || undefined;

    const enrichment = await enrichSeoPromptKeywords({
      bookTitle: book.title,
      genre: genreStr,
      audience: audienceStr,
      userKeywords,
      contentType,
      language,
    });

    return NextResponse.json({
      mandatory: enrichment.mandatory,
      suggested: enrichment.suggested,
      contentType,
    });
  } catch (error) {
    logger.error('[seo/preview-enrichment] failed', {
      context: 'api/ai/seo/book/preview-enrichment',
      metadata: { error: String(error) },
    });
    return handleAPIError(error, {
      routeName: 'ai/seo/book/preview-enrichment',
      apiPath: 'GET /api/ai/seo/book/preview-enrichment',
    });
  }
}
