/**
 * Delete Session Conversation Endpoint Tests
 * DELETE /api/whiteboard/session/:sessionId/conversation
 *
 * Conversation deletion — clears conversation data
 * while preserving extracted prompts and session configuration.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createMockWhiteboardSessionRepository,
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
import { DELETE } from '@/app/api/whiteboard/session/[sessionId]/conversation/route';

describe('DELETE /api/whiteboard/session/:sessionId/conversation', () => {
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
    return new Request('http://localhost/api/whiteboard/session/test-session-id/conversation', {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
      },
    });
  };

  // Helper to create route context with params (Next.js 15 style - params is a Promise)
  const createRouteContext = (sessionId: string) => ({
    params: Promise.resolve({ sessionId }),
  });

  it('returns 401 when user is not authenticated', async () => {
    // Arrange - No authenticated user
    vi.mocked(createClient).mockResolvedValue(
      createAuthOnlyMockClient(null) as never
    );

    const request = createMockRequest();

    // Act
    const response = await DELETE(request as never, createRouteContext('test-session-id'));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error.code).toBe('UNAUTHORIZED');
    expect(data.error.message).toBe('Authentication required');
    expect(mockRepository.deleteConversation).not.toHaveBeenCalled();
  });

  it('clears conversation successfully (success: true)', async () => {
    // Arrange - Repository returns success
    mockRepository.deleteConversation.mockResolvedValue({
      success: true,
      message: 'Conversation cleared successfully',
    });

    const request = createMockRequest();

    // Act
    const response = await DELETE(request as never, createRouteContext('test-session-id'));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.message).toBe('Conversation cleared successfully');

    // Verify repository was called with correct args
    expect(mockRepository.deleteConversation).toHaveBeenCalledWith('test-session-id', 'test-user-id');
  });

  it('handles repository errors gracefully (500)', async () => {
    // Arrange - Repository throws error
    mockRepository.deleteConversation.mockRejectedValue(
      new Error('Database connection failed')
    );

    const request = createMockRequest();

    // Act
    const response = await DELETE(request as never, createRouteContext('test-session-id'));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(500);
    expect(data.success).toBe(false);
    expect(data.error.code).toBe('INTERNAL_ERROR');
    expect(data.error.message).toBe('Database connection failed');
  });
});
