/**
 * Unit tests for agentConversationBuilder helpers.
 *
 * Guards the contract between `whiteboardStoryPhase` and
 * `adaptiveIdeationUseCase`:
 *   - `userMessage` carries the CURRENT turn
 *   - `conversationHistory` carries PRIOR turns only
 *
 * Historic bug (May 2026): the phase passed the full history including the
 * last user message AND the last user message as `userMessage`, producing a
 * prompt where BISHERIGE KONVERSATION duplicated the AKTUELLE NACHRICHT.
 * Wasted tokens on every Story Spark + Auto-Pilot round.
 */

import { describe, it, expect } from 'vitest';
import {
  buildInitialMessage,
  extractCurrentTurn,
} from '@/lib/services/agent/phases/helpers/agentConversationBuilder';
import type { ConversationMessage } from '@/shared/types/whiteboard.types';

const mkUser = (content: string): ConversationMessage => ({
  role: 'user',
  content,
  timestamp: '2026-05-18T00:00:00.000Z',
});
const mkAssistant = (content: string): ConversationMessage => ({
  role: 'assistant',
  content,
  timestamp: '2026-05-18T00:00:00.000Z',
});

describe('agentConversationBuilder', () => {
  describe('buildInitialMessage', () => {
    it('emits the German opener with the concept embedded', () => {
      const msg = buildInitialMessage('Ein Drache findet einen Freund', 'de');
      expect(msg).toContain('Ein Drache findet einen Freund');
      expect(msg).toContain('Kinderbuch');
    });

    it('emits the English opener when language=en', () => {
      const msg = buildInitialMessage("A dragon finds a friend", 'en');
      expect(msg).toContain("A dragon finds a friend");
      expect(msg).toContain("children's book");
    });
  });

  describe('extractCurrentTurn', () => {
    it('returns the last entry as userMessage and the rest as priorHistory', () => {
      const history: ConversationMessage[] = [
        mkUser('first user msg'),
        mkAssistant('first assistant msg'),
        mkUser('current user msg'),
      ];
      const { userMessage, priorHistory } = extractCurrentTurn(history);
      expect(userMessage).toBe('current user msg');
      expect(priorHistory).toHaveLength(2);
      expect(priorHistory[0].content).toBe('first user msg');
      expect(priorHistory[1].content).toBe('first assistant msg');
    });

    it('returns empty priorHistory when only the initial user message exists', () => {
      // This is the Round-1 case in whiteboardStoryPhase — exactly the
      // scenario where the historic bug duplicated the initial message
      // across BISHERIGE KONVERSATION + AKTUELLE NACHRICHT.
      const history: ConversationMessage[] = [mkUser('only msg')];
      const { userMessage, priorHistory } = extractCurrentTurn(history);
      expect(userMessage).toBe('only msg');
      expect(priorHistory).toEqual([]);
    });

    it('does NOT mutate the original history array', () => {
      const history: ConversationMessage[] = [
        mkUser('first'),
        mkAssistant('reply'),
        mkUser('current'),
      ];
      const snapshot = [...history];
      extractCurrentTurn(history);
      expect(history).toEqual(snapshot);
    });

    it('throws when the history is empty', () => {
      expect(() => extractCurrentTurn([])).toThrow(/empty history/i);
    });

    it('throws when the last entry is an assistant message (caller contract)', () => {
      // The phase only calls this AFTER pushing a user message — an
      // assistant-tail history means the caller is wired wrong.
      const history: ConversationMessage[] = [
        mkUser('q'),
        mkAssistant('a'),
      ];
      expect(() => extractCurrentTurn(history)).toThrow(/expected user/i);
    });
  });
});
