/**
 * Admin Coupons Management API
 *
 * GET /api/admin/coupons - List all coupons with filters
 * POST /api/admin/coupons - Create a new coupon
 */

import { NextRequest, NextResponse } from 'next/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { logger } from '@/lib/logging';
import { errors, validateBody } from '@/lib/api';
import { adminCouponCreateSchema } from '@/lib/api/schemas/admin.schema';

const CONTEXT = 'api/admin/coupons';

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

interface UserProfile {
  id: string;
  email: string;
  display_name: string | null;
}

/**
 * GET /api/admin/coupons
 * List all coupons with optional filters
 * Query params: type (user|admin|all), active (true|false)
 */
export async function GET(request: NextRequest) {
  const adminError = await requireAdmin();
  if (adminError) return adminError;

  try {
    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type') || 'all';
    const activeOnly = searchParams.get('active') === 'true';

    const adminClient = getAdminClient();

    let query = adminClient
      .from('bill_coupon_codes')
      .select(`
        id,
        code,
        coupon_type,
        discount_percent,
        fixed_credits_amount,
        max_uses,
        max_uses_per_user,
        used_count,
        is_active,
        expires_at,
        is_first_purchase_only,
        owner_user_id,
        referrer_credit_percent,
        referrer_id,
        commission_percent,
        restricted_to_user_id,
        applicable_packages,
        description,
        created_at,
        updated_at
      `)
      .order('created_at', { ascending: false });

    // Filter by type
    if (type === 'user') {
      query = query.not('owner_user_id', 'is', null);
    } else if (type === 'admin') {
      query = query.is('owner_user_id', null);
    }

    // Filter by active status
    if (activeOnly) {
      query = query.eq('is_active', true);
    }

    const { data, error } = await query;
    const coupons = data as CouponRecord[] | null;

    if (error) {
      logger.error('Failed to fetch coupons', {
        context: `${CONTEXT}.GET`,
        error: error.message,
      });
      return errors.internal('Failed to fetch coupons');
    }

    // Enrich with owner info for user-generated codes
    const ownerUserIds = (coupons || [])
      .filter((c) => c.owner_user_id)
      .map((c) => c.owner_user_id as string);

    let ownerMap: Record<string, { email: string; display_name: string | null }> = {};

    if (ownerUserIds.length > 0) {
      const { data: ownerData } = await adminClient
        .from('user_profiles')
        .select('id, email, display_name')
        .in('id', ownerUserIds);

      const owners = ownerData as UserProfile[] | null;
      ownerMap = (owners || []).reduce(
        (acc, owner) => {
          acc[owner.id] = { email: owner.email, display_name: owner.display_name };
          return acc;
        },
        {} as Record<string, { email: string; display_name: string | null }>
      );
    }

    // Add owner info to coupons
    const enrichedCoupons = (coupons || []).map((coupon) => ({
      ...coupon,
      owner: coupon.owner_user_id ? ownerMap[coupon.owner_user_id] || null : null,
    }));

    return NextResponse.json({ coupons: enrichedCoupons });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to list coupons', {
      context: `${CONTEXT}.GET`,
      error: errorMessage,
    });
    return errors.internal(errorMessage);
  }
}

/**
 * POST /api/admin/coupons
 * Create a new admin-managed coupon
 */
export async function POST(request: NextRequest) {
  const adminError = await requireAdmin();
  if (adminError) return adminError;

  try {
    const rawBody = await request.json();
    const validation = validateBody(rawBody, adminCouponCreateSchema);
    if (!validation.success) return validation.response;

    const {
      code,
      coupon_type,
      discount_percent,
      fixed_credits_amount,
      max_uses,
      max_uses_per_user,
      is_first_purchase_only,
      referrer_credit_percent,
      restricted_to_user_id,
      applicable_packages,
      expires_at,
      description,
    } = validation.data;

    // Transform code to uppercase (validation already ensures format)
    const codeUpper = code.toUpperCase().trim();

    const adminClient = getAdminClient();

    // Check if code already exists
    const { data: existing } = await adminClient
      .from('bill_coupon_codes')
      .select('id')
      .eq('code', codeUpper)
      .single();

    if (existing) {
      return errors.conflict('This code already exists');
    }

    // Create the coupon
    const { data, error } = await adminClient
      .from('bill_coupon_codes')
      .insert({
        code: codeUpper,
        coupon_type,
        discount_percent: coupon_type === 'percent_discount' ? discount_percent : null,
        fixed_credits_amount: coupon_type === 'fixed_credits' ? fixed_credits_amount : null,
        max_uses,
        max_uses_per_user,
        is_active: true,
        is_first_purchase_only,
        referrer_credit_percent,
        restricted_to_user_id,
        applicable_packages: applicable_packages?.length ? applicable_packages : null,
        expires_at,
        description,
        owner_user_id: null, // Admin-created = no owner
      })
      .select()
      .single();

    const newCoupon = data as CouponRecord | null;

    if (error || !newCoupon) {
      logger.error('Failed to create coupon', {
        context: `${CONTEXT}.POST`,
        error: error?.message || 'No data returned',
      });
      return errors.internal('Failed to create coupon');
    }

    logger.info('Admin coupon created', {
      context: `${CONTEXT}.POST`,
      metadata: { couponId: newCoupon.id, code: codeUpper },
    });

    return NextResponse.json({ success: true, coupon: newCoupon }, { status: 201 });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to create coupon', {
      context: `${CONTEXT}.POST`,
      error: errorMessage,
    });
    // Don't leak error details in production
    const isProduction = process.env.NODE_ENV === 'production';
    return errors.internal(isProduction ? undefined : errorMessage);
  }
}
