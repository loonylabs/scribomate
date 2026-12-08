-- Take back partner commission when the order behind it is refunded.
--
-- Commission is recorded on purchase and then walks pending → approved → paid.
-- There was no way back: refund an order and the commission stayed payable, so
-- a partner could be paid for revenue that no longer exists. Nobody noticed
-- because no partner has ever been paid.
--
-- Implemented as a trigger rather than a call in the refund paths. There are
-- two of those today (the order_refunded webhook and complete_refund_request)
-- and a third is already sketched — issuing the refund from our own admin via
-- the Lemon Squeezy API. A rule about money must not depend on every future
-- caller remembering it.
--
-- An already paid commission is deliberately NOT touched. The money has left;
-- reversing the row would only hide that fact. Those cases get a note and a
-- warning, and a human decides whether to offset or reclaim.

ALTER TABLE bill_partner_commissions
  DROP CONSTRAINT IF EXISTS bill_partner_commissions_status_check;

ALTER TABLE bill_partner_commissions
  ADD CONSTRAINT bill_partner_commissions_status_check
  CHECK (status = ANY (ARRAY['pending', 'approved', 'rejected', 'paid', 'reversed']));

COMMENT ON COLUMN bill_partner_commissions.status IS
  'pending → approved → paid is the normal course. rejected is a manual refusal. reversed means the underlying order was refunded in full and the commission is no longer payable; a partial refund reduces commission_amount_cents instead.';

CREATE OR REPLACE FUNCTION reverse_commission_on_refund()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_commission   bill_partner_commissions%ROWTYPE;
  v_charged      integer;
  v_kept         integer;
  v_new_amount   integer;
BEGIN
  -- Only react to a refund that actually grew.
  IF COALESCE(NEW.refunded_total_cents, 0) <= COALESCE(OLD.refunded_total_cents, 0) THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_commission
    FROM bill_partner_commissions
   WHERE purchase_id = NEW.id
   LIMIT 1;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  IF v_commission.status = 'paid' THEN
    -- Out of reach: the payout already happened. Record it and let a human act.
    RAISE WARNING 'Order % refunded but its commission % was already paid', NEW.id, v_commission.id;
    UPDATE bill_partner_commissions
       SET notes = concat_ws(
             ' | ',
             notes,
             format('Order refunded on %s after payout — %s cents of revenue no longer exist',
                    to_char(now(), 'YYYY-MM-DD'),
                    NEW.refunded_total_cents)
           ),
           updated_at = now()
     WHERE id = v_commission.id;
    RETURN NEW;
  END IF;

  IF v_commission.status = 'reversed' THEN
    RETURN NEW;
  END IF;

  v_charged := COALESCE(NEW.paid_total_cents, NEW.price_cents, 0);
  v_kept := GREATEST(v_charged - COALESCE(NEW.refunded_total_cents, 0), 0);

  -- Commission follows the revenue that is left. Percent stays as agreed; only
  -- the base shrinks.
  v_new_amount := FLOOR(v_kept * v_commission.commission_percent / 100.0);

  UPDATE bill_partner_commissions
     SET purchase_amount_cents = v_kept,
         commission_amount_cents = v_new_amount,
         status = CASE WHEN v_kept <= 0 THEN 'reversed' ELSE status END,
         notes = CASE
           WHEN v_kept <= 0 THEN concat_ws(' | ', notes, 'Reversed: order fully refunded')
           ELSE concat_ws(' | ', notes, format('Reduced after partial refund to %s cents of revenue', v_kept))
         END,
         updated_at = now()
   WHERE id = v_commission.id;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION reverse_commission_on_refund IS
  'Keeps partner commission in step with revenue that survived a refund. Full refund reverses it, partial refund shrinks the base. Already paid commission is left alone and annotated instead.';

DROP TRIGGER IF EXISTS trg_reverse_commission_on_refund ON bill_credit_purchases;
CREATE TRIGGER trg_reverse_commission_on_refund
  AFTER UPDATE OF refunded_total_cents ON bill_credit_purchases
  FOR EACH ROW
  EXECUTE FUNCTION reverse_commission_on_refund();
