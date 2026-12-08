/**
 * Account Deletion API
 *
 * PUT /api/users/account/delete
 * Account deletion (erasure request, Art. 17 GDPR)
 *
 * DELETION FLOW:
 * 1. DELETE user data using EntityCascadeService (books, sessions, preferences, etc.)
 * 2. ANONYMIZE legal records using EntityCascadeService.anonymizeLegalRecords()
 *    - Sets user_id to NULL in tos_acceptances, credit_purchases, subscription_history
 *    - email_at_purchase / email_at_acceptance are preserved for bookkeeping
 * 3. DELETE auth.users using Supabase Admin API
 *    - This triggers ON DELETE CASCADE on user_profiles
 *    - Which triggers ON DELETE SET NULL on remaining legal records (redundant safety)
 *
 * RETAINED for 8 years (§ 147 AO):
 * - aud_tos_acceptances (with user_id = NULL, email_at_acceptance preserved)
 * - bill_credit_purchases (with user_id = NULL, email_at_purchase preserved)
 *
 * RE-REGISTRATION: Users CAN re-register with the same email after deletion.
 * The old user data is completely gone, they start fresh.
 *
 * @since 2026-01: Changed from pseudonymization+ban to real deletion
 */

import { createClient } from '@/lib/supabase/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { EntityCascadeService } from '@/lib/services/entityCascade.service';
import { logger } from '@/lib/logging';
import { errors, successResponse } from '@/lib/api';
import { refundRequestService } from '@/lib/services/billing/refundRequest.service';

export async function PUT() {
  const context = 'api/users/account/delete.PUT';

  try {
    // Get authenticated user
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const userId = user.id;
    const userEmail = user.email;

    // A refund in flight blocks deletion. The payout goes back through Lemon
    // Squeezy against the original order, and once the account is gone there is
    // nobody left to reconcile it with. Refused with a stated turnaround so the
    // block cannot become an open-ended obstacle to Art. 17.
    const openRequest = await refundRequestService.findOpenRequest(userId);
    if (openRequest) {
      logger.info('Deletion refused — refund in progress', {
        context,
        metadata: { userId, requestId: openRequest.id, status: openRequest.status },
      });
      return errors.validation(
        'Ihre Erstattung wird gerade bearbeitet. Wir melden uns innerhalb von 14 Tagen; '
        + 'danach können Sie Ihr Konto löschen.'
      );
    }

    // Deleting with paid credit still on the account is a waiver, and a waiver
    // needs a record. Filed as 'rejected' — nothing will be paid — so that the
    // amount forgone, and the fact that it was offered, survive the deletion.
    if (userEmail) {
      await refundRequestService.recordWaiver(userId, userEmail).catch((error) => {
        // Must not block the deletion: Art. 17 outweighs our bookkeeping.
        logger.error('Could not record refund waiver before deletion', {
          context,
          error: error instanceof Error ? error.message : String(error),
          metadata: { userId },
        });
      });
    }

    // Get admin client for deletion operations
    const supabaseAdmin = getAdminClient();
    if (!supabaseAdmin) {
      logger.error('Supabase admin client not initialized', { context });
      return errors.serviceUnavailable('Database unavailable');
    }

    logger.info('Starting account deletion', {
      context,
      metadata: { userId, email: userEmail }
    });

    // ===== STEP 1: DELETE user data using EntityCascadeService =====
    // This deletes: whiteboard sessions, AI sessions, story spark history,
    // preferences, judy data, books, worlds, entities,
    // billing data (usage logs, quotas, ledger), referral partner
    const cascadeResult = await EntityCascadeService.deleteUserData(userId, supabaseAdmin);

    if (!cascadeResult.success) {
      logger.warn('Some user data deletions failed (continuing anyway)', {
        context,
        metadata: { userId, errors: cascadeResult.errors }
      });
      // Continue anyway - we don't want to block account deletion
    }

    // ===== STEP 2: ANONYMIZE legal records (SET NULL for user_id) =====
    // This is done BEFORE deleting auth.users to ensure legal records
    // are properly anonymized even if DB constraints fail.
    // Tables: aud_tos_acceptances, bill_credit_purchases
    const anonymizeResult = await EntityCascadeService.anonymizeLegalRecords(userId, supabaseAdmin);

    if (!anonymizeResult.success) {
      logger.warn('Some legal records anonymization failed (continuing anyway)', {
        context,
        metadata: { userId, errors: anonymizeResult.errors }
      });
      // Continue anyway - DB constraints will handle SET NULL as backup
    }

    // ===== STEP 3: DELETE auth.users (and user_profiles via CASCADE) =====
    // Uses RPC function instead of auth.admin.deleteUser() to bypass GoTrue API.
    // Reason: Supabase CLI v2.x changed JWT signing (HS256 → EdDSA), causing
    // auth.admin.deleteUser() to fail with 403 on local dev.
    // The RPC function works with any key format via PostgREST.
    // - user_profiles has ON DELETE CASCADE from auth.users
    // - tos_acceptances and credit_purchases have ON DELETE SET NULL from user_profiles
    //   (redundant with step 2, but provides safety)
    const { error: authError } = await supabaseAdmin.rpc('delete_auth_user', {
      target_user_id: userId,
    });

    if (authError) {
      logger.error('Failed to delete auth user', {
        context,
        error: authError.message || 'No message',
        metadata: {
          userId,
          errorCode: authError.code,
          errorDetails: authError.details
        }
      });
      return errors.internal('Failed to delete account');
    }

    logger.info('Account deleted successfully', {
      context,
      metadata: {
        userId,
        email: userEmail,
        deletedData: cascadeResult.deleted,
        anonymizedLegalRecords: anonymizeResult.anonymized,
        retainedRecords: ['aud_tos_acceptances', 'bill_credit_purchases'],
        retentionPeriod: '8 years (§ 147 AO)',
        canReRegister: true
      }
    });

    return successResponse({
      message: 'Account deleted successfully',
      note: 'Legal records (ToS acceptance, purchase history) retained for 8 years per § 147 AO. You can re-register with the same email.'
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Delete account error', {
      context,
      error: errorMessage
    });
    return errors.internal();
  }
}
