-- Record whether the order confirmation actually reached the customer.
--
-- The confirmation carries the withdrawal instruction on a durable medium
-- (§ 312f BGB). Until now a failed send produced a log line and nothing else:
-- the purchase succeeded, the credits were granted, and the obligation was
-- quietly unmet with no way to notice or to retry. On 2026-07-30 that case
-- occurred for real — Gmail throttled the Cloudflare relay and six of eight
-- deliveries failed — so this is an observed failure mode, not a hypothetical.
--
-- Kept on the purchase rather than in a queue table: there is exactly one
-- confirmation per purchase, and the purchase is what an operator looks up.
--
-- NULL status = never attempted. That covers every row written before this
-- migration, and it is deliberately distinct from 'failed': we do not know
-- whether those were delivered, and pretending otherwise would be worse than
-- admitting the gap.

ALTER TABLE public.bill_credit_purchases
  ADD COLUMN IF NOT EXISTS confirmation_email_status text
    CHECK (confirmation_email_status IN ('sent', 'failed', 'no_recipient')),
  ADD COLUMN IF NOT EXISTS confirmation_email_at timestamptz,
  ADD COLUMN IF NOT EXISTS confirmation_email_error text,
  ADD COLUMN IF NOT EXISTS confirmation_email_attempts integer NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.bill_credit_purchases.confirmation_email_status IS
  'Delivery outcome of the order confirmation. NULL = never attempted (pre-2026-08-01 rows included).';
COMMENT ON COLUMN public.bill_credit_purchases.confirmation_email_error IS
  'Provider detail for the last failure. Cleared on a successful resend.';
COMMENT ON COLUMN public.bill_credit_purchases.confirmation_email_attempts IS
  'Send attempts including retries, so a repeatedly failing address is visible as such.';

-- Partial index: the queue an operator works from is only ever the failures,
-- and they are the rare case.
CREATE INDEX IF NOT EXISTS idx_bill_credit_purchases_confirmation_failed
  ON public.bill_credit_purchases (created_at DESC)
  WHERE confirmation_email_status IN ('failed', 'no_recipient');
