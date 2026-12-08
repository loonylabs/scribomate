/**
 * Purchase Confirm API
 *
 * POST /api/purchases/[id]/confirm
 * Confirm a purchase (mark as completed, add credits).
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { PurchaseService } from '@/lib/services/billing';
import { logger } from '@/lib/logging';
import { errors, withValidation } from '@/lib/api';
import { purchaseConfirmSchema } from '@/lib/api/schemas/purchases.schema';

export const POST = withValidation(purchaseConfirmSchema, async ({ body, params }) => {
  const context = 'api/purchases/[id]/confirm.POST';

  try {
    const purchaseId = params?.id;

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    if (!purchaseId) {
      return errors.validation('Purchase ID is required');
    }

    const { payment_reference } = body;

    const purchaseService = new PurchaseService();

    const result = await purchaseService.confirmPurchase(user.id, purchaseId, payment_reference);

    return NextResponse.json({
      success: true,
      message: 'Purchase confirmed',
      newBalance: result.newBalance,
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';

    logger.error('Failed to confirm purchase', {
      context,
      error: errorMessage,
    });

    const isProduction = process.env.NODE_ENV === 'production';
    return errors.internal(isProduction ? undefined : errorMessage);
  }
});
