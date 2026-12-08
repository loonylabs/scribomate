/**
 * Model Selections Preferences API Route Tests
 * GET /api/preferences/model-selections - Get all selections
 * PUT /api/preferences/model-selections/:useCase - Set single selection
 * POST /api/preferences/model-selections/bulk - Bulk set selections
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/preferences/model-selections/route';
import { PUT } from '@/app/api/preferences/model-selections/[useCase]/route';
import { POST } from '@/app/api/preferences/model-selections/bulk/route';
import { createMockSupabaseClient } from '../../mocks/supabase';

// Mock dependencies
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}));

vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { createClient } from '@/lib/supabase/server';

describe('GET /api/preferences/model-selections', () => {
  const mockUserId = 'user-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    // Act
    const response = await GET();
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error.code).toBe('UNAUTHORIZED');
    expect(data.error.message).toBe('Authentication required');
  });

  it('returns model selections for user', async () => {
    // Arrange - API uses preference_key/preference_value from user_preferences table
    const mockSelections = [
      { preference_key: 'generate-genre', preference_value: 'gpt-4' },
      { preference_key: 'generate-setting', preference_value: 'claude-3' },
    ];

    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    mockClient.from = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({
            data: mockSelections,
            error: null,
          }),
        }),
      }),
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    // Act
    const response = await GET();
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.selections).toEqual({
      'generate-genre': 'gpt-4',
      'generate-setting': 'claude-3',
    });
  });

  it('returns empty object when no selections exist', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    mockClient.from = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({
            data: [],
            error: null,
          }),
        }),
      }),
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    // Act
    const response = await GET();
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.selections).toEqual({});
  });

  it('returns 500 when database error occurs', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    mockClient.from = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({
            data: null,
            error: { message: 'Database error' },
          }),
        }),
      }),
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    // Act
    const response = await GET();
    const data = await response.json();

    // Assert
    expect(response.status).toBe(500);
    expect(data.error.code).toBe('INTERNAL_ERROR');
    expect(data.error.message).toBe('Failed to fetch preferences');
  });
});

describe('PUT /api/preferences/model-selections/:useCase', () => {
  const mockUserId = 'user-123';
  // Must use a valid useCase from the whitelist
  const validUseCase = 'generate-genre';

  const createContext = (useCase: string) => ({
    params: Promise.resolve({ useCase }),
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(
      `http://localhost/api/preferences/model-selections/${validUseCase}`,
      {
        method: 'PUT',
        body: JSON.stringify({ modelId: 'gpt-4' }),
      }
    );

    // Act
    const response = await PUT(request, createContext(validUseCase));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error.code).toBe('UNAUTHORIZED');
    expect(data.error.message).toBe('Authentication required');
  });

  it('returns 400 when useCase is not in whitelist', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(
      'http://localhost/api/preferences/model-selections/invalid-usecase',
      {
        method: 'PUT',
        body: JSON.stringify({ modelId: 'gpt-4' }),
      }
    );

    // Act
    const response = await PUT(request, createContext('invalid-usecase'));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(400);
    expect(data.error.code).toBe('VALIDATION_ERROR');
    expect(data.error.message).toBe('Invalid use case');
  });

  it('returns 400 when modelId is missing', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(
      `http://localhost/api/preferences/model-selections/${validUseCase}`,
      {
        method: 'PUT',
        body: JSON.stringify({}),
      }
    );

    // Act
    const response = await PUT(request, createContext(validUseCase));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(400);
    expect(data.error.code).toBe('VALIDATION_ERROR');
    expect(data.error.message).toBe('Invalid or missing modelId');
  });

  it('upserts model selection successfully', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    mockClient.from = vi.fn().mockReturnValue({
      upsert: vi.fn().mockResolvedValue({
        error: null,
      }),
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(
      `http://localhost/api/preferences/model-selections/${validUseCase}`,
      {
        method: 'PUT',
        body: JSON.stringify({ modelId: 'gpt-4' }),
      }
    );

    // Act
    const response = await PUT(request, createContext(validUseCase));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
  });

  it('returns 500 when upsert fails', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    mockClient.from = vi.fn().mockReturnValue({
      upsert: vi.fn().mockResolvedValue({
        error: { message: 'Upsert failed' },
      }),
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(
      `http://localhost/api/preferences/model-selections/${validUseCase}`,
      {
        method: 'PUT',
        body: JSON.stringify({ modelId: 'gpt-4' }),
      }
    );

    // Act
    const response = await PUT(request, createContext(validUseCase));
    const data = await response.json();

    // Assert
    expect(response.status).toBe(500);
    expect(data.error.code).toBe('INTERNAL_ERROR');
    expect(data.error.message).toBe('Failed to save preference');
  });
});

describe('POST /api/preferences/model-selections/bulk', () => {
  const mockUserId = 'user-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/preferences/model-selections/bulk', {
      method: 'POST',
      body: JSON.stringify({ selections: { 'generate-genre': 'gpt-4' } }),
    });

    // Act
    const response = await POST(request);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(401);
    expect(data.error.code).toBe('UNAUTHORIZED');
    expect(data.error.message).toBe('Authentication required');
  });

  it('returns 400 when selections is missing or invalid', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/preferences/model-selections/bulk', {
      method: 'POST',
      body: JSON.stringify({}),
    });

    // Act
    const response = await POST(request);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(400);
    expect(data.error.code).toBe('VALIDATION_ERROR');
    expect(data.error.message).toContain('selections');
  });

  it('bulk upserts valid model selections successfully', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    mockClient.from = vi.fn().mockReturnValue({
      upsert: vi.fn().mockResolvedValue({
        error: null,
      }),
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    // Must use valid use cases from the whitelist
    const request = new NextRequest('http://localhost/api/preferences/model-selections/bulk', {
      method: 'POST',
      body: JSON.stringify({
        selections: {
          'generate-genre': 'gpt-4',
          'generate-setting': 'claude-3',
          'generate-audience': 'gemini-pro',
        },
      }),
    });

    // Act
    const response = await POST(request);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.count).toBe(3);
  });

  it('filters invalid useCases and returns count of valid ones', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    mockClient.from = vi.fn().mockReturnValue({
      upsert: vi.fn().mockResolvedValue({
        error: null,
      }),
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    // Mix of valid and invalid use cases
    const request = new NextRequest('http://localhost/api/preferences/model-selections/bulk', {
      method: 'POST',
      body: JSON.stringify({
        selections: {
          'generate-genre': 'gpt-4', // valid
          'invalid-usecase': 'claude-3', // invalid - will be filtered
          'generate-setting': 'gemini-pro', // valid
        },
      }),
    });

    // Act
    const response = await POST(request);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.count).toBe(2); // Only 2 valid use cases
  });

  it('returns success with count 0 when all entries are invalid', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/preferences/model-selections/bulk', {
      method: 'POST',
      body: JSON.stringify({
        selections: {
          'invalid-one': 'gpt-4',
          'invalid-two': 'claude-3',
        },
      }),
    });

    // Act
    const response = await POST(request);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.count).toBe(0);
  });

  it('returns 500 when bulk upsert fails', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    mockClient.from = vi.fn().mockReturnValue({
      upsert: vi.fn().mockResolvedValue({
        error: { message: 'Bulk upsert failed' },
      }),
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    // Use valid use cases so it actually tries to insert
    const request = new NextRequest('http://localhost/api/preferences/model-selections/bulk', {
      method: 'POST',
      body: JSON.stringify({
        selections: { 'generate-genre': 'gpt-4' },
      }),
    });

    // Act
    const response = await POST(request);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(500);
    expect(data.error.code).toBe('INTERNAL_ERROR');
    expect(data.error.message).toBe('Failed to save preferences');
  });
});
