/**
 * Agent Conversation Builder
 *
 * Builds the initial "user" message that starts the whiteboard conversation
 * and splits a "history-ending-in-user-msg" into the (userMessage, priorHistory)
 * shape that `adaptiveIdeationUseCase` expects.
 *
 * @since AI Agent v1.0 (Whiteboard Story Mode)
 */

import type { ConversationMessage } from '@/shared/types/whiteboard.types';

/**
 * Build the initial "user" message that starts the whiteboard conversation.
 * Introduces the book concept and invites the AI to brainstorm.
 */
export function buildInitialMessage(concept: string, language: 'de' | 'en'): string {
  if (language === 'de') {
    return (
      `Ich habe eine Idee fuer ein Kinderbuch und moechte mit dir brainstormen. ` +
      `Hier ist mein Konzept: ${concept}\n\n` +
      `Was haeltst du davon? Hast du Ideen, wie wir die Figuren und die Welt gestalten koennten?`
    );
  }
  return (
    `I have an idea for a children's book and I'd like to brainstorm with you. ` +
    `Here's my concept: ${concept}\n\n` +
    `What do you think? Do you have ideas for how we could develop the characters and world?`
  );
}

/**
 * Split a conversation history ending in the user's CURRENT turn into the
 * shape `adaptiveIdeationUseCase.execute` expects:
 *
 *   - `userMessage`   = the current turn the LLM should respond to
 *   - `priorHistory`  = everything before it
 *
 * Without this split, the prompt builder emits the same user message twice
 * (once inside BISHERIGE KONVERSATION, once as AKTUELLE NACHRICHT) — wasting
 * tokens and confusing the LLM with a `*Baue auf...*` directive that has no
 * prior turns to build on.
 */
export function extractCurrentTurn(
  history: ConversationMessage[],
): { userMessage: string; priorHistory: ConversationMessage[] } {
  if (history.length === 0) {
    throw new Error('extractCurrentTurn: empty history');
  }
  const last = history[history.length - 1];
  if (last.role !== 'user') {
    throw new Error(
      `extractCurrentTurn: expected user message at tail, got ${last.role}`,
    );
  }
  return {
    userMessage: last.content,
    priorHistory: history.slice(0, -1),
  };
}
