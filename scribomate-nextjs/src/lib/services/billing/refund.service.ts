// src/lib/services/billing/refund.service.ts
//
// What a customer gets back — two claims, two calculations.
//
// A statutory withdrawal (Widerruf) and a leftover-balance refund look similar
// and are not. The withdrawal instruction promises "all payments received in
// connection with the withdrawn contract" — the full price of one order, with
// no deduction for what was already used. The leftover-balance refund is the
// goodwill rule from terms § 13: min(balance, paid minus
// already refunded), walked backwards through the purchase history and split
// pro rata per order. Running one formula for both underpays the withdrawal.
//
// Both are read-only. Nothing here books credits or touches Lemon Squeezy;
// execution happens in the admin flow, and the credit side is settled against
// what the `order_refunded` webhook already deducted.

import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';

const CONTEXT = 'RefundService';

export type RefundRejectionReason =
  /** Nothing was ever paid: free credit, test-store orders, 100% coupons. */
  | 'no_paid_purchases'
  /** Balance is empty or every order has already been paid back in full. */
  | 'nothing_left'
  /** § 356 Abs. 5 BGB — the right lapsed with the first use of the credits. */
  | 'withdrawal_right_expired'
  /** Order unknown, or it never carried money in the first place. */
  | 'purchase_not_refundable';

export interface RefundOrderShare {
  purchaseId: string;
  /** Human-facing number in the Lemon Squeezy dashboard — the operator's handle. */
  lsOrderNumber: number | null;
  paidTotalCents: number;
  currency: string;
  /** Share of this order attributed to the refund. */
  allocatedCents: number;
  /**
   * What had already been refunded on this order when the request was filed.
   *
   * The settlement step compares it against the order's current figure to tell
   * whether the refund webhook has meanwhile booked this refund. Without the
   * before-value the two cases are indistinguishable — webhook arrived and
   * deducted, or never arrived and nothing was deducted — and the settlement
   * would either double-deduct or skip.
   */
  settledBeforeCents: number;
}

export interface RefundCalculation {
  refundableCents: number;
  currency: string;
  creditsRemaining: number;
  orderBreakdown: RefundOrderShare[];
  rejectionReason?: RefundRejectionReason;
}

interface PurchaseRow {
  id: string;
  user_id: string | null;
  ledger_id: number | null;
  credits_purchased: number;
  paid_total_cents: number | null;
  paid_currency: string | null;
  ls_order_number: number | null;
  is_test_mode: boolean;
  payment_status: string | null;
  refunded_total_cents: number | null;
  first_use_at: string | null;
  created_at: string;
}

/** An order that actually moved money and can still be paid back. */
interface PaidOrder extends PurchaseRow {
  paid_total_cents: number;
}

const PURCHASE_COLUMNS =
  'id, user_id, ledger_id, credits_purchased, paid_total_cents, paid_currency, ls_order_number, is_test_mode, payment_status, refunded_total_cents, first_use_at, created_at';

/** Fallback when no order contributes and there is no currency to report. */
const FALLBACK_CURRENCY = 'EUR';

function empty(
  creditsRemaining: number,
  rejectionReason: RefundRejectionReason
): RefundCalculation {
  return {
    refundableCents: 0,
    currency: FALLBACK_CURRENCY,
    creditsRemaining,
    orderBreakdown: [],
    rejectionReason,
  };
}

/**
 * An order counts only if real money reached us and none of it has been sent
 * back yet. Three ways an order can look paid without being paid:
 *   - test-store orders (`is_test_mode`)
 *   - 100% coupon redemptions, which bypass the payment provider entirely and
 *     leave `paid_total_cents` empty
 *   - orders the webhook already refunded, whose credits are also already gone
 */
function carriedMoney(p: PurchaseRow): p is PaidOrder {
  return (
    p.payment_status === 'completed' &&
    p.is_test_mode === false &&
    p.paid_total_cents !== null &&
    p.paid_total_cents > 0
  );
}

class RefundService {
  private get supabase() {
    return getAdminClient();
  }

  /**
   * Current balance, read the way credits are written.
   *
   * Deliberately NOT via `get_current_quota`: that RPC subtracts reserved
   * credits and filters on the active quota period, so an expired period
   * reports zero while the money is still there. Reserved credits belong to the
   * user until a job consumes them, and a refund must not silently skip them.
   * Negative balances are permitted elsewhere (a job may overshoot its
   * reservation) and are clamped here — a debt is not a negative refund.
   */
  private async readBalance(userId: string): Promise<number> {
    const { data, error } = await this.supabase
      .from('bill_quota_balances')
      .select('credits')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      logger.error('Failed to read balance for refund', {
        context: CONTEXT,
        error: error.message,
        metadata: { userId },
      });
      return 0;
    }

    return Math.max(0, (data as { credits: number | null } | null)?.credits ?? 0);
  }

  /** Newest first — refunds are attributed backwards through the history. */
  private async readPurchases(userId: string): Promise<PurchaseRow[]> {
    const { data, error } = await this.supabase
      .from('bill_credit_purchases')
      .select(PURCHASE_COLUMNS)
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      logger.error('Failed to read purchases for refund', {
        context: CONTEXT,
        error: error.message,
        metadata: { userId },
      });
      return [];
    }

    // Sorted again in code, on purpose. Attributing backwards through the
    // history is the business rule, not an implementation detail —
    // it must not rest on an `order()` clause that a later refactor could drop
    // without any test noticing.
    return ((data ?? []) as unknown as PurchaseRow[])
      .slice()
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  }

  /**
   * How much of one order has already been paid back.
   *
   * Two independent records, and the larger wins:
   *   - `refunded_total_cents` on the order, written by the refund webhook.
   *     Covers refunds issued straight in the Lemon Squeezy dashboard, which
   *     never pass through a request of ours.
   *   - completed requests in this table. Covers the case where the money moved
   *     but the webhook never arrived — a dead tunnel, a failed delivery.
   *
   * Taking the maximum rather than the sum is what keeps this honest: for a
   * refund that ran the normal course both records describe the same money, and
   * adding them would understate what is still owed.
   */
  private settledCents(purchase: PurchaseRow, byRequest: Map<string, number>): number {
    return Math.max(purchase.refunded_total_cents ?? 0, byRequest.get(purchase.id) ?? 0);
  }

  /** Cents paid back per order according to completed requests. */
  private async readAlreadyRefunded(): Promise<Map<string, number>> {
    const { data, error } = await this.supabase
      .from('bill_refund_requests')
      .select('purchase_id, refundable_cents, status')
      .eq('status', 'completed');

    if (error) {
      logger.error('Failed to read prior refunds', {
        context: CONTEXT,
        error: error.message,
      });
      return new Map();
    }

    const byPurchase = new Map<string, number>();
    for (const row of (data ?? []) as { purchase_id: string | null; refundable_cents: number }[]) {
      if (!row.purchase_id) continue;
      byPurchase.set(row.purchase_id, (byPurchase.get(row.purchase_id) ?? 0) + row.refundable_cents);
    }
    return byPurchase;
  }

  /**
   * Leftover paid credit on termination or account deletion.
   *
   * Walks the history newest-first and attributes the remaining balance to
   * orders until it is used up, charging each order its own price per credit.
   * Two properties fall out of that and are the point of the design:
   *   - free and promotional credit is never paid out (terms § 13) — a balance
   *     larger than everything ever bought simply runs out of orders to
   *     attribute to
   *   - nobody is paid more than they themselves paid
   */
  async calculateRemainingCreditRefund(userId: string): Promise<RefundCalculation> {
    const [creditsRemaining, purchases, alreadyRefunded] = await Promise.all([
      this.readBalance(userId),
      this.readPurchases(userId),
      this.readAlreadyRefunded(),
    ]);

    const paidOrders = purchases.filter(carriedMoney);
    if (paidOrders.length === 0) {
      return empty(creditsRemaining, 'no_paid_purchases');
    }

    const orderBreakdown: RefundOrderShare[] = [];
    let unattributedCredits = creditsRemaining;

    for (const order of paidOrders) {
      if (unattributedCredits <= 0) break;
      if (order.credits_purchased <= 0) continue;

      const attributable = Math.min(unattributedCredits, order.credits_purchased);
      const share = attributable / order.credits_purchased;
      const settledBeforeCents = this.settledCents(order, alreadyRefunded);
      const outstanding = order.paid_total_cents - settledBeforeCents;
      const allocatedCents = Math.min(Math.round(order.paid_total_cents * share), outstanding);

      unattributedCredits -= attributable;

      if (allocatedCents <= 0) continue;

      orderBreakdown.push({
        purchaseId: order.id,
        lsOrderNumber: order.ls_order_number,
        paidTotalCents: order.paid_total_cents,
        currency: order.paid_currency ?? FALLBACK_CURRENCY,
        allocatedCents,
        settledBeforeCents,
      });
    }

    const refundableCents = orderBreakdown.reduce((sum, o) => sum + o.allocatedCents, 0);

    return {
      refundableCents,
      // Lemon Squeezy settles per order, so this is not necessarily EUR. With
      // mixed currencies the breakdown carries the truth per order.
      currency: orderBreakdown[0]?.currency ?? FALLBACK_CURRENCY,
      creditsRemaining,
      orderBreakdown,
      ...(refundableCents === 0 ? { rejectionReason: 'nothing_left' as const } : {}),
    };
  }

  /**
   * Whether credits from THIS package have been put to use.
   *
   * The consent the customer ticks expires the right with the first use of the
   * credits — per package. Credits are a single pool, so the package has to be
   * identified by arithmetic:
   *
   *   cushion   = the balance the purchase found waiting (its ledger row's
   *               balance_before), floored at zero — buying while overdrawn is
   *               a supported state and must not count as consumption
   *   consumed  = everything deducted since that row
   *   used      = consumed > cushion
   *
   * That is the mirror image of the attribution used for leftover refunds
   * (the leftover balance is attributed backwards to the most recent orders):
   * if what remains belongs to the newest orders, what was spent came off the
   * oldest. Free credit sits in the cushion and is therefore spent first, which
   * matches § 13 of the terms — it is never paid out anyway.
   *
   * **Named limit:** refunds of OTHER packages are not subtracted from the
   * cushion. Doing so would need a reliable refund→order link in the ledger,
   * which is not consistently written. The resulting error is one-directional —
   * the package reads as untouched slightly too long — and that direction
   * favours the customer, which is the same way `first_use_at IS NULL` is
   * treated above.
   *
   * Returns false whenever the answer cannot be established, for the same
   * reason.
   */
  private async hasBeenUsed(purchase: PurchaseRow): Promise<boolean> {
    if (!purchase.ledger_id || !purchase.user_id) return false;

    const { data: bookingRow, error: bookingError } = await this.supabase
      .from('bill_credit_ledger')
      .select('balance_before, created_at')
      .eq('id', purchase.ledger_id)
      .maybeSingle();

    if (bookingError || !bookingRow) {
      logger.warn('No ledger row for purchase — treating it as unused', {
        context: CONTEXT,
        metadata: { purchaseId: purchase.id, ledgerId: purchase.ledger_id },
      });
      return false;
    }

    const booking = bookingRow as unknown as { balance_before: number; created_at: string };
    const cushion = Math.max(0, booking.balance_before ?? 0);

    const { data: later, error: laterError } = await this.supabase
      .from('bill_credit_ledger')
      .select('amount_change, ledger_type')
      .eq('user_id', purchase.user_id)
      .eq('ledger_type', 'deduction')
      .gt('created_at', booking.created_at);

    if (laterError) {
      logger.error('Failed to read consumption after purchase', {
        context: CONTEXT,
        error: laterError.message,
        metadata: { purchaseId: purchase.id },
      });
      return false;
    }

    const consumed = (later ?? []).reduce(
      (sum, row) => sum + Math.abs((row as { amount_change: number }).amount_change ?? 0),
      0
    );

    return consumed > cushion;
  }

  /**
   * Statutory withdrawal for a single order.
   *
   * The full price of that order, with no deduction for use — the withdrawal
   * instruction provides for none. Where the right has lapsed, say so instead
   * of quietly paying a reduced amount: a customer who is told "expired" can
   * object, one who receives an unexplained partial refund cannot.
   *
   * `userId` is whose claim this is. The order id arrives in a request body, so
   * an order of anyone else is answered exactly like an unknown one — without
   * that check any logged-in user could file against a stranger's order, and the
   * answer would confirm the id exists (found 2026-10-15).
   */
  async calculateWithdrawalRefund(purchaseId: string, userId: string): Promise<RefundCalculation> {
    const { data, error } = await this.supabase
      .from('bill_credit_purchases')
      .select(PURCHASE_COLUMNS)
      .eq('id', purchaseId)
      .maybeSingle();

    if (error) {
      logger.error('Failed to read purchase for withdrawal', {
        context: CONTEXT,
        error: error.message,
        metadata: { purchaseId },
      });
      return empty(0, 'purchase_not_refundable');
    }

    const purchase = data as unknown as PurchaseRow | null;
    if (!purchase || purchase.user_id !== userId || !carriedMoney(purchase)) {
      return empty(0, 'purchase_not_refundable');
    }

    // Two sources, and either one ends the right. The column wins where it is
    // set — an operator may record a use the arithmetic cannot see — and is
    // NULL on every row today, since nothing writes it. The derivation below
    // carries the actual answer. Both default to "still withdrawable" when
    // nothing can be established, which is the error worth making here.
    if (purchase.first_use_at !== null || (await this.hasBeenUsed(purchase))) {
      return empty(0, 'withdrawal_right_expired');
    }

    const settled = this.settledCents(purchase, await this.readAlreadyRefunded());
    const refundableCents = Math.max(0, purchase.paid_total_cents - settled);
    const currency = purchase.paid_currency ?? FALLBACK_CURRENCY;

    if (refundableCents === 0) {
      return empty(0, 'nothing_left');
    }

    return {
      refundableCents,
      currency,
      creditsRemaining: 0,
      orderBreakdown: [
        {
          purchaseId: purchase.id,
          lsOrderNumber: purchase.ls_order_number,
          paidTotalCents: purchase.paid_total_cents,
          currency,
          allocatedCents: refundableCents,
          settledBeforeCents: settled,
        },
      ],
    };
  }
}

export const refundService = new RefundService();
