-- Record what the customer actually paid, alongside what we expected.
--
-- Background (2026-07-30): bill_credit_purchases.price_cents holds the amount
-- our own config computed at checkout time. That is an intent, not a fact —
-- Lemon Squeezy is the merchant of record and determines the final amount,
-- including VAT for the buyer's country. The webhook already receives subtotal,
-- tax, total and currency but only forwarded them into the ledger metadata
-- JSON, where they are impractical to query.
--
-- These columns are needed for:
--   * the order confirmation email (must state the amount actually charged)
--   * refunding leftover paid credits on account deletion, pro rata per order
--   * bookkeeping (gross/net split depends on the buyer's country)
--
-- All columns are nullable: rows created before this migration have no such
-- data, and inventing a value would be worse than an honest gap.

ALTER TABLE bill_credit_purchases
  -- Gross amount actually charged, in the currency below. Source: order webhook `total`.
  ADD COLUMN IF NOT EXISTS paid_total_cents integer,
  -- Tax portion of paid_total_cents. Source: order webhook `tax`.
  ADD COLUMN IF NOT EXISTS paid_tax_cents integer,
  -- ISO 4217, e.g. 'EUR'. Source: order webhook `currency`.
  ADD COLUMN IF NOT EXISTS paid_currency text,
  -- Tax rate as a decimal percentage, e.g. 19.00. Null when no tax was applied.
  ADD COLUMN IF NOT EXISTS paid_tax_rate numeric(5,2),
  -- Whether the store charged tax-inclusive. Determines how to read the amounts:
  -- true  → paid_total_cents is the price shown, tax already inside
  -- false → tax was added on top of the listed price
  ADD COLUMN IF NOT EXISTS paid_tax_inclusive boolean,
  -- Human-facing order number shown in the Lemon Squeezy dashboard. Needed to
  -- tell the operator which order to refund; distinct from payment_reference,
  -- which holds the API order id.
  ADD COLUMN IF NOT EXISTS ls_order_number bigint,
  -- Test-store order. Must never be counted as revenue.
  ADD COLUMN IF NOT EXISTS is_test_mode boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN bill_credit_purchases.price_cents IS
  'Expected gross amount at checkout time, derived from our package config. Compare against paid_total_cents; a mismatch means the config drifted from Lemon Squeezy.';
COMMENT ON COLUMN bill_credit_purchases.paid_total_cents IS
  'Gross amount actually charged, reported by Lemon Squeezy. Authoritative for refunds and receipts.';
COMMENT ON COLUMN bill_credit_purchases.is_test_mode IS
  'Order originated from the Lemon Squeezy test store. Excluded from revenue.';

-- Refund calculation on account deletion walks a user's completed purchases
-- newest-first; test orders are excluded.
CREATE INDEX IF NOT EXISTS idx_bill_credit_purchases_user_paid
  ON bill_credit_purchases (user_id, created_at DESC)
  WHERE payment_status = 'completed' AND is_test_mode = false;
