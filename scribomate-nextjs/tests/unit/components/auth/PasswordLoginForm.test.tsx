// @vitest-environment jsdom
/**
 * PasswordLoginForm — the email + password sign-in next to Google.
 *
 * Shown only when NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN=true (local / self-hosted
 * setups without a Google OAuth client). It follows the same consent order as
 * the Google button: terms checkbox first, pending-terms flag set before the
 * session exists, so AuthContext records the acceptance after sign-in.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

const signInWithPasswordChecked = vi.fn();
const markTosPendingAcceptance = vi.fn();
const clearPendingTosAcceptance = vi.fn();
const probeClient = { name: 'probe' };
const appClient = { name: 'app' };

vi.mock('@/lib/auth/passwordSignIn', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth/passwordSignIn')>()),
  signInWithPasswordChecked: (...args: unknown[]) => signInWithPasswordChecked(...args),
  getPasswordProbeClient: () => probeClient,
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => appClient,
}));

vi.mock('@/lib/services/compliance.service', () => ({
  complianceService: {
    markTosPendingAcceptance: () => markTosPendingAcceptance(),
    clearPendingTosAcceptance: () => clearPendingTosAcceptance(),
  },
}));

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const { PasswordLoginForm } = await import('@/components/auth/PasswordLoginForm');

const FLAG = 'NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN';

function fillAndSubmit(email = 'e2e-approved@scribomate.test', password = 'secret') {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in with email' }));
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  markTosPendingAcceptance.mockResolvedValue(undefined);
  clearPendingTosAcceptance.mockResolvedValue(undefined);
  vi.stubEnv(FLAG, 'true');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('PasswordLoginForm — visibility', () => {
  it('renders nothing when the flag is unset (hosted builds stay Google-only)', () => {
    vi.stubEnv(FLAG, '');
    const { container } = render(<PasswordLoginForm tosAccepted onTosMissing={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing when the flag is "false"', () => {
    vi.stubEnv(FLAG, 'false');
    const { container } = render(<PasswordLoginForm tosAccepted onTosMissing={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders email, password and submit when the flag is "true"', () => {
    render(<PasswordLoginForm tosAccepted onTosMissing={vi.fn()} />);
    expect(screen.getByLabelText('Email')).toHaveAttribute('type', 'email');
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
    expect(screen.getByRole('button', { name: 'Sign in with email' })).toBeEnabled();
  });

  it('keeps the submit button disabled until the terms are accepted', () => {
    render(<PasswordLoginForm tosAccepted={false} onTosMissing={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Sign in with email' })).toBeDisabled();
  });
});

describe('PasswordLoginForm — submit', () => {
  it('flags missing consent instead of signing in', async () => {
    const onTosMissing = vi.fn();
    render(<PasswordLoginForm tosAccepted={false} onTosMissing={onTosMissing} />);

    fireEvent.submit(screen.getByRole('button', { name: 'Sign in with email' }).closest('form')!);

    await waitFor(() => expect(onTosMissing).toHaveBeenCalled());
    expect(signInWithPasswordChecked).not.toHaveBeenCalled();
    expect(markTosPendingAcceptance).not.toHaveBeenCalled();
  });

  it('marks the terms pending BEFORE the session exists, then hands over the return target', async () => {
    signInWithPasswordChecked.mockResolvedValue({ kind: 'signed-in' });
    const onSignedIn = vi.fn();
    render(
      <PasswordLoginForm tosAccepted onTosMissing={vi.fn()} returnTo="/dashboard" onSignedIn={onSignedIn} />,
    );

    fillAndSubmit();

    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith('/dashboard'));
    expect(signInWithPasswordChecked).toHaveBeenCalledWith('e2e-approved@scribomate.test', 'secret', {
      probe: probeClient,
      app: appClient,
    });
    expect(markTosPendingAcceptance.mock.invocationCallOrder[0]).toBeLessThan(
      signInWithPasswordChecked.mock.invocationCallOrder[0],
    );
    expect(clearPendingTosAcceptance).not.toHaveBeenCalled();
  });

  it('falls back to the return URL the login dialog stored', async () => {
    signInWithPasswordChecked.mockResolvedValue({ kind: 'signed-in' });
    sessionStorage.setItem('scribomate-login-return-url', '/book-creator');
    const onSignedIn = vi.fn();
    render(<PasswordLoginForm tosAccepted onTosMissing={vi.fn()} onSignedIn={onSignedIn} />);

    fillAndSubmit();

    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith('/book-creator'));
  });

  it('never navigates to another origin', async () => {
    signInWithPasswordChecked.mockResolvedValue({ kind: 'signed-in' });
    const onSignedIn = vi.fn();
    render(
      <PasswordLoginForm
        tosAccepted
        onTosMissing={vi.fn()}
        returnTo="https://evil.example/steal"
        onSignedIn={onSignedIn}
      />,
    );

    fillAndSubmit();

    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith('/'));
  });

  it.each([
    ['invalid-credentials', 'Wrong email or password.'],
    ['email-not-confirmed', 'This email address has not been confirmed yet.'],
    [
      'pending-approval',
      'This account has not been approved yet. An admin can approve it under Admin → Beta Users.',
    ],
    ['failed', 'Sign-in failed. Please try again.'],
  ])('shows the %s message, stays on the form and withdraws the pending terms flag', async (kind, text) => {
    signInWithPasswordChecked.mockResolvedValue({ kind });
    const onSignedIn = vi.fn();
    render(<PasswordLoginForm tosAccepted onTosMissing={vi.fn()} onSignedIn={onSignedIn} />);

    fillAndSubmit();

    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(onSignedIn).not.toHaveBeenCalled();
    expect(clearPendingTosAcceptance).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Sign in with email' })).toBeEnabled();
  });

  it('treats a thrown error like a failed sign-in', async () => {
    signInWithPasswordChecked.mockRejectedValue(new Error('network down'));
    render(<PasswordLoginForm tosAccepted onTosMissing={vi.fn()} onSignedIn={vi.fn()} />);

    fillAndSubmit();

    expect(await screen.findByRole('alert')).toHaveTextContent('Sign-in failed. Please try again.');
  });
});
