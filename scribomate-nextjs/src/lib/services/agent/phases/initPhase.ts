/**
 * Init Phase — Creates or populates the book in the database.
 *
 * When bookId is pre-set (from mode-selection page), skips book creation
 * and only populates book_data with agent config.
 * When bookId is not set, creates a new book (original behavior).
 *
 * @since AI Agent v1.0 (Story 1: Agent Foundation)
 * @modified Story 6 — Accept pre-existing bookId
 * @modified Shared Persistence Layer — uses BookDataRepository
 */

import type { AgentPipelineState, AgentConfig } from '../agent.types';
import { createExportServiceClient } from '@/lib/services/exports/ExportJobOrchestrator';
import { createBookDataRepository } from '@/repositories/book-data.repository';
import { logger } from '@/lib/logging';

export async function initPhase(
  state: AgentPipelineState,
  config: AgentConfig
): Promise<Record<string, unknown>> {
  const supabase = createExportServiceClient();
  const bookDataRepo = createBookDataRepository(supabase);

  // Mode-aware creationMode: match manual flow for consistency
  // whiteboard-story → 'whiteboard' (same as manual whiteboard entry)
  // book-creator → 'agent' (agent-driven wizard pipeline)
  // EXCEPT: if a previous step (e.g. Story-Spark's sparkSeedDispatch) already
  // marked the book as 'spark', preserve that marker so the UI can still
  // recognise it as a Spark book post-pipeline.
  const defaultCreationMode = config.mode === 'whiteboard-story' ? 'whiteboard' : 'agent';

  // If bookId is already set (from mode-selection page), populate book_data only
  if (state.bookId) {
    logger.info('[Agent][init] Book already exists, populating book_data', {
      context: 'agent',
      metadata: { bookId: state.bookId, concept: config.concept },
    });

    // Read current creationMode so feature-specific markers like 'spark' /
    // 'mira' survive the pipeline run. The Mira route (/api/mira-cards/{tonight,
    // builder}/initiate) persists creationMode='mira' before proxying to the
    // pipeline — without this preservation the init phase would clobber it
    // back to 'whiteboard-story', breaking Mira-book identification in
    // Buchdetail / Reader / Analytics. Defensive: any failure falls back to default.
    let creationMode = defaultCreationMode;
    try {
      const { data: existing } = await supabase
        .from('cnt_books')
        .select('book_data')
        .eq('id', state.bookId)
        .single();
      const currentMode = (existing?.book_data as { book?: { creationMode?: string } } | null)
        ?.book?.creationMode;
      if (currentMode === 'spark' || currentMode === 'mira') {
        creationMode = currentMode;
      }
    } catch (err) {
      logger.warn('[Agent][init] Failed to read existing creationMode; using default', {
        context: 'agent',
        error: String(err),
        metadata: { bookId: state.bookId, defaultCreationMode },
      });
    }

    await bookDataRepo.updateTitle(state.bookId, config.concept.substring(0, 100));
    await bookDataRepo.initializeBookData(state.bookId, {
      language: config.language,
      bookType: config.bookType,
      creationMode,
      agentMetadata: {
        generated: true,
        concept: config.concept,
      },
    });

    logger.info('[Agent][init] Book data populated', {
      context: 'agent',
      metadata: { bookId: state.bookId },
    });

    return { bookId: state.bookId, preExisting: true };
  }

  // Original behavior: create new book (raw INSERT — no BookRepository needed for this single op)
  logger.info('[Agent][init] Creating book in database', {
    context: 'agent',
    metadata: { concept: config.concept, language: config.language, bookType: config.bookType },
  });

  const { data: book, error } = await supabase
    .from('cnt_books')
    .insert({
      user_id: state.userId,
      title: config.concept.substring(0, 100),
      book_data: {
        book: {
          language: config.language,
          bookType: config.bookType,
          creationMode: 'agent',
        },
        _meta: {
          version: '3.0',
          saveTime: new Date().toISOString(),
          saveCount: 1,
          currentMode: 'book',
        },
        _agent: {
          generated: true,
          concept: config.concept,
        },
      },
    })
    .select('id')
    .single();

  if (error || !book) {
    throw new Error(`Failed to create book: ${error?.message ?? 'Unknown error'}`);
  }

  // Store bookId in pipeline state (mutable — runner handles this)
  state.bookId = book.id;

  logger.info('[Agent][init] Book created', {
    context: 'agent',
    metadata: { bookId: book.id },
  });

  return { bookId: book.id };
}
