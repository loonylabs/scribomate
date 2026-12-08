// @ts-nocheck - ReferralPartner type updated with Lemon Squeezy fields
/**
 * Referral Service Unit Tests
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock Supabase admin client before importing service
vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: vi.fn(),
}));

vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { ReferralService } from '@/lib/services/billing/referral.service';
import { getAdminClient } from '@/lib/supabase/admin';
import type { ReferralPartner } from '@/shared/types/referral.types';

describe('ReferralService', () => {
  let service: ReferralService;
  let mockSupabase: ReturnType<typeof createMockAdminClient>;

  function createMockAdminClient() {
    return {
      from: vi.fn().mockReturnValue({
        insert: vi.fn().mockReturnThis(),
        update: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        is: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        single: vi.fn(),
        then: vi.fn(),
      }),
      rpc: vi.fn(),
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mockSupabase = createMockAdminClient();
    vi.mocked(getAdminClient).mockReturnValue(mockSupabase as never);
    service = new ReferralService();
  });

  describe('createPartner', () => {
    it('creates a new partner with default values', () => {
      const mockUser = { id: 'user-123', email: 'test@example.com' };
      const mockPartner: ReferralPartner = {
        id: 'partner-123',
        user_id: 'user-123',
        name: 'Test Partner',
        email: 'test@example.com',
        default_commission_percent: 10,
        payout_method: 'bank_transfer',
        payout_details: {},
        total_earned: 0,
        total_paid: 0,
        pending_balance: 0,
        status: 'pending',
        notes: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        approved_at: null,
        approved_by: null,
      };

      // 1. findUserByEmail
      mockSupabase.from().single
        .mockResolvedValueOnce({ data: mockUser, error: null })
        // 2. getPartnerByUserId - return null/error to indicate not found
        .mockResolvedValueOnce({ data: null, error: { code: 'PGRST116' } })
        // 3. insert - return created partner
        .mockResolvedValueOnce({ data: mockPartner, error: null });

      return expect(service.createPartner({
        name: 'Test Partner',
        email: 'test@example.com',
      })).resolves.toEqual(expect.objectContaining({
        name: 'Test Partner',
        status: 'pending'
      }));
    });

    it('throws error when creation fails', async () => {
      const mockUser = { id: 'user-123', email: 'test@example.com' };

      // 1. findUser - success
      mockSupabase.from().single
        .mockResolvedValueOnce({ data: mockUser, error: null })
        // 2. getPartner - not found
        .mockResolvedValueOnce({ data: null, error: { code: 'PGRST116' } })
        // 3. insert - fail
        .mockResolvedValueOnce({ data: null, error: { message: 'Database error' } });

      await expect(
        service.createPartner({
          name: 'Test',
          email: 'test@example.com',
        })
      ).rejects.toThrow('Failed to create partner');
    });
  });

  describe('approvePartner', () => {
    it('approves a pending partner', async () => {
      const mockApprovedPartner: Partial<ReferralPartner> = {
        id: 'partner-123',
        status: 'approved',
        approved_at: new Date().toISOString(),
        approved_by: 'admin-123',
      };

      mockSupabase.from().single.mockResolvedValue({
        data: mockApprovedPartner,
        error: null,
      });

      const result = await service.approvePartner('partner-123', 'admin-123');

      expect(result.status).toBe('approved');
      expect(result.approved_by).toBe('admin-123');
    });
  });

  describe('getPartnerById', () => {
    it('returns partner when found', async () => {
      const mockPartner: Partial<ReferralPartner> = {
        id: 'partner-123',
        name: 'Test Partner',
        status: 'approved',
      };

      mockSupabase.from().single.mockResolvedValue({
        data: mockPartner,
        error: null,
      });

      const result = await service.getPartnerById('partner-123');

      expect(result).not.toBeNull();
      expect(result?.id).toBe('partner-123');
    });

    it('returns null when not found', async () => {
      mockSupabase.from().single.mockResolvedValue({
        data: null,
        error: { code: 'PGRST116' },
      });

      const result = await service.getPartnerById('nonexistent');

      expect(result).toBeNull();
    });
  });

  describe('recordCommission', () => {
    it('records commission successfully', async () => {
      mockSupabase.rpc.mockResolvedValue({
        data: [
          {
            success: true,
            commission_id: 'commission-123',
            commission_amount_cents: 1000,
            message: 'Commission recorded',
          },
        ],
        error: null,
      });

      const result = await service.recordCommission('purchase-123', 'coupon-123');

      expect(result.success).toBe(true);
      expect(result.commission_id).toBe('commission-123');
      expect(result.commission_amount_cents).toBe(1000);
    });

    it('returns failure when no referrer linked', async () => {
      mockSupabase.rpc.mockResolvedValue({
        data: [
          {
            success: false,
            commission_id: null,
            commission_amount_cents: 0,
            message: 'No referrer linked to coupon',
          },
        ],
        error: null,
      });

      const result = await service.recordCommission('purchase-123', 'regular-coupon');

      expect(result.success).toBe(false);
      expect(result.message).toContain('No referrer');
    });
  });

  describe('processPayout', () => {
    it('processes payout successfully', async () => {
      mockSupabase.rpc.mockResolvedValue({
        data: [
          {
            success: true,
            payout_id: 'payout-123',
            amount_cents: 5000,
            commissions_paid: 5,
            message: 'Payout processed',
          },
        ],
        error: null,
      });

      const result = await service.processPayout(
        {
          partnerId: 'partner-123',
          payoutMethod: 'bank_transfer',
          payoutReference: 'TXN-12345',
        },
        'admin-123'
      );

      expect(result.success).toBe(true);
      expect(result.payout_id).toBe('payout-123');
      expect(result.amount_cents).toBe(5000);
      expect(result.commissions_paid).toBe(5);
    });

    it('returns failure when no approved commissions', async () => {
      mockSupabase.rpc.mockResolvedValue({
        data: [
          {
            success: false,
            payout_id: null,
            amount_cents: 0,
            commissions_paid: 0,
            message: 'No approved commissions to pay',
          },
        ],
        error: null,
      });

      const result = await service.processPayout(
        {
          partnerId: 'partner-123',
          payoutMethod: 'bank_transfer',
          payoutReference: 'TXN-12345',
        },
        'admin-123'
      );

      expect(result.success).toBe(false);
      expect(result.message).toContain('No approved commissions');
    });
  });

  describe('createReferralCoupon', () => {
    it('creates coupon successfully', async () => {
      mockSupabase.rpc.mockResolvedValue({
        data: [
          {
            success: true,
            coupon_id: 'coupon-123',
            message: 'Coupon created',
          },
        ],
        error: null,
      });

      const result = await service.createReferralCoupon({
        partnerId: 'partner-123',
        couponCode: 'PARTNER20',
        discountPercent: 20,
        commissionPercent: 15,
      });

      expect(result.success).toBe(true);
      expect(result.coupon_id).toBe('coupon-123');
    });

    it('fails when partner not approved', async () => {
      mockSupabase.rpc.mockResolvedValue({
        data: [
          {
            success: false,
            coupon_id: null,
            message: 'Partner not found or not approved',
          },
        ],
        error: null,
      });

      const result = await service.createReferralCoupon({
        partnerId: 'pending-partner',
        couponCode: 'NEWCODE',
      });

      expect(result.success).toBe(false);
      expect(result.message).toContain('not approved');
    });
  });

  describe('getPartnerStatistics', () => {
    it('returns statistics for partner', async () => {
      mockSupabase.rpc.mockResolvedValue({
        data: [
          {
            total_referrals: 10,
            total_earned: 500.0,
            total_paid: 300.0,
            pending_balance: 200.0,
            pending_commissions: 3,
            approved_commissions: 2,
            active_coupons: 2,
          },
        ],
        error: null,
      });

      const result = await service.getPartnerStatistics('partner-123');

      expect(result).not.toBeNull();
      expect(result?.total_referrals).toBe(10);
      expect(result?.total_earned).toBe(500);
      expect(result?.pending_balance).toBe(200);
    });
  });
});
