// src/lib/api/schemas/refunds.schema.ts
//
// Import directly from this file, never through the `@/lib/api` barrel — that
// barrel is imported by well over a hundred source files, so re-exporting
// schemas there cascades any change here across the whole test suite.

import { z } from 'zod';

export const refundReasonSchema = z.enum(['withdrawal', 'tos_terminated', 'account_deletion']);

/**
 * A user asking for their own refund. No amount and no user id: the amount is
 * computed server-side from the purchase history, and the user comes from the
 * session. Anything else would let the client name its own payout.
 */
export const refundRequestCreateSchema = z.object({
  reason: refundReasonSchema.default('account_deletion'),
  /** Required for a withdrawal — the claim belongs to one order. */
  purchaseId: z.string().uuid().optional(),
  notes: z.string().max(2000).optional(),
});

/**
 * An operator filing a case that arrived by email — typically a withdrawal.
 *
 * `receivedAt` is separate from the record's creation time and may predate it:
 * the statutory clock runs from when the declaration reached us, not from when
 * someone got around to entering it.
 */
export const adminRefundRequestCreateSchema = z.object({
  userId: z.string().uuid(),
  reason: refundReasonSchema,
  purchaseId: z.string().uuid().optional(),
  receivedAt: z.string().datetime().optional(),
  notes: z.string().max(2000).optional(),
});

/**
 * Moving a request along. `completed` is absent on purpose: closing a request
 * has to book credits in the same transaction, which only the RPC can do, so it
 * goes through its own field below.
 */
export const adminRefundRequestUpdateSchema = z
  .object({
    status: z.enum(['processing', 'rejected', 'failed']).optional(),
    /** Set to true to close the request and settle the credit side. */
    complete: z.boolean().optional(),
    refundReference: z.string().max(200).optional(),
    payoutDeviation: z.string().max(500).optional(),
    notes: z.string().max(2000).optional(),
  })
  .refine((v) => v.status !== undefined || v.complete === true, {
    message: 'Provide a status or set complete to true',
  });

export type RefundRequestCreateInput = z.infer<typeof refundRequestCreateSchema>;
export type AdminRefundRequestCreateInput = z.infer<typeof adminRefundRequestCreateSchema>;
export type AdminRefundRequestUpdateInput = z.infer<typeof adminRefundRequestUpdateSchema>;
