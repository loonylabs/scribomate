/**
 * Admin Coupon Management API - Single Coupon
 *
 * GET /api/admin/coupons/[id] - Get coupon details
 * PATCH /api/admin/coupons/[id] - Update coupon
 * DELETE /api/admin/coupons/[id] - Deactivate coupon
 */

import { NextRequest, NextResponse } from 'next/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { logger } from '@/lib/logging';
import { errors, withValidation } from '@/lib/api';
import { adminCouponUpdateSchema } from '@/lib/api/schemas/admin.schema';

const CONTEXT = 'api/admin/coupons/[id]';

type RouteContext = {
  params: Promise<{ id: string }>;
};

/**
 * Coupon record from bill_coupon_codes table
 * Note: TypeScript types not yet regenerated from migration
 */
interface CouponRecord {
  id: string;
  code: string;
  coupon_type: string;
  discount_percent: number | null;
  fixed_credits_amount: number | null;
  max_uses: number | null;
  max_uses_per_user: number;
  used_count: number;
  is_active: boolean;
  expires_at: string | null;
  is_first_purchase_only: boolean;
  owner_user_id: string | null;
  referrer_credit_percent: number | null;
  referrer_id: string | null;
  commission_percent: number | null;
  restricted_to_user_id: string | null;
  applicable_packages: string[] | null;
  description: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * GET /api/admin/coupons/[id]
 * Get detailed coupon information
 */
export async function GET(request: NextRequest, context: RouteContext) {
  const adminError = await requireAdmin();
  if (adminError) return adminError;

  try {
    const { id } = await context.params;
    const adminClient = getAdminClient();

    // EGRESS OPTIMIZATION: Select only needed columns instead of *
    const COUPON_COLUMNS = `
      id, code, coupon_type, discount_percent, fixed_credits_amount,
      max_uses, max_uses_per_user, used_count, is_active, expires_at,
      is_first_purchase_only, owner_user_id, referrer_credit_percent,
      referrer_id, commission_percent, restricted_to_user_id,
      applicable_packages, description, created_at, updated_at
    `;

    const { data, error } = await adminClient
      .from('bill_coupon_codes')
      .select(COUPON_COLUMNS)
      .eq('id', id)
      .single();

    const coupon = data as CouponRecord | null;

    if (error || !coupon) {
      return errors.notFound('Coupon');
    }

    // Get usage statistics
    const { count: usageCount } = await adminClient
      .from('bill_coupon_usages')
      .select('*', { count: 'exact', head: true })
      .eq('coupon_id', id);

    // Get owner info if user-generated
    let owner = null;
    if (coupon.owner_user_id) {
      const { data: ownerData } = await adminClient
        .from('user_profiles')
        .select('id, email, display_name')
        .eq('id', coupon.owner_user_id)
        .single();
      owner = ownerData;
    }

    return NextResponse.json({
      coupon: {
        ...coupon,
        owner,
        total_usages: usageCount || 0,
      },
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to get coupon', {
      context: `${CONTEXT}.GET`,
      error: errorMessage,
    });
    const isProduction = process.env.NODE_ENV === 'production';
    return errors.internal(isProduction ? undefined : errorMessage);
  }
}

/**
 * PATCH /api/admin/coupons/[id]
 * Update coupon properties
 */
export const PATCH = withValidation(adminCouponUpdateSchema, async ({ body, params }) => {
  const adminError = await requireAdmin();
  if (adminError) return adminError;

  try {
    const id = params?.id;

    if (!id) {
      return errors.validation('Coupon ID is required');
    }

    // Build update data from validated body (schema ensures only valid fields)
    const updateData: Record<string, unknown> = {};
    const allowedFields = [
      'discount_percent',
      'fixed_credits_amount',
      'max_uses',
      'max_uses_per_user',
      'is_active',
      'is_first_purchase_only',
      'referrer_credit_percent',
      'restricted_to_user_id',
      'applicable_packages',
      'expires_at',
      'description',
    ] as const;

    for (const field of allowedFields) {
      if (body[field] !== undefined) {
        updateData[field] = body[field];
      }
    }

    if (Object.keys(updateData).length === 0) {
      return errors.validation('No valid fields to update');
    }

    updateData.updated_at = new Date().toISOString();

    const adminClient = getAdminClient();

    const { data: updatedCoupon, error } = await adminClient
      .from('bill_coupon_codes')
      .update(updateData)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      logger.error('Failed to update coupon', {
        context: `${CONTEXT}.PATCH`,
        error: error.message,
        metadata: { couponId: id },
      });
      const isProduction = process.env.NODE_ENV === 'production';
      return errors.internal(isProduction ? undefined : 'Failed to update coupon');
    }

    logger.info('Coupon updated', {
      context: `${CONTEXT}.PATCH`,
      metadata: { couponId: id, fields: Object.keys(updateData) },
    });

    return NextResponse.json({ success: true, coupon: updatedCoupon });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to update coupon', {
      context: `${CONTEXT}.PATCH`,
      error: errorMessage,
    });
    const isProduction = process.env.NODE_ENV === 'production';
    return errors.internal(isProduction ? undefined : errorMessage);
  }
});

/**
 * DELETE /api/admin/coupons/[id]
 * Soft-delete (deactivate) or hard-delete a coupon.
 * Query param: ?hard=true for permanent deletion (frees the code for reuse).
 */
export async function DELETE(request: NextRequest, context: RouteContext) {
  const adminError = await requireAdmin();
  if (adminError) return adminError;

  try {
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const hardDelete = searchParams.get('hard') === 'true';
    const adminClient = getAdminClient();

    if (hardDelete) {
      // Fetch coupon code for logging before deletion
      const { data: coupon } = await adminClient
        .from('bill_coupon_codes')
        .select('code, used_count')
        .eq('id', id)
        .single();

      if (!coupon) {
        return errors.notFound('Coupon');
      }

      // Hard delete — FK cascades/SET NULL handle dependent rows
      const { error } = await adminClient
        .from('bill_coupon_codes')
        .delete()
        .eq('id', id);

      if (error) {
        logger.error('Failed to hard-delete coupon', {
          context: `${CONTEXT}.DELETE`,
          error: error.message,
          metadata: { couponId: id, code: coupon.code },
        });
        const isProduction = process.env.NODE_ENV === 'production';
        return errors.internal(isProduction ? undefined : 'Failed to delete coupon');
      }

      logger.info('Coupon hard-deleted', {
        context: `${CONTEXT}.DELETE`,
        metadata: { couponId: id, code: coupon.code, usedCount: coupon.used_count },
      });

      return NextResponse.json({ success: true, message: 'Coupon permanently deleted' });
    }

    // Soft delete by deactivating
    const { error } = await adminClient
      .from('bill_coupon_codes')
      .update({
        is_active: false,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);

    if (error) {
      logger.error('Failed to deactivate coupon', {
        context: `${CONTEXT}.DELETE`,
        error: error.message,
        metadata: { couponId: id },
      });
      const isProduction = process.env.NODE_ENV === 'production';
      return errors.internal(isProduction ? undefined : 'Failed to deactivate coupon');
    }

    logger.info('Coupon deactivated', {
      context: `${CONTEXT}.DELETE`,
      metadata: { couponId: id },
    });

    return NextResponse.json({ success: true, message: 'Coupon deactivated' });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to delete/deactivate coupon', {
      context: `${CONTEXT}.DELETE`,
      error: errorMessage,
    });
    const isProduction = process.env.NODE_ENV === 'production';
    return errors.internal(isProduction ? undefined : errorMessage);
  }
}
