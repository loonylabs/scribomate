// @vitest-environment jsdom
/**
 * LoginModal wiring for the email + password form: present only behind the
 * flag, and gated by the dialog's own terms checkbox — the one that also gates
 * the Google button — rather than by a second consent of its own.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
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

const FLAG = 'NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('LoginModal — password sign-in', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('offers Google only when the flag is off', () => {
    vi.stubEnv(FLAG, '');
    render(<LoginModal isOpen onClose={vi.fn()} />);

    expect(screen.getByText('Mit Google fortfahren')).toBeInTheDocument();
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
  });

  it('shows the form behind the flag, locked until the dialog terms checkbox is ticked', () => {
    vi.stubEnv(FLAG, 'true');
    render(<LoginModal isOpen onClose={vi.fn()} />);

    const submit = screen.getByRole('button', { name: 'Sign in with email' });
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(submit).toBeDisabled();

    fireEvent.click(screen.getByRole('checkbox'));

    expect(submit).toBeEnabled();
  });
});
