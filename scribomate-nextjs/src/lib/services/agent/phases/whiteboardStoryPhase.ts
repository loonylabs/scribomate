/**
 * Whiteboard Story Phase
 *
 * Agent conducts a strategic conversation with the Whiteboard AI,
 * then extracts a story concept from the conversation. This replaces
 * the 8-step Book Creator flow with a simpler conversational approach.
 *
 * Maintains full consistency with the manual whiteboard flow by creating
 * and updating a sess_whiteboard session row via the repository — same
 * code path as the WhiteboardSessionContext in the frontend.
 *
 * Flow:
 * 1. Create sess_whiteboard session (like manual whiteboard entry)
 * 2. Generate initial user message from concept
 * 3. Loop: AI response → update session → reflection → next user message (3-8 rounds)
 * 4. Early exit when readinessScore >= 0.7 (minimum 2 rounds)
 * 5. Extract concept via generateStoryConceptUseCase
 * 6. Finalize session (isComplete: true) + save concept to book_data
 *
 * @since AI Agent v1.0 (Story 7: Whiteboard Story Mode)
 * @modified Shared Persistence Layer — uses BookDataRepository + injected whiteboard session repo
 */

import type { AgentPipelineState, AgentConfig } from '../agent.types';
import { createExportServiceClient } from '@/lib/services/exports/ExportJobOrchestrator';
import { runAgentLLMCall } from './helpers/agentQuotaTracking';
import { buildInitialMessage, extractCurrentTurn } from './helpers/agentConversationBuilder';
import { adaptiveIdeationUseCase } from '@/usecases/ai-usecases/whiteboard/adaptive-ideation.usecase';
import { generateWhiteboardStoryConceptUseCase } from '@/usecases/ai-usecases/whiteboard/generate-story-concept.usecase';
import { conversationReflectionUseCase } from '@/usecases/ai-usecases/agent/ConversationReflectionUseCase';
import { createWhiteboardSessionRepository } from '@/repositories/whiteboard-session.repository';
import { createBookDataRepository } from '@/repositories/book-data.repository';
import { ensureBookHasWorld } from '@/lib/services/entities/ensureBookHasWorld';
import { extractCharacterPersonaUseCase } from '@/usecases/ai-usecases/character/extract-character-persona.usecase';
import { upsertCharacterPersonaData } from '@/lib/services/entities/upsertCharacterDomain';
import { coerceGender } from '@/lib/api/schemas/entity.schemas';
import type { ConversationMessage, WhiteboardSessionState } from '@/shared/types/whiteboard.types';
import { logger } from '@/lib/logging';
import { resolveUseCaseOverrides } from '../shared/resolveUseCaseOverrides';
import { updateAgentSubPhase } from '../shared/pipelineJobHelpers';
import { reconcileActualSectionCount } from '@/lib/services/jobs/jobHelpers';

/**
 * Whiteboard Story Phase — conversation simulation + concept extraction.
 *
 * Creates and maintains a sess_whiteboard row throughout the phase,
 * mirroring the manual whiteboard flow for full data consistency.
 */
export async function whiteboardStoryPhase(
  state: AgentPipelineState,
  config: AgentConfig
): Promise<Record<string, unknown>> {
  const bookId = state.bookId!;
  const supabase = createExportServiceClient();
  const bookDataRepo = createBookDataRepository(supabase);
  // Pass service client to whiteboard session repo — fixes latent cookie bug
  const repository = createWhiteboardSessionRepository(supabase);

  // ===== STEP 0: LOAD OR CREATE WHITEBOARD SESSION =====
  // Reuse existing user session if one exists (avoids duplicate sessions per book)
  const now = new Date().toISOString();
  const existingSession = await repository.loadByBookId(bookId, state.userId);

  let sessionState: WhiteboardSessionState;

  if (existingSession) {
    // Reuse existing session — update it for agent use.
    //
    // Mode-dependent handling of conversation state:
    // - story-only: PRESERVE the user's existing conversation — the pipeline's
    //   job is to generate a story FROM that conversation, so wiping it would
    //   both destroy user work and leave the repo-persisted session empty
    //   (the local `conversationHistory` variable read later in this function
    //    never makes it back into sessionState).
    // - full / dialog-only: CLEAR — these modes start a fresh agent-run
    //   (UI button label is "Neu starten"), so the prior conversation is
    //   intentionally replaced.
    const preserveConversation = config.pipelineMode === 'story-only';
    sessionState = {
      ...existingSession,
      entryStrategy: 'dialog',
      bookLanguage: config.language,
      conversationHistory: preserveConversation
        ? (existingSession.conversationHistory ?? [])
        : [],
      smartOptions: preserveConversation
        ? (existingSession.smartOptions ?? [])
        : [],
      readinessScore: preserveConversation
        ? (existingSession.readinessScore ?? 0)
        : 0,
      messagesSinceTopicSwitch: 0,
      currentPhase: 'phase1',
      lastSavedAt: now,
      isComplete: false,
    };
    logger.info('[Agent][story] Reusing existing whiteboard session', {
      context: 'agent',
      metadata: { sessionId: existingSession.sessionId, bookId },
    });
  } else {
    // Create new session (no user session exists)
    sessionState = {
      sessionId: `agent-${bookId}`,
      linkedBookId: bookId,
      context: {},
      entryStrategy: 'dialog',
      bookLanguage: config.language,
      conversationHistory: [],
      smartOptions: [],
      messagesSinceTopicSwitch: 0,
      readinessScore: 0,
      currentPhase: 'phase1',
      startedAt: now,
      lastSavedAt: now,
      isComplete: false,
    };
    logger.info('[Agent][story] Creating new whiteboard session', {
      context: 'agent',
      metadata: { sessionId: sessionState.sessionId, bookId },
    });
  }

  await repository.saveSession(sessionState, state.userId, bookId);

  let conversationHistory: ConversationMessage[] = [];
  let finalReadinessScore = 0;

  if (config.pipelineMode === 'story-only') {
    // ===== STEP 1 (STORY-ONLY): USE EXISTING SESSION CONVERSATION =====
    // Skip conversation simulation — use whatever conversation is already in the session.
    // This mode is triggered after a prior dialog-only run.
    if (!existingSession?.conversationHistory?.length) {
      throw new Error(
        'story-only mode requires existing conversation history. Run dialog-only mode first.'
      );
    }
    conversationHistory = existingSession.conversationHistory;
    finalReadinessScore = existingSession.readinessScore ?? 0;
    logger.info('[Agent][story] story-only mode — using existing conversation', {
      context: 'agent',
      metadata: { messages: conversationHistory.length, readiness: finalReadinessScore, bookId },
    });
  } else {
    // ===== STEP 1 (FULL / DIALOG-ONLY): CONVERSATION SIMULATION =====
    logger.info('[Agent][story] Starting whiteboard conversation', {
      context: 'agent',
      metadata: { rounds: config.conversationRounds, bookId },
    });

    // Generate initial user message from concept
    const initialMessage = buildInitialMessage(config.concept, config.language);
    conversationHistory.push({
      role: 'user',
      content: initialMessage,
      timestamp: new Date().toISOString(),
    });

    let messagesSinceTopicSwitch = 0;

    for (let round = 1; round <= config.conversationRounds; round++) {
      await updateAgentSubPhase(
        state,
        'story',
        'conversation',
        Math.round((round / config.conversationRounds) * 25) + 5,
      );

      // `adaptiveIdeationUseCase` treats `userMessage` as the CURRENT turn
      // and `conversationHistory` as PRIOR turns. Without the split below
      // the last user message ends up in BOTH slots, producing a prompt
      // where BISHERIGE KONVERSATION duplicates AKTUELLE NACHRICHT.
      const { userMessage: lastUserMessage, priorHistory } =
        extractCurrentTurn(conversationHistory);

      const chatOverrides = await resolveUseCaseOverrides(config, 'whiteboard-chat');

      // 1a. Get Whiteboard AI response
      // Pipeline runs the AI-to-AI conversation — smartOptions are never rendered
      // in this path, so we use mode='light' to skip the smartOptions slot-rules
      // block (~1 000 input + ~50 output tokens saved per turn).
      const aiResponse = await runAgentLLMCall(
        state,
        {
          useCase: 'whiteboard-chat',
          operationKey: 'whiteboard-story/conversation',
          module: 'Whiteboard',
          action: 'Chatphase Create',
          // Pin the resolved model so spawnLLMJob's worst-case
          // calculation matches the model the LLM call actually uses.
          model: chatOverrides.model,
        },
        () =>
          adaptiveIdeationUseCase.execute({
            userMessage: lastUserMessage,
            context: {},
            conversationHistory: priorHistory,
            ...chatOverrides,
            bookLanguage: config.language,
            bookType: config.bookType,
            targetAgeGroup: config.targetAgeGroup,
            showTopicSwitch: false,
            mode: 'light',
            prompt: lastUserMessage,
          }),
      );

      finalReadinessScore = aiResponse.response.readinessScore;
      messagesSinceTopicSwitch++;

      conversationHistory.push({
        role: 'assistant',
        content: aiResponse.response.assistantMessage,
        timestamp: new Date().toISOString(),
        metadata: {
          smartOptions: aiResponse.response.smartOptions,
          readinessScore: aiResponse.response.readinessScore,
        },
      });

      // Update session after each round — mirrors useWhiteboardConversation.sendMessage()
      sessionState.conversationHistory = [...conversationHistory];
      sessionState.smartOptions = aiResponse.response.smartOptions || [];
      sessionState.readinessScore = aiResponse.response.readinessScore;
      sessionState.messagesSinceTopicSwitch = messagesSinceTopicSwitch;
      sessionState.lastSavedAt = new Date().toISOString();

      await repository.saveSession(sessionState, state.userId, bookId);

      logger.info(
        `[Agent][story] Conversation round ${round}/${config.conversationRounds} — ` +
          `readiness: ${aiResponse.response.readinessScore.toFixed(2)}`,
        { context: 'agent' }
      );

      // Early exit if user-defined readiness threshold is reached (minimum 2 rounds)
      if (config.targetReadinessScore != null && round >= 2) {
        const thresholdDecimal = config.targetReadinessScore / 100;
        if (aiResponse.response.readinessScore >= thresholdDecimal) {
          logger.info(
            `[Agent][story] Target readiness ${config.targetReadinessScore}% reached ` +
              `(actual: ${(aiResponse.response.readinessScore * 100).toFixed(0)}%), proceeding`,
            { context: 'agent' }
          );
          break;
        }
      }

      // Last round — don't generate another user message
      if (round === config.conversationRounds) break;

      // 1b. Reflect and generate next user message
      const reflectionOverrides = await resolveUseCaseOverrides(config, 'agent-conversation-reflection');
      const reflection = await runAgentLLMCall(
        state,
        {
          useCase: 'agent-conversation-reflection',
          operationKey: 'whiteboard-story/reflection',
          module: 'Whiteboard',
          action: 'Chatphase Create',
          model: reflectionOverrides.model,
        },
        () =>
          conversationReflectionUseCase.execute({
            prompt: {
              conversationHistory,
              concept: config.concept,
              roundNumber: round,
              totalRounds: config.conversationRounds,
              readinessScore: aiResponse.response.readinessScore,
              bookType: config.bookType,
            },
            bookLanguage: config.language,
            ...reflectionOverrides,
          }),
      );

      conversationHistory.push({
        role: 'user',
        content: reflection.nextMessage,
        timestamp: new Date().toISOString(),
      });

      // Update session with new user message
      sessionState.conversationHistory = [...conversationHistory];
      sessionState.lastSavedAt = new Date().toISOString();
      await repository.saveSession(sessionState, state.userId, bookId);

      logger.info(
        `[Agent][story] Reflection — goal: "${reflection.nextGoal}", ` +
          `covered: [${reflection.coveredTopics.join(', ')}], ` +
          `missing: [${reflection.missingTopics.join(', ')}]`,
        { context: 'agent' }
      );
    }
  }

  const userRounds = conversationHistory.filter((m) => m.role === 'user').length;

  // ===== EARLY RETURN FOR DIALOG-ONLY =====
  if (config.pipelineMode === 'dialog-only') {
    // Do not extract concept — leave session with conversation history for user to review.
    // Mark session as NOT complete so user can continue with story-only mode later.
    sessionState.lastSavedAt = new Date().toISOString();
    await repository.saveSession(sessionState, state.userId, bookId);

    logger.info('[Agent][story] dialog-only mode complete — skipping concept extraction', {
      context: 'agent',
      metadata: { userRounds, finalReadinessScore, bookId },
    });

    return { bookId, conversationRounds: userRounds, finalReadinessScore, plannedSections: 0 };
  }

  // ===== STEP 2: CONCEPT EXTRACTION (FULL + STORY-ONLY) =====
  await updateAgentSubPhase(state, 'story', 'extracting-concept', 35);
  logger.info('[Agent][story] Generating concept from conversation', { context: 'agent' });

  const conceptOverrides = await resolveUseCaseOverrides(config, 'generate-whiteboard-story-concept');
  const conceptResult = await runAgentLLMCall(
    state,
    {
      useCase: 'generate-whiteboard-story-concept',
      operationKey: 'whiteboard-story/generate-concept',
      module: 'Whiteboard',
      action: 'Story Concept Create',
      model: conceptOverrides.model,
    },
    () =>
      generateWhiteboardStoryConceptUseCase.execute({
        prompt: {
          conversationHistory,
          sectionCount: config.sectionCount,
          bookType: config.bookType,
          targetAgeGroup: config.targetAgeGroup,
          dialogDensity: config.dialogDensity,
        },
        bookLanguage: config.language,
        ...conceptOverrides,
      }),
  );

  const concept = conceptResult.concept;
  logger.info(
    `[Agent][story] Concept: "${concept.title}" — ${concept.sections.length} sections planned`,
    { context: 'agent' }
  );

  // ===== STEP 3: SAVE TO BOOK_DATA =====
  // R39: drop mainCharacter / supportingCharacters from the persisted concept
  // shape. The character data is the canonical cnt_entities rows now; the
  // concept block keeps title / genre / plot / setting / narrativeStyle /
  // writingGuidance / sections for the remaining concept-shaped readers.
  // Phase A: the new sub-objects (genre, plot, narrativeStyle, writingGuidance)
  // pass through unchanged — the Section-Writing-Phase reads them directly.
  const {
    mainCharacter: _rr1,
    supportingCharacters: _rr2,
    ...conceptForStorage
  } = concept as unknown as Record<string, unknown> & { mainCharacter?: unknown; supportingCharacters?: unknown };
  void _rr1; void _rr2;

  const whiteboardStoryConfig = {
    sectionCount: config.sectionCount,
    sectionDensity: config.sectionDensity,
    concept: conceptForStorage,
    generatedAt: new Date().toISOString(),
    sourceSessionId: `agent-${bookId}`,
    conversationRounds: conversationHistory.filter((m) => m.role === 'user').length,
  };

  await bookDataRepo.setWhiteboardStoryConfig(bookId, whiteboardStoryConfig, concept.title);

  // Reconcile the section-writing progress counter ("Kapitel schreiben · x/N")
  // with the count the concept-LLM actually produced. Without this, the mapper
  // keeps reading the caller's *hint* off input_config.options.sectionCount
  // and the UI freezes at e.g. `5/5` while a 6th section is still being
  // written. UI-only nicety — failures are logged but never thrown.
  if (state.pipelineId) {
    await reconcileActualSectionCount(supabase, state.pipelineId, concept.sections.length);
  }

  // ===== STEP 3b: PERSONA EXTRACTION (Schema-Split) =====
  // After concept extraction, run the Persona-UseCase to distill vocal-tonal
  // Persona data (traits, speakingStyle) and a rich Story-Domain description
  // into cnt_entities. Concept's main+supporting characters provide context.
  //
  // This replaces the legacy ensureCharactersFromConcept-direct-write path:
  //   * Persona-UseCase produces richer narrative description (incl. visual
  //     cues in book-language) so Section-Writing has solid character context
  //     even before Visual-extract runs at Advanced-mode-click time.
  //   * Persona-UseCase writes ONLY into data.persona.* + entity-root
  //     description. data.visual.* stays absent until Visual-extract runs.
  //   * Identity hints (gender, species, age, role, isProtagonist) are
  //     applied write-if-leer by upsertCharacterPersonaData.
  try {
    const { worldId } = await ensureBookHasWorld({
      supabase,
      userId: state.userId,
      bookId,
      bookTitle: concept.title,
    });

    // Skip if concept has no characters at all (defensive — shouldn't
    // happen post-concept-generation but guards against edge cases).
    const conceptHasCharacters =
      !!concept.mainCharacter?.name ||
      ((concept.supportingCharacters ?? []).some((c) => c?.name));

    if (conceptHasCharacters) {
      const personaOverrides = await resolveUseCaseOverrides(config, 'extract-character-persona');
      const personaResult = await runAgentLLMCall(
        state,
        {
          useCase: 'extract-character-persona',
          operationKey: 'whiteboard-story/extract-character-persona',
          module: 'Whiteboard',
          action: 'Character Persona Extract',
          model: personaOverrides.model,
        },
        () =>
          extractCharacterPersonaUseCase.execute({
            prompt: '',
            promptInput: {
              storyTitle: concept.title,
              premise: concept.plot.premise,
              sections: concept.sections.map((s) => ({
                title: s.title,
                content: s.outline,
              })),
              mainCharacter: concept.mainCharacter,
              supportingCharacters: concept.supportingCharacters ?? [],
              existingCharacters: [],
              source: 'whiteboard',
            },
            bookLanguage: config.language,
            ...personaOverrides,
          }),
      );

      // Pre-load existing character entities once — passed to every
      // upsertCharacterPersonaData below to avoid N×loadByType.
      const { EntityRepository } = await import('@/repositories/entity.repository');
      const existingEntities = await new EntityRepository(supabase).loadByType(
        worldId,
        state.userId,
        'character',
      );

      for (let i = 0; i < personaResult.parsed.characters.length; i++) {
        const c = personaResult.parsed.characters[i];
        if (!c.name) continue;
        const isProtagonist =
          c.isProtagonist === true || (c.isProtagonist === undefined && i === 0);
        await upsertCharacterPersonaData({
          supabase,
          userId: state.userId,
          worldId,
          bookId,
          name: c.name,
          description: c.description,
          persona: {
            traits: c.traits ?? [],
            speakingStyle: c.speakingStyle,
          },
          identity: {
            gender: coerceGender(c.gender),
            species: c.species,
            age: c.age,
            role: c.role,
            isProtagonist,
          },
          role: isProtagonist ? 'protagonist' : c.role,
          displayOrder: i,
          existingEntities,
        });
      }

      logger.info('[Agent][story] persona extraction persisted', {
        context: 'agent',
        metadata: {
          bookId,
          characterCount: personaResult.parsed.characters.length,
        },
      });
    }
  } catch (error) {
    logger.error('[Agent][story] persona extraction failed', {
      context: 'agent',
      error: error instanceof Error ? error.message : String(error),
      metadata: { bookId },
    });
    // Non-fatal: concept is persisted, Section-Writing still has the
    // concept block + the entities-loader returns an empty list which
    // section-writing tolerates (passes characters: [] to the section UseCase).
  }

  // ===== STEP 4: FINALIZE WHITEBOARD SESSION =====
  // Mark session as complete — mirrors manual flow after story extraction
  sessionState.isComplete = true;
  sessionState.currentPhase = 'complete';
  sessionState.lastSavedAt = new Date().toISOString();
  await repository.saveSession(sessionState, state.userId, bookId);

  logger.info('[Agent][story] Whiteboard session finalized', {
    context: 'agent',
    metadata: { sessionId: sessionState.sessionId, bookId, isComplete: true },
  });

  return {
    bookId,
    conversationRounds: userRounds,
    finalReadinessScore,
    conceptTitle: concept.title,
    plannedSections: concept.sections.length,
  };
}
