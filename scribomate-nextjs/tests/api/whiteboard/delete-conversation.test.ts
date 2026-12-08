/**
 * Delete Conversation Endpoint Tests
 * DELETE /api/whiteboard/conversation/:bookId
 *
 * Conversation deletion endpoint - clears conversation data while preserving extracted prompts
 * (Story 3.8 - Conversation Deletion)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createMockWhiteboardSessionRepository,
  createMockWhiteboardState,
  createAuthOnlyMockClient,
  type MockWhiteboardSessionRepository,
} from '../../mocks/whiteboard-repository';

// Mock the repository layer
vi.mock('@/repositories/whiteboard-session.repository', () => ({
  createWhiteboardSessionRepository: vi.fn(),
}));

// Mock Supabase for auth only
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}));

// Mock logger to avoid console noise
vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { createClient } from '@/lib/supabase/server';
import { createWhiteboardSessionRepository } from '@/repositories/whiteboard-session.repository';
import { DELETE } from '@/app/api/whiteboard/conversation/[bookId]/route';

describe('DELETE /api/whiteboard/conversation/:bookId', () => {
  let mockRepository: MockWhiteboardSessionRepository;

  beforeEach(() => {
    vi.clearAllMocks();

    // Setup repository mock
    mockRepository = createMockWhiteboardSessionRepository();
    vi.mocked(createWhiteboardSessionRepository).mockReturnValue(mockRepository as never);

    // Setup auth mock - authenticated by default
    vi.mocked(createClient).mockResolvedValue(
      createAuthOnlyMockClient('test-user-id') as never
    );
  });

  // Helper to create mock request
  const createMockRequest = () => {
    return new Request('http://localhost/api/whiteboard/conversation/test-book-id', {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
      },
    });
  };

  // Helper to create route context with params (Next.js 15 style - params is a Promise)
  const createRouteContext = (bookId: string) => ({
    params: Promise.resolve({ bookId }),
  });

  it('returns 401 when user is not authenticated', async () => {
    // Arrange - No authenticated user
    vi.mocked(createClient).mockResolvedValue(
      createAuthOnlyMockClient(null) as never
    );

    const request = createMockRequest();

    // Act
    const response = await DELETE(request as never, createRouteContext('test-book-id'));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error.code).toBe('UNAUTHORIZED');
    expect(data.error.message).toBe('Authentication required');
    expect(mockRepository.loadByBookId).not.toHaveBeenCalled();
  });

  it('returns success when no whiteboard session exists (idempotent)', async () => {
    // Arrange - No session found
    mockRepository.loadByBookId.mockResolvedValue(undefined);

    const request = createMockRequest();

    // Act
    const response = await DELETE(request as never, createRouteContext('non-existent-book'));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.message).toBe('No conversation to delete');
    expect(mockRepository.saveSession).not.toHaveBeenCalled();
  });

  it('returns success and clears conversation data when session exists', async () => {
    // Arrange - Session exists with conversation data
    const existingSession = createMockWhiteboardState({
      sessionId: 'test-session',
      currentPhase: 'phase1',
      conversationHistory: [
        { role: 'user', content: 'Hello', timestamp: new Date().toISOString() },
        { role: 'assistant', content: 'Hi there!', timestamp: new Date().toISOString() },
      ],
      readinessScore: 0.75,
      smartOptions: ['Option 1', 'Option 2'],
    });
    mockRepository.loadByBookId.mockResolvedValue(existingSession);
    mockRepository.saveSession.mockResolvedValue(undefined);

    const request = createMockRequest();

    // Act
    const response = await DELETE(request as never, createRouteContext('test-book-id'));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.message).toBe('Conversation deleted');

    // Verify save was called with cleared data (note: new param order: state, userId, bookId)
    expect(mockRepository.saveSession).toHaveBeenCalledWith(
      expect.objectContaining({
        conversationHistory: [],
        readinessScore: 0,
        smartOptions: [],
        currentPhase: 'phase0',
        isComplete: false,
      }),
      'test-user-id',
      'test-book-id'
    );
  });

  it('preserves extractedPrompts when present', async () => {
    // Arrange - Session with extracted prompts
    const mockExtractedPrompts = {
      genrePrompt: 'Epic Fantasy with dragons',
      settingPrompt: 'Medieval kingdom under siege',
      characterPrompts: ['Dragon rider protagonist'],
    };

    const existingSession = createMockWhiteboardState({
      sessionId: 'test-session',
      currentPhase: 'complete',
      conversationHistory: [
        { role: 'user', content: 'Test', timestamp: new Date().toISOString() },
      ],
      readinessScore: 0.95,
      extractedPrompts: mockExtractedPrompts,
      entryStrategy: 'wild_ideas',
      isComplete: true,
    });
    mockRepository.loadByBookId.mockResolvedValue(existingSession);
    mockRepository.saveSession.mockResolvedValue(undefined);

    const request = createMockRequest();

    // Act
    const response = await DELETE(request as never, createRouteContext('test-book-id'));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);

    // Verify preserved fields (note: new param order: state, userId, bookId)
    expect(mockRepository.saveSession).toHaveBeenCalledWith(
      expect.objectContaining({
        extractedPrompts: mockExtractedPrompts,
        entryStrategy: 'wild_ideas',
        // But these should be cleared:
        conversationHistory: [],
        readinessScore: 0,
        currentPhase: 'phase0',
      }),
      'test-user-id',
      'test-book-id'
    );
  });

  it('resets phase to phase0', async () => {
    // Arrange - Session in phase2 (extraction phase)
    const existingSession = createMockWhiteboardState({
      sessionId: 'test-session',
      currentPhase: 'phase2',
      conversationHistory: [
        { role: 'user', content: 'Test', timestamp: new Date().toISOString() },
      ],
      readinessScore: 0.85,
    });
    mockRepository.loadByBookId.mockResolvedValue(existingSession);
    mockRepository.saveSession.mockResolvedValue(undefined);

    const request = createMockRequest();

    // Act
    const response = await DELETE(request as never, createRouteContext('test-book-id'));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);

    // Verify phase was reset (note: new param order: state, userId, bookId)
    expect(mockRepository.saveSession).toHaveBeenCalledWith(
      expect.objectContaining({
        currentPhase: 'phase0',
      }),
      'test-user-id',
      'test-book-id'
    );
  });

  it('is idempotent - calling DELETE twice returns success both times', async () => {
    // First call - session with data
    const sessionWithData = createMockWhiteboardState({
      sessionId: 'test-session',
      currentPhase: 'phase1',
      conversationHistory: [
        { role: 'user', content: 'Test', timestamp: new Date().toISOString() },
      ],
      readinessScore: 0.5,
    });

    // Second call - session already cleared
    const clearedSession = createMockWhiteboardState({
      sessionId: 'test-session',
      currentPhase: 'phase0',
      conversationHistory: [],
      readinessScore: 0,
    });

    mockRepository.loadByBookId
      .mockResolvedValueOnce(sessionWithData)
      .mockResolvedValueOnce(clearedSession);
    mockRepository.saveSession.mockResolvedValue(undefined);

    const request = createMockRequest();

    // First deletion
    const response1 = await DELETE(request as never, createRouteContext('test-book-id'));
    const data1 = await response1.json();
    expect(response1.status).toBe(200);
    expect(data1.success).toBe(true);
    expect(data1.message).toBe('Conversation deleted');

    // Second deletion
    const response2 = await DELETE(request as never, createRouteContext('test-book-id'));
    const data2 = await response2.json();
    expect(response2.status).toBe(200);
    expect(data2.success).toBe(true);
    expect(data2.message).toBe('Conversation deleted');

    // Both calls saved
    expect(mockRepository.saveSession).toHaveBeenCalledTimes(2);
  });

  it('handles repository errors gracefully', async () => {
    // Arrange - Repository throws error
    mockRepository.loadByBookId.mockRejectedValue(
      new Error('Database connection failed')
    );

    const request = createMockRequest();

    // Act
    const response = await DELETE(request as never, createRouteContext('test-book-id'));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(500);
    expect(data.success).toBe(false);
    expect(data.error.code).toBe('INTERNAL_ERROR');
    expect(data.error.message).toBe('Database connection failed');
  });
});
