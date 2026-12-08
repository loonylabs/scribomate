/**
 * Model Discovery API Tests
 * GET /api/models
 * GET /api/models/:provider
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/models/route';
import { GET as GET_BY_PROVIDER } from '@/app/api/models/[provider]/route';
import { createMockSupabaseClient } from '../../mocks/supabase';

// Mock the server Supabase client
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}));

// Mock logger
vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { createClient } from '@/lib/supabase/server';

// Sample model data — new schema (post 20260509 tier+display refactor):
// `tier` + `display` JSONB instead of legacy `model_family`/`description`/`properties`.
const mockModels = [
  {
    model_name: 'claude-sonnet-4-5-20250902',
    provider: 'anthropic',
    model_type: 'llm',
    tier: 'premium',
    quality_score: 9,
    speed_score: 7,
    cost_score: 6,
    active: true,
    capabilities: {
      temperature: { default: 0.7, min: 0, max: 2 },
      streaming: true,
      tools: true,
      extendedThinking: true,
      reasoning: true,
      pricing: { inputPerMillion: 3.00, outputPerMillion: 15.00 },
    },
    display: {
      modelFamily: 'claude-sonnet-4-5',
      shortName: 'Sonnet',
      badges: ['verbose'],
    },
  },
  {
    model_name: 'gemini-2-5-flash',
    provider: 'google',
    model_type: 'llm',
    tier: 'allround',
    quality_score: 7,
    speed_score: 8,
    cost_score: 8,
    active: true,
    capabilities: {
      // All models now use 0.7 as default (standardized in migration 011)
      temperature: { default: 0.7, min: 0, max: 2 },
      streaming: true,
      tools: true,
      vision: true,
      pricing: { inputPerMillion: 0.075, outputPerMillion: 0.30 },
    },
    display: {
      modelFamily: 'gemini-2.5-flash',
      shortName: 'Flash',
      badges: ['fast', 'budget'],
    },
  },
];

describe('GET /api/models', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns all active models', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      tables: {
        model_costs: { data: mockModels, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/models');

    // Act
    const response = await GET(request);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.data).toHaveLength(2);
    expect(data.data[0].modelName).toBe('claude-sonnet-4-5-20250902');
    expect(data.data[1].modelName).toBe('gemini-2-5-flash');
    expect(data.timestamp).toBeDefined();
  });

  it('includes tier information for each model (passes through DB tier column)', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      tables: {
        model_costs: { data: mockModels, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/models');

    // Act
    const response = await GET(request);
    const data = await response.json();

    // Assert: tier comes from the new cfg_models.tier column, not derived
    // from quality_score (post 20260509 refactor — one tier world).
    expect(data.data[0].tier).toBe('premium');
    expect(data.data[1].tier).toBe('allround');
  });

  it('includes model_type, capabilities and pricing in response', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      tables: {
        model_costs: { data: mockModels, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/models');

    // Act
    const response = await GET(request);
    const data = await response.json();

    // Assert
    expect(data.data[0].modelType).toBe('llm');
    expect(data.data[0].capabilities).toBeDefined();
    expect(data.data[0].capabilities.temperature).toEqual({ default: 0.7, min: 0, max: 2 });
    expect(data.data[0].capabilities.tools).toBe(true);
    expect(data.data[0].temperatureConfig).toEqual({ default: 0.7, min: 0, max: 2 });
    // Pricing extracted from capabilities.pricing
    expect(data.data[0].pricing).toEqual({ inputPerMillion: 3.00, outputPerMillion: 15.00 });
    expect(data.data[1].pricing).toEqual({ inputPerMillion: 0.075, outputPerMillion: 0.30 });
  });

  it('provides default temperature config for models without capabilities', async () => {
    // Arrange
    const modelWithoutCapabilities = [
      {
        model_name: 'legacy-model',
        provider: 'ollama',
        quality_score: 5,
        speed_score: 5,
        cost_score: 5,
        active: true,
        // No model_type or capabilities - defaults will be used
      },
    ];
    const mockClient = createMockSupabaseClient({
      tables: {
        model_costs: { data: modelWithoutCapabilities, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/models');

    // Act
    const response = await GET(request);
    const data = await response.json();

    // Assert
    expect(data.data[0].modelType).toBe('llm'); // Default
    expect(data.data[0].temperatureConfig).toEqual({
      default: 0.7,
      min: 0,
      max: 2,
      presets: { balanced: 0.7, creative: 1.0, wild: 1.3 },
    }); // Default with presets
  });

  it('enriches response with useCase config when provided', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      tables: {
        model_costs: { data: mockModels, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/models?useCase=generate-critique');

    // Act
    const response = await GET(request);
    const data = await response.json();

    // Assert: useCaseConfig now carries `default` (SimpleTier) + `available` (SimpleTier[])
    // post 20260509 tier+display refactor (no more minTier/defaultTab/favoriteModel).
    expect(data.success).toBe(true);
    expect(data.useCaseConfig).toBeDefined();
    expect(data.useCaseConfig.default).toBeDefined();
    expect(data.useCaseConfig.available).toBeDefined();
    expect(Array.isArray(data.useCaseConfig.available)).toBe(true);
  });

  it('passes through tier from cfg_models row to ModelInfo response', async () => {
    // Arrange — single model with tier + display payload (new schema)
    const modelsWithTier = [
      {
        model_name: 'gemini-3.1-pro-preview',
        provider: 'vertex',
        model_type: 'llm',
        tier: 'premium',
        quality_score: 9,
        speed_score: 7,
        cost_score: 6,
        active: true,
        capabilities: {
          temperature: { default: 0.7, min: 0, max: 2 },
          pricing: { inputPerMillion: 3.00, outputPerMillion: 15.00 },
        },
        display: {
          shortName: 'Pro',
          modelFamily: 'gemini-3.1-pro',
        },
      },
    ];
    const mockClient = createMockSupabaseClient({
      tables: {
        model_costs: { data: modelsWithTier, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/models?useCase=generate-critique');

    // Act
    const response = await GET(request);
    const data = await response.json();

    // Assert: tier + display passed through; isAvailable derived from useCaseConfig.available
    expect(data.success).toBe(true);
    expect(data.data[0].tier).toBe('premium');
    expect(data.data[0].display.shortName).toBe('Pro');
    expect(data.data[0].isAvailable).toBe(true);
  });

  it('returns empty array when no models found', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      tables: {
        model_costs: { data: [], error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/models');

    // Act
    const response = await GET(request);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.data).toHaveLength(0);
    expect(data.message).toBe('No active models available');
  });

  it('returns 500 on database error', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      tables: {
        model_costs: { data: null, error: { message: 'Connection failed' } },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/models');

    // Act
    const response = await GET(request);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(500);
    expect(data.success).toBe(false);
    expect(data.error.code).toBe('INTERNAL_ERROR');
    expect(data.error.message).toBe('Failed to fetch models');
  });
});

describe('GET /api/models/:provider', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns models for specific provider', async () => {
    // Arrange
    const anthropicModels = mockModels.filter((m) => m.provider === 'anthropic');
    const mockClient = createMockSupabaseClient({
      tables: {
        model_costs: { data: anthropicModels, error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/models/anthropic');
    const context = { params: Promise.resolve({ provider: 'anthropic' }) };

    // Act
    const response = await GET_BY_PROVIDER(request, context);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.data).toHaveLength(1);
    expect(data.data[0].provider).toBe('anthropic');
  });

  it('returns empty array for unknown provider', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      tables: {
        model_costs: { data: [], error: null },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/models/unknown');
    const context = { params: Promise.resolve({ provider: 'unknown' }) };

    // Act
    const response = await GET_BY_PROVIDER(request, context);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.data).toHaveLength(0);
  });

  it('handles database errors gracefully', async () => {
    // Arrange
    const mockClient = createMockSupabaseClient({
      tables: {
        model_costs: { data: null, error: { message: 'Query timeout' } },
      },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/models/google');
    const context = { params: Promise.resolve({ provider: 'google' }) };

    // Act
    const response = await GET_BY_PROVIDER(request, context);
    const data = await response.json();

    // Assert
    expect(response.status).toBe(500);
    expect(data.success).toBe(false);
    expect(data.error.code).toBe('INTERNAL_ERROR');
    expect(data.error.message).toBe('Failed to fetch models');
  });
});
