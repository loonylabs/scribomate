// @vitest-environment jsdom
// @ts-nocheck - User role type mismatch
/**
 * Unit tests for Settings page
 * Tests admin and partner card visibility based on user roles
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

// Mock modules before importing the component
const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => '/settings',
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback: string) => fallback,
    i18n: {
      language: 'en',
      changeLanguage: vi.fn(),
    },
  }),
}));

// Mock ScreenLayout to avoid nested component dependencies
vi.mock('@/components/layout/ScreenLayout', () => ({
  ScreenLayout: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="screen-layout">{children}</div>
  ),
}));

vi.mock('@/lib/contexts/AuthContext', () => ({
  useAuth: () => ({
    session: { access_token: 'test-token' },
    accountStatus: 'approved',
    isAuthenticated: true,
    isLoading: false,
  }),
}));

// Mock BetaGuard to just render children (beta access is not under test here)
vi.mock('@/components/shared/BetaGuard', () => ({
  BetaGuard: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('@/lib/contexts/ThemeContext', () => ({
  useTheme: () => ({
    mode: 'dark',
    isDarkMode: true,
    toggleTheme: vi.fn(),
    setTheme: vi.fn(),
  }),
}));

vi.mock('@/lib/services/api.client', () => ({
  apiClient: {
    get: vi.fn(),
  },
}));

// Settings page now uses useOnlineStatus + useToast (offline-gating for billing /
// partner / referrals / images cards). Stub both so tests run without a
// surrounding ToastProvider / browser online listeners.
vi.mock('@/lib/hooks/pwa/useOnlineStatus', () => ({
  useOnlineStatus: () => ({ isOnline: true }),
}));
vi.mock('@/lib/hooks/useToast', () => ({
  useToast: () => ({
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
    showWithTitle: vi.fn(),
    successWithQuota: vi.fn(),
  }),
}));

// Default mock for useUserRole - will be overridden in individual tests
const mockUseUserRole = vi.fn(() => ({
  role: 'user' as const,
  isAdmin: false,
  isModerator: false,
  isPrivileged: false,
  isLoading: false,
  isAuthenticated: true,
}));

vi.mock('@/lib/hooks/useUserRole', () => ({
  useUserRole: () => mockUseUserRole(),
}));

// Import after mocks are set up
import SettingsPage from '@/app/(app)/settings/page';
import { apiClient } from '@/lib/services/api.client';

describe('SettingsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Reset to default non-admin user
    mockUseUserRole.mockReturnValue({
      role: 'user' as const,
      isAdmin: false,
      isModerator: false,
      isPrivileged: false,
      isLoading: false,
      isAuthenticated: true,
    });
    // Default: user is not a partner
    vi.mocked(apiClient.get).mockResolvedValue({ partner: null });
  });

  describe('Admin Dashboard Card', () => {
    it('should NOT render Admin Dashboard card for regular users', async () => {
      mockUseUserRole.mockReturnValue({
        role: 'user' as const,
        isAdmin: false,
        isModerator: false,
        isPrivileged: false,
        isLoading: false,
        isAuthenticated: true,
      });

      render(<SettingsPage />);

      // Wait for any async effects
      await waitFor(() => {
        expect(screen.queryByText('Admin Dashboard')).not.toBeInTheDocument();
        expect(screen.queryByText('Administration')).not.toBeInTheDocument();
        expect(screen.queryByText('ADMIN')).not.toBeInTheDocument();
      });
    });

    it('should render Admin Dashboard card for admin users', async () => {
      mockUseUserRole.mockReturnValue({
        role: 'admin' as const,
        isAdmin: true,
        isModerator: false,
        isPrivileged: true,
        isLoading: false,
        isAuthenticated: true,
      });

      render(<SettingsPage />);

      // Wait for rendering
      await waitFor(() => {
        expect(screen.getByText('Admin Dashboard')).toBeInTheDocument();
        expect(screen.getByText('Administration')).toBeInTheDocument();
        expect(screen.getByText('ADMIN')).toBeInTheDocument();
      });
    });

    it('should display admin card description', async () => {
      mockUseUserRole.mockReturnValue({
        role: 'admin' as const,
        isAdmin: true,
        isModerator: false,
        isPrivileged: true,
        isLoading: false,
        isAuthenticated: true,
      });

      render(<SettingsPage />);

      await waitFor(() => {
        expect(screen.getByText('Manage partners, commissions, and payouts')).toBeInTheDocument();
      });
    });

    it('should navigate to /admin when Admin Dashboard card is clicked', async () => {
      mockUseUserRole.mockReturnValue({
        role: 'admin' as const,
        isAdmin: true,
        isModerator: false,
        isPrivileged: true,
        isLoading: false,
        isAuthenticated: true,
      });

      render(<SettingsPage />);

      await waitFor(() => {
        const adminCard = screen.getByText('Admin Dashboard').closest('button');
        expect(adminCard).toBeInTheDocument();
        if (adminCard) {
          fireEvent.click(adminCard);
        }
      });

      expect(mockPush).toHaveBeenCalledWith('/admin');
    });
  });

  describe('Partner Dashboard Card', () => {
    it('should NOT render Partner Dashboard card for non-partner users', async () => {
      vi.mocked(apiClient.get).mockResolvedValue({ partner: null });

      render(<SettingsPage />);

      await waitFor(() => {
        expect(screen.queryByText('Partner Dashboard')).not.toBeInTheDocument();
        expect(screen.queryByText('PARTNER')).not.toBeInTheDocument();
      });
    });

    it('should render Partner Dashboard card for admin partner users', async () => {
      mockUseUserRole.mockReturnValue({
        role: 'admin' as const,
        isAdmin: true,
        isModerator: false,
        isPrivileged: true,
        isLoading: false,
        isAuthenticated: true,
      });
      vi.mocked(apiClient.get).mockResolvedValue({ partner: { id: '123' } });

      render(<SettingsPage />);

      await waitFor(() => {
        expect(screen.getByText('Partner Dashboard')).toBeInTheDocument();
        expect(screen.getByText('PARTNER')).toBeInTheDocument();
      });
    });

    it('should NOT render Partner Dashboard card for non-admin partner users', async () => {
      vi.mocked(apiClient.get).mockResolvedValue({ partner: { id: '123' } });

      render(<SettingsPage />);

      await waitFor(() => {
        expect(screen.queryByText('Partner Dashboard')).not.toBeInTheDocument();
      });
    });
  });

  describe('Standard Cards', () => {
    it('should always render Account section', async () => {
      render(<SettingsPage />);

      await waitFor(() => {
        // "Account" appears both as section heading and card title
        expect(screen.getAllByText('Account').length).toBeGreaterThanOrEqual(1);
        expect(screen.getByText('Preferences')).toBeInTheDocument();
      });
    });

    it('should always render Billing & Usage section', async () => {
      render(<SettingsPage />);

      await waitFor(() => {
        expect(screen.getByText('Billing & Usage')).toBeInTheDocument();
        expect(screen.getByText('Credits & Billing')).toBeInTheDocument();
        expect(screen.getByText('Usage History')).toBeInTheDocument();
      });
    });

    it('should always render Legal section', async () => {
      render(<SettingsPage />);

      await waitFor(() => {
        expect(screen.getByText('Legal')).toBeInTheDocument();
        expect(screen.getByText('Terms of Service')).toBeInTheDocument();
        expect(screen.getByText('Privacy Policy')).toBeInTheDocument();
        expect(screen.getByText('Imprint')).toBeInTheDocument();
      });
    });
  });

  describe('Admin section placement', () => {
    it('should render Admin section before Account section when user is admin', async () => {
      mockUseUserRole.mockReturnValue({
        role: 'admin' as const,
        isAdmin: true,
        isModerator: false,
        isPrivileged: true,
        isLoading: false,
        isAuthenticated: true,
      });

      render(<SettingsPage />);

      await waitFor(() => {
        const allHeadings = screen.getAllByRole('heading', { level: 2 });
        const headingTexts = allHeadings.map(h => h.textContent);

        const adminIndex = headingTexts.indexOf('Administration');
        const accountIndex = headingTexts.indexOf('Account');

        expect(adminIndex).toBeGreaterThan(-1);
        expect(accountIndex).toBeGreaterThan(-1);
        expect(adminIndex).toBeLessThan(accountIndex);
      });
    });
  });
});
