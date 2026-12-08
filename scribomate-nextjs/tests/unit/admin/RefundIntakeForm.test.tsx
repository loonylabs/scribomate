// @vitest-environment jsdom
/**
 * Filing a withdrawal that arrived by email.
 *
 * Four properties matter here, and all four are legal rather than cosmetic:
 *
 *  - the search includes partners, because a partner can withdraw too and the
 *    endpoint hides them by default;
 *  - the amount is never entered, it comes from the purchase history;
 *  - the date of receipt is sent as given, because the fourteen days run from
 *    when the declaration arrived, not from when it was typed in;
 *  - a server-side refusal is shown as a refusal, not swallowed as success.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import React from 'react';

const getMock = vi.fn();
const postMock = vi.fn();
const toastError = vi.fn();
const toastSuccess = vi.fn();

vi.mock('@/lib/services/api.client', () => ({
  apiClient: {
    get: (...args: unknown[]) => getMock(...args),
    post: (...args: unknown[]) => postMock(...args),
  },
}));

vi.mock('@/lib/hooks/useToast', () => ({
  useToast: () => ({ success: toastSuccess, error: toastError, info: vi.fn(), warning: vi.fn() }),
}));

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { RefundIntakeForm } from '@/components/Admin/RefundIntakeForm';

const USER = {
  id: 'u-1',
  email: 'buyer@example.com',
  display_name: 'Buyer',
  created_at: '2026-03-14T08:00:00Z',
};
const PURCHASE = {
  id: 'p-1',
  lsOrderNumber: 1234528,
  packageId: 'medium',
  creditsPurchased: 500,
  paidTotalCents: 999,
  currency: 'EUR',
  refundedTotalCents: 0,
  isTestMode: false,
  createdAt: '2026-07-30T10:00:00Z',
};

/** Opens the form, searches, picks the user and waits for the orders. */
async function openAndPickUser() {
  const onFiled = vi.fn();
  render(<RefundIntakeForm onFiled={onFiled} />);
  fireEvent.click(screen.getByRole('button', { name: /Widerruf erfassen/ }));

  const search = screen.getByPlaceholderText(/E-Mail oder Name/);
  fireEvent.change(search, { target: { value: 'buyer' } });

  // The search is debounced by 300ms.
  await act(async () => {
    vi.advanceTimersByTime(350);
  });

  await waitFor(() => screen.getByText('buyer@example.com'));
  fireEvent.click(screen.getByText('buyer@example.com'));
  await waitFor(() => screen.getByText(/#1234528/));

  return { onFiled };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  getMock.mockImplementation((url: string) =>
    url.includes('/purchases')
      ? Promise.resolve({ purchases: [PURCHASE] })
      : Promise.resolve({ data: [USER] })
  );
  postMock.mockResolvedValue({ created: true, refundableCents: 999, currency: 'EUR' });
});

describe('RefundIntakeForm', () => {
  it('searches with partners included — a partner can withdraw too', async () => {
    await openAndPickUser();

    const searchCall = getMock.mock.calls.find((c) => String(c[0]).includes('/users/search'));
    expect(searchCall).toBeDefined();
    expect(String(searchCall![0])).toContain('includePartners=true');
  });

  it('offers no field for the amount — it is derived from the purchase history', async () => {
    await openAndPickUser();

    const numberFields = document.querySelectorAll('input[type="number"]');
    expect(numberFields.length).toBe(0);
    expect(screen.queryByPlaceholderText(/Betrag/i)).toBeNull();
  });

  it('files the withdrawal against the picked order, with the date of receipt', async () => {
    const { onFiled } = await openAndPickUser();

    fireEvent.click(screen.getByRole('radio'));

    const received = document.querySelector('input[type="datetime-local"]') as HTMLInputElement;
    fireEvent.change(received, { target: { value: '2026-07-15T09:30' } });

    fireEvent.click(screen.getByRole('button', { name: /Widerruf anlegen/ }));

    await waitFor(() => expect(postMock).toHaveBeenCalled());
    const [url, body] = postMock.mock.calls[0] as [string, Record<string, unknown>];
    expect(url).toBe('/api/admin/refund-requests');
    expect(body.reason).toBe('withdrawal');
    expect(body.purchaseId).toBe('p-1');
    expect(body.userId).toBe('u-1');
    // Sent as the operator entered it, not as "now".
    expect(new Date(body.receivedAt as string).toISOString()).toBe(
      new Date('2026-07-15T09:30').toISOString()
    );
    expect(body).not.toHaveProperty('refundableCents');

    await waitFor(() => expect(onFiled).toHaveBeenCalled());
  });

  it('cannot be submitted before an order is picked', async () => {
    await openAndPickUser();

    const submit = screen.getByRole('button', { name: /Widerruf anlegen/ });
    expect((submit as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows a refusal as a refusal instead of reporting success', async () => {
    // `created: false` is a 200. Treating it as success would tell the operator
    // a refund is on its way when nothing was filed.
    postMock.mockResolvedValue({
      created: false,
      reason: 'already_open',
      refundableCents: 999,
      currency: 'EUR',
    });
    const { onFiled } = await openAndPickUser();

    fireEvent.click(screen.getByRole('radio'));
    fireEvent.click(screen.getByRole('button', { name: /Widerruf anlegen/ }));

    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(String(toastError.mock.calls[0][0])).toMatch(/bereits ein Antrag offen/i);
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(onFiled).not.toHaveBeenCalled();
  });

  it('marks a test-mode order rather than hiding it', async () => {
    getMock.mockImplementation((url: string) =>
      url.includes('/purchases')
        ? Promise.resolve({ purchases: [{ ...PURCHASE, isTestMode: true }] })
        : Promise.resolve({ data: [USER] })
    );
    await openAndPickUser();

    expect(screen.getByText('Testkauf')).toBeTruthy();
  });

  it('will not let a test-mode order be picked, and says why', async () => {
    // No real money changed hands, so `carriedMoney` excludes it server-side.
    // Offering it anyway walked the operator into an unexplained "nothing
    // refundable" — and on a dev database, where every order is test mode,
    // that was the only reachable outcome.
    getMock.mockImplementation((url: string) =>
      url.includes('/purchases')
        ? Promise.resolve({ purchases: [{ ...PURCHASE, isTestMode: true }] })
        : Promise.resolve({ data: [USER] })
    );
    await openAndPickUser();

    expect((screen.getByRole('radio') as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText(/kein Geld geflossen/i)).toBeTruthy();
  });

  it('will not let a fully refunded order be picked either', async () => {
    getMock.mockImplementation((url: string) =>
      url.includes('/purchases')
        ? Promise.resolve({
            purchases: [{ ...PURCHASE, refundedTotalCents: PURCHASE.paidTotalCents }],
          })
        : Promise.resolve({ data: [USER] })
    );
    await openAndPickUser();

    expect((screen.getByRole('radio') as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText(/bereits vollständig erstattet/i)).toBeTruthy();
  });
});
