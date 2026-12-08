/**
 * The order confirmation is the durable medium for the statutory withdrawal
 * instruction. These tests guard the two ways that can silently break:
 * a paragraph going missing, and the amounts being wrong.
 */

import { describe, it, expect } from 'vitest';
import {
  buildOrderConfirmationHtml,
  buildOrderConfirmationSubject,
  buildOrderConfirmationText,
  type OrderConfirmationData,
} from '@/lib/email/templates/orderConfirmation';
import { WITHDRAWAL_CONSENT_TEXT } from '@/shared/config/withdrawal-consent';
import landingDe from '../../../public/locales/de/landing.json';

const withdrawal = landingDe.legal.withdrawal as Record<string, string>;

const order: OrderConfirmationData = {
  customerName: 'Erika Mustermann',
  orderNumber: 1234567,
  purchasedAt: '2026-07-31T10:00:00.000Z',
  packageName: 'Starter — 250.000 Credits',
  credits: 250_000,
  paidTotalCents: 999,
  paidTaxCents: 160,
  currency: 'EUR',
  consentText: WITHDRAWAL_CONSENT_TEXT,
};

/**
 * Keys that belong to the page around the instruction, not the instruction.
 *
 * Everything else in `legal.withdrawal` must appear in the email. Listing the
 * exceptions rather than the requirements is the whole point: a hand-maintained
 * list of required paragraphs stays green when a new paragraph (such as the
 * model withdrawal form) is added to the page but never to the list.
 *
 * Adding a paragraph to the public page fails this test until the email
 * carries it too. Adding an exception is a deliberate act with a reason.
 */
const PAGE_CHROME_ONLY = new Set([
  'title', // page heading, the email has its own
  'metaTitle',
  'metaDescription',
]);

/** Everything the public page shows, minus its chrome. */
const REQUIRED_PARAGRAPHS = Object.keys(withdrawal).filter(
  (key) => typeof withdrawal[key] === 'string' && !PAGE_CHROME_ONLY.has(key)
);

describe('order confirmation email', () => {
  it('carries the full withdrawal instruction in the text part', () => {
    // Case-insensitive: the text rendering upper-cases section headings, so a
    // heading like "Folgen des Widerrufs" appears as "FOLGEN DES WIDERRUFS".
    // The question is whether the content is there, not in which casing.
    const text = buildOrderConfirmationText(order).toLowerCase();
    for (const key of REQUIRED_PARAGRAPHS) {
      expect(text, `missing paragraph: ${key}`).toContain(withdrawal[key].toLowerCase());
    }
  });

  it('carries the full withdrawal instruction in the HTML part', () => {
    const html = buildOrderConfirmationHtml(order).toLowerCase();
    for (const key of REQUIRED_PARAGRAPHS) {
      // The HTML escapes quotes, so compare on a quote-free prefix.
      const probe = withdrawal[key].split('"')[0].slice(0, 80).toLowerCase();
      expect(html, `missing paragraph: ${key}`).toContain(probe);
    }
  });

  it('states the amount actually charged, not a computed one', () => {
    const text = buildOrderConfirmationText(order);
    expect(text).toContain('9,99');
    expect(text).toContain('1,60'); // tax portion
  });

  it('reproduces the stored consent wording verbatim', () => {
    // This is evidence of what the customer agreed to — paraphrasing it in the
    // receipt would undermine the record.
    expect(buildOrderConfirmationText(order)).toContain(order.consentText);
  });

  it('names the provider so the recipient knows where to send a withdrawal', () => {
    const text = buildOrderConfirmationText(order);
    expect(text).toContain(withdrawal.addressName);
    expect(text).toContain(withdrawal.addressEmail);
  });

  it('omits the tax line when no tax was reported', () => {
    const text = buildOrderConfirmationText({ ...order, paidTaxCents: null });
    expect(text).not.toContain('davon Umsatzsteuer');
  });

  it('works without an order number or customer name', () => {
    const minimal = { ...order, orderNumber: null, customerName: null };
    expect(buildOrderConfirmationSubject(minimal)).toBe('Ihre Bestellung bei Scribomate');
    expect(buildOrderConfirmationText(minimal)).toContain('Hallo,');
  });

  it('marks test messages in the body, not just the subject', () => {
    // A forwarded or printed mail loses the subject prefix; the warning has to
    // survive in the message itself.
    const text = buildOrderConfirmationText({ ...order, isTest: true });
    const html = buildOrderConfirmationHtml({ ...order, isTest: true });
    expect(text).toContain('TESTNACHRICHT');
    expect(html).toContain('TESTNACHRICHT');
  });

  it('shows no test banner on a real confirmation', () => {
    expect(buildOrderConfirmationText(order)).not.toContain('TESTNACHRICHT');
    expect(buildOrderConfirmationHtml(order)).not.toContain('TESTNACHRICHT');
  });

  it('escapes HTML in customer-supplied values', () => {
    const html = buildOrderConfirmationHtml({ ...order, customerName: '<script>alert(1)</script>' });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });
});
