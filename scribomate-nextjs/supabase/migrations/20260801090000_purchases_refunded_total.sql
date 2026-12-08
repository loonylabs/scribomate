-- Track how much of an order has been refunded, cumulatively.
--
-- Background (2026-08-01, verified against the Lemon Squeezy test store):
-- `refunded_amount` in the order_refunded payload is CUMULATIVE, not the amount
-- of the individual refund. Two partial refunds of €4.00 and €2.00 on a €9.99
-- order produce refunded_amount = 400 and then 600 — never 200.
--
-- Deducting credits from that figure directly is wrong twice over:
--   * the second event reverses 60% of the package although 40% was already
--     reversed, so 100% comes off for a 60% refund
--   * a redelivered webhook reverses the same amount again
--
-- Storing what we have already settled turns both into a subtraction: deduct
-- only (reported cumulative − already settled), which is zero for a duplicate.
--
-- Two further findings from the same payload, relevant to anyone reading this:
--   * on a partial refund the order keeps `refunded: false` and
--     `refunded_at: null`; only `status` changes, to 'partial_refund'. Code
--     must not test `refunded` to detect that money went back.
--   * the credit deduction is proportional, so this column is in cents and the
--     credit side is derived from it, never the other way round.

ALTER TABLE bill_credit_purchases
  ADD COLUMN IF NOT EXISTS refunded_total_cents integer NOT NULL DEFAULT 0;

COMMENT ON COLUMN bill_credit_purchases.refunded_total_cents IS
  'Cumulative amount refunded for this order, in cents. Mirrors the cumulative refunded_amount Lemon Squeezy reports; the difference against it is what a new refund event actually reverses. 0 means nothing was ever sent back.';

-- Backfill: orders already marked refunded had their full amount returned.
-- paid_total_cents is null for orders predating that column, in which case
-- price_cents is the closest honest figure we hold.
UPDATE bill_credit_purchases
   SET refunded_total_cents = COALESCE(paid_total_cents, price_cents, 0)
 WHERE payment_status = 'refunded'
   AND refunded_total_cents = 0;

-- The refund calculation subtracts this per order when deciding what is still
-- owed, so it is read alongside the completed-purchase filter.
CREATE INDEX IF NOT EXISTS idx_bill_credit_purchases_partially_refunded
  ON bill_credit_purchases (user_id)
  WHERE refunded_total_cents > 0;
