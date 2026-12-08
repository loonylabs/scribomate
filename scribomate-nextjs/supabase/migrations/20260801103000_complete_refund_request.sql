-- Close a refund request and settle the credit side in one transaction.
--
-- The credit deduction has two possible authors and exactly one must win:
--
--   * the order_refunded webhook, which fires when the operator refunds in the
--     Lemon Squeezy dashboard and deducts proportionally on its own
--   * this function, for the case where the webhook never arrived — a dead
--     tunnel, a failed delivery, a refund issued outside the normal path
--
-- So this does not subtract blindly. Per order it compares what the request
-- expected to be settled (settled_before + allocated) against what the order
-- actually shows now, and books only the difference. Webhook arrived → the
-- difference is zero and nothing happens. Webhook missing → the difference is
-- the whole share and it is booked here. Running the function twice is
-- harmless for the same reason.
--
-- Status and booking live in one transaction on purpose: a request marked
-- completed whose credits were never removed, or credits removed against a
-- request still open, both need a human to untangle.

CREATE OR REPLACE FUNCTION complete_refund_request(
  p_request_id uuid,
  p_processed_by uuid,
  p_refund_reference text DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS TABLE (
  success boolean,
  message text,
  credits_deducted integer,
  orders_settled integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_request        bill_refund_requests%ROWTYPE;
  v_share          jsonb;
  v_purchase       bill_credit_purchases%ROWTYPE;
  v_expected_after integer;
  v_missing_cents  integer;
  v_credits        integer;
  v_total_credits  integer := 0;
  v_orders         integer := 0;
BEGIN
  SELECT * INTO v_request
    FROM bill_refund_requests
   WHERE id = p_request_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 'Refund request not found'::text, 0, 0;
    RETURN;
  END IF;

  IF v_request.status NOT IN ('pending', 'processing') THEN
    RETURN QUERY SELECT false,
      format('Refund request is already %s', v_request.status)::text, 0, 0;
    RETURN;
  END IF;

  FOR v_share IN SELECT * FROM jsonb_array_elements(v_request.order_breakdown)
  LOOP
    SELECT * INTO v_purchase
      FROM bill_credit_purchases
     WHERE id = (v_share->>'purchaseId')::uuid
       FOR UPDATE;

    CONTINUE WHEN NOT FOUND;

    -- What the order should show once this request is settled. Capped at the
    -- amount charged: no order can be refunded beyond what was paid for it.
    v_expected_after := LEAST(
      COALESCE((v_share->>'settledBeforeCents')::integer, 0)
        + COALESCE((v_share->>'allocatedCents')::integer, 0),
      COALESCE(v_purchase.paid_total_cents, v_purchase.price_cents, 0)
    );

    v_missing_cents := v_expected_after - COALESCE(v_purchase.refunded_total_cents, 0);

    -- Already booked (by the webhook, or by an earlier run of this function).
    CONTINUE WHEN v_missing_cents <= 0;

    v_credits := ROUND(
      v_purchase.credits_purchased::numeric
      * v_missing_cents::numeric
      / NULLIF(COALESCE(v_purchase.paid_total_cents, v_purchase.price_cents, 0), 0)
    );

    IF v_credits > 0 THEN
      PERFORM add_credits_to_user(
        v_purchase.user_id,
        -v_credits,
        'refund_settlement',
        NULL,
        jsonb_build_object(
          'refund_request_id', p_request_id,
          'purchase_id', v_purchase.id,
          'settled_cents', v_missing_cents,
          'reason', 'webhook did not book this refund'
        )
      );
      v_total_credits := v_total_credits + v_credits;
    END IF;

    UPDATE bill_credit_purchases
       SET refunded_total_cents = v_expected_after,
           payment_status = CASE
             WHEN v_expected_after >= COALESCE(paid_total_cents, price_cents, 0)
               THEN 'refunded'
             ELSE payment_status
           END,
           updated_at = now()
     WHERE id = v_purchase.id;

    v_orders := v_orders + 1;
  END LOOP;

  UPDATE bill_refund_requests
     SET status = 'completed',
         processed_by = p_processed_by,
         processed_at = now(),
         refund_reference = COALESCE(p_refund_reference, refund_reference),
         notes = COALESCE(p_notes, notes),
         updated_at = now()
   WHERE id = p_request_id;

  RETURN QUERY SELECT true, 'Refund request completed'::text, v_total_credits, v_orders;
END;
$$;

COMMENT ON FUNCTION complete_refund_request IS
  'Closes a refund request and settles the credit side, booking only what the order_refunded webhook has not already deducted. Idempotent: a second call finds nothing missing.';

REVOKE ALL ON FUNCTION complete_refund_request FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION complete_refund_request TO service_role;
