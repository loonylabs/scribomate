/**
 * What the order confirmation actually contains, loaded the way it is loaded
 * in production.
 *
 * The template already had ten tests. All ten passed while every confirmation
 * ever sent carried an empty consent section — because they hand the wording
 * in as an argument, and the defect was in fetching it. "delivered" from the
 * mail provider says nothing about this either; that only means a server
 * accepted the bytes.
 *
 * So this file starts from a purchase row, goes through the loader every send
 * path now uses, and asserts on the rendered document. It is the shape of test
 * that would have caught it, and the reason it did not exist is that nobody
 * looked at a confirmation after a real purchase.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const maybeSingleMock = vi.fn();
const selectSpy = vi.fn();

vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: () => ({
    from: () => {
      const chain: Record<string, unknown> = {
        select: (cols: string) => {
          selectSpy(cols);
          return chain;
        },
        eq: () => chain,
        maybeSingle: maybeSingleMock,
      };
      return chain;
    },
  }),
}));

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { loadOrderConfirmationData } from '@/lib/email/orderConfirmationData';
import {
  buildOrderConfirmationHtml,
  buildOrderConfirmationText,
} from '@/lib/email/templates/orderConfirmation';
import { WITHDRAWAL_CONSENT_TEXT } from '@/shared/config/withdrawal-consent';

/** A purchase as the webhook leaves it. */
const ROW = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  user_id: 'user-1',
  email_at_purchase: 'buyer@example.com',
  package_id: 'starter',
  credits_purchased: 250000,
  price_cents: 999,
  paid_total_cents: 999,
  paid_tax_cents: 0,
  paid_currency: 'EUR',
  ls_order_number: 1234534,
  withdrawal_consent_text: WITHDRAWAL_CONSENT_TEXT,
  created_at: '2026-08-01T22:02:00Z',
};

beforeEach(() => {
  vi.clearAllMocks();
  maybeSingleMock.mockResolvedValue({ data: ROW, error: null });
});

describe('order confirmation contents, end to end from the row', () => {
  it('reproduces the consent wording the customer accepted', async () => {
    const loaded = await loadOrderConfirmationData(ROW.id);
    const html = buildOrderConfirmationHtml(loaded!.data);
    const text = buildOrderConfirmationText(loaded!.data);

    // The section exists in both renderings and is not empty. An empty one is
    // exactly what shipped until 2026-08-02.
    expect(loaded!.data.consentText.length).toBeGreaterThan(50);
    expect(html).toContain('Zustimmung');
    // First clause of the shipped wording, so a reworded version fails loudly
    // rather than passing on a substring that happens to survive.
    expect(html).toContain('Platzhalter – hier eigene Zustimmungserklärung');
    expect(text).toContain('Platzhalter – hier eigene Zustimmungserklärung');
  });

  it('asks the database for the consent column', async () => {
    // Guards the actual defect: an explicit column list that silently omits a
    // field the template prints.
    await loadOrderConfirmationData(ROW.id);

    expect(selectSpy).toHaveBeenCalled();
    expect(String(selectSpy.mock.calls[0][0])).toContain('withdrawal_consent_text');
  });

  it('carries order number, amount and the withdrawal instruction', async () => {
    const loaded = await loadOrderConfirmationData(ROW.id);
    const html = buildOrderConfirmationHtml(loaded!.data);

    expect(html).toContain('1234534');
    expect(html).toContain('9,99');
    expect(html).toContain('Widerrufsbelehrung');
    // The provider is named so the recipient knows where a withdrawal goes.
    expect(html).toMatch(/Lemon Squeezy/);
  });

  it('lets the caller override what the payment provider knows better', async () => {
    // The webhook holds the authoritative figures before our own row records
    // them; its values must win.
    const loaded = await loadOrderConfirmationData(ROW.id, {
      paidTotalCents: 2299,
      currency: 'EUR',
      customerName: 'Erika Mustermann',
    });

    expect(loaded!.data.paidTotalCents).toBe(2299);
    expect(loaded!.data.customerName).toBe('Erika Mustermann');
    // …but it must not override what only the row knows.
    expect(loaded!.data.consentText).toBe(WITHDRAWAL_CONSENT_TEXT);
  });

  it('falls back to the catalogue price on rows written before paid amounts', async () => {
    maybeSingleMock.mockResolvedValue({
      data: { ...ROW, paid_total_cents: null, paid_currency: null },
      error: null,
    });

    const loaded = await loadOrderConfirmationData(ROW.id);

    expect(loaded!.data.paidTotalCents).toBe(999);
    expect(loaded!.data.currency).toBe('EUR');
  });

  it('reports a missing purchase instead of rendering an empty confirmation', async () => {
    maybeSingleMock.mockResolvedValue({ data: null, error: null });

    expect(await loadOrderConfirmationData(ROW.id)).toBeNull();
  });
});
