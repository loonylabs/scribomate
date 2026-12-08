/**
 * Extract Endpoint Tests
 * POST /api/whiteboard/extract
 *
 * Phase transition from phase1 → phase2 (no AI call)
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
import { POST } from '@/app/api/whiteboard/extract/route';

describe('POST /api/whiteboard/extract', () => {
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

  const createMockRequest = (body: Record<string, unknown>) => {
    return new Request('http://localhost/api/whiteboard/extract', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  };

  it('returns 401 when user is not authenticated', async () => {
    // Arrange - No authenticated user
    vi.mocked(createClient).mockResolvedValue(
      createAuthOnlyMockClient(null) as never
    );

    const request = createMockRequest({
      scribomateBookData: { bookId: 'test-book-id' },
    });

    // Act
    const response = await POST(request as never);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error.code).toBe('UNAUTHORIZED');
    expect(data.error.message).toBe('Authentication required');
    expect(mockRepository.loadByBookId).not.toHaveBeenCalled();
  });

  it('returns 400 when bookId is missing', async () => {
    // Arrange - No bookId in request
    const request = createMockRequest({});

    // Act
    const response = await POST(request as never);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(400);
    expect(data.error.code).toBe('VALIDATION_ERROR');
    expect(data.error.message).toBe('bookId is required in scribomateBookData');
    expect(mockRepository.loadByBookId).not.toHaveBeenCalled();
  });

  it('returns 404 when whiteboard session not found', async () => {
    // Arrange - No session exists
    mockRepository.loadByBookId.mockResolvedValue(undefined);

    const request = createMockRequest({
      scribomateBookData: { bookId: 'non-existent-book' },
    });

    // Act
    const response = await POST(request as never);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(404);
    expect(data.error.code).toBe('NOT_FOUND');
    expect(data.error.message).toContain('Whiteboard session');
  });

  it('returns 400 when not in phase1', async () => {
    // Arrange - Session exists but in phase0
    const session = createMockWhiteboardState({
      currentPhase: 'phase0', // Not phase1!
    });
    mockRepository.loadByBookId.mockResolvedValue(session);

    const request = createMockRequest({
      scribomateBookData: { bookId: 'test-book-id' },
    });

    // Act
    const response = await POST(request as never);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(400);
    expect(data.error.code).toBe('VALIDATION_ERROR');
    expect(data.error.message).toContain('Cannot extract from phase');
    expect(mockRepository.saveSession).not.toHaveBeenCalled();
  });

  it('returns success and transitions to phase2 when in phase1', async () => {
    // Arrange - Session in phase1
    const session = createMockWhiteboardState({
      sessionId: 'test-session',
      currentPhase: 'phase1',
      conversationHistory: [
        { role: 'user', content: 'Hello', timestamp: new Date().toISOString() },
      ],
    });
    mockRepository.loadByBookId.mockResolvedValue(session);
    mockRepository.saveSession.mockResolvedValue(undefined);

    const request = createMockRequest({
      scribomateBookData: { bookId: 'test-book-id' },
    });

    // Act
    const response = await POST(request as never);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.status).toBe('extraction_ready');
    expect(data.currentPhase).toBe('phase2');
    expect(data.message).toContain('Phase 2');
    expect(data.whiteboardState).toBeDefined();

    // Verify save was called with phase2 (note: new param order: state, userId, bookId)
    expect(mockRepository.saveSession).toHaveBeenCalledWith(
      expect.objectContaining({
        currentPhase: 'phase2',
      }),
      'test-user-id',
      'test-book-id'
    );
  });

  it('returns success when already in phase2 (idempotent)', async () => {
    // Arrange - Session already in phase2
    const session = createMockWhiteboardState({
      sessionId: 'test-session',
      currentPhase: 'phase2', // Already in phase2!
    });
    mockRepository.loadByBookId.mockResolvedValue(session);

    const request = createMockRequest({
      scribomateBookData: { bookId: 'test-book-id' },
    });

    // Act
    const response = await POST(request as never);
    const data = await response.json();

    // Assert - Idempotent: returns success without saving
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.currentPhase).toBe('phase2');
    expect(data.message).toContain('Already in Phase 2');
    expect(mockRepository.saveSession).not.toHaveBeenCalled();
  });

  it('handles repository errors gracefully', async () => {
    // Arrange - Repository throws error
    mockRepository.loadByBookId.mockRejectedValue(
      new Error('Database connection failed')
    );

    const request = createMockRequest({
      scribomateBookData: { bookId: 'test-book-id' },
    });

    // Act
    const response = await POST(request as never);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(500);
    expect(data.error.code).toBe('INTERNAL_ERROR');
    expect(data.error.message).toBe('Database connection failed');
  });
});
