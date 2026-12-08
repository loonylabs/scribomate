/**
 * Referral Partners API Tests
 * GET/POST /api/referrals/partners
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/referrals/partners/route';
import { createMockSupabaseClient } from '../../mocks/supabase';

// Mock dependencies
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}));

// Track call count to return different data for sequential queries
let authUserProfilesCallCount = 0;

vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: vi.fn(() => ({
    from: vi.fn((table: string) => {
      // Check which table is being queried
      if (table === 'user_profiles') {
        authUserProfilesCallCount++;
        // First call (from requireAdmin): return admin role
        // Second call (from findUserByEmail): return user data
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          is: vi.fn().mockReturnThis(),
          single: vi.fn().mockImplementation(() => {
            // Return admin role for requireAdmin check (first call)
            // or user data for findUserByEmail (subsequent calls)
            if (authUserProfilesCallCount <= 1) {
              return Promise.resolve({
                data: { role: 'admin' },
                error: null,
              });
            }
            return Promise.resolve({
              data: { id: 'user-123', email: 'partner@example.com', display_name: 'Test Partner' },
              error: null,
            });
          }),
        };
      }
      // For referral_partners table
      return {
        insert: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({
          data: {
            id: 'partner-123',
            user_id: 'user-123',
            name: 'Test Partner',
            email: 'partner@example.com',
            status: 'pending',
            default_commission_percent: 10,
          },
          error: null,
        }),
        maybeSingle: vi.fn().mockResolvedValue({
          data: null,  // No existing partner
          error: null,
        }),
        then: vi.fn((resolve) =>
          Promise.resolve({
            data: [
              {
                id: 'partner-123',
                name: 'Test Partner',
                email: 'partner@example.com',
                status: 'approved',
                default_commission_percent: 15,
              },
            ],
            error: null,
          }).then(resolve)
        ),
      };
    }),
  })),
}));

vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// Mock the ReferralService (route imports from @/lib/services/billing)
vi.mock('@/lib/services/billing', () => ({
  ReferralService: class MockReferralService {
    listPartners = vi.fn().mockResolvedValue([
      {
        id: 'partner-123',
        name: 'Test Partner',
        email: 'partner@example.com',
        status: 'approved',
        default_commission_percent: 15,
      },
    ]);
    createPartner = vi.fn().mockResolvedValue({
      id: 'partner-123',
      user_id: 'user-123',
      name: 'Test Partner',
      email: 'partner@example.com',
      status: 'pending',
      default_commission_percent: 15,
    });
  },
}));

import { createClient } from '@/lib/supabase/server';

describe('GET /api/referrals/partners', () => {
  const mockUserId = 'user-123';

  beforeEach(() => {
    vi.clearAllMocks();
    authUserProfilesCallCount = 0;  // Reset call count
  });

  it('returns 401 when not authenticated', async () => {
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/referrals/partners');

    const response = await GET(request);
    const data = await response.json();

    expect(response.status).toBe(401);
    // Old-style error format (requireAdmin uses NextResponse.json({ error: string }))
    expect(data.error).toBe('Authentication required');
  });

  it('returns list of partners when authenticated', async () => {
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/referrals/partners');

    const response = await GET(request);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.partners).toBeDefined();
    expect(Array.isArray(data.partners)).toBe(true);
  });

  it('filters by status when query param provided', async () => {
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest(
      'http://localhost/api/referrals/partners?status=approved'
    );

    const response = await GET(request);

    expect(response.status).toBe(200);
  });
});

describe('POST /api/referrals/partners', () => {
  const mockUserId = 'user-123';

  beforeEach(() => {
    vi.clearAllMocks();
    authUserProfilesCallCount = 0;  // Reset call count
  });

  it('returns 401 when not authenticated', async () => {
    const mockClient = createMockSupabaseClient({ user: null });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/referrals/partners', {
      method: 'POST',
      body: JSON.stringify({ name: 'Test', email: 'test@example.com' }),
    });

    const response = await POST(request, { params: Promise.resolve({}) });
    const data = await response.json();

    expect(response.status).toBe(401);
    // Old-style error format (requireAdmin uses NextResponse.json({ error: string }))
    expect(data.error).toBe('Authentication required');
  });

  it('returns 400 when name is missing', async () => {
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/referrals/partners', {
      method: 'POST',
      body: JSON.stringify({ email: 'test@example.com' }),
    });

    const response = await POST(request, { params: Promise.resolve({}) });
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.error.code).toBe('VALIDATION_ERROR');
    expect(data.error.message).toBe('Invalid request data');
  });

  it('returns 400 when email is missing', async () => {
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/referrals/partners', {
      method: 'POST',
      body: JSON.stringify({ name: 'Test Partner' }),
    });

    const response = await POST(request, { params: Promise.resolve({}) });
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.error.code).toBe('VALIDATION_ERROR');
    expect(data.error.message).toBe('Invalid request data');
  });

  it('creates partner with valid input', async () => {
    const mockClient = createMockSupabaseClient({
      user: { id: mockUserId },
    });
    vi.mocked(createClient).mockResolvedValue(mockClient as never);

    const request = new NextRequest('http://localhost/api/referrals/partners', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Test Partner',
        email: 'partner@example.com',
        default_commission_percent: 15,
      }),
    });

    const response = await POST(request, { params: Promise.resolve({}) });
    const data = await response.json();

    expect(response.status).toBe(201);
    expect(data.partner).toBeDefined();
    expect(data.partner.name).toBe('Test Partner');
  });
});
