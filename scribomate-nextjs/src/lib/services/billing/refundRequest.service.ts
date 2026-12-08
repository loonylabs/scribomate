// src/lib/services/billing/refundRequest.service.ts
//
// The queue of money owed back to customers.
//
// Four paths lead here — a statutory withdrawal, a customer declining changed
// terms, a voluntary deletion with paid credits left, and an operator closing
// an account — and all of them end the same way: the account goes and the paid
// remainder is returned. One record type serves all four; `reason` decides how
// the amount is derived (see refund.service.ts) and what happens afterwards.
//
// Execution stays manual in the Lemon Squeezy dashboard. This service prepares
// the work and records the outcome; the credit side is settled by the
// complete_refund_request RPC, which books only what the refund webhook has not
// already deducted.

import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { refundService, type RefundCalculation } from './refund.service';

const CONTEXT = 'RefundRequestService';

export type RefundReason = 'withdrawal' | 'tos_terminated' | 'account_deletion';
export type RefundRequestStatus =
  | 'pending'
  | 'processing'
  | 'completed'
  | 'rejected'
  | 'failed';

/** Statuses that still block a second request for the same user. */
const OPEN_STATUSES: RefundRequestStatus[] = ['pending', 'processing'];

export interface RefundRequestRow {
  id: string;
  user_id: string | null;
  email_at_request: string;
  reason: RefundReason;
  purchase_id: string | null;
  credits_at_request: number;
  refundable_cents: number;
  currency: string;
  order_breakdown: unknown;
  status: RefundRequestStatus;
  received_at: string;
  refund_reference: string | null;
  payout_deviation: string | null;
  processed_by: string | null;
  processed_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateRefundRequestInput {
  userId: string;
  email: string;
  reason: RefundReason;
  /** Required for `withdrawal` — that claim belongs to one order. */
  purchaseId?: string;
  /** When the declaration reached us. Defaults to now for in-app requests. */
  receivedAt?: string;
  notes?: string;
}

export interface CreateRefundRequestResult {
  created: boolean;
  request?: RefundRequestRow;
  calculation: RefundCalculation;
  /** Set when nothing was created and why. */
  reason?: 'already_open' | 'nothing_refundable' | 'already_refunded';
}

class RefundRequestService {
  private get supabase() {
    return getAdminClient();
  }

  /** The open request blocking a new one, if any. */
  async findOpenRequest(userId: string): Promise<RefundRequestRow | null> {
    const { data, error } = await this.supabase
      .from('bill_refund_requests')
      .select('*')
      .eq('user_id', userId)
      .in('status', OPEN_STATUSES)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      logger.error('Failed to look up open refund request', {
        context: CONTEXT,
        error: error.message,
        metadata: { userId },
      });
      return null;
    }
    return (data as RefundRequestRow | null) ?? null;
  }

  /**
   * Whether this address has already been paid out for THIS order.
   *
   * Deletion frees the address for re-registration, and a manually entered
   * withdrawal carries no user id — so an operator can file the same case
   * twice without noticing. Checked by address rather than user id for exactly
   * that reason.
   *
   * Takes the order deliberately: without it the question degenerates into
   * "has this address ever been refunded", which locks a customer out of every
   * later claim for good. Claims that are not tied to an order need no such
   * guard — their amount is already net of what each order has outstanding
   * (refund.service), so there is nothing to pay twice.
   */
  private async alreadySettled(email: string, purchaseId: string): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('bill_refund_requests')
      .select('id')
      .eq('email_at_request', email)
      .eq('status', 'completed')
      .eq('purchase_id', purchaseId)
      .limit(1);
    if (error) {
      logger.error('Failed to check settled refunds', {
        context: CONTEXT,
        error: error.message,
      });
      return false;
    }
    return (data ?? []).length > 0;
  }

  /**
   * Prepare a refund. Computes the amount rather than accepting one — an
   * operator typing a figure into a form is exactly how the wrong sum gets paid.
   */
  async create(input: CreateRefundRequestInput): Promise<CreateRefundRequestResult> {
    const calculation =
      input.reason === 'withdrawal' && input.purchaseId
        ? await refundService.calculateWithdrawalRefund(input.purchaseId, input.userId)
        : await refundService.calculateRemainingCreditRefund(input.userId);

    const existing = await this.findOpenRequest(input.userId);
    if (existing) {
      return { created: false, request: existing, calculation, reason: 'already_open' };
    }

    if (calculation.refundableCents <= 0) {
      return { created: false, calculation, reason: 'nothing_refundable' };
    }

    if (input.purchaseId && (await this.alreadySettled(input.email, input.purchaseId))) {
      return { created: false, calculation, reason: 'already_refunded' };
    }

    const { data, error } = await this.supabase
      .from('bill_refund_requests')
      .insert({
        user_id: input.userId,
        email_at_request: input.email,
        reason: input.reason,
        purchase_id: input.purchaseId ?? null,
        credits_at_request: calculation.creditsRemaining,
        refundable_cents: calculation.refundableCents,
        currency: calculation.currency,
        order_breakdown: calculation.orderBreakdown as never,
        received_at: input.receivedAt ?? new Date().toISOString(),
        notes: input.notes ?? null,
        status: 'pending',
      })
      .select('*')
      .single();

    if (error) {
      logger.error('Failed to create refund request', {
        context: CONTEXT,
        error: error.message,
        metadata: { userId: input.userId, reason: input.reason },
      });
      throw new Error('Failed to create refund request');
    }

    logger.info('Refund request created', {
      context: CONTEXT,
      metadata: {
        requestId: (data as RefundRequestRow).id,
        reason: input.reason,
        refundableCents: calculation.refundableCents,
      },
    });

    return { created: true, request: data as RefundRequestRow, calculation };
  }

  /**
   * Record that a customer deleted their account with paid credit still on it.
   *
   * Filed as `rejected` — nothing will be paid out — so that the amount forgone
   * and the fact that it was offered survive the deletion. Without it the only
   * trace of a waiver would be its absence, which proves nothing either way.
   *
   * Returns null when there was nothing to forgo.
   */
  async recordWaiver(userId: string, email: string): Promise<RefundRequestRow | null> {
    const calculation = await refundService.calculateRemainingCreditRefund(userId);
    if (calculation.refundableCents <= 0) return null;

    const { data, error } = await this.supabase
      .from('bill_refund_requests')
      .insert({
        user_id: userId,
        email_at_request: email,
        reason: 'account_deletion',
        credits_at_request: calculation.creditsRemaining,
        refundable_cents: calculation.refundableCents,
        currency: calculation.currency,
        order_breakdown: calculation.orderBreakdown as never,
        status: 'rejected',
        notes: 'Konto trotz bezahltem Restguthaben gelöscht — Erstattung angeboten und abgelehnt',
      })
      .select('*')
      .single();

    if (error) {
      logger.error('Failed to record refund waiver', {
        context: CONTEXT,
        error: error.message,
        metadata: { userId },
      });
      return null;
    }

    logger.info('Refund waiver recorded before deletion', {
      context: CONTEXT,
      metadata: { userId, forgoneCents: calculation.refundableCents },
    });

    return data as RefundRequestRow;
  }

  async list(filter?: { status?: RefundRequestStatus }): Promise<RefundRequestRow[]> {
    let query = this.supabase
      .from('bill_refund_requests')
      .select('*')
      .order('received_at', { ascending: true });

    if (filter?.status) query = query.eq('status', filter.status);

    const { data, error } = await query;
    if (error) {
      logger.error('Failed to list refund requests', { context: CONTEXT, error: error.message });
      return [];
    }
    return (data ?? []) as RefundRequestRow[];
  }

  /** The requesting user's own view — never the whole table. */
  async listForUser(userId: string): Promise<RefundRequestRow[]> {
    const { data, error } = await this.supabase
      .from('bill_refund_requests')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      logger.error('Failed to list own refund requests', {
        context: CONTEXT,
        error: error.message,
        metadata: { userId },
      });
      return [];
    }
    return (data ?? []) as RefundRequestRow[];
  }

  /**
   * Close a request and settle the credit side through the RPC, which books
   * only what the refund webhook has not already taken off.
   */
  async complete(
    requestId: string,
    processedBy: string,
    refundReference?: string,
    notes?: string
  ): Promise<{ success: boolean; message: string; creditsDeducted: number; ordersSettled: number }> {
    const { data, error } = await this.supabase.rpc('complete_refund_request', {
      p_request_id: requestId,
      p_processed_by: processedBy,
      p_refund_reference: refundReference ?? undefined,
      p_notes: notes ?? undefined,
    });

    if (error) {
      logger.error('Failed to complete refund request', {
        context: CONTEXT,
        error: error.message,
        metadata: { requestId },
      });
      throw error;
    }

    const result = (Array.isArray(data) ? data[0] : data) as {
      success: boolean;
      message: string;
      credits_deducted: number;
      orders_settled: number;
    };

    logger.info('Refund request completed', {
      context: CONTEXT,
      metadata: {
        requestId,
        creditsDeducted: result?.credits_deducted,
        ordersSettled: result?.orders_settled,
      },
    });

    return {
      success: result?.success ?? false,
      message: result?.message ?? 'Unknown result',
      creditsDeducted: result?.credits_deducted ?? 0,
      ordersSettled: result?.orders_settled ?? 0,
    };
  }

  /**
   * Move a request without settling it: taking it in hand, refusing it, or
   * recording that the payout failed at the provider.
   *
   * Completion deliberately does not go through here — it has to book credits
   * in the same transaction, which only the RPC can do.
   */
  async updateStatus(
    requestId: string,
    status: Exclude<RefundRequestStatus, 'completed'>,
    fields: { notes?: string; payoutDeviation?: string; refundReference?: string } = {}
  ): Promise<RefundRequestRow | null> {
    const { data, error } = await this.supabase
      .from('bill_refund_requests')
      .update({
        status,
        ...(fields.notes !== undefined ? { notes: fields.notes } : {}),
        ...(fields.payoutDeviation !== undefined
          ? { payout_deviation: fields.payoutDeviation }
          : {}),
        ...(fields.refundReference !== undefined
          ? { refund_reference: fields.refundReference }
          : {}),
        updated_at: new Date().toISOString(),
      })
      .eq('id', requestId)
      .select('*')
      .single();

    if (error) {
      logger.error('Failed to update refund request', {
        context: CONTEXT,
        error: error.message,
        metadata: { requestId, status },
      });
      return null;
    }
    return data as RefundRequestRow;
  }
}

export const refundRequestService = new RefundRequestService();
