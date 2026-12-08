export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      aud_deletion_log: {
        Row: {
          deletion_reason: string | null
          deletion_type: string
          executed_at: string
          id: string
          metadata: Json | null
          records_affected: number
          table_name: string
        }
        Insert: {
          deletion_reason?: string | null
          deletion_type: string
          executed_at?: string
          id?: string
          metadata?: Json | null
          records_affected: number
          table_name: string
        }
        Update: {
          deletion_reason?: string | null
          deletion_type?: string
          executed_at?: string
          id?: string
          metadata?: Json | null
          records_affected?: number
          table_name?: string
        }
        Relationships: []
      }
      aud_tos_acceptances: {
        Row: {
          acceptance_method: string | null
          accepted_at: string
          created_at: string
          email_at_acceptance: string
          id: string
          ip_address: unknown
          ip_deleted_at: string | null
          tos_version: string
          user_agent: string | null
          user_id: string | null
        }
        Insert: {
          acceptance_method?: string | null
          accepted_at?: string
          created_at?: string
          email_at_acceptance: string
          id?: string
          ip_address?: unknown
          ip_deleted_at?: string | null
          tos_version: string
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          acceptance_method?: string | null
          accepted_at?: string
          created_at?: string
          email_at_acceptance?: string
          id?: string
          ip_address?: unknown
          ip_deleted_at?: string | null
          tos_version?: string
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_tos_user"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_summary_view"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "fk_tos_user"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      aud_tos_termination_notices: {
        Row: {
          created_at: string
          credits_at_notice: number
          effective_at: string
          email_at_notice: string
          id: string
          is_reminder: boolean
          outcome: string | null
          outcome_at: string | null
          refundable_cents: number
          refundable_currency: string
          sent_at: string
          tos_version: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          credits_at_notice?: number
          effective_at: string
          email_at_notice: string
          id?: string
          is_reminder?: boolean
          outcome?: string | null
          outcome_at?: string | null
          refundable_cents?: number
          refundable_currency?: string
          sent_at?: string
          tos_version: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          credits_at_notice?: number
          effective_at?: string
          email_at_notice?: string
          id?: string
          is_reminder?: boolean
          outcome?: string | null
          outcome_at?: string | null
          refundable_cents?: number
          refundable_currency?: string
          sent_at?: string
          tos_version?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "aud_tos_termination_notices_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_summary_view"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "aud_tos_termination_notices_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      bill_coupon_codes: {
        Row: {
          applicable_packages: string[] | null
          code: string
          commission_percent: number | null
          coupon_type: string
          created_at: string
          created_by: string | null
          description: string | null
          discount_percent: number | null
          expires_at: string | null
          fixed_credits_amount: number | null
          id: string
          is_active: boolean | null
          is_first_purchase_only: boolean | null
          max_uses: number | null
          max_uses_per_user: number | null
          owner_user_id: string | null
          referrer_credit_percent: number | null
          referrer_id: string | null
          restricted_to_user_id: string | null
          updated_at: string
          used_count: number | null
        }
        Insert: {
          applicable_packages?: string[] | null
          code: string
          commission_percent?: number | null
          coupon_type: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          discount_percent?: number | null
          expires_at?: string | null
          fixed_credits_amount?: number | null
          id?: string
          is_active?: boolean | null
          is_first_purchase_only?: boolean | null
          max_uses?: number | null
          max_uses_per_user?: number | null
          owner_user_id?: string | null
          referrer_credit_percent?: number | null
          referrer_id?: string | null
          restricted_to_user_id?: string | null
          updated_at?: string
          used_count?: number | null
        }
        Update: {
          applicable_packages?: string[] | null
          code?: string
          commission_percent?: number | null
          coupon_type?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          discount_percent?: number | null
          expires_at?: string | null
          fixed_credits_amount?: number | null
          id?: string
          is_active?: boolean | null
          is_first_purchase_only?: boolean | null
          max_uses?: number | null
          max_uses_per_user?: number | null
          owner_user_id?: string | null
          referrer_credit_percent?: number | null
          referrer_id?: string | null
          restricted_to_user_id?: string | null
          updated_at?: string
          used_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "bill_coupon_codes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "bill_credit_summary_view"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "bill_coupon_codes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bill_coupon_codes_owner_user_id_fkey"
            columns: ["owner_user_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_summary_view"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "bill_coupon_codes_owner_user_id_fkey"
            columns: ["owner_user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bill_coupon_codes_referrer_id_fkey"
            columns: ["referrer_id"]
            isOneToOne: false
            referencedRelation: "bill_partner_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bill_coupon_codes_referrer_id_fkey"
            columns: ["referrer_id"]
            isOneToOne: false
            referencedRelation: "bill_partner_dashboard_view"
            referencedColumns: ["partner_id"]
          },
          {
            foreignKeyName: "bill_coupon_codes_restricted_to_user_id_fkey"
            columns: ["restricted_to_user_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_summary_view"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "bill_coupon_codes_restricted_to_user_id_fkey"
            columns: ["restricted_to_user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      bill_coupon_usages: {
        Row: {
          coupon_id: string
          credits_applied: number | null
          discount_applied_percent: number | null
          id: number
          ledger_id: number | null
          purchase_id: string | null
          used_at: string
          user_id: string
        }
        Insert: {
          coupon_id: string
          credits_applied?: number | null
          discount_applied_percent?: number | null
          id?: never
          ledger_id?: number | null
          purchase_id?: string | null
          used_at?: string
          user_id: string
        }
        Update: {
          coupon_id?: string
          credits_applied?: number | null
          discount_applied_percent?: number | null
          id?: never
          ledger_id?: number | null
          purchase_id?: string | null
          used_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bill_coupon_usages_coupon_id_fkey"
            columns: ["coupon_id"]
            isOneToOne: false
            referencedRelation: "bill_coupon_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bill_coupon_usages_ledger_id_fkey"
            columns: ["ledger_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_ledger"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bill_coupon_usages_purchase_id_fkey"
            columns: ["purchase_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_purchases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bill_coupon_usages_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_summary_view"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "bill_coupon_usages_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      bill_credit_ledger: {
        Row: {
          amount_change: number
          balance_after: number
          balance_before: number
          created_at: string
          id: number
          ledger_type: string
          metadata: Json | null
          reason: string | null
          reference_id: string | null
          reference_type: string | null
          user_id: string | null
        }
        Insert: {
          amount_change: number
          balance_after: number
          balance_before: number
          created_at?: string
          id?: never
          ledger_type: string
          metadata?: Json | null
          reason?: string | null
          reference_id?: string | null
          reference_type?: string | null
          user_id?: string | null
        }
        Update: {
          amount_change?: number
          balance_after?: number
          balance_before?: number
          created_at?: string
          id?: never
          ledger_type?: string
          metadata?: Json | null
          reason?: string | null
          reference_id?: string | null
          reference_type?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bill_credit_ledger_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_summary_view"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "bill_credit_ledger_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      bill_credit_purchases: {
        Row: {
          confirmation_email_at: string | null
          confirmation_email_attempts: number
          confirmation_email_error: string | null
          confirmation_email_status: string | null
          coupon_code: string | null
          coupon_id: string | null
          created_at: string
          credits_purchased: number
          discount_percent: number | null
          display_savings_percent: number | null
          email_at_purchase: string | null
          first_use_at: string | null
          id: string
          ip_address: unknown
          ip_deleted_at: string | null
          ip_retention_extended: boolean | null
          is_test_mode: boolean
          ledger_id: number | null
          ls_order_number: number | null
          package_id: string
          paid_currency: string | null
          paid_tax_cents: number | null
          paid_tax_inclusive: boolean | null
          paid_tax_rate: number | null
          paid_total_cents: number | null
          payment_reference: string | null
          payment_status: string | null
          price_cents: number
          refunded_total_cents: number
          updated_at: string
          user_id: string | null
          withdrawal_consent_given: boolean
          withdrawal_consent_text: string | null
          withdrawal_consent_timestamp: string | null
        }
        Insert: {
          confirmation_email_at?: string | null
          confirmation_email_attempts?: number
          confirmation_email_error?: string | null
          confirmation_email_status?: string | null
          coupon_code?: string | null
          coupon_id?: string | null
          created_at?: string
          credits_purchased: number
          discount_percent?: number | null
          display_savings_percent?: number | null
          email_at_purchase?: string | null
          first_use_at?: string | null
          id?: string
          ip_address?: unknown
          ip_deleted_at?: string | null
          ip_retention_extended?: boolean | null
          is_test_mode?: boolean
          ledger_id?: number | null
          ls_order_number?: number | null
          package_id: string
          paid_currency?: string | null
          paid_tax_cents?: number | null
          paid_tax_inclusive?: boolean | null
          paid_tax_rate?: number | null
          paid_total_cents?: number | null
          payment_reference?: string | null
          payment_status?: string | null
          price_cents: number
          refunded_total_cents?: number
          updated_at?: string
          user_id?: string | null
          withdrawal_consent_given?: boolean
          withdrawal_consent_text?: string | null
          withdrawal_consent_timestamp?: string | null
        }
        Update: {
          confirmation_email_at?: string | null
          confirmation_email_attempts?: number
          confirmation_email_error?: string | null
          confirmation_email_status?: string | null
          coupon_code?: string | null
          coupon_id?: string | null
          created_at?: string
          credits_purchased?: number
          discount_percent?: number | null
          display_savings_percent?: number | null
          email_at_purchase?: string | null
          first_use_at?: string | null
          id?: string
          ip_address?: unknown
          ip_deleted_at?: string | null
          ip_retention_extended?: boolean | null
          is_test_mode?: boolean
          ledger_id?: number | null
          ls_order_number?: number | null
          package_id?: string
          paid_currency?: string | null
          paid_tax_cents?: number | null
          paid_tax_inclusive?: boolean | null
          paid_tax_rate?: number | null
          paid_total_cents?: number | null
          payment_reference?: string | null
          payment_status?: string | null
          price_cents?: number
          refunded_total_cents?: number
          updated_at?: string
          user_id?: string | null
          withdrawal_consent_given?: boolean
          withdrawal_consent_text?: string | null
          withdrawal_consent_timestamp?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bill_credit_purchases_coupon_id_fkey"
            columns: ["coupon_id"]
            isOneToOne: false
            referencedRelation: "bill_coupon_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bill_credit_purchases_ledger_id_fkey"
            columns: ["ledger_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_ledger"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bill_credit_purchases_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_summary_view"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "bill_credit_purchases_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      bill_partner_accounts: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          created_at: string
          default_commission_percent: number
          email: string
          id: string
          ls_affiliate_id: string | null
          ls_affiliate_token: string | null
          ls_commission_percent: number | null
          ls_synced_at: string | null
          name: string
          notes: string | null
          payout_details: Json | null
          payout_method: string | null
          pending_balance: number | null
          status: string
          total_earned: number
          total_paid: number
          updated_at: string
          user_id: string | null
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          default_commission_percent?: number
          email: string
          id?: string
          ls_affiliate_id?: string | null
          ls_affiliate_token?: string | null
          ls_commission_percent?: number | null
          ls_synced_at?: string | null
          name: string
          notes?: string | null
          payout_details?: Json | null
          payout_method?: string | null
          pending_balance?: number | null
          status?: string
          total_earned?: number
          total_paid?: number
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          default_commission_percent?: number
          email?: string
          id?: string
          ls_affiliate_id?: string | null
          ls_affiliate_token?: string | null
          ls_commission_percent?: number | null
          ls_synced_at?: string | null
          name?: string
          notes?: string | null
          payout_details?: Json | null
          payout_method?: string | null
          pending_balance?: number | null
          status?: string
          total_earned?: number
          total_paid?: number
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bill_partner_accounts_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "bill_credit_summary_view"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "bill_partner_accounts_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bill_partner_accounts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_summary_view"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "bill_partner_accounts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      bill_partner_commissions: {
        Row: {
          commission_amount_cents: number
          commission_percent: number
          coupon_code: string | null
          coupon_id: string | null
          created_at: string
          id: string
          notes: string | null
          paid_at: string | null
          partner_id: string
          payout_id: string | null
          purchase_amount_cents: number
          purchase_id: string
          status: string
          updated_at: string
        }
        Insert: {
          commission_amount_cents: number
          commission_percent: number
          coupon_code?: string | null
          coupon_id?: string | null
          created_at?: string
          id?: string
          notes?: string | null
          paid_at?: string | null
          partner_id: string
          payout_id?: string | null
          purchase_amount_cents: number
          purchase_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          commission_amount_cents?: number
          commission_percent?: number
          coupon_code?: string | null
          coupon_id?: string | null
          created_at?: string
          id?: string
          notes?: string | null
          paid_at?: string | null
          partner_id?: string
          payout_id?: string | null
          purchase_amount_cents?: number
          purchase_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bill_partner_commissions_coupon_id_fkey"
            columns: ["coupon_id"]
            isOneToOne: false
            referencedRelation: "bill_coupon_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bill_partner_commissions_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "bill_partner_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bill_partner_commissions_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "bill_partner_dashboard_view"
            referencedColumns: ["partner_id"]
          },
          {
            foreignKeyName: "bill_partner_commissions_purchase_id_fkey"
            columns: ["purchase_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_purchases"
            referencedColumns: ["id"]
          },
        ]
      }
      bill_partner_payouts: {
        Row: {
          amount_cents: number
          created_at: string
          currency: string
          id: string
          notes: string | null
          partner_id: string
          payout_method: string
          payout_reference: string | null
          processed_at: string | null
          processed_by: string | null
          status: string
        }
        Insert: {
          amount_cents: number
          created_at?: string
          currency?: string
          id?: string
          notes?: string | null
          partner_id: string
          payout_method: string
          payout_reference?: string | null
          processed_at?: string | null
          processed_by?: string | null
          status?: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          currency?: string
          id?: string
          notes?: string | null
          partner_id?: string
          payout_method?: string
          payout_reference?: string | null
          processed_at?: string | null
          processed_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "bill_partner_payouts_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "bill_partner_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bill_partner_payouts_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "bill_partner_dashboard_view"
            referencedColumns: ["partner_id"]
          },
          {
            foreignKeyName: "bill_partner_payouts_processed_by_fkey"
            columns: ["processed_by"]
            isOneToOne: false
            referencedRelation: "bill_credit_summary_view"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "bill_partner_payouts_processed_by_fkey"
            columns: ["processed_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      bill_quota_balances: {
        Row: {
          created_at: string
          credits: number | null
          id: string
          period_end_date: string
          period_start_date: string
          reserved_credits: number
          tier: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          credits?: number | null
          id?: string
          period_end_date?: string
          period_start_date?: string
          reserved_credits?: number
          tier: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          credits?: number | null
          id?: string
          period_end_date?: string
          period_start_date?: string
          reserved_credits?: number
          tier?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bill_quota_balances_tier_fkey"
            columns: ["tier"]
            isOneToOne: false
            referencedRelation: "bill_tier_configs"
            referencedColumns: ["tier"]
          },
          {
            foreignKeyName: "bill_quota_balances_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_summary_view"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "bill_quota_balances_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      bill_referral_rewards: {
        Row: {
          coupon_code: string | null
          coupon_id: string
          created_at: string
          credits_earned: number
          id: string
          ledger_id: number | null
          purchase_id: string
          referrer_user_id: string
        }
        Insert: {
          coupon_code?: string | null
          coupon_id: string
          created_at?: string
          credits_earned: number
          id?: string
          ledger_id?: number | null
          purchase_id: string
          referrer_user_id: string
        }
        Update: {
          coupon_code?: string | null
          coupon_id?: string
          created_at?: string
          credits_earned?: number
          id?: string
          ledger_id?: number | null
          purchase_id?: string
          referrer_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bill_referral_rewards_coupon_id_fkey"
            columns: ["coupon_id"]
            isOneToOne: false
            referencedRelation: "bill_coupon_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bill_referral_rewards_ledger_id_fkey"
            columns: ["ledger_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_ledger"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bill_referral_rewards_purchase_id_fkey"
            columns: ["purchase_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_purchases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bill_referral_rewards_referrer_user_id_fkey"
            columns: ["referrer_user_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_summary_view"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "bill_referral_rewards_referrer_user_id_fkey"
            columns: ["referrer_user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      bill_refund_requests: {
        Row: {
          created_at: string
          credits_at_request: number
          currency: string
          email_at_request: string
          id: string
          notes: string | null
          order_breakdown: Json
          payout_deviation: string | null
          processed_at: string | null
          processed_by: string | null
          purchase_id: string | null
          reason: string
          received_at: string
          refund_reference: string | null
          refundable_cents: number
          status: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          credits_at_request: number
          currency: string
          email_at_request: string
          id?: string
          notes?: string | null
          order_breakdown?: Json
          payout_deviation?: string | null
          processed_at?: string | null
          processed_by?: string | null
          purchase_id?: string | null
          reason: string
          received_at?: string
          refund_reference?: string | null
          refundable_cents: number
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          credits_at_request?: number
          currency?: string
          email_at_request?: string
          id?: string
          notes?: string | null
          order_breakdown?: Json
          payout_deviation?: string | null
          processed_at?: string | null
          processed_by?: string | null
          purchase_id?: string | null
          reason?: string
          received_at?: string
          refund_reference?: string | null
          refundable_cents?: number
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bill_refund_requests_purchase_id_fkey"
            columns: ["purchase_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_purchases"
            referencedColumns: ["id"]
          },
        ]
      }
      bill_tier_configs: {
        Row: {
          allowed_providers: string[]
          created_at: string
          display_name: string
          monthly_credits_included: number | null
          monthly_price: number | null
          profit_margin: number | null
          tier: string
          updated_at: string
        }
        Insert: {
          allowed_providers?: string[]
          created_at?: string
          display_name: string
          monthly_credits_included?: number | null
          monthly_price?: number | null
          profit_margin?: number | null
          tier: string
          updated_at?: string
        }
        Update: {
          allowed_providers?: string[]
          created_at?: string
          display_name?: string
          monthly_credits_included?: number | null
          monthly_price?: number | null
          profit_margin?: number | null
          tier?: string
          updated_at?: string
        }
        Relationships: []
      }
      bill_usage_logs: {
        Row: {
          action: string | null
          actor: string | null
          book_id: string | null
          cache_read_tokens: number | null
          cost_dollars: number | null
          created_at: string
          credits_deducted: number | null
          duration_ms: number | null
          endpoint: string
          error_message: string | null
          id: string
          input_tokens: number | null
          ledger_id: number | null
          meta: Json | null
          model_name: string | null
          module: string | null
          operation_type: string | null
          output_tokens: number | null
          provider: string
          reasoning_tokens: number | null
          success: boolean
          user_id: string
        }
        Insert: {
          action?: string | null
          actor?: string | null
          book_id?: string | null
          cache_read_tokens?: number | null
          cost_dollars?: number | null
          created_at?: string
          credits_deducted?: number | null
          duration_ms?: number | null
          endpoint: string
          error_message?: string | null
          id?: string
          input_tokens?: number | null
          ledger_id?: number | null
          meta?: Json | null
          model_name?: string | null
          module?: string | null
          operation_type?: string | null
          output_tokens?: number | null
          provider: string
          reasoning_tokens?: number | null
          success?: boolean
          user_id: string
        }
        Update: {
          action?: string | null
          actor?: string | null
          book_id?: string | null
          cache_read_tokens?: number | null
          cost_dollars?: number | null
          created_at?: string
          credits_deducted?: number | null
          duration_ms?: number | null
          endpoint?: string
          error_message?: string | null
          id?: string
          input_tokens?: number | null
          ledger_id?: number | null
          meta?: Json | null
          model_name?: string | null
          module?: string | null
          operation_type?: string | null
          output_tokens?: number | null
          provider?: string
          reasoning_tokens?: number | null
          success?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bill_usage_logs_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "cnt_books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bill_usage_logs_ledger_id_fkey"
            columns: ["ledger_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_ledger"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bill_usage_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_summary_view"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "bill_usage_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      cfg_mira_card_rarities: {
        Row: {
          card_id: string
          rarity: string
        }
        Insert: {
          card_id: string
          rarity: string
        }
        Update: {
          card_id?: string
          rarity?: string
        }
        Relationships: []
      }
      cfg_models: {
        Row: {
          active: boolean | null
          capabilities: Json | null
          cost_score: number | null
          created_at: string
          display: Json
          id: number
          model_name: string
          model_type: string
          provider: string
          quality_score: number | null
          required_role: string | null
          speed_score: number | null
          tier: string | null
          updated_at: string
        }
        Insert: {
          active?: boolean | null
          capabilities?: Json | null
          cost_score?: number | null
          created_at?: string
          display?: Json
          id?: never
          model_name: string
          model_type?: string
          provider: string
          quality_score?: number | null
          required_role?: string | null
          speed_score?: number | null
          tier?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean | null
          capabilities?: Json | null
          cost_score?: number | null
          created_at?: string
          display?: Json
          id?: never
          model_name?: string
          model_type?: string
          provider?: string
          quality_score?: number | null
          required_role?: string | null
          speed_score?: number | null
          tier?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      cms_blog_posts: {
        Row: {
          category: string
          content: Json
          created_at: string
          excerpt: string | null
          id: string
          is_published: boolean
          locale: string
          published_at: string | null
          reading_time_minutes: number | null
          seo_description: string | null
          seo_keywords: string[] | null
          seo_title: string | null
          show_cta: boolean
          slug: string
          tags: string[]
          title: string
          translation_group_id: string
          updated_at: string
        }
        Insert: {
          category: string
          content?: Json
          created_at?: string
          excerpt?: string | null
          id?: string
          is_published?: boolean
          locale: string
          published_at?: string | null
          reading_time_minutes?: number | null
          seo_description?: string | null
          seo_keywords?: string[] | null
          seo_title?: string | null
          show_cta?: boolean
          slug: string
          tags?: string[]
          title: string
          translation_group_id?: string
          updated_at?: string
        }
        Update: {
          category?: string
          content?: Json
          created_at?: string
          excerpt?: string | null
          id?: string
          is_published?: boolean
          locale?: string
          published_at?: string | null
          reading_time_minutes?: number | null
          seo_description?: string | null
          seo_keywords?: string[] | null
          seo_title?: string | null
          show_cta?: boolean
          slug?: string
          tags?: string[]
          title?: string
          translation_group_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      cms_channel_books: {
        Row: {
          book_id: string
          channel_id: string
          created_at: string
          display_order: number
          id: string
          is_featured: boolean
          locale: string
          platform_links: Json
          public_audio_url: string | null
          public_cover_url: string | null
          public_pdf_url: string | null
          seo_description: string | null
          seo_keywords: string[] | null
          slug: string | null
          updated_at: string
        }
        Insert: {
          book_id: string
          channel_id: string
          created_at?: string
          display_order?: number
          id?: string
          is_featured?: boolean
          locale: string
          platform_links?: Json
          public_audio_url?: string | null
          public_cover_url?: string | null
          public_pdf_url?: string | null
          seo_description?: string | null
          seo_keywords?: string[] | null
          slug?: string | null
          updated_at?: string
        }
        Update: {
          book_id?: string
          channel_id?: string
          created_at?: string
          display_order?: number
          id?: string
          is_featured?: boolean
          locale?: string
          platform_links?: Json
          public_audio_url?: string | null
          public_cover_url?: string | null
          public_pdf_url?: string | null
          seo_description?: string | null
          seo_keywords?: string[] | null
          slug?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cms_channel_books_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "cnt_books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cms_channel_books_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "cms_channels"
            referencedColumns: ["id"]
          },
        ]
      }
      cms_channels: {
        Row: {
          accent_color: string
          created_at: string
          description_key: string
          display_order: number
          emoji: string
          id: string
          is_active: boolean
          name: string
          platform_links: Json
          title_key: string
          updated_at: string
        }
        Insert: {
          accent_color: string
          created_at?: string
          description_key: string
          display_order?: number
          emoji: string
          id?: string
          is_active?: boolean
          name: string
          platform_links?: Json
          title_key: string
          updated_at?: string
        }
        Update: {
          accent_color?: string
          created_at?: string
          description_key?: string
          display_order?: number
          emoji?: string
          id?: string
          is_active?: boolean
          name?: string
          platform_links?: Json
          title_key?: string
          updated_at?: string
        }
        Relationships: []
      }
      cnt_adventures: {
        Row: {
          book_id: string
          build_error: string | null
          build_job_id: string | null
          build_status: string
          created_at: string
          hook_id: string
          id: string
          pitch: Json
          skeleton: Json | null
          title: Json
          updated_at: string
        }
        Insert: {
          book_id: string
          build_error?: string | null
          build_job_id?: string | null
          build_status?: string
          created_at?: string
          hook_id: string
          id?: string
          pitch?: Json
          skeleton?: Json | null
          title?: Json
          updated_at?: string
        }
        Update: {
          book_id?: string
          build_error?: string | null
          build_job_id?: string | null
          build_status?: string
          created_at?: string
          hook_id?: string
          id?: string
          pitch?: Json
          skeleton?: Json | null
          title?: Json
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cnt_adventures_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "cnt_books"
            referencedColumns: ["id"]
          },
        ]
      }
      cnt_book_entities: {
        Row: {
          book_id: string
          created_at: string
          display_order: number | null
          entity_id: string
          id: string
          notes: string | null
          overrides: Json | null
          role: string | null
          variants: Json
        }
        Insert: {
          book_id: string
          created_at?: string
          display_order?: number | null
          entity_id: string
          id?: string
          notes?: string | null
          overrides?: Json | null
          role?: string | null
          variants?: Json
        }
        Update: {
          book_id?: string
          created_at?: string
          display_order?: number | null
          entity_id?: string
          id?: string
          notes?: string | null
          overrides?: Json | null
          role?: string | null
          variants?: Json
        }
        Relationships: [
          {
            foreignKeyName: "cnt_book_entities_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "cnt_books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cnt_book_entities_entity_id_fkey"
            columns: ["entity_id"]
            isOneToOne: false
            referencedRelation: "cnt_entities"
            referencedColumns: ["id"]
          },
        ]
      }
      cnt_book_sections: {
        Row: {
          beats: Json | null
          book_id: string
          content_updated_at: string | null
          created_at: string
          critique_categories: Json | null
          current_step: string | null
          description: string | null
          drafts: Json | null
          embedding: string | null
          embedding_updated_at: string | null
          id: string
          name: string
          pinned_items: Json | null
          rewrite: Json | null
          section_order: number
          selected_beat: Json | null
          selected_draft: Json | null
          status: string | null
          suggestions: Json | null
          summary: Json | null
          translations: Json | null
          updated_at: string
          voice_assignments: Json | null
          word_count: number | null
        }
        Insert: {
          beats?: Json | null
          book_id: string
          content_updated_at?: string | null
          created_at?: string
          critique_categories?: Json | null
          current_step?: string | null
          description?: string | null
          drafts?: Json | null
          embedding?: string | null
          embedding_updated_at?: string | null
          id?: string
          name: string
          pinned_items?: Json | null
          rewrite?: Json | null
          section_order: number
          selected_beat?: Json | null
          selected_draft?: Json | null
          status?: string | null
          suggestions?: Json | null
          summary?: Json | null
          translations?: Json | null
          updated_at?: string
          voice_assignments?: Json | null
          word_count?: number | null
        }
        Update: {
          beats?: Json | null
          book_id?: string
          content_updated_at?: string | null
          created_at?: string
          critique_categories?: Json | null
          current_step?: string | null
          description?: string | null
          drafts?: Json | null
          embedding?: string | null
          embedding_updated_at?: string | null
          id?: string
          name?: string
          pinned_items?: Json | null
          rewrite?: Json | null
          section_order?: number
          selected_beat?: Json | null
          selected_draft?: Json | null
          status?: string | null
          suggestions?: Json | null
          summary?: Json | null
          translations?: Json | null
          updated_at?: string
          voice_assignments?: Json | null
          word_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "cnt_book_sections_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "cnt_books"
            referencedColumns: ["id"]
          },
        ]
      }
      cnt_books: {
        Row: {
          book_data: Json
          created_at: string
          device_id: string | null
          id: string
          is_active: boolean | null
          last_modified_at: string
          series_id: string | null
          sort_order: number
          status: string
          tags: string[]
          title: string
          translations: Json | null
          ui_state: Json | null
          user_id: string
          version: number
          voice_config: Json | null
          world_id: string | null
        }
        Insert: {
          book_data?: Json
          created_at?: string
          device_id?: string | null
          id?: string
          is_active?: boolean | null
          last_modified_at?: string
          series_id?: string | null
          sort_order?: number
          status?: string
          tags?: string[]
          title?: string
          translations?: Json | null
          ui_state?: Json | null
          user_id: string
          version?: number
          voice_config?: Json | null
          world_id?: string | null
        }
        Update: {
          book_data?: Json
          created_at?: string
          device_id?: string | null
          id?: string
          is_active?: boolean | null
          last_modified_at?: string
          series_id?: string | null
          sort_order?: number
          status?: string
          tags?: string[]
          title?: string
          translations?: Json | null
          ui_state?: Json | null
          user_id?: string
          version?: number
          voice_config?: Json | null
          world_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cnt_books_series_id_fkey"
            columns: ["series_id"]
            isOneToOne: false
            referencedRelation: "cnt_series"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cnt_books_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_summary_view"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "cnt_books_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cnt_books_world_id_fkey"
            columns: ["world_id"]
            isOneToOne: false
            referencedRelation: "cnt_worlds"
            referencedColumns: ["id"]
          },
        ]
      }
      cnt_collection_items: {
        Row: {
          added_at: string
          book_id: string
          collection_id: string
          id: string
          position: number
        }
        Insert: {
          added_at?: string
          book_id: string
          collection_id: string
          id?: string
          position?: number
        }
        Update: {
          added_at?: string
          book_id?: string
          collection_id?: string
          id?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "cnt_collection_items_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "cnt_books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cnt_collection_items_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "cnt_collections"
            referencedColumns: ["id"]
          },
        ]
      }
      cnt_collections: {
        Row: {
          collection_type: string
          created_at: string
          description: string | null
          id: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          collection_type?: string
          created_at?: string
          description?: string | null
          id?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          collection_type?: string
          created_at?: string
          description?: string | null
          id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cnt_collections_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_summary_view"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "cnt_collections_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      cnt_entities: {
        Row: {
          created_at: string
          data: Json
          description: string | null
          display_order: number | null
          embedding: string | null
          embedding_updated_at: string | null
          entity_type: string
          id: string
          image_data: Json | null
          is_template: boolean | null
          name: string
          tags: string[] | null
          template_source_id: string | null
          updated_at: string
          user_id: string
          voice_config: Json | null
          world_id: string
        }
        Insert: {
          created_at?: string
          data?: Json
          description?: string | null
          display_order?: number | null
          embedding?: string | null
          embedding_updated_at?: string | null
          entity_type: string
          id?: string
          image_data?: Json | null
          is_template?: boolean | null
          name: string
          tags?: string[] | null
          template_source_id?: string | null
          updated_at?: string
          user_id: string
          voice_config?: Json | null
          world_id: string
        }
        Update: {
          created_at?: string
          data?: Json
          description?: string | null
          display_order?: number | null
          embedding?: string | null
          embedding_updated_at?: string | null
          entity_type?: string
          id?: string
          image_data?: Json | null
          is_template?: boolean | null
          name?: string
          tags?: string[] | null
          template_source_id?: string | null
          updated_at?: string
          user_id?: string
          voice_config?: Json | null
          world_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cnt_entities_template_source_id_fkey"
            columns: ["template_source_id"]
            isOneToOne: false
            referencedRelation: "cnt_entities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cnt_entities_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_summary_view"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "cnt_entities_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cnt_entities_world_id_fkey"
            columns: ["world_id"]
            isOneToOne: false
            referencedRelation: "cnt_worlds"
            referencedColumns: ["id"]
          },
        ]
      }
      cnt_series: {
        Row: {
          created_at: string
          description: string | null
          display_order: number | null
          id: string
          series_data: Json
          status: string
          title: string
          updated_at: string
          user_id: string
          voice_config: Json | null
          world_id: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          display_order?: number | null
          id?: string
          series_data?: Json
          status?: string
          title?: string
          updated_at?: string
          user_id: string
          voice_config?: Json | null
          world_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          display_order?: number | null
          id?: string
          series_data?: Json
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
          voice_config?: Json | null
          world_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cnt_series_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_summary_view"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "cnt_series_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cnt_series_world_id_fkey"
            columns: ["world_id"]
            isOneToOne: false
            referencedRelation: "cnt_worlds"
            referencedColumns: ["id"]
          },
        ]
      }
      cnt_series_episodes: {
        Row: {
          book_id: string | null
          created_at: string
          description: string | null
          display_order: number | null
          episode_data: Json | null
          episode_number: number
          id: string
          series_id: string
          status: string
          title: string
          updated_at: string
          whiteboard_session_id: string | null
        }
        Insert: {
          book_id?: string | null
          created_at?: string
          description?: string | null
          display_order?: number | null
          episode_data?: Json | null
          episode_number?: number
          id?: string
          series_id: string
          status?: string
          title?: string
          updated_at?: string
          whiteboard_session_id?: string | null
        }
        Update: {
          book_id?: string | null
          created_at?: string
          description?: string | null
          display_order?: number | null
          episode_data?: Json | null
          episode_number?: number
          id?: string
          series_id?: string
          status?: string
          title?: string
          updated_at?: string
          whiteboard_session_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cnt_series_episodes_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "cnt_books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cnt_series_episodes_series_id_fkey"
            columns: ["series_id"]
            isOneToOne: false
            referencedRelation: "cnt_series"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cnt_series_episodes_whiteboard_session_id_fkey"
            columns: ["whiteboard_session_id"]
            isOneToOne: false
            referencedRelation: "sess_whiteboard"
            referencedColumns: ["id"]
          },
        ]
      }
      cnt_worlds: {
        Row: {
          cover_image_url: string | null
          created_at: string
          default_genre: Json | null
          default_tone: string | null
          description: string | null
          embedding: string | null
          embedding_updated_at: string | null
          id: string
          name: string
          tags: string[] | null
          updated_at: string
          user_id: string
          voice_config: Json | null
          world_data: Json
        }
        Insert: {
          cover_image_url?: string | null
          created_at?: string
          default_genre?: Json | null
          default_tone?: string | null
          description?: string | null
          embedding?: string | null
          embedding_updated_at?: string | null
          id?: string
          name?: string
          tags?: string[] | null
          updated_at?: string
          user_id: string
          voice_config?: Json | null
          world_data?: Json
        }
        Update: {
          cover_image_url?: string | null
          created_at?: string
          default_genre?: Json | null
          default_tone?: string | null
          description?: string | null
          embedding?: string | null
          embedding_updated_at?: string | null
          id?: string
          name?: string
          tags?: string[] | null
          updated_at?: string
          user_id?: string
          voice_config?: Json | null
          world_data?: Json
        }
        Relationships: [
          {
            foreignKeyName: "cnt_worlds_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_summary_view"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "cnt_worlds_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      seo_keyword_signals: {
        Row: {
          created_at: string
          fetch_count: number
          genre_tags: string[]
          itunes_audiobook_count: number | null
          itunes_book_count: number | null
          itunes_last_fetched_at: string | null
          itunes_top_popularity: number | null
          keyword: string
          language: string
          last_fetched_at: string
          spotify_last_fetched_at: string | null
          spotify_result_count: number | null
          spotify_top_popularity: number | null
          yt_last_fetched_at: string | null
          yt_rank: number | null
          yt_related: Json | null
        }
        Insert: {
          created_at?: string
          fetch_count?: number
          genre_tags?: string[]
          itunes_audiobook_count?: number | null
          itunes_book_count?: number | null
          itunes_last_fetched_at?: string | null
          itunes_top_popularity?: number | null
          keyword: string
          language: string
          last_fetched_at?: string
          spotify_last_fetched_at?: string | null
          spotify_result_count?: number | null
          spotify_top_popularity?: number | null
          yt_last_fetched_at?: string | null
          yt_rank?: number | null
          yt_related?: Json | null
        }
        Update: {
          created_at?: string
          fetch_count?: number
          genre_tags?: string[]
          itunes_audiobook_count?: number | null
          itunes_book_count?: number | null
          itunes_last_fetched_at?: string | null
          itunes_top_popularity?: number | null
          keyword?: string
          language?: string
          last_fetched_at?: string
          spotify_last_fetched_at?: string | null
          spotify_result_count?: number | null
          spotify_top_popularity?: number | null
          yt_last_fetched_at?: string | null
          yt_rank?: number | null
          yt_related?: Json | null
        }
        Relationships: []
      }
      seo_refresh_runs: {
        Row: {
          error_summary: Json | null
          finished_at: string | null
          id: string
          started_at: string
          status: string
          total_failed: number
          total_processed: number
          trigger: string
        }
        Insert: {
          error_summary?: Json | null
          finished_at?: string | null
          id?: string
          started_at?: string
          status?: string
          total_failed?: number
          total_processed?: number
          trigger: string
        }
        Update: {
          error_summary?: Json | null
          finished_at?: string | null
          id?: string
          started_at?: string
          status?: string
          total_failed?: number
          total_processed?: number
          trigger?: string
        }
        Relationships: []
      }
      sess_ai_assistant: {
        Row: {
          comparison_mode: string | null
          context_completeness: number | null
          conversation_history: Json
          created_at: string
          current_layer: number | null
          gathered_context: Json | null
          id: string
          initial_prompt: string | null
          intent: string | null
          intent_confidence: number | null
          intent_evolution: Json | null
          interaction_mode: string | null
          is_active: boolean | null
          last_interaction_at: string
          mode: string
          pipeline_recommendations: Json | null
          question_iteration: number | null
          results: Json | null
          selected_pipelines: Json | null
          session_id: string
          title: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          comparison_mode?: string | null
          context_completeness?: number | null
          conversation_history?: Json
          created_at?: string
          current_layer?: number | null
          gathered_context?: Json | null
          id?: string
          initial_prompt?: string | null
          intent?: string | null
          intent_confidence?: number | null
          intent_evolution?: Json | null
          interaction_mode?: string | null
          is_active?: boolean | null
          last_interaction_at?: string
          mode: string
          pipeline_recommendations?: Json | null
          question_iteration?: number | null
          results?: Json | null
          selected_pipelines?: Json | null
          session_id: string
          title?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          comparison_mode?: string | null
          context_completeness?: number | null
          conversation_history?: Json
          created_at?: string
          current_layer?: number | null
          gathered_context?: Json | null
          id?: string
          initial_prompt?: string | null
          intent?: string | null
          intent_confidence?: number | null
          intent_evolution?: Json | null
          interaction_mode?: string | null
          is_active?: boolean | null
          last_interaction_at?: string
          mode?: string
          pipeline_recommendations?: Json | null
          question_iteration?: number | null
          results?: Json | null
          selected_pipelines?: Json | null
          session_id?: string
          title?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sess_ai_assistant_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_summary_view"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "sess_ai_assistant_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sess_whiteboard: {
        Row: {
          book_id: string | null
          created_at: string
          current_phase: string
          generated_content: Json | null
          id: string
          is_complete: boolean | null
          session_data: Json
          session_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          book_id?: string | null
          created_at?: string
          current_phase?: string
          generated_content?: Json | null
          id?: string
          is_complete?: boolean | null
          session_data?: Json
          session_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          book_id?: string | null
          created_at?: string
          current_phase?: string
          generated_content?: Json | null
          id?: string
          is_complete?: boolean | null
          session_data?: Json
          session_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sess_whiteboard_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "cnt_books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sess_whiteboard_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_summary_view"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "sess_whiteboard_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sys_backup_logs: {
        Row: {
          completed_at: string | null
          created_at: string
          duration_seconds: number | null
          error_message: string | null
          file_name: string | null
          file_size_bytes: number | null
          id: string
          metadata: Json | null
          started_at: string
          status: string
          storage_target: string
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          duration_seconds?: number | null
          error_message?: string | null
          file_name?: string | null
          file_size_bytes?: number | null
          id?: string
          metadata?: Json | null
          started_at?: string
          status: string
          storage_target: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          duration_seconds?: number | null
          error_message?: string | null
          file_name?: string | null
          file_size_bytes?: number | null
          id?: string
          metadata?: Json | null
          started_at?: string
          status?: string
          storage_target?: string
        }
        Relationships: []
      }
      sys_jobs_export: {
        Row: {
          book_id: string | null
          completed_at: string | null
          cost_dollars: number | null
          created_at: string
          credits_deducted: number | null
          error_message: string | null
          expires_at: string | null
          export_type: string
          file_size_bytes: number | null
          file_url: string | null
          id: string
          metadata: Json | null
          pipeline_id: string | null
          processing_duration_ms: number | null
          section_id: string | null
          started_at: string | null
          status: string
          user_id: string
        }
        Insert: {
          book_id?: string | null
          completed_at?: string | null
          cost_dollars?: number | null
          created_at?: string
          credits_deducted?: number | null
          error_message?: string | null
          expires_at?: string | null
          export_type?: string
          file_size_bytes?: number | null
          file_url?: string | null
          id?: string
          metadata?: Json | null
          pipeline_id?: string | null
          processing_duration_ms?: number | null
          section_id?: string | null
          started_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          book_id?: string | null
          completed_at?: string | null
          cost_dollars?: number | null
          created_at?: string
          credits_deducted?: number | null
          error_message?: string | null
          expires_at?: string | null
          export_type?: string
          file_size_bytes?: number | null
          file_url?: string | null
          id?: string
          metadata?: Json | null
          pipeline_id?: string | null
          processing_duration_ms?: number | null
          section_id?: string | null
          started_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sys_jobs_export_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "cnt_books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sys_jobs_export_pipeline_id_fkey"
            columns: ["pipeline_id"]
            isOneToOne: false
            referencedRelation: "sys_jobs_pipeline"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sys_jobs_export_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "cnt_book_sections"
            referencedColumns: ["id"]
          },
        ]
      }
      sys_jobs_llm: {
        Row: {
          action: string | null
          book_id: string | null
          cache_read_tokens: number | null
          completed_at: string | null
          cost_dollars: number | null
          created_at: string
          credits_actual: number | null
          credits_reserved: number
          endpoint: string | null
          error_message: string | null
          id: string
          input_tokens: number | null
          model: string | null
          module: string | null
          output_tokens: number | null
          pipeline_id: string | null
          prompt_hash: string | null
          prompt_input: Json
          provider: string | null
          reasoning_tokens: number | null
          result_data: Json | null
          started_at: string | null
          status: string
          updated_at: string
          use_case: string
          user_id: string
        }
        Insert: {
          action?: string | null
          book_id?: string | null
          cache_read_tokens?: number | null
          completed_at?: string | null
          cost_dollars?: number | null
          created_at?: string
          credits_actual?: number | null
          credits_reserved?: number
          endpoint?: string | null
          error_message?: string | null
          id?: string
          input_tokens?: number | null
          model?: string | null
          module?: string | null
          output_tokens?: number | null
          pipeline_id?: string | null
          prompt_hash?: string | null
          prompt_input: Json
          provider?: string | null
          reasoning_tokens?: number | null
          result_data?: Json | null
          started_at?: string | null
          status?: string
          updated_at?: string
          use_case: string
          user_id: string
        }
        Update: {
          action?: string | null
          book_id?: string | null
          cache_read_tokens?: number | null
          completed_at?: string | null
          cost_dollars?: number | null
          created_at?: string
          credits_actual?: number | null
          credits_reserved?: number
          endpoint?: string | null
          error_message?: string | null
          id?: string
          input_tokens?: number | null
          model?: string | null
          module?: string | null
          output_tokens?: number | null
          pipeline_id?: string | null
          prompt_hash?: string | null
          prompt_input?: Json
          provider?: string | null
          reasoning_tokens?: number | null
          result_data?: Json | null
          started_at?: string | null
          status?: string
          updated_at?: string
          use_case?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sys_jobs_llm_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "cnt_books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sys_jobs_llm_pipeline_id_fkey"
            columns: ["pipeline_id"]
            isOneToOne: false
            referencedRelation: "sys_jobs_pipeline"
            referencedColumns: ["id"]
          },
        ]
      }
      sys_jobs_pipeline: {
        Row: {
          book_id: string | null
          completed_at: string | null
          created_at: string
          credits_actual: number | null
          credits_reserved: number
          current_phase: string | null
          error_message: string | null
          id: string
          input_config: Json
          input_hash: string | null
          kind: string
          progress_percent: number | null
          result_summary: Json | null
          started_at: string | null
          status: string
          sub_phase: string | null
          updated_at: string
          user_id: string
          warnings: Json | null
        }
        Insert: {
          book_id?: string | null
          completed_at?: string | null
          created_at?: string
          credits_actual?: number | null
          credits_reserved?: number
          current_phase?: string | null
          error_message?: string | null
          id?: string
          input_config?: Json
          input_hash?: string | null
          kind: string
          progress_percent?: number | null
          result_summary?: Json | null
          started_at?: string | null
          status?: string
          sub_phase?: string | null
          updated_at?: string
          user_id: string
          warnings?: Json | null
        }
        Update: {
          book_id?: string | null
          completed_at?: string | null
          created_at?: string
          credits_actual?: number | null
          credits_reserved?: number
          current_phase?: string | null
          error_message?: string | null
          id?: string
          input_config?: Json
          input_hash?: string | null
          kind?: string
          progress_percent?: number | null
          result_summary?: Json | null
          started_at?: string | null
          status?: string
          sub_phase?: string | null
          updated_at?: string
          user_id?: string
          warnings?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "sys_jobs_pipeline_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "cnt_books"
            referencedColumns: ["id"]
          },
        ]
      }
      user_adventure_sessions: {
        Row: {
          adventure_id: string
          completed_at: string | null
          id: string
          last_played_at: string
          restart_count: number
          started_at: string
          state: Json
          status: string
          user_id: string
        }
        Insert: {
          adventure_id: string
          completed_at?: string | null
          id?: string
          last_played_at?: string
          restart_count?: number
          started_at?: string
          state?: Json
          status?: string
          user_id: string
        }
        Update: {
          adventure_id?: string
          completed_at?: string | null
          id?: string
          last_played_at?: string
          restart_count?: number
          started_at?: string
          state?: Json
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_adventure_sessions_adventure_id_fkey"
            columns: ["adventure_id"]
            isOneToOne: false
            referencedRelation: "cnt_adventures"
            referencedColumns: ["id"]
          },
        ]
      }
      user_book_positions: {
        Row: {
          book_id: string
          position_seconds: number
          section_id: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          book_id: string
          position_seconds?: number
          section_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          book_id?: string
          position_seconds?: number
          section_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_book_positions_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "cnt_books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_book_positions_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "cnt_book_sections"
            referencedColumns: ["id"]
          },
        ]
      }
      user_judy_interactions: {
        Row: {
          action_taken: string | null
          context: Json | null
          dismissed_at: string | null
          id: string
          rule_id: string
          triggered_at: string
          user_id: string
        }
        Insert: {
          action_taken?: string | null
          context?: Json | null
          dismissed_at?: string | null
          id?: string
          rule_id: string
          triggered_at?: string
          user_id: string
        }
        Update: {
          action_taken?: string | null
          context?: Json | null
          dismissed_at?: string | null
          id?: string
          rule_id?: string
          triggered_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_judy_rules_cache: {
        Row: {
          call_count: number
          last_triggered_at: string | null
          rule_id: string
          user_id: string
        }
        Insert: {
          call_count?: number
          last_triggered_at?: string | null
          rule_id: string
          user_id: string
        }
        Update: {
          call_count?: number
          last_triggered_at?: string | null
          rule_id?: string
          user_id?: string
        }
        Relationships: []
      }
      user_mira_cards: {
        Row: {
          acquired_at: string
          card_id: string
          id: string
          source: string
          times_played: number
          upgrade_level: number
          user_id: string
        }
        Insert: {
          acquired_at?: string
          card_id: string
          id?: string
          source: string
          times_played?: number
          upgrade_level?: number
          user_id: string
        }
        Update: {
          acquired_at?: string
          card_id?: string
          id?: string
          source?: string
          times_played?: number
          upgrade_level?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_mira_cards_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_summary_view"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "user_mira_cards_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_mira_dust_log: {
        Row: {
          card_id: string | null
          created_at: string
          delta: number
          id: string
          reason: string
          user_id: string
        }
        Insert: {
          card_id?: string | null
          created_at?: string
          delta: number
          id?: string
          reason: string
          user_id: string
        }
        Update: {
          card_id?: string | null
          created_at?: string
          delta?: number
          id?: string
          reason?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_mira_dust_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_summary_view"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "user_mira_dust_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_mira_pack_history: {
        Row: {
          card_count: number
          card_ids: string[]
          id: string
          opened_at: string
          user_id: string
          was_wonder_day: boolean
        }
        Insert: {
          card_count: number
          card_ids: string[]
          id?: string
          opened_at?: string
          user_id: string
          was_wonder_day?: boolean
        }
        Update: {
          card_count?: number
          card_ids?: string[]
          id?: string
          opened_at?: string
          user_id?: string
          was_wonder_day?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "user_mira_pack_history_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_summary_view"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "user_mira_pack_history_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_preferences: {
        Row: {
          created_at: string | null
          id: string
          preference_key: string
          preference_type: string
          preference_value: string
          updated_at: string | null
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          preference_key: string
          preference_type: string
          preference_value: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          preference_key?: string
          preference_type?: string
          preference_value?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_profiles: {
        Row: {
          account_status: string
          avatar_url: string | null
          created_at: string
          display_name: string | null
          email: string | null
          id: string
          last_kid_age: number | null
          last_kid_name: string | null
          mira_dust: number
          oauth_tokens: Json | null
          oauth_tokens_updated_at: string | null
          preferred_locale: string
          role: string
          tier: string
          timezone: string | null
          tos_termination_effective_at: string | null
          tos_termination_notified_at: string | null
          updated_at: string
        }
        Insert: {
          account_status?: string
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          email?: string | null
          id: string
          last_kid_age?: number | null
          last_kid_name?: string | null
          mira_dust?: number
          oauth_tokens?: Json | null
          oauth_tokens_updated_at?: string | null
          preferred_locale?: string
          role?: string
          tier?: string
          timezone?: string | null
          tos_termination_effective_at?: string | null
          tos_termination_notified_at?: string | null
          updated_at?: string
        }
        Update: {
          account_status?: string
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          email?: string | null
          id?: string
          last_kid_age?: number | null
          last_kid_name?: string | null
          mira_dust?: number
          oauth_tokens?: Json | null
          oauth_tokens_updated_at?: string | null
          preferred_locale?: string
          role?: string
          tier?: string
          timezone?: string | null
          tos_termination_effective_at?: string | null
          tos_termination_notified_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_profiles_tier_fkey"
            columns: ["tier"]
            isOneToOne: false
            referencedRelation: "bill_tier_configs"
            referencedColumns: ["tier"]
          },
        ]
      }
    }
    Views: {
      bill_credit_summary_view: {
        Row: {
          credits_remaining: number | null
          last_transaction: string | null
          packages_purchased: number | null
          tier: string | null
          total_credits_purchased: number | null
          user_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_profiles_tier_fkey"
            columns: ["tier"]
            isOneToOne: false
            referencedRelation: "bill_tier_configs"
            referencedColumns: ["tier"]
          },
        ]
      }
      bill_partner_dashboard_view: {
        Row: {
          active_coupons: number | null
          created_at: string | null
          default_commission_percent: number | null
          email: string | null
          name: string | null
          partner_id: string | null
          pending_balance: number | null
          pending_commissions: number | null
          status: string | null
          total_conversions: number | null
          total_earned: number | null
          total_paid: number | null
        }
        Insert: {
          active_coupons?: never
          created_at?: string | null
          default_commission_percent?: number | null
          email?: string | null
          name?: string | null
          partner_id?: string | null
          pending_balance?: number | null
          pending_commissions?: never
          status?: string | null
          total_conversions?: never
          total_earned?: number | null
          total_paid?: number | null
        }
        Update: {
          active_coupons?: never
          created_at?: string | null
          default_commission_percent?: number | null
          email?: string | null
          name?: string | null
          partner_id?: string | null
          pending_balance?: number | null
          pending_commissions?: never
          status?: string | null
          total_conversions?: never
          total_earned?: number | null
          total_paid?: number | null
        }
        Relationships: []
      }
      bill_usage_logs_enriched: {
        Row: {
          action: string | null
          actor: string | null
          book_id: string | null
          cache_read_tokens: number | null
          cost_dollars: number | null
          created_at: string | null
          credits_deducted: number | null
          duration_ms: number | null
          endpoint: string | null
          error_message: string | null
          id: string | null
          input_tokens: number | null
          ledger_id: number | null
          meta: Json | null
          model_family: string | null
          model_name: string | null
          model_tier: string | null
          module: string | null
          operation_type: string | null
          output_tokens: number | null
          provider: string | null
          reasoning_tokens: number | null
          success: boolean | null
          user_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bill_usage_logs_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "cnt_books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bill_usage_logs_ledger_id_fkey"
            columns: ["ledger_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_ledger"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bill_usage_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_summary_view"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "bill_usage_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      bill_usage_view: {
        Row: {
          action: string | null
          actor: string | null
          book_id: string | null
          cache_read_tokens: number | null
          cost_dollars: number | null
          created_at: string | null
          credits_deducted: number | null
          endpoint: string | null
          error_message: string | null
          id: string | null
          input_tokens: number | null
          ledger_id: number | null
          model_family: string | null
          model_name: string | null
          model_tier: string | null
          module: string | null
          operation_type: string | null
          output_tokens: number | null
          provider: string | null
          reasoning_tokens: number | null
          success: boolean | null
          user_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bill_usage_logs_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "cnt_books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bill_usage_logs_ledger_id_fkey"
            columns: ["ledger_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_ledger"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bill_usage_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "bill_credit_summary_view"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "bill_usage_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      cfg_models_view: {
        Row: {
          active: boolean | null
          capabilities: Json | null
          cost_score: number | null
          display: Json | null
          model_family: string | null
          model_name: string | null
          model_type: string | null
          provider: string | null
          quality_score: number | null
          required_role: string | null
          speed_score: number | null
          tier: string | null
        }
        Insert: {
          active?: boolean | null
          capabilities?: Json | null
          cost_score?: number | null
          display?: Json | null
          model_family?: never
          model_name?: string | null
          model_type?: string | null
          provider?: string | null
          quality_score?: number | null
          required_role?: string | null
          speed_score?: number | null
          tier?: string | null
        }
        Update: {
          active?: boolean | null
          capabilities?: Json | null
          cost_score?: number | null
          display?: Json | null
          model_family?: never
          model_name?: string | null
          model_type?: string | null
          provider?: string | null
          quality_score?: number | null
          required_role?: string | null
          speed_score?: number | null
          tier?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      add_credits_to_user: {
        Args: {
          p_coupon_id?: string
          p_credits_amount: number
          p_ledger_type: string
          p_metadata?: Json
          p_user_id: string
        }
        Returns: {
          ledger_id: number
          message: string
          new_balance: number
          success: boolean
        }[]
      }
      check_user_quota: {
        Args: { p_required_credits: number; p_user_id: string }
        Returns: {
          credits_remaining: number
          has_quota: boolean
          message: string
        }[]
      }
      commit_credits: {
        Args: {
          p_action?: string
          p_actual_cost_dollars: number
          p_book_id?: string
          p_cache_read_tokens?: number
          p_endpoint: string
          p_input_tokens?: number
          p_model: string
          p_module?: string
          p_output_tokens?: number
          p_provider: string
          p_reasoning_tokens?: number
          p_ref_id: string
          p_ref_table: string
          p_user_id: string
        }
        Returns: {
          credits_committed: number
          credits_refunded: number
          credits_remaining: number
          message: string
          success: boolean
        }[]
      }
      complete_refund_request: {
        Args: {
          p_notes?: string
          p_processed_by: string
          p_refund_reference?: string
          p_request_id: string
        }
        Returns: {
          credits_deducted: number
          message: string
          orders_settled: number
          success: boolean
        }[]
      }
      create_llm_job_with_reservation: {
        Args: {
          p_action: string
          p_book_id: string
          p_endpoint: string
          p_estimated_credits: number
          p_module: string
          p_pipeline_id?: string
          p_prompt_hash: string
          p_prompt_input: Json
          p_use_case: string
          p_user_id: string
        }
        Returns: {
          already_existed: boolean
          credits_remaining: number
          job_id: string
          message: string
          success: boolean
        }[]
      }
      create_pipeline_with_reservation: {
        Args: {
          p_book_id: string
          p_estimated_credits: number
          p_input_config: Json
          p_input_hash?: string
          p_kind: string
          p_user_id: string
        }
        Returns: {
          already_existed: boolean
          credits_remaining: number
          message: string
          pipeline_id: string
          success: boolean
        }[]
      }
      create_referral_coupon: {
        Args: {
          p_commission_percent?: number
          p_coupon_code: string
          p_description?: string
          p_discount_percent?: number
          p_partner_id: string
        }
        Returns: {
          coupon_id: string
          message: string
          success: boolean
        }[]
      }
      create_user_referral_code:
        | {
            Args: { p_base_code?: string; p_user_id: string }
            Returns: {
              code: string
              message: string
              success: boolean
            }[]
          }
        | {
            Args: {
              p_custom_code?: string
              p_discount_percent?: number
              p_referrer_credit_percent?: number
              p_user_id: string
            }
            Returns: {
              code: string
              coupon_id: string
              message: string
              success: boolean
            }[]
          }
      decrement_user_credits: {
        Args: { p_credits_to_deduct: number; p_user_id: string }
        Returns: {
          credits_remaining: number
          message: string
          success: boolean
        }[]
      }
      deduct_user_credits: {
        Args: {
          p_credits_to_deduct: number
          p_operation_type: string
          p_user_id: string
        }
        Returns: {
          credits_remaining: number
          ledger_id: number
          message: string
          success: boolean
        }[]
      }
      delete_auth_user: { Args: { target_user_id: string }; Returns: undefined }
      find_legal_records_by_email:
        | {
            Args: { p_email: string }
            Returns: {
              error: true
            } & "Could not choose the best candidate function between: public.find_legal_records_by_email(p_email => text), public.find_legal_records_by_email(p_email => varchar). Try renaming the parameters or the function itself in the database so function overloading can be resolved"[]
          }
        | {
            Args: { p_email: string }
            Returns: {
              error: true
            } & "Could not choose the best candidate function between: public.find_legal_records_by_email(p_email => text), public.find_legal_records_by_email(p_email => varchar). Try renaming the parameters or the function itself in the database so function overloading can be resolved"[]
          }
      gdpr_export_user_data: { Args: { p_user_id: string }; Returns: Json }
      get_audio_duration_ms: { Args: { job_metadata: Json }; Returns: number }
      get_book_cost_analysis: {
        Args: { p_book_id: string; p_user_id: string }
        Returns: {
          module: string
          operation_type: string
          total_cost_dollars: number
          total_credits: number
        }[]
      }
      get_book_section_stats: {
        Args: { p_book_ids: string[] }
        Returns: {
          book_id: string
          finalized_count: number
          section_count: number
          sections_status: string
          total_word_count: number
        }[]
      }
      get_credits_by_book: {
        Args: { p_user_id: string }
        Returns: {
          book_id: string
          total_credits: number
        }[]
      }
      get_current_quota: {
        Args: { p_user_id: string }
        Returns: {
          allowed_providers: string[]
          credits_remaining: number
          credits_reserved: number
          credits_total: number
          credits_used: number
          display_name: string
          monthly_price: number
          period_end_date: string
          period_start_date: string
          profit_margin: number
          quota_id: string
          tier: string
          user_id: string
        }[]
      }
      get_image_dimensions: {
        Args: { job_metadata: Json }
        Returns: {
          height: number
          width: number
        }[]
      }
      get_partner_statistics: {
        Args: { p_partner_id: string }
        Returns: {
          active_coupons: number
          approved_commissions: number
          pending_balance: number
          pending_commissions: number
          total_earned: number
          total_paid: number
          total_referrals: number
        }[]
      }
      get_partner_stats: {
        Args: { p_partner_id: string }
        Returns: {
          active_coupons: number
          approved_commissions: number
          partner_name: string
          pending_balance: number
          pending_commissions: number
          total_earned: number
          total_paid: number
          total_referrals: number
        }[]
      }
      get_storage_id: { Args: { job_metadata: Json }; Returns: string }
      get_storage_provider: { Args: { job_metadata: Json }; Returns: string }
      get_tts_voice: { Args: { job_metadata: Json }; Returns: string }
      get_user_credits: { Args: { p_user_id: string }; Returns: number }
      get_user_credits_summary: {
        Args: { p_user_id: string }
        Returns: {
          credits_remaining: number
          credits_total: number
          credits_used: number
          period_end_date: string
          tier: string
        }[]
      }
      increment_judy_cache: {
        Args: { p_rule_id: string; p_user_id: string }
        Returns: undefined
      }
      increment_user_credits: {
        Args: { p_credits_to_add: number; p_user_id: string }
        Returns: {
          credits_remaining: number
          message: string
          success: boolean
        }[]
      }
      is_google_drive_storage: {
        Args: { job_metadata: Json }
        Returns: boolean
      }
      log_usage_and_deduct_credits:
        | {
            Args: {
              p_book_id: string
              p_cost_dollars: number
              p_endpoint?: string
              p_input_tokens: number
              p_model_name: string
              p_operation_type: string
              p_output_tokens: number
              p_provider?: string
              p_user_id: string
            }
            Returns: {
              credits_deducted: number
              credits_remaining: number
              error_message: string
              success: boolean
              usage_log_id: string
            }[]
          }
        | {
            Args: {
              p_book_id: string
              p_cost_dollars: number
              p_endpoint?: string
              p_input_tokens: number
              p_model_name: string
              p_operation_type: string
              p_output_tokens: number
              p_provider?: string
              p_reasoning_tokens?: number
              p_user_id: string
            }
            Returns: {
              credits_deducted: number
              credits_remaining: number
              error_message: string
              success: boolean
              usage_log_id: string
            }[]
          }
        | {
            Args: {
              p_book_id: string
              p_cache_read_tokens?: number
              p_cost_dollars: number
              p_endpoint?: string
              p_input_tokens: number
              p_model_name: string
              p_operation_type: string
              p_output_tokens: number
              p_provider?: string
              p_reasoning_tokens?: number
              p_user_id: string
            }
            Returns: {
              credits_deducted: number
              credits_remaining: number
              error_message: string
              success: boolean
              usage_log_id: string
            }[]
          }
        | {
            Args: {
              p_action?: string
              p_book_id: string
              p_cache_read_tokens?: number
              p_cost_dollars: number
              p_endpoint?: string
              p_input_tokens: number
              p_model_name: string
              p_module?: string
              p_operation_type: string
              p_output_tokens: number
              p_provider?: string
              p_reasoning_tokens?: number
              p_user_id: string
            }
            Returns: {
              credits_deducted: number
              credits_remaining: number
              error_message: string
              success: boolean
              usage_log_id: string
            }[]
          }
        | {
            Args: {
              p_action?: string
              p_actor?: string
              p_book_id: string
              p_cache_read_tokens?: number
              p_cost_dollars: number
              p_endpoint?: string
              p_input_tokens: number
              p_model_name: string
              p_module?: string
              p_operation_type: string
              p_output_tokens: number
              p_provider?: string
              p_reasoning_tokens?: number
              p_user_id: string
            }
            Returns: {
              credits_deducted: number
              credits_remaining: number
              error_message: string
              success: boolean
              usage_log_id: string
            }[]
          }
      process_partner_payout: {
        Args: {
          p_notes?: string
          p_partner_id: string
          p_payout_method: string
          p_payout_reference: string
          p_processed_by: string
        }
        Returns: {
          amount_cents: number
          commissions_paid: number
          message: string
          payout_id: string
          success: boolean
        }[]
      }
      process_user_referral_reward: {
        Args: { p_coupon_id: string; p_purchase_id: string }
        Returns: {
          credits_rewarded: number
          message: string
          referrer_user_id: string
          success: boolean
        }[]
      }
      record_credit_purchase_with_consent: {
        Args: {
          p_coupon_id?: string
          p_credits_purchased: number
          p_email: string
          p_package_id: string
          p_payment_reference?: string
          p_payment_status?: string
          p_price_cents: number
          p_user_id: string
          p_withdrawal_consent: boolean
          p_withdrawal_consent_text: string
          p_withdrawal_consent_timestamp: string
        }
        Returns: {
          message: string
          purchase_id: string
          success: boolean
        }[]
      }
      record_referral_commission: {
        Args: { p_coupon_id: string; p_purchase_id: string }
        Returns: {
          commission_amount_cents: number
          commission_id: string
          message: string
          success: boolean
        }[]
      }
      record_tos_acceptance: {
        Args: {
          p_acceptance_method?: string
          p_email: string
          p_ip_address: unknown
          p_tos_version: string
          p_user_agent?: string
          p_user_id: string
        }
        Returns: {
          acceptance_id: string
          message: string
          success: boolean
        }[]
      }
      recover_stuck_jobs: {
        Args: { p_threshold?: string }
        Returns: {
          recovered_llm: number
          recovered_pipeline: number
        }[]
      }
      refund_credits: {
        Args: {
          p_reason?: string
          p_ref_id: string
          p_ref_table: string
          p_user_id: string
        }
        Returns: {
          credits_refunded: number
          message: string
          success: boolean
        }[]
      }
      rename_whiteboard_entity: {
        Args: {
          p_book_id: string
          p_new_book_data: Json
          p_new_title: string
          p_section_updates: Json
          p_user_id: string
        }
        Returns: undefined
      }
      reserve_credits: {
        Args: {
          p_amount: number
          p_ref_id: string
          p_ref_table: string
          p_user_id: string
        }
        Returns: {
          credits_remaining: number
          message: string
          success: boolean
        }[]
      }
      rpc_mira_grant_starter_pack: {
        Args: { p_user_id: string }
        Returns: Json
      }
      rpc_mira_open_daily_pack: { Args: { p_user_id: string }; Returns: Json }
      rpc_mira_upgrade_card: {
        Args: { p_card_id: string; p_upgrade_flag: number; p_user_id: string }
        Returns: Json
      }
      set_book_seo_bucket: {
        Args: {
          p_book_id: string
          p_bucket: string
          p_user_id: string
          p_value: Json
        }
        Returns: undefined
      }
      spawn_pipeline_child_export_job: {
        Args: {
          p_book_id?: string
          p_estimated_credits: number
          p_export_type: string
          p_metadata: Json
          p_pipeline_id: string
          p_section_id?: string
          p_user_id: string
        }
        Returns: {
          child_job_id: string
          message: string
          parent_credits_remaining: number
          success: boolean
        }[]
      }
      spawn_pipeline_child_llm_job: {
        Args: {
          p_action: string
          p_book_id?: string
          p_endpoint: string
          p_estimated_credits: number
          p_module: string
          p_pipeline_id: string
          p_prompt_hash: string
          p_prompt_input: Json
          p_use_case: string
          p_user_id: string
        }
        Returns: {
          child_job_id: string
          message: string
          parent_credits_remaining: number
          success: boolean
        }[]
      }
      top_up_pipeline_reservation: {
        Args: { p_amount: number; p_pipeline_id: string; p_user_id: string }
        Returns: {
          message: string
          parent_credits_reserved: number
          success: boolean
          user_credits_remaining: number
        }[]
      }
      upgrade_user_tier_atomic: {
        Args: {
          p_credits_to_add: number
          p_new_tier: string
          p_user_id: string
        }
        Returns: {
          credits_added: number
          message: string
          success: boolean
          tier_updated: string
        }[]
      }
      use_coupon: {
        Args: { p_coupon_id: string; p_purchase_id: string; p_user_id: string }
        Returns: boolean
      }
      validate_coupon: {
        Args: {
          p_coupon_code: string
          p_package_id?: string
          p_user_id?: string
        }
        Returns: {
          applicable_packages: string[]
          coupon_id: string
          coupon_type: string
          credits_amount: number
          discount_percent: number
          message: string
          owner_user_id: string
          referrer_credit_percent: number
          valid: boolean
        }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const

