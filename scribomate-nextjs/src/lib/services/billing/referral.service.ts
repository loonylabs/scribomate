/**
 * Referral Service
 *
 * Handles referral partner management, commission tracking,
 * and payout processing for the affiliate system.
 */

import { getAdminClient } from '@/lib/supabase/admin';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@/lib/supabase/database.types';
import { logger } from '@/lib/logging';
import type {
  ReferralPartner,
  Commission,
  Payout,
  ReferralCoupon,
  CreatePartnerRequest,
  UpdatePartnerRequest,
  CreateReferralCouponRequest,
  ProcessPayoutRequest,
  PartnerStatistics,
  RecordCommissionResult,
  ProcessPayoutResult,
  CreateCouponResult,
  PartnerStatus,
  CommissionStatus,
} from '@/shared/types/referral.types';

// =============================================================================
// Service Class
// =============================================================================

export class ReferralService {
  private supabase: SupabaseClient<Database>;

  // EGRESS OPTIMIZATION: Define explicit columns for partner queries
  // Note: pending_balance is a GENERATED ALWAYS AS (total_earned - total_paid) STORED column
  private static readonly PARTNER_COLUMNS = `
    id, user_id, name, email, default_commission_percent, payout_method,
    payout_details, notes, status, approved_at, approved_by,
    ls_affiliate_id, ls_affiliate_token, ls_commission_percent, ls_synced_at,
    created_at, updated_at, total_earned, total_paid, pending_balance
  `;

  // EGRESS OPTIMIZATION: Define explicit columns for commission queries
  private static readonly COMMISSION_COLUMNS = `
    id, partner_id, purchase_id, coupon_id, commission_amount_cents,
    commission_percent, status, notes, payout_id, created_at, updated_at
  `;

  // EGRESS OPTIMIZATION: Define explicit columns for payout queries
  private static readonly PAYOUT_COLUMNS = `
    id, partner_id, amount_cents, payout_method, payout_reference,
    processed_by, notes, created_at
  `;

  // EGRESS OPTIMIZATION: Define explicit columns for coupon queries
  private static readonly COUPON_COLUMNS = `
    id, code, coupon_type, discount_percent, fixed_credits_amount,
    referrer_id, description, is_active, used_count, max_uses,
    expires_at, commission_percent, created_at
  `;

  constructor() {
    // Use admin client to bypass RLS - referral management requires elevated permissions
    this.supabase = getAdminClient();
  }

  // ===========================================================================
  // Partner Management
  // ===========================================================================

  /**
   * Find a user by email from user_profiles
   */
  async findUserByEmail(email: string): Promise<{ id: string; email: string; display_name: string | null } | null> {
    const { data, error } = await this.supabase
      .from('user_profiles')
      .select('id, email, display_name')
      .eq('email', email.toLowerCase())
      .is('deleted_at', null)
      .single();

    if (error) {
      if (error.code === 'PGRST116') return null; // Not found
      throw new Error(`Failed to find user: ${error.message}`);
    }

    // Email should exist since we're querying by email, but handle null case
    if (!data || !data.email) return null;

    return { id: data.id, email: data.email, display_name: data.display_name };
  }

  /**
   * Create a new referral partner
   * Requires that the user is already registered with the given email
   */
  async createPartner(data: CreatePartnerRequest): Promise<ReferralPartner> {
    // Find the user by email first
    const user = await this.findUserByEmail(data.email);

    if (!user) {
      throw new Error(`User with email "${data.email}" not found. The user must register first before becoming a partner.`);
    }

    // Check if this user is already a partner
    const existingPartner = await this.getPartnerByUserId(user.id);
    if (existingPartner) {
      throw new Error(`User is already registered as a partner.`);
    }

    const { data: partner, error } = await this.supabase
      .from('bill_partner_accounts')
      .insert({
        user_id: user.id,
        name: data.name || user.display_name || data.email.split('@')[0],
        email: data.email.toLowerCase(),
        default_commission_percent: data.default_commission_percent ?? 10,
        payout_method: data.payout_method ?? 'bank_transfer',
        payout_details: (data.payout_details ?? {}) as unknown as Json,
        notes: data.notes,
        status: 'pending',
      })
      .select()
      .single();

    if (error) {
      logger.error('Failed to create partner', {
        context: 'ReferralService.createPartner',
        error: error.message,
        metadata: { email: data.email, userId: user.id },
      });
      throw new Error(`Failed to create partner: ${error.message}`);
    }

    logger.info('Partner created', {
      context: 'ReferralService.createPartner',
      metadata: { partnerId: partner.id, email: data.email, userId: user.id },
    });

    return partner as ReferralPartner;
  }

  /**
   * Update a referral partner
   */
  async updatePartner(partnerId: string, data: UpdatePartnerRequest): Promise<ReferralPartner> {
    type PartnerUpdate = Database['public']['Tables']['bill_partner_accounts']['Update'];
    const updateData: PartnerUpdate = {};

    if (data.name !== undefined) updateData.name = data.name;
    if (data.email !== undefined) updateData.email = data.email.toLowerCase();
    if (data.default_commission_percent !== undefined)
      updateData.default_commission_percent = data.default_commission_percent;
    if (data.payout_method !== undefined) updateData.payout_method = data.payout_method;
    if (data.payout_details !== undefined) updateData.payout_details = data.payout_details as unknown as Json;
    if (data.status !== undefined) updateData.status = data.status;
    if (data.notes !== undefined) updateData.notes = data.notes;

    const { data: partner, error } = await this.supabase
      .from('bill_partner_accounts')
      .update(updateData)
      .eq('id', partnerId)
      .select()
      .single();

    if (error) {
      logger.error('Failed to update partner', {
        context: 'ReferralService.updatePartner',
        error: error.message,
        metadata: { partnerId },
      });
      throw new Error(`Failed to update partner: ${error.message}`);
    }

    return partner as ReferralPartner;
  }

  /**
   * Approve a referral partner
   */
  async approvePartner(partnerId: string, approvedBy: string): Promise<ReferralPartner> {
    const { data: partner, error } = await this.supabase
      .from('bill_partner_accounts')
      .update({
        status: 'approved',
        approved_at: new Date().toISOString(),
        approved_by: approvedBy,
      })
      .eq('id', partnerId)
      .select()
      .single();

    if (error) {
      throw new Error(`Failed to approve partner: ${error.message}`);
    }

    logger.info('Partner approved', {
      context: 'ReferralService.approvePartner',
      metadata: { partnerId, approvedBy },
    });

    return partner as ReferralPartner;
  }

  /**
   * Get a partner by ID
   */
  async getPartnerById(partnerId: string): Promise<ReferralPartner | null> {
    // EGRESS OPTIMIZATION: Explicit columns
    const { data, error } = await this.supabase
      .from('bill_partner_accounts')
      .select(ReferralService.PARTNER_COLUMNS)
      .eq('id', partnerId)
      .single();

    if (error) {
      if (error.code === 'PGRST116') return null; // Not found
      throw new Error(`Failed to get partner: ${error.message}`);
    }

    return data as ReferralPartner;
  }

  /**
   * Get a partner by email
   */
  async getPartnerByEmail(email: string): Promise<ReferralPartner | null> {
    // EGRESS OPTIMIZATION: Explicit columns
    const { data, error } = await this.supabase
      .from('bill_partner_accounts')
      .select(ReferralService.PARTNER_COLUMNS)
      .eq('email', email.toLowerCase())
      .single();

    if (error) {
      if (error.code === 'PGRST116') return null;
      throw new Error(`Failed to get partner: ${error.message}`);
    }

    return data as ReferralPartner;
  }

  /**
   * List all partners with optional status filter
   */
  async listPartners(status?: PartnerStatus): Promise<ReferralPartner[]> {
    // EGRESS OPTIMIZATION: Explicit columns
    let query = this.supabase
      .from('bill_partner_accounts')
      .select(ReferralService.PARTNER_COLUMNS)
      .order('created_at', { ascending: false });

    if (status) {
      query = query.eq('status', status);
    }

    const { data, error } = await query;

    if (error) {
      throw new Error(`Failed to list partners: ${error.message}`);
    }

    return data as ReferralPartner[];
  }

  // ===========================================================================
  // Coupon Management
  // ===========================================================================

  /**
   * Create a referral coupon for a partner
   */
  async createReferralCoupon(data: CreateReferralCouponRequest): Promise<CreateCouponResult> {
    const { data: result, error } = await this.supabase.rpc('create_referral_coupon', {
      p_partner_id: data.partnerId,
      p_coupon_code: data.couponCode.toUpperCase(),
      p_discount_percent: data.discountPercent ?? 10,
      p_commission_percent: data.commissionPercent ?? undefined,
      p_description: data.description ?? undefined,
    });

    if (error) {
      logger.error('Failed to create referral coupon', {
        context: 'ReferralService.createReferralCoupon',
        error: error.message,
        metadata: { partnerId: data.partnerId, code: data.couponCode },
      });
      throw new Error(`Failed to create coupon: ${error.message}`);
    }

    const row = Array.isArray(result) ? result[0] : result;
    return {
      success: row?.success ?? false,
      coupon_id: row?.coupon_id ?? null,
      message: row?.message ?? 'Unknown error',
    };
  }

  /**
   * Get coupons for a partner
   */
  async getPartnerCoupons(partnerId: string): Promise<ReferralCoupon[]> {
    // EGRESS OPTIMIZATION: Explicit columns
    const { data, error } = await this.supabase
      .from('bill_coupon_codes')
      .select(ReferralService.COUPON_COLUMNS)
      .eq('referrer_id', partnerId)
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(`Failed to get partner coupons: ${error.message}`);
    }

    return data as ReferralCoupon[];
  }

  // ===========================================================================
  // Commission Management
  // ===========================================================================

  /**
   * Record a commission for a purchase
   * Called by the webhook when a purchase with a referral coupon is completed
   */
  async recordCommission(purchaseId: string, couponId: string): Promise<RecordCommissionResult> {
    const { data: result, error } = await this.supabase.rpc('record_referral_commission', {
      p_purchase_id: purchaseId,
      p_coupon_id: couponId,
    });

    if (error) {
      logger.error('Failed to record commission', {
        context: 'ReferralService.recordCommission',
        error: error.message,
        metadata: { purchaseId, couponId },
      });
      throw new Error(`Failed to record commission: ${error.message}`);
    }

    const row = Array.isArray(result) ? result[0] : result;

    if (row?.success) {
      logger.info('Commission recorded', {
        context: 'ReferralService.recordCommission',
        metadata: {
          purchaseId,
          couponId,
          commissionId: row.commission_id,
          amountCents: row.commission_amount_cents,
        },
      });
    }

    return {
      success: row?.success ?? false,
      commission_id: row?.commission_id ?? null,
      commission_amount_cents: row?.commission_amount_cents ?? 0,
      message: row?.message ?? 'Unknown error',
    };
  }

  /**
   * Get commissions for a partner
   */
  async getPartnerCommissions(
    partnerId: string,
    status?: CommissionStatus
  ): Promise<Commission[]> {
    // EGRESS OPTIMIZATION: Explicit columns
    let query = this.supabase
      .from('bill_partner_commissions')
      .select(ReferralService.COMMISSION_COLUMNS)
      .eq('partner_id', partnerId)
      .order('created_at', { ascending: false });

    if (status) {
      query = query.eq('status', status);
    }

    const { data, error } = await query;

    if (error) {
      throw new Error(`Failed to get commissions: ${error.message}`);
    }

    return data as Commission[];
  }

  /**
   * Get all commissions (admin view)
   */
  async getAllCommissions(status?: CommissionStatus): Promise<Commission[]> {
    // EGRESS OPTIMIZATION: Explicit columns
    let query = this.supabase
      .from('bill_partner_commissions')
      .select(ReferralService.COMMISSION_COLUMNS)
      .order('created_at', { ascending: false });

    if (status) {
      query = query.eq('status', status);
    }

    const { data, error } = await query;

    if (error) {
      throw new Error(`Failed to get commissions: ${error.message}`);
    }

    return data as Commission[];
  }

  /**
   * Approve a pending commission
   */
  async approveCommission(commissionId: string): Promise<Commission> {
    const { data, error } = await this.supabase
      .from('bill_partner_commissions')
      .update({ status: 'approved' })
      .eq('id', commissionId)
      .eq('status', 'pending')
      .select()
      .single();

    if (error) {
      throw new Error(`Failed to approve commission: ${error.message}`);
    }

    return data as Commission;
  }

  /**
   * Reject a pending commission
   */
  async rejectCommission(commissionId: string, notes?: string): Promise<Commission> {
    const { data, error } = await this.supabase
      .from('bill_partner_commissions')
      .update({
        status: 'rejected',
        notes: notes ?? null,
      })
      .eq('id', commissionId)
      .eq('status', 'pending')
      .select()
      .single();

    if (error) {
      throw new Error(`Failed to reject commission: ${error.message}`);
    }

    return data as Commission;
  }

  /**
   * Bulk approve all pending commissions for a partner
   */
  async approveAllPendingCommissions(partnerId: string): Promise<number> {
    const { data, error } = await this.supabase
      .from('bill_partner_commissions')
      .update({ status: 'approved' })
      .eq('partner_id', partnerId)
      .eq('status', 'pending')
      .select();

    if (error) {
      throw new Error(`Failed to approve commissions: ${error.message}`);
    }

    return data?.length ?? 0;
  }

  // ===========================================================================
  // Payout Management
  // ===========================================================================

  /**
   * Process a payout for a partner
   */
  async processPayout(data: ProcessPayoutRequest, processedBy: string): Promise<ProcessPayoutResult> {
    const { data: result, error } = await this.supabase.rpc('process_partner_payout', {
      p_partner_id: data.partnerId,
      p_payout_method: data.payoutMethod,
      p_payout_reference: data.payoutReference,
      p_processed_by: processedBy,
      p_notes: data.notes ?? undefined,
    });

    if (error) {
      logger.error('Failed to process payout', {
        context: 'ReferralService.processPayout',
        error: error.message,
        metadata: { partnerId: data.partnerId },
      });
      throw new Error(`Failed to process payout: ${error.message}`);
    }

    const row = Array.isArray(result) ? result[0] : result;

    if (row?.success) {
      logger.info('Payout processed', {
        context: 'ReferralService.processPayout',
        metadata: {
          partnerId: data.partnerId,
          payoutId: row.payout_id,
          amountCents: row.amount_cents,
          commissionsPaid: row.commissions_paid,
        },
      });
    }

    return {
      success: row?.success ?? false,
      payout_id: row?.payout_id ?? null,
      amount_cents: row?.amount_cents ?? 0,
      commissions_paid: row?.commissions_paid ?? 0,
      message: row?.message ?? 'Unknown error',
    };
  }

  /**
   * Get payouts for a partner
   */
  async getPartnerPayouts(partnerId: string): Promise<Payout[]> {
    // EGRESS OPTIMIZATION: Explicit columns
    const { data, error } = await this.supabase
      .from('bill_partner_payouts')
      .select(ReferralService.PAYOUT_COLUMNS)
      .eq('partner_id', partnerId)
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(`Failed to get payouts: ${error.message}`);
    }

    return data as Payout[];
  }

  /**
   * Get all payouts (admin view)
   */
  async getAllPayouts(): Promise<Payout[]> {
    // EGRESS OPTIMIZATION: Explicit columns
    const { data, error } = await this.supabase
      .from('bill_partner_payouts')
      .select(ReferralService.PAYOUT_COLUMNS)
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(`Failed to get payouts: ${error.message}`);
    }

    return data as Payout[];
  }

  // ===========================================================================
  // Statistics
  // ===========================================================================

  /**
   * Get statistics for a partner
   */
  async getPartnerStatistics(partnerId: string): Promise<PartnerStatistics | null> {
    const { data, error } = await this.supabase.rpc('get_partner_statistics', {
      p_partner_id: partnerId,
    });

    if (error) {
      throw new Error(`Failed to get statistics: ${error.message}`);
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (!row) return null;

    return {
      total_referrals: Number(row.total_referrals) || 0,
      total_earned: Number(row.total_earned) || 0,
      total_paid: Number(row.total_paid) || 0,
      pending_balance: Number(row.pending_balance) || 0,
      pending_commissions: Number(row.pending_commissions) || 0,
      approved_commissions: Number(row.approved_commissions) || 0,
      active_coupons: Number(row.active_coupons) || 0,
    };
  }

  // ===========================================================================
  // Helper Methods
  // ===========================================================================

  /**
   * Check if a coupon has a referrer attached
   */
  async getCouponReferrer(couponId: string): Promise<string | null> {
    const { data, error } = await this.supabase
      .from('bill_coupon_codes')
      .select('referrer_id')
      .eq('id', couponId)
      .single();

    if (error || !data) return null;
    return data.referrer_id;
  }

  /**
   * Get partner by user ID (for partners who are also app users)
   */
  async getPartnerByUserId(userId: string): Promise<ReferralPartner | null> {
    // EGRESS OPTIMIZATION: Explicit columns
    const { data, error } = await this.supabase
      .from('bill_partner_accounts')
      .select(ReferralService.PARTNER_COLUMNS)
      .eq('user_id', userId)
      .single();

    if (error) {
      if (error.code === 'PGRST116') return null;
      throw new Error(`Failed to get partner: ${error.message}`);
    }

    return data as ReferralPartner;
  }

  // ===========================================================================
  // Lemon Squeezy Affiliate Integration
  // ===========================================================================

  /**
   * Link a Lemon Squeezy affiliate to an internal partner
   * Called when affiliate_created webhook is received
   *
   * @param lsAffiliateId - The Lemon Squeezy affiliate ID
   * @param email - The affiliate's email
   * @param token - The initial LS affiliate token
   * @param commissionPercent - The commission rate from LS
   */
  async linkLSAffiliate(
    lsAffiliateId: string,
    email: string,
    token: string,
    commissionPercent: number
  ): Promise<{ success: boolean; partnerId: string | null; message: string }> {
    // Find existing partner by email
    const partner = await this.getPartnerByEmail(email);

    if (!partner) {
      logger.warn('LS affiliate created but no matching partner found', {
        context: 'ReferralService.linkLSAffiliate',
        metadata: { lsAffiliateId, email },
      });
      return {
        success: false,
        partnerId: null,
        message: `No partner found with email: ${email}`,
      };
    }

    // Update partner with LS affiliate info
    const { error } = await this.supabase
      .from('bill_partner_accounts')
      .update({
        ls_affiliate_id: lsAffiliateId,
        ls_affiliate_token: token,
        ls_commission_percent: commissionPercent,
        ls_synced_at: new Date().toISOString(),
        payout_method: 'lemon_squeezy', // Switch to LS payouts
      })
      .eq('id', partner.id);

    if (error) {
      logger.error('Failed to link LS affiliate', {
        context: 'ReferralService.linkLSAffiliate',
        error: error.message,
        metadata: { partnerId: partner.id, lsAffiliateId },
      });
      throw new Error(`Failed to link LS affiliate: ${error.message}`);
    }

    logger.info('LS affiliate linked to partner', {
      context: 'ReferralService.linkLSAffiliate',
      metadata: {
        partnerId: partner.id,
        lsAffiliateId,
        email,
        token,
      },
    });

    return {
      success: true,
      partnerId: partner.id,
      message: `Partner ${partner.name} linked to LS affiliate ${lsAffiliateId}`,
    };
  }

  /**
   * Get partner by LS affiliate ID
   */
  async getPartnerByLSAffiliateId(lsAffiliateId: string): Promise<ReferralPartner | null> {
    // EGRESS OPTIMIZATION: Explicit columns
    const { data, error } = await this.supabase
      .from('bill_partner_accounts')
      .select(ReferralService.PARTNER_COLUMNS)
      .eq('ls_affiliate_id', lsAffiliateId)
      .single();

    if (error) {
      if (error.code === 'PGRST116') return null;
      throw new Error(`Failed to get partner: ${error.message}`);
    }

    return data as ReferralPartner;
  }

  /**
   * Update partner's LS sync status after token/commission sync
   */
  async updateLSSyncStatus(
    partnerId: string,
    token: string,
    commissionPercent: number
  ): Promise<void> {
    const { error } = await this.supabase
      .from('bill_partner_accounts')
      .update({
        ls_affiliate_token: token,
        ls_commission_percent: commissionPercent,
        ls_synced_at: new Date().toISOString(),
      })
      .eq('id', partnerId);

    if (error) {
      throw new Error(`Failed to update LS sync status: ${error.message}`);
    }
  }

  /**
   * Get the first coupon code for a partner (for LS token sync)
   */
  async getPartnerPrimaryCouponCode(partnerId: string): Promise<string | null> {
    const { data, error } = await this.supabase
      .from('bill_coupon_codes')
      .select('code')
      .eq('referrer_id', partnerId)
      .eq('is_active', true)
      .order('created_at', { ascending: true })
      .limit(1)
      .single();

    if (error || !data) return null;
    return data.code;
  }
}
