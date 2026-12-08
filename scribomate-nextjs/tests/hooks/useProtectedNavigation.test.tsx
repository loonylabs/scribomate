// @vitest-environment jsdom
/**
 * useProtectedNavigation Hook Tests
 *
 * Tests the protected navigation hook that opens login dialog
 * instead of redirecting to /login page for unauthenticated users.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useProtectedNavigation } from '@/lib/hooks/useProtectedNavigation';

// Mock next/navigation
const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: vi.fn(),
    back: vi.fn(),
  }),
}));

// Mock AuthContext
const mockOpenLoginDialog = vi.fn();
let mockIsAuthenticated = false;
let mockIsLoading = false;

vi.mock('@/lib/contexts/AuthContext', () => ({
  useAuth: () => ({
    isAuthenticated: mockIsAuthenticated,
    isLoading: mockIsLoading,
    openLoginDialog: mockOpenLoginDialog,
  }),
}));

describe('useProtectedNavigation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsAuthenticated = false;
    mockIsLoading = false;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should navigate directly when user is authenticated', () => {
    mockIsAuthenticated = true;

    const { result } = renderHook(() => useProtectedNavigation());

    act(() => {
      result.current.navigateProtected('/settings');
    });

    expect(mockPush).toHaveBeenCalledWith('/settings');
    expect(mockOpenLoginDialog).not.toHaveBeenCalled();
  });

  it('should open login dialog when user is not authenticated', () => {
    mockIsAuthenticated = false;

    const { result } = renderHook(() => useProtectedNavigation());

    act(() => {
      result.current.navigateProtected('/settings');
    });

    expect(mockOpenLoginDialog).toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('should not navigate or open dialog while auth is loading', () => {
    mockIsLoading = true;
    mockIsAuthenticated = false;

    const { result } = renderHook(() => useProtectedNavigation());

    act(() => {
      result.current.navigateProtected('/settings');
    });

    expect(mockPush).not.toHaveBeenCalled();
    expect(mockOpenLoginDialog).not.toHaveBeenCalled();
  });

  it('should return correct auth state', () => {
    mockIsAuthenticated = true;
    mockIsLoading = false;

    const { result } = renderHook(() => useProtectedNavigation());

    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.isLoading).toBe(false);
  });

  it('should handle multiple protected routes', () => {
    mockIsAuthenticated = true;

    const { result } = renderHook(() => useProtectedNavigation());

    act(() => {
      result.current.navigateProtected('/settings');
    });
    expect(mockPush).toHaveBeenCalledWith('/settings');

    act(() => {
      result.current.navigateProtected('/dashboard');
    });
    expect(mockPush).toHaveBeenCalledWith('/dashboard');

    expect(mockPush).toHaveBeenCalledTimes(2);
  });
});
