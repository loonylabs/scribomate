// @vitest-environment jsdom
/**
 * useOfflineGuardedNavigate — wraps router.push with online-check + toast.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useOfflineGuardedNavigate } from '@/lib/hooks/pwa/useOfflineGuardedNavigate';

// --- mocks ---
const pushMock = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
}));

const isOnlineMock = vi.fn(() => true);
vi.mock('@/lib/hooks/pwa/useOnlineStatus', () => ({
  useOnlineStatus: () => ({ isOnline: isOnlineMock() }),
}));

const toastMock = vi.fn();
vi.mock('@/lib/contexts/ToastContext', () => ({
  showGlobalToast: (...args: unknown[]) => toastMock(...args),
}));

vi.mock('@/lib/i18n/config', () => ({
  default: { t: (k: string) => k },
}));

describe('useOfflineGuardedNavigate', () => {
  beforeEach(() => {
    pushMock.mockClear();
    toastMock.mockClear();
    isOnlineMock.mockReturnValue(true);
  });

  it('online: forwards to router.push', () => {
    const { result } = renderHook(() => useOfflineGuardedNavigate());
    act(() => result.current('/some-route'));
    expect(pushMock).toHaveBeenCalledWith('/some-route');
    expect(toastMock).not.toHaveBeenCalled();
  });

  it('offline: suppresses navigation and emits toast', () => {
    isOnlineMock.mockReturnValue(false);
    const { result } = renderHook(() => useOfflineGuardedNavigate());
    act(() => result.current('/blocked'));
    expect(pushMock).not.toHaveBeenCalled();
    expect(toastMock).toHaveBeenCalled();
  });
});
