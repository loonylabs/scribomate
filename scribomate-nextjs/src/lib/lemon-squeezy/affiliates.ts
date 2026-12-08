/**
 * Lemon Squeezy Affiliates API
 *
 * Direct API calls for affiliate management since the SDK
 * doesn't include affiliate functions yet.
 *
 * @see https://docs.lemonsqueezy.com/api/affiliates
 */

import { initLemonSqueezy, getStoreId } from './index';
import { requireEnv } from './env';
import { logger } from '@/lib/logging';

// =============================================================================
// Types
// =============================================================================

/**
 * Lemon Squeezy Affiliate object from API
 */
export interface LSAffiliate {
  type: 'affiliates';
  id: string;
  attributes: {
    store_id: number;
    user_id: number;
    user_name: string;
    user_email: string;
    token: string; // The affiliate's referral code (e.g., "PARTNER10")
    share_domain: string;
    status: 'active' | 'pending' | 'disabled';
    application_note: string | null;
    products: unknown; // JSON list of enabled products
    commission_type: 'percent' | 'fixed';
    commission_amount: number; // Percentage or fixed amount in cents
    total_earnings: number; // In cents
    unpaid_earnings: number; // In cents
    created_at: string;
    updated_at: string;
  };
  relationships: {
    store: { data: { type: 'stores'; id: string } };
    user: { data: { type: 'users'; id: string } };
  };
}

interface LSApiResponse<T> {
  data: T;
  meta?: {
    page: {
      currentPage: number;
      from: number;
      lastPage: number;
      perPage: number;
      to: number;
      total: number;
    };
  };
}

interface LSApiError {
  errors: Array<{
    status: string;
    title: string;
    detail: string;
  }>;
}

// =============================================================================
// Helper Functions
// =============================================================================

function getApiKey(): string {
  // Affiliates exist only on the live store — no test-mode variant here.
  return requireEnv('API_KEY');
}

async function lsApiRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const apiKey = getApiKey();
  const baseUrl = 'https://api.lemonsqueezy.com/v1';

  const response = await fetch(`${baseUrl}${endpoint}`, {
    ...options,
    headers: {
      'Accept': 'application/vnd.api+json',
      'Content-Type': 'application/vnd.api+json',
      'Authorization': `Bearer ${apiKey}`,
      ...options.headers,
    },
  });

  if (!response.ok) {
    const errorData = (await response.json()) as LSApiError;
    const errorMessage = errorData.errors?.[0]?.detail || `HTTP ${response.status}`;
    throw new Error(`Lemon Squeezy API error: ${errorMessage}`);
  }

  return response.json() as Promise<T>;
}

// =============================================================================
// Affiliate API Functions
// =============================================================================

/**
 * List all affiliates for the store
 */
export async function listAffiliates(): Promise<LSAffiliate[]> {
  initLemonSqueezy();
  const storeId = getStoreId();

  const response = await lsApiRequest<LSApiResponse<LSAffiliate[]>>(
    `/affiliates?filter[store_id]=${storeId}`
  );

  return response.data;
}

/**
 * Get a single affiliate by ID
 */
export async function getAffiliate(affiliateId: string): Promise<LSAffiliate> {
  initLemonSqueezy();

  const response = await lsApiRequest<LSApiResponse<LSAffiliate>>(
    `/affiliates/${affiliateId}`
  );

  return response.data;
}

/**
 * Find affiliate by email
 */
export async function findAffiliateByEmail(email: string): Promise<LSAffiliate | null> {
  const affiliates = await listAffiliates();
  return affiliates.find(a => a.attributes.user_email.toLowerCase() === email.toLowerCase()) || null;
}

/**
 * Update affiliate token (referral code)
 *
 * @param affiliateId - The LS affiliate ID
 * @param newToken - The new referral code (e.g., "PARTNER10")
 */
export async function updateAffiliateToken(
  affiliateId: string,
  newToken: string
): Promise<LSAffiliate> {
  initLemonSqueezy();

  logger.info('Updating LS affiliate token', {
    context: 'LSAffiliates',
    metadata: { affiliateId, newToken },
  });

  const response = await lsApiRequest<LSApiResponse<LSAffiliate>>(
    `/affiliates/${affiliateId}`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        data: {
          type: 'affiliates',
          id: affiliateId,
          attributes: {
            token: newToken.toUpperCase(),
          },
        },
      }),
    }
  );

  logger.info('LS affiliate token updated', {
    context: 'LSAffiliates',
    metadata: { affiliateId, newToken: response.data.attributes.token },
  });

  return response.data;
}

/**
 * Update affiliate commission rate
 *
 * @param affiliateId - The LS affiliate ID
 * @param commissionPercent - The commission percentage (e.g., 20 for 20%)
 */
export async function updateAffiliateCommission(
  affiliateId: string,
  commissionPercent: number
): Promise<LSAffiliate> {
  initLemonSqueezy();

  logger.info('Updating LS affiliate commission', {
    context: 'LSAffiliates',
    metadata: { affiliateId, commissionPercent },
  });

  const response = await lsApiRequest<LSApiResponse<LSAffiliate>>(
    `/affiliates/${affiliateId}`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        data: {
          type: 'affiliates',
          id: affiliateId,
          attributes: {
            commission_type: 'percent',
            commission_amount: commissionPercent,
          },
        },
      }),
    }
  );

  logger.info('LS affiliate commission updated', {
    context: 'LSAffiliates',
    metadata: {
      affiliateId,
      commissionType: response.data.attributes.commission_type,
      commissionAmount: response.data.attributes.commission_amount,
    },
  });

  return response.data;
}

/**
 * Sync affiliate token and commission with internal coupon
 *
 * This updates the LS affiliate to match your internal coupon code and commission rate.
 *
 * @param affiliateId - The LS affiliate ID
 * @param couponCode - Your internal coupon code (will be used as LS token)
 * @param commissionPercent - Optional commission override
 */
export async function syncAffiliateWithCoupon(
  affiliateId: string,
  couponCode: string,
  commissionPercent?: number
): Promise<LSAffiliate> {
  initLemonSqueezy();

  logger.info('Syncing LS affiliate with coupon', {
    context: 'LSAffiliates',
    metadata: { affiliateId, couponCode, commissionPercent },
  });

  const attributes: Record<string, unknown> = {
    token: couponCode.toUpperCase(),
  };

  if (commissionPercent !== undefined) {
    attributes.commission_type = 'percent';
    attributes.commission_amount = commissionPercent;
  }

  const response = await lsApiRequest<LSApiResponse<LSAffiliate>>(
    `/affiliates/${affiliateId}`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        data: {
          type: 'affiliates',
          id: affiliateId,
          attributes,
        },
      }),
    }
  );

  logger.info('LS affiliate synced with coupon', {
    context: 'LSAffiliates',
    metadata: {
      affiliateId,
      token: response.data.attributes.token,
      commissionAmount: response.data.attributes.commission_amount,
    },
  });

  return response.data;
}

/**
 * Get the Affiliate Hub URL for partner registration
 */
export function getAffiliateHubUrl(): string {
  // Throws if the store is not configured — the hub URL is meaningless without it.
  requireEnv('STORE_ID');

  // The Affiliate Hub URL follows this pattern
  // You can also find this in your LS Dashboard under Affiliates > Settings
  return `https://scribomate.lemonsqueezy.com/affiliates`;
}
