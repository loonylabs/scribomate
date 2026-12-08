-- Refund requests: one record for every way money has to go back to a customer.
--
-- Background (2026-07-31): four paths end the same way — a statutory withdrawal
-- (Widerruf), a customer who declines changed terms and whose contract is
-- therefore terminated, a voluntary account deletion with paid credits left,
-- and the operator cancelling an account. In each case the account goes away
-- and paid leftover credits have to be returned. Until now none of this was
-- recorded anywhere: incoming withdrawal declarations lived only in an inbox.
--
-- Execution is manual in the Lemon Squeezy dashboard; this table is the work
-- queue, the audit trail, and — after the account is gone — the snapshot the
-- privacy policy (§ 17) promises.
--
-- Retention differs by reason, per the published privacy policy:
--   withdrawal                      → 8 years  (contract evidence)
--   tos_terminated/account_deletion → 3 years to year end (deletion snapshot)
-- Not enforced by a job: at the expected volumes a documented rule plus the
-- admin view is honest and cheaper than machinery nobody watches.

CREATE TABLE IF NOT EXISTS bill_refund_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Dropped to NULL when the account is deleted; the row itself must survive,
  -- which is what makes it the deletion snapshot. Same pattern as
  -- bill_credit_purchases.user_id.
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,

  -- Text copy, deliberately duplicated: once user_id is NULL this is the only
  -- thing tying the record to a person. Mirrors email_at_purchase.
  email_at_request text NOT NULL,

  reason text NOT NULL
    CHECK (reason IN ('withdrawal', 'tos_terminated', 'account_deletion')),

  -- Set for 'withdrawal' only: that claim is the full price of one specific
  -- order, not a share of the remaining balance. NULL for the other reasons,
  -- where the anchor is the balance across all orders.
  purchase_id uuid REFERENCES bill_credit_purchases(id) ON DELETE SET NULL,

  -- Balance at the time of the request. Not reconstructible afterwards:
  -- bill_credit_ledger is hard-deleted with the account, so nothing survives
  -- from which to re-derive it.
  credits_at_request integer NOT NULL,

  -- Computed, never typed in by an operator. How it is derived depends on
  -- `reason` — see refund.service.ts.
  refundable_cents integer NOT NULL CHECK (refundable_cents >= 0),

  -- ISO 4217, taken from the order's paid_currency. Lemon Squeezy settles per
  -- order, so this is not necessarily EUR.
  currency text NOT NULL,

  -- Per order: ls_order_number, paid amount, share allocated here. Doubles as
  -- the operator's instruction for the dashboard and as the record of how the
  -- amount was arrived at.
  order_breakdown jsonb NOT NULL DEFAULT '[]'::jsonb,

  -- rejected = nothing owed, or the customer waived the refund.
  -- failed     = the refund was attempted at Lemon Squeezy and did not go
  --              through; needs a different payout route, which is not the
  --              same situation as owing nothing.
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'completed', 'rejected', 'failed')),

  -- When the declaration reached us — the date the statutory clock runs from.
  -- Deliberately separate from created_at: a withdrawal that arrived by email
  -- on Monday and is entered on Thursday is still effective from Monday.
  received_at timestamptz NOT NULL DEFAULT now(),

  -- Lemon Squeezy refund id, entered after the money actually moved.
  refund_reference text,

  -- Filled only when the money did not go back the way it came. The withdrawal
  -- instruction promises the original payment method unless expressly agreed
  -- otherwise, so a deviation has to be recorded, not just done.
  payout_deviation text,

  -- SET NULL, not CASCADE: without it, deleting an admin account would fail on
  -- this foreign key and abort the whole deletion cascade.
  processed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  processed_at timestamptz,

  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  -- A withdrawal without its order cannot be priced.
  CONSTRAINT bill_refund_requests_withdrawal_needs_purchase
    CHECK (reason <> 'withdrawal' OR purchase_id IS NOT NULL)
);

COMMENT ON TABLE bill_refund_requests IS
  'Work queue and audit trail for money owed back to customers (withdrawal, terminated terms, account deletion). Survives account deletion with user_id = NULL and therefore doubles as the deletion snapshot promised in the privacy policy § 17.';
COMMENT ON COLUMN bill_refund_requests.received_at IS
  'When the declaration reached us — start of the statutory 14-day refund period. May predate created_at for requests arriving by email.';
COMMENT ON COLUMN bill_refund_requests.credits_at_request IS
  'Balance when the request was filed. Cannot be recomputed later: the credit ledger is deleted along with the account.';
COMMENT ON COLUMN bill_refund_requests.order_breakdown IS
  'Array of {purchase_id, ls_order_number, paid_total_cents, allocated_cents}. Operator instruction for the Lemon Squeezy dashboard and evidence of how refundable_cents was derived.';
COMMENT ON COLUMN bill_refund_requests.status IS
  'rejected = nothing owed or refund waived. failed = attempted at Lemon Squeezy and unsuccessful, needs another payout route.';

-- The admin list is filtered by status and sorted by deadline; the per-user
-- lookup guards against filing a second request while one is open.
CREATE INDEX IF NOT EXISTS idx_bill_refund_requests_open
  ON bill_refund_requests (status, received_at)
  WHERE status IN ('pending', 'processing');
CREATE INDEX IF NOT EXISTS idx_bill_refund_requests_user
  ON bill_refund_requests (user_id, created_at DESC);
-- Refund calculation subtracts what was already paid back per order.
CREATE INDEX IF NOT EXISTS idx_bill_refund_requests_purchase
  ON bill_refund_requests (purchase_id)
  WHERE purchase_id IS NOT NULL;

-- No user-facing policy: everything goes through admin routes on the service
-- role. A user sees their own status through a narrow endpoint that filters by
-- user_id server-side, not by reading this table directly.
ALTER TABLE bill_refund_requests ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER set_bill_refund_requests_updated_at
  BEFORE UPDATE ON bill_refund_requests
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ---------------------------------------------------------------------------
-- Evidence that the withdrawal right has expired.
--
-- The withdrawal instruction lets the right lapse "with the first use of the
-- credits". That was not provable: the ledger records deductions against the
-- user, never against the order they came from. Without this column every
-- withdrawal would have to be honoured in full, however much was already used.
--
-- No backfill: production currently holds zero purchases, so there is nothing
-- to reconstruct. For any row predating this migration NULL means "unknown",
-- and unknown is treated as "still withdrawable" — an error in the customer's
-- favour, which is the right direction for a gap we cannot close.
-- ---------------------------------------------------------------------------
ALTER TABLE bill_credit_purchases
  ADD COLUMN IF NOT EXISTS first_use_at timestamptz;

COMMENT ON COLUMN bill_credit_purchases.first_use_at IS
  'When credits from this order were first spent. Evidence that the withdrawal right has expired (§ 356 Abs. 5 BGB). NULL means unknown, treated as still withdrawable.';
