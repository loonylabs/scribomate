/**
 * Whiteboard Session Repository Mock Helpers
 *
 * Provides mock factories for testing routes that use WhiteboardSessionRepository.
 * This approach mocks the repository layer directly instead of Supabase,
 * which is cleaner and more maintainable.
 */

import { vi } from 'vitest';
import type { WhiteboardSessionState, ConversationMessage } from '@/shared/types/whiteboard.types';

/**
 * Mock repository interface matching WhiteboardSessionRepository
 */
export interface MockWhiteboardSessionRepository {
  loadByBookId: ReturnType<typeof vi.fn>;
  loadBySessionId: ReturnType<typeof vi.fn>;
  saveSession: ReturnType<typeof vi.fn>;
  initializeSession: ReturnType<typeof vi.fn>;
  deleteConversation: ReturnType<typeof vi.fn>;
  deleteSession: ReturnType<typeof vi.fn>;
}

/**
 * Creates a mock WhiteboardSessionRepository instance
 */
export function createMockWhiteboardSessionRepository(): MockWhiteboardSessionRepository {
  return {
    loadByBookId: vi.fn(),
    loadBySessionId: vi.fn(),
    saveSession: vi.fn(),
    initializeSession: vi.fn(),
    deleteConversation: vi.fn(),
    deleteSession: vi.fn(),
  };
}

// MockWhiteboardSessionRepository is now defined as an interface above

/**
 * Creates a mock WhiteboardSessionState with sensible defaults
 */
export function createMockWhiteboardState(
  overrides?: Partial<WhiteboardSessionState>
): WhiteboardSessionState {
  const now = new Date().toISOString();
  return {
    sessionId: 'test-session-id',
    context: {},
    currentPhase: 'phase1',
    conversationHistory: [],
    smartOptions: [],
    startedAt: now,
    lastSavedAt: now,
    isComplete: false,
    ...overrides,
  };
}

/**
 * Creates a mock conversation history
 */
export function createMockConversationHistory(
  messages: Array<{ role: 'user' | 'assistant'; content: string }>
): ConversationMessage[] {
  return messages.map((msg, index) => ({
    role: msg.role,
    content: msg.content,
    timestamp: new Date(Date.now() - (messages.length - index) * 60000).toISOString(),
  }));
}

/**
 * Creates a mock Supabase client for auth-only purposes
 * Use this when you only need to mock authentication, not database queries
 */
export function createAuthOnlyMockClient(userId: string | null = 'test-user-id') {
  return {
    auth: {
      getUser: vi.fn(() =>
        Promise.resolve({
          data: { user: userId ? { id: userId } : null },
          error: null,
        })
      ),
      getSession: vi.fn(() =>
        Promise.resolve({
          data: { session: userId ? { user: { id: userId } } : null },
          error: null,
        })
      ),
    },
    // Provide a no-op from() for cases where it might be called
    from: vi.fn(() => {
      throw new Error(
        'Database queries should be mocked via repository, not Supabase client directly'
      );
    }),
  };
}
