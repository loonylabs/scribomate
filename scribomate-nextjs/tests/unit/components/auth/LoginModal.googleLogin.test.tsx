// @vitest-environment jsdom
/**
 * NEXT_PUBLIC_ENABLE_GOOGLE_LOGIN: unset keeps the Google button (hosted app
 * unchanged); "false" hides it and its hint, leaving the password form; with
 * both methods off a developer message replaces the empty dialog.
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';

vi.mock('@/lib/contexts/AuthContext', () => ({
  useAuth: () => ({ signInWithGoogle: vi.fn() }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), forward: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/lib/services/compliance.service', () => ({
  complianceService: {
    markTosPendingAcceptance: vi.fn(),
    clearPendingTosAcceptance: vi.fn(),
  },
}));

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const { LoginModal } = await import('@/components/shared/LoginModal');

const GOOGLE = 'NEXT_PUBLIC_ENABLE_GOOGLE_LOGIN';
const PASSWORD = 'NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('LoginModal — Google login flag', () => {
  it('shows the Google button and hint when the flag is unset', () => {
    vi.stubEnv(GOOGLE, '');
    render(<LoginModal isOpen onClose={vi.fn()} />);

    expect(screen.getByText('Mit Google fortfahren')).toBeInTheDocument();
    expect(screen.getByText(/Mit Google wird automatisch ein Konto erstellt/)).toBeInTheDocument();
  });

  it('hides every Google entry and keeps the password form when the flag is "false"', () => {
    vi.stubEnv(GOOGLE, 'false');
    vi.stubEnv(PASSWORD, 'true');
    render(<LoginModal isOpen onClose={vi.fn()} />);

    expect(screen.queryByText('Mit Google fortfahren')).not.toBeInTheDocument();
    expect(screen.queryByText(/Mit Google wird automatisch/)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
  });

  it('explains the setup when both login methods are off', () => {
    vi.stubEnv(GOOGLE, 'false');
    vi.stubEnv(PASSWORD, '');
    render(<LoginModal isOpen onClose={vi.fn()} />);

    expect(screen.queryByText('Mit Google fortfahren')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN');
    expect(screen.getByRole('alert')).toHaveTextContent('NEXT_PUBLIC_ENABLE_GOOGLE_LOGIN');
  });
});
