/**
 * Tier Types
 *
 * Types for subscription tier configuration.
 */

export interface Tier {
  tier: string;
  display_name: string;
  monthly_price: number;
  monthly_credits_included: number;
}
