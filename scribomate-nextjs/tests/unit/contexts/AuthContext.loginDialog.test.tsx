// @vitest-environment jsdom
/**
 * AuthContext Login Dialog Tests
 *
 * Tests the login dialog state management added to AuthContext
 * for consistent dialog-based login instead of page redirects.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import React from 'react';
import { AuthProvider, useAuth } from '@/lib/contexts/AuthContext';

// Mock next/navigation — AuthContext uses useRouter() for signOut redirect.
// Without this mock vitest throws "invariant expected app router to be mounted".
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));

// Mock Supabase client
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      onAuthStateChange: vi.fn(() => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      })),
      signInWithOAuth: vi.fn(),
      signInWithPassword: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
      getUser: vi.fn().mockResolvedValue({ data: { user: null } }),
    },
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          single: vi.fn().mockResolvedValue({ data: null, error: null }),
        })),
      })),
    })),
  }),
}));

// Mock compliance service
vi.mock('@/lib/services/compliance.service', () => ({
  complianceService: {
    markTosPendingAcceptance: vi.fn(),
    processPendingTosAcceptance: vi.fn(),
  },
}));

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <AuthProvider>{children}</AuthProvider>
);

describe('AuthContext Login Dialog State', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should initialize with loginDialogOpen as false', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });

    // Wait for initial state to settle
    await vi.waitFor(() => {
      expect(result.current.loginDialogOpen).toBe(false);
    });
  });

  it('should open login dialog when openLoginDialog is called', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });

    // Wait for initial state
    await vi.waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    act(() => {
      result.current.openLoginDialog();
    });

    expect(result.current.loginDialogOpen).toBe(true);
  });

  it('should close login dialog when closeLoginDialog is called', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });

    // Wait for initial state
    await vi.waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    // Open the dialog first
    act(() => {
      result.current.openLoginDialog();
    });
    expect(result.current.loginDialogOpen).toBe(true);

    // Close the dialog
    act(() => {
      result.current.closeLoginDialog();
    });
    expect(result.current.loginDialogOpen).toBe(false);
  });

  it('should provide openLoginDialog and closeLoginDialog functions', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });

    // Wait for initial state
    await vi.waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(typeof result.current.openLoginDialog).toBe('function');
    expect(typeof result.current.closeLoginDialog).toBe('function');
  });
});
