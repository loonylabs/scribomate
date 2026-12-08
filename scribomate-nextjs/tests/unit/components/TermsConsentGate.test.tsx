// @vitest-environment jsdom
/**
 * The terms gate — what it must not take away.
 *
 * Termination rather than suspension is deliberate: the
 * customer keeps working until the deadline and uses up the credit they paid
 * for, and the dialogue tells them so ("nothing changes until then"). A modal
 * with no way back into the app turns that promise into its opposite, and it
 * does so for everyone the moment CURRENT_TOS_VERSION is raised, before any
 * notice has gone out and before any deadline runs.
 *
 * After the deadline the opposite holds: the contract has ended, so there is
 * nothing left to keep working with, and the way past the dialogue closes.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import React from 'react';

const signOut = vi.fn();
const push = vi.fn();
const getTosStatus = vi.fn();
const recordTosAcceptance = vi.fn();

vi.mock('@/lib/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1', email: 'kunde@example.com' }, isLoading: false, signOut }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), forward: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/lib/services/compliance.service', () => ({
  complianceService: {
    getTosStatus: () => getTosStatus(),
    recordTosAcceptance: () => recordTosAcceptance(),
  },
}));

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const { TermsConsentGate } = await import('@/components/shared/TermsConsentGate');

const inDays = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString();
};

/** Opens the gate and steps through to the consequence screen. */
async function openConsequence() {
  await screen.findByText(/AGB haben sich geändert/i);
  fireEvent.click(screen.getByRole('button', { name: /nicht zustimmen/i }));
  await screen.findByText(/endet dein Vertrag/i);
}

beforeEach(() => {
  vi.clearAllMocks();
  recordTosAcceptance.mockResolvedValue({ success: true });
});

describe('TermsConsentGate — while the notice period runs', () => {
  it('lets the customer back into the app instead of signing them out', async () => {
    getTosStatus.mockResolvedValue({ hasAccepted: false, terminationEffectiveAt: inDays(60) });
    render(<TermsConsentGate />);
    await openConsequence();

    fireEvent.click(screen.getByRole('button', { name: /später entscheiden/i }));

    await waitFor(() => {
      expect(screen.queryByText(/endet dein Vertrag/i)).not.toBeInTheDocument();
    });
    expect(signOut).not.toHaveBeenCalled();
  });

  it('offers the same way out before any notice has been sent', async () => {
    getTosStatus.mockResolvedValue({ hasAccepted: false, terminationEffectiveAt: null });
    render(<TermsConsentGate />);
    await openConsequence();

    fireEvent.click(screen.getByRole('button', { name: /später entscheiden/i }));

    await waitFor(() => {
      expect(screen.queryByText(/endet dein Vertrag/i)).not.toBeInTheDocument();
    });
    expect(signOut).not.toHaveBeenCalled();
  });

  it('still records the acceptance when the customer agrees', async () => {
    getTosStatus.mockResolvedValue({ hasAccepted: false, terminationEffectiveAt: inDays(60) });
    render(<TermsConsentGate />);
    await screen.findByText(/AGB haben sich geändert/i);

    fireEvent.click(screen.getByRole('button', { name: /zustimmen und weiter/i }));

    await waitFor(() => expect(recordTosAcceptance).toHaveBeenCalledOnce());
  });
});

describe('TermsConsentGate — once the deadline has passed', () => {
  it('closes the way past the dialogue', async () => {
    getTosStatus.mockResolvedValue({ hasAccepted: false, terminationEffectiveAt: inDays(-1) });
    render(<TermsConsentGate />);
    await openConsequence();

    expect(screen.queryByRole('button', { name: /später entscheiden/i })).not.toBeInTheDocument();
  });

  it('leaves signing out available', async () => {
    getTosStatus.mockResolvedValue({ hasAccepted: false, terminationEffectiveAt: inDays(-1) });
    render(<TermsConsentGate />);
    await openConsequence();

    fireEvent.click(screen.getByRole('button', { name: /abmelden/i }));
    expect(signOut).toHaveBeenCalled();
  });
});
