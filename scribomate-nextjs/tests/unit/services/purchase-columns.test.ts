/**
 * The column list behind getPurchaseById.
 *
 * Found by making a purchase. The order confirmation has a section
 * headed "Ihre Zustimmung beim Kauf" ("your consent at purchase") which
 * arrived **empty** — while the wording sat in the database exactly as it
 * should. The webhook reads the purchase through `PURCHASE_COLUMNS`, that list
 * omitted `withdrawal_consent_text`, and
 * `existingPurchase?.withdrawal_consent_text ?? ''` therefore resolved to an
 * empty string on every confirmation.
 *
 * Ten tests cover the template and all of them passed, because they hand the
 * text in directly. Nothing tested the path that fetches it. That gap is what
 * this file closes.
 *
 * The consent text is not decoration: the confirmation is what discharges
 * § 312f BGB, and "what you agreed to" is the part a customer would be shown
 * in a dispute. Reading it against an explicit list means a future egress
 * optimisation can drop it again — so the list itself is asserted.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const SOURCE = readFileSync(
  join(process.cwd(), 'src/lib/services/billing/purchase.service.ts'),
  'utf8'
);

/** The literal passed to `.select()` by getPurchaseById and confirmPurchase. */
function purchaseColumns(): string[] {
  const match = SOURCE.match(
    /private static readonly PURCHASE_COLUMNS = `([\s\S]*?)`/
  );
  if (!match) throw new Error('PURCHASE_COLUMNS not found — was it renamed?');
  return match[1]
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);
}

describe('PURCHASE_COLUMNS', () => {
  it('includes the consent wording the order confirmation reproduces', () => {
    // Without this the confirmation ships an empty consent section.
    expect(purchaseColumns()).toContain('withdrawal_consent_text');
  });

  it('includes everything the confirmation email prints', () => {
    // Each of these appears in the mail. A column missing here does not throw,
    // it prints nothing — the failure is silent by construction.
    const columns = purchaseColumns();
    for (const needed of [
      'package_id',
      'credits_purchased',
      'paid_total_cents',
      'withdrawal_consent_text',
    ]) {
      expect(columns, `missing: ${needed}`).toContain(needed);
    }
  });

  it('still carries the fields the refund calculation depends on', () => {
    const columns = purchaseColumns();
    for (const needed of ['paid_total_cents', 'refunded_total_cents', 'payment_status']) {
      expect(columns, `missing: ${needed}`).toContain(needed);
    }
  });
});
