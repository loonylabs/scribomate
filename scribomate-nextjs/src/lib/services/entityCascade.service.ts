/**
 * EntityCascadeService - Centralized cascade delete logic
 *
 * Handles deletion of entities and their related data.
 * This service knows which entities depend on each other and ensures
 * proper cleanup when parent entities are deleted.
 *
 * Design decisions:
 * - Server-side only (uses Supabase server client)
 * - Deletes related entities BEFORE the parent (prevents orphans)
 * - Logs all deletions for audit trail
 * - Returns detailed results for debugging
 *
 * Cascade relationships:
 * - Book → Whiteboard Sessions (sess_whiteboard.book_id) - ON DELETE SET NULL
 * - Book → Book Sections (cnt_book_sections.book_id) - DB CASCADE
 * - Book → Book-Entity Links (cnt_book_entities.book_id) - DB CASCADE
 * - Book → Export Jobs (sys_jobs_export.book_id) - DB CASCADE
 * - World → Entities (cnt_entities.world_id) - DB CASCADE
 * - World → Series (cnt_series.world_id) - DB CASCADE
 * - User → All content tables - DB CASCADE (12 tables)
 *
 * DELETION STRATEGY (changed Jan 2026):
 * User deletion uses REAL DELETE (not pseudonymization).
 * The flow is: deleteUserData() → anonymizeLegalRecords() → delete_auth_user() RPC.
 * Step 3 triggers ON DELETE CASCADE on user_profiles, which cascades to all child tables.
 * The explicit deletions in deleteUserData() serve as:
 * 1. Safety net (in case CASCADE misses something)
 * 2. Audit counting (track what was deleted)
 * 3. Storage cleanup (files must be deleted before DB records)
 *
 * @since Entity Schema Refactoring:
 * - Added tracking for cnt_book_sections and cnt_book_entities deletions
 * - Added explicit deletion of cnt_worlds and cnt_entities for user deletion
 * - Note: These tables have ON DELETE CASCADE, so DB handles child deletion
 * - This service tracks counts for logging/audit purposes
 */

import { createClient } from '@/lib/supabase/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { createWhiteboardSessionRepository } from '@/repositories/whiteboard-session.repository';
import { createBookSectionRepository } from '@/repositories/book-section.repository';
import { createBookEntityRepository } from '@/repositories/book-entity.repository';
import { createBookDataRepository } from '@/repositories/book-data.repository';
import { exportStorageService } from '@/lib/services/exports/exportStorage.service';
import { deleteAllImagesForBook, deleteAllImagesForUser } from '@/lib/tti';
import { revokeGoogleToken } from '@/lib/services/oauth/oauthTokenStorage.service';
import type {
  CascadeDeleteOptions,
  RegenerationDependencyCheck,
  RegenerationCleanupResult,
  RegenerationEntityCheck,
  RegenerationBlockingUsage,
} from '@/types/delete-preview.types';

export interface CascadeDeleteResult {
  success: boolean;
  deleted: {
    whiteboardSessions: number;
    bookSections: number;
    bookEntities: number;
    worlds: number;
    entities: number;
    exportJobs: number;
    exportStorageFiles: number;
    ttiImages: number;
  };
  errors: string[];
}

export interface AnonymizeLegalRecordsResult {
  success: boolean;
  anonymized: {
    tosAcceptances: number;
    creditPurchases: number;
  };
  errors: string[];
}

export class EntityCascadeService {
  /**
   * Delete a book and all related entities
   *
   * Cascade order:
   * 1. Delete whiteboard sessions linked to the book
   * 2. Count book sections (will be CASCADE deleted by DB)
   * 3. Count book-entity links (will be CASCADE deleted by DB)
   * 4. Delete the book itself (triggers CASCADE for sections and entities)
   *
   * Note: cnt_book_sections and cnt_book_entities have ON DELETE CASCADE,
   * so they are deleted automatically when the book is deleted.
   * We count them before deletion for audit/logging purposes.
   *
   * @param bookId - The book ID to delete
   * @param userId - The user ID (for authorization)
   * @returns Result with counts of deleted entities
   */
  static async deleteBook(
    bookId: string,
    userId: string
  ): Promise<CascadeDeleteResult> {
    const errors: string[] = [];
    let whiteboardSessionsDeleted = 0;
    let bookSectionsDeleted = 0;
    let bookEntitiesDeleted = 0;
    let exportStorageFilesDeleted = 0;
    let ttiImagesDeleted = 0;

    logger.info('Starting cascade delete for book', {
      context: 'EntityCascadeService.deleteBook',
      metadata: { bookId, userId }
    });

    // Step 1: Delete whiteboard sessions
    try {
      const whiteboardRepo = createWhiteboardSessionRepository();
      const result = await whiteboardRepo.deleteByBookId(bookId, userId);
      whiteboardSessionsDeleted = result.count;

      if (result.count > 0) {
        logger.info('Deleted whiteboard sessions for book', {
          context: 'EntityCascadeService.deleteBook',
          metadata: { bookId, count: result.count }
        });
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      errors.push(`Failed to delete whiteboard sessions: ${errorMessage}`);
      logger.error('Failed to delete whiteboard sessions during cascade', {
        context: 'EntityCascadeService.deleteBook',
        metadata: { bookId, userId, error: errorMessage }
      });
      // Continue with book deletion even if whiteboard deletion fails
      // The DB has ON DELETE SET NULL, so the book can still be deleted
    }

    // Step 2: Count book sections (for audit - DB will CASCADE delete)
    try {
      const sectionRepo = createBookSectionRepository();
      const sections = await sectionRepo.loadByBookId(bookId);
      bookSectionsDeleted = sections.length;

      if (sections.length > 0) {
        logger.debug('Book sections to be cascade deleted', {
          context: 'EntityCascadeService.deleteBook',
          metadata: { bookId, count: sections.length }
        });
      }
    } catch (error) {
      // Non-fatal: we're just counting for audit
      logger.warn('Could not count book sections before cascade delete', {
        context: 'EntityCascadeService.deleteBook',
        metadata: { bookId, error: error instanceof Error ? error.message : 'Unknown' }
      });
    }

    // Step 3: Count book-entity links (for audit - DB will CASCADE delete)
    try {
      const bookEntityRepo = createBookEntityRepository();
      const bookEntities = await bookEntityRepo.loadByBookId(bookId);
      bookEntitiesDeleted = bookEntities.length;

      if (bookEntities.length > 0) {
        logger.debug('Book-entity links to be cascade deleted', {
          context: 'EntityCascadeService.deleteBook',
          metadata: { bookId, count: bookEntities.length }
        });
      }
    } catch (error) {
      // Non-fatal: we're just counting for audit
      logger.warn('Could not count book-entity links before cascade delete', {
        context: 'EntityCascadeService.deleteBook',
        metadata: { bookId, error: error instanceof Error ? error.message : 'Unknown' }
      });
    }

    // Step 4: Delete export storage files BEFORE book deletion
    // IMPORTANT: Must happen before CASCADE delete removes sys_jobs_export records
    try {
      const result = await exportStorageService.deleteAllForBook(bookId, userId);
      exportStorageFilesDeleted = result.deleted;

      if (result.errors.length > 0) {
        // Non-fatal: log warnings but continue with book deletion
        result.errors.forEach((err) => {
          logger.warn('Export storage cleanup warning', {
            context: 'EntityCascadeService.deleteBook',
            metadata: { bookId, warning: err },
          });
        });
      }

      if (result.deleted > 0) {
        logger.info('Deleted export storage files for book', {
          context: 'EntityCascadeService.deleteBook',
          metadata: { bookId, count: result.deleted },
        });
      }
    } catch (error) {
      // Non-fatal: continue with book deletion even if storage cleanup fails
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to cleanup export storage during book deletion', {
        context: 'EntityCascadeService.deleteBook',
        metadata: { bookId, error: errorMessage },
      });
    }

    // Step 4b: Delete TTI images (GDrive (user-owned, not deleted))
    // Includes all generated images: protagonist references, section illustrations, character images
    try {
      ttiImagesDeleted = await deleteAllImagesForBook(userId, bookId);

      if (ttiImagesDeleted > 0) {
        logger.info('Deleted TTI images for book', {
          context: 'EntityCascadeService.deleteBook',
          metadata: { bookId, count: ttiImagesDeleted },
        });
      }
    } catch (error) {
      // Non-fatal: continue with book deletion even if TTI cleanup fails
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to cleanup TTI images during book deletion', {
        context: 'EntityCascadeService.deleteBook',
        metadata: { bookId, error: errorMessage },
      });
    }

    // Step 5: Delete the book itself (CASCADE deletes sections, book-entity links, and export jobs)
    try {
      const supabase = await createClient();

      const { error } = await supabase.from('cnt_books')
        .delete()
        .eq('id', bookId)
        .eq('user_id', userId);

      if (error) {
        throw error;
      }

      logger.info('Cascade delete completed for book', {
        context: 'EntityCascadeService.deleteBook',
        metadata: {
          bookId,
          userId,
          whiteboardSessionsDeleted,
          bookSectionsDeleted,
          bookEntitiesDeleted,
          errors: errors.length
        }
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      errors.push(`Failed to delete book: ${errorMessage}`);
      logger.error('Failed to delete book during cascade', {
        context: 'EntityCascadeService.deleteBook',
        metadata: { bookId, userId, error: errorMessage }
      });
    }

    return {
      success: errors.length === 0,
      deleted: {
        whiteboardSessions: whiteboardSessionsDeleted,
        bookSections: bookSectionsDeleted,
        bookEntities: bookEntitiesDeleted,
        worlds: 0, // Not applicable for single book deletion
        entities: 0, // Not applicable for single book deletion
        exportJobs: 0, // Counted as part of CASCADE delete, not tracked separately
        exportStorageFiles: exportStorageFilesDeleted,
        ttiImages: ttiImagesDeleted,
      },
      errors,
    };
  }

  /**
   * Delete all data for a user (for account deletion)
   *
   * This method explicitly deletes user content as a safety net and for audit counting.
   * After this method, the caller should:
   * 1. Call anonymizeLegalRecords() to SET NULL on legal records
   * 2. Call delete_auth_user() RPC to delete auth.users → CASCADE to user_profiles
   *
   * The CASCADE in step 2 will catch any tables not explicitly deleted here
   * (e.g. cnt_collections, cnt_series, bill_coupon_usages, bill_referral_rewards).
   *
   * Deletion order (respects FK dependencies):
   * 1. Whiteboard sessions (no FK dependencies)
   * 2. AI assistant sessions (no FK dependencies)
   * 2b. Story Spark history (no FK dependencies)
   * 3. User preferences (no FK dependencies)
   * 3b. Judy interactions (no FK dependencies)
   * 3c. Judy rules cache (no FK dependencies)
   * 3e. Export jobs + Storage files - IMPORTANT: Storage must be deleted before DB records
   * 3f. TTI images (GDrive (user-owned, not deleted)) - GDPR Art. 17
   * 4. Books (CASCADE deletes cnt_book_sections, cnt_book_entities, cnt_collection_items)
   * 5. Worlds (CASCADE deletes cnt_entities, cnt_series → cnt_series_episodes)
   * 6. Billing data (usage logs, quotas)
   * 7. Referral partner (CASCADE deletes commissions, payouts)
   *
   * NOT explicitly deleted here (handled by CASCADE in delete_auth_user):
   * - cnt_collections (CASCADE on user_id)
   * - cnt_series (CASCADE on user_id)
   * - bill_coupon_usages (CASCADE on user_id)
   * - bill_referral_rewards (CASCADE on referrer_user_id)
   * - bill_credit_ledger (SET NULL on user_id — preserved for audit trail)
   *
   * @param userId - The user ID to delete data for
   * @param adminClient - Optional admin client (bypasses RLS). If not provided, uses server client.
   */
  static async deleteUserData(
    userId: string,
    adminClient?: ReturnType<typeof import('@/lib/supabase/admin').getAdminClient>
  ): Promise<CascadeDeleteResult> {
    const errors: string[] = [];
    let whiteboardSessionsDeleted = 0;
    let worldsDeleted = 0;
    let entitiesDeleted = 0;
    let exportJobsDeleted = 0;
    let exportStorageFilesDeleted = 0;
    let ttiImagesDeleted = 0;

    logger.info('Starting cascade delete for user', {
      context: 'EntityCascadeService.deleteUserData',
      metadata: { userId }
    });

    // Use admin client if provided, otherwise fall back to server client
    const supabase = adminClient || await createClient();

    // Step 1: Delete whiteboard sessions
    try {
      const whiteboardRepo = createWhiteboardSessionRepository();
      const result = await whiteboardRepo.deleteAllByUserId(userId);
      whiteboardSessionsDeleted = result.count;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      errors.push(`Failed to delete whiteboard sessions: ${errorMessage}`);
    }

    // Step 2: Delete AI assistant sessions
    try {
      await supabase.from('sess_ai_assistant')
        .delete()
        .eq('user_id', userId);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      errors.push(`Failed to delete AI sessions: ${errorMessage}`);
    }

    // Step 2b: Story Spark sessions were dropped in migration
    // 20260511150000_story_spark_cleanup.sql — no cleanup needed here.

    // Step 3: Delete user preferences
    try {
      await supabase.from('user_preferences')
        .delete()
        .eq('user_id', userId);
    } catch (error) {
      // Non-fatal: preferences may not exist
    }

    // Step 3b: Delete Judy interactions
    try {
      await supabase.from('user_judy_interactions')
        .delete()
        .eq('user_id', userId);
    } catch (error) {
      // Non-fatal: interactions may not exist
    }

    // Step 3c: Delete Judy rules cache
    try {
      await supabase.from('user_judy_rules_cache')
        .delete()
        .eq('user_id', userId);
    } catch (error) {
      // Non-fatal: cache may not exist
    }

    // Step 3e: Delete export storage files BEFORE deleting DB records
    // Uses centralized ExportStorageService for all export types (pdf, section-audio, book-audio)
    try {
      // First, count export jobs for audit
      const { count } = await supabase.from('sys_jobs_export')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId);

      exportJobsDeleted = count || 0;

      // Delete storage files using centralized service
      // This handles all export types consistently (pdf, section-audio, book-audio)
      const storageResult = await exportStorageService.deleteAllForUser(userId);
      exportStorageFilesDeleted = storageResult.deleted;

      if (storageResult.errors.length > 0) {
        // Non-fatal: log warnings but continue
        storageResult.errors.forEach((err) => {
          logger.warn('Export storage cleanup warning', {
            context: 'EntityCascadeService.deleteUserData',
            metadata: { userId, warning: err },
          });
        });
      }

      // Delete the DB records explicitly for audit counting
      // (also handled by CASCADE via delete_auth_user → user_profiles)
      await supabase.from('sys_jobs_export')
        .delete()
        .eq('user_id', userId);

      logger.info('Deleted export jobs and storage files for user', {
        context: 'EntityCascadeService.deleteUserData',
        metadata: { userId, jobsDeleted: exportJobsDeleted, filesDeleted: exportStorageFilesDeleted },
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      errors.push(`Failed to delete export jobs: ${errorMessage}`);
      logger.error('Failed to delete export jobs during cascade', {
        context: 'EntityCascadeService.deleteUserData',
        metadata: { userId, error: errorMessage }
      });
    }

    // Step 3f: Delete TTI images (GDrive (user-owned, not deleted)) - GDPR Art. 17
    // Includes all generated images across all books: protagonist references, section illustrations, character images
    try {
      ttiImagesDeleted = await deleteAllImagesForUser(userId);

      if (ttiImagesDeleted > 0) {
        logger.info('Deleted TTI images for user (GDPR Art. 17)', {
          context: 'EntityCascadeService.deleteUserData',
          metadata: { userId, count: ttiImagesDeleted },
        });
      }
    } catch (error) {
      // Non-fatal: continue with user deletion even if TTI cleanup fails
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to cleanup TTI images during user deletion', {
        context: 'EntityCascadeService.deleteUserData',
        metadata: { userId, error: errorMessage },
      });
    }

    // Step 3g: Revoke Google OAuth token
    try {
      const revoked = await revokeGoogleToken(supabase, userId);
      if (revoked) {
        logger.info('Google OAuth token revoked on account deletion', {
          context: 'EntityCascadeService.deleteUserData',
          metadata: { userId },
        });
      }
    } catch (error) {
      // Non-fatal: account deletion proceeds regardless
      logger.warn('Google OAuth revocation failed — continuing deletion', {
        context: 'EntityCascadeService.deleteUserData',
        metadata: { userId, error: String(error) },
      });
    }

    // Step 4: Delete books (CASCADE deletes cnt_book_sections, cnt_book_entities)
    try {
      await supabase.from('cnt_books')
        .delete()
        .eq('user_id', userId);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      errors.push(`Failed to delete books: ${errorMessage}`);
    }

    // Step 5: Count entities before world deletion (for audit)
    try {
      const { count } = await supabase.from('cnt_entities')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId);
      entitiesDeleted = count || 0;
    } catch (error) {
      // Non-fatal: just counting for audit
    }

    // Step 6: Delete worlds (CASCADE deletes cnt_entities)
    try {
      const { count } = await supabase.from('cnt_worlds')
        .delete({ count: 'exact' })
        .eq('user_id', userId);
      worldsDeleted = count || 0;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      errors.push(`Failed to delete worlds: ${errorMessage}`);
    }

    // Step 7: Delete billing data
    try {
      await supabase.from('bill_usage_logs')
        .delete()
        .eq('user_id', userId);
    } catch (error) {
      // Non-fatal
    }

    try {
      await supabase.from('bill_quota_balances')
        .delete()
        .eq('user_id', userId);
    } catch (error) {
      // Non-fatal
    }

    // bill_credit_ledger is deliberately NOT deleted. Its foreign key is
    // ON DELETE SET NULL, so the bookings survive without a person attached —
    // which is what § 147 AO requires and what the deletion and backup
    // documents promise. A delete here would also be inconsistent rather than
    // merely wrong: bill_credit_purchases references the ledger with no
    // ON DELETE clause, so for accounts with purchases the statement is
    // rejected, while for all others it would succeed.

    // Step 8: Delete referral partner (CASCADE deletes commissions, payouts)
    try {
      await supabase.from('bill_partner_accounts')
        .delete()
        .eq('user_id', userId);
    } catch (error) {
      // Non-fatal: user may not be a partner
    }

    logger.info('User data cascade delete completed', {
      context: 'EntityCascadeService.deleteUserData',
      metadata: {
        userId,
        whiteboardSessionsDeleted,
        worldsDeleted,
        entitiesDeleted,
        exportJobsDeleted,
        exportStorageFilesDeleted,
        ttiImagesDeleted
      }
    });

    return {
      success: errors.length === 0,
      deleted: {
        whiteboardSessions: whiteboardSessionsDeleted,
        bookSections: 0, // Counted via CASCADE
        bookEntities: 0, // Counted via CASCADE
        worlds: worldsDeleted,
        entities: entitiesDeleted,
        exportJobs: exportJobsDeleted,
        exportStorageFiles: exportStorageFilesDeleted,
        ttiImages: ttiImagesDeleted,
      },
      errors,
    };
  }

  /**
   * Anonymize legal records by setting user_id to NULL
   *
   * This method MUST be called BEFORE deleting auth.users to ensure
   * legal records are properly anonymized even if DB constraints fail.
   *
   * Legal records are RETAINED for 8 years (§ 147 AO) with:
   * - user_id = NULL (anonymized, no link to deleted user)
   * - email_at_purchase / email_at_acceptance = preserved (for bookkeeping)
   *
   * Tables affected:
   * - aud_tos_acceptances (AGB-Zustimmungen)
   * - bill_credit_purchases (Zahlungsbelege)
   *
   * NOTE: These tables have ON DELETE SET NULL FKs to user_profiles,
   * so this operation is technically redundant. However, we do it explicitly
   * to ensure legal compliance even if DB constraints are misconfigured.
   *
   * @param userId - The user ID to anonymize records for
   * @param adminClient - Admin client (required, bypasses RLS)
   */
  static async anonymizeLegalRecords(
    userId: string,
    adminClient: ReturnType<typeof import('@/lib/supabase/admin').getAdminClient>
  ): Promise<AnonymizeLegalRecordsResult> {
    const errors: string[] = [];
    let tosAcceptancesAnonymized = 0;
    let creditPurchasesAnonymized = 0;

    const context = 'EntityCascadeService.anonymizeLegalRecords';

    logger.info('Starting legal records anonymization', {
      context,
      metadata: { userId }
    });

    if (!adminClient) {
      const error = 'Admin client is required for legal records anonymization';
      logger.error(error, { context, metadata: { userId } });
      return {
        success: false,
        anonymized: { tosAcceptances: 0, creditPurchases: 0 },
        errors: [error]
      };
    }

    // Step 1: Anonymize ToS acceptances (set user_id to NULL)
    try {
      const { count, error } = await adminClient.from('aud_tos_acceptances')
        .update({ user_id: null }, { count: 'exact' })
        .eq('user_id', userId);

      if (error) throw error;
      tosAcceptancesAnonymized = count || 0;

      if (tosAcceptancesAnonymized > 0) {
        logger.info('Anonymized ToS acceptances', {
          context,
          metadata: { userId, count: tosAcceptancesAnonymized }
        });
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      errors.push(`Failed to anonymize ToS acceptances: ${errorMessage}`);
      logger.error('Failed to anonymize ToS acceptances', {
        context,
        error: errorMessage,
        metadata: { userId }
      });
    }

    // Step 2: Anonymize credit purchases (set user_id to NULL)
    try {
      const { count, error } = await adminClient.from('bill_credit_purchases')
        .update({ user_id: null }, { count: 'exact' })
        .eq('user_id', userId);

      if (error) throw error;
      creditPurchasesAnonymized = count || 0;

      if (creditPurchasesAnonymized > 0) {
        logger.info('Anonymized credit purchases', {
          context,
          metadata: { userId, count: creditPurchasesAnonymized }
        });
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      errors.push(`Failed to anonymize credit purchases: ${errorMessage}`);
      logger.error('Failed to anonymize credit purchases', {
        context,
        error: errorMessage,
        metadata: { userId }
      });
    }

    logger.info('Legal records anonymization completed', {
      context,
      metadata: {
        userId,
        tosAcceptancesAnonymized,
        creditPurchasesAnonymized,
        errors: errors.length
      }
    });

    return {
      success: errors.length === 0,
      anonymized: {
        tosAcceptances: tosAcceptancesAnonymized,
        creditPurchases: creditPurchasesAnonymized,
      },
      errors,
    };
  }

  /**
   * Delete a section and all related data
   *
   * Cascade order:
   * 1. Delete export storage files (section-audio MP3s)
   * 2. Delete the section itself (triggers CASCADE for sys_jobs_export records)
   *
   * Note: sys_jobs_export has ON DELETE CASCADE on section_id,
   * so DB records are deleted automatically. We must delete storage files FIRST.
   *
   * @param sectionId - The section ID to delete
   * @param bookId - The book ID (for authorization and logging)
   * @param userId - The user ID (for authorization)
   * @returns Result with counts of deleted entities
   */
  static async deleteSection(
    sectionId: string,
    bookId: string,
    userId: string
  ): Promise<{
    success: boolean;
    deleted: { exportStorageFiles: number };
    errors: string[];
  }> {
    const errors: string[] = [];
    let exportStorageFilesDeleted = 0;

    logger.info('Starting cascade delete for section', {
      context: 'EntityCascadeService.deleteSection',
      metadata: { sectionId, bookId, userId },
    });

    // Step 1: Delete export storage files BEFORE section deletion
    // IMPORTANT: Must happen before CASCADE delete removes sys_jobs_export records
    try {
      const result = await exportStorageService.deleteAllForSection(sectionId, bookId, userId);
      exportStorageFilesDeleted = result.deleted;

      if (result.errors.length > 0) {
        // Non-fatal: log warnings but continue with section deletion
        result.errors.forEach((err) => {
          logger.warn('Export storage cleanup warning', {
            context: 'EntityCascadeService.deleteSection',
            metadata: { sectionId, warning: err },
          });
        });
      }

      if (result.deleted > 0) {
        logger.info('Deleted export storage files for section', {
          context: 'EntityCascadeService.deleteSection',
          metadata: { sectionId, count: result.deleted },
        });
      }
    } catch (error) {
      // Non-fatal: continue with section deletion even if storage cleanup fails
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to cleanup export storage during section deletion', {
        context: 'EntityCascadeService.deleteSection',
        metadata: { sectionId, error: errorMessage },
      });
    }

    // Step 2: Delete the section itself (CASCADE deletes sys_jobs_export records)
    try {
      const supabase = await createClient();

      // Verify user owns the book that contains this section
      const { data: book, error: bookError } = await supabase.from('cnt_books')
        .select('id')
        .eq('id', bookId)
        .eq('user_id', userId)
        .single();

      if (bookError || !book) {
        throw new Error('Book not found or access denied');
      }

      const { error } = await supabase.from('cnt_book_sections')
        .delete()
        .eq('id', sectionId)
        .eq('book_id', bookId);

      if (error) {
        throw error;
      }

      logger.info('Cascade delete completed for section', {
        context: 'EntityCascadeService.deleteSection',
        metadata: {
          sectionId,
          bookId,
          userId,
          exportStorageFilesDeleted,
          errors: errors.length,
        },
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      errors.push(`Failed to delete section: ${errorMessage}`);
      logger.error('Failed to delete section during cascade', {
        context: 'EntityCascadeService.deleteSection',
        metadata: { sectionId, bookId, userId, error: errorMessage },
      });
    }

    return {
      success: errors.length === 0,
      deleted: {
        exportStorageFiles: exportStorageFilesDeleted,
      },
      errors,
    };
  }

  // =========================================================================
  // Extended Cascade Delete Methods with Optional Cascades
  // =========================================================================

  /**
   * Delete a book with optional cascade options
   *
   * @param bookId - The book ID to delete
   * @param userId - The user ID (for authorization)
   * @param cascadeOptions - Optional cascade options from user selection
   * @returns Result with counts of deleted entities
   */
  static async deleteBookWithOptions(
    bookId: string,
    userId: string,
    cascadeOptions?: CascadeDeleteOptions
  ): Promise<CascadeDeleteResult & { cascaded: { episode?: boolean; series?: boolean; world?: boolean } }> {
    const errors: string[] = [];
    const cascaded = { episode: false, series: false, world: false };

    logger.info('Starting cascade delete for book with options', {
      context: 'EntityCascadeService.deleteBookWithOptions',
      metadata: { bookId, userId, cascadeOptions }
    });

    const supabase = await createClient();

    // 1. Get book info before deletion (for cascade checks)
    const { data: book } = await supabase
      .from('cnt_books')
      .select('series_id, world_id')
      .eq('id', bookId)
      .eq('user_id', userId)
      .single();

    // 2. Delete episode if requested
    if (cascadeOptions?.deleteEpisode && book?.series_id) {
      try {
        const { data: episode } = await supabase
          .from('cnt_series_episodes')
          .select('id')
          .eq('book_id', bookId)
          .single();

        if (episode) {
          await supabase
            .from('cnt_series_episodes')
            .delete()
            .eq('id', episode.id);
          cascaded.episode = true;

          logger.info('Deleted linked episode', {
            context: 'EntityCascadeService.deleteBookWithOptions',
            metadata: { episodeId: episode.id, bookId }
          });
        }
      } catch (error) {
        // Non-fatal
        logger.warn('Failed to delete linked episode', {
          context: 'EntityCascadeService.deleteBookWithOptions',
          metadata: { bookId, error: error instanceof Error ? error.message : 'Unknown' }
        });
      }
    }

    // 3. Delete the book using standard method
    const deleteResult = await EntityCascadeService.deleteBook(bookId, userId);

    // 4. Delete empty series if requested
    if (cascadeOptions?.deleteEmptySeries && book?.series_id) {
      try {
        // Check if series is now empty
        const { count: remainingBooks } = await supabase
          .from('cnt_books')
          .select('*', { count: 'exact', head: true })
          .eq('series_id', book.series_id);

        if (remainingBooks === 0) {
          await supabase
            .from('cnt_series')
            .delete()
            .eq('id', book.series_id)
            .eq('user_id', userId);
          cascaded.series = true;

          logger.info('Deleted empty series', {
            context: 'EntityCascadeService.deleteBookWithOptions',
            metadata: { seriesId: book.series_id }
          });
        }
      } catch (error) {
        // Non-fatal
        logger.warn('Failed to delete empty series', {
          context: 'EntityCascadeService.deleteBookWithOptions',
          metadata: { seriesId: book?.series_id, error: error instanceof Error ? error.message : 'Unknown' }
        });
      }
    }

    // 5. Delete empty world if requested
    if (cascadeOptions?.deleteEmptyWorld && book?.world_id) {
      try {
        // Check if world is now empty (no series, no books)
        const { count: remainingSeries } = await supabase
          .from('cnt_series')
          .select('*', { count: 'exact', head: true })
          .eq('world_id', book.world_id);

        const { count: remainingBooks } = await supabase
          .from('cnt_books')
          .select('*', { count: 'exact', head: true })
          .eq('world_id', book.world_id);

        if (remainingSeries === 0 && remainingBooks === 0) {
          await supabase
            .from('cnt_worlds')
            .delete()
            .eq('id', book.world_id)
            .eq('user_id', userId);
          cascaded.world = true;

          logger.info('Deleted empty world', {
            context: 'EntityCascadeService.deleteBookWithOptions',
            metadata: { worldId: book.world_id }
          });
        }
      } catch (error) {
        // Non-fatal
        logger.warn('Failed to delete empty world', {
          context: 'EntityCascadeService.deleteBookWithOptions',
          metadata: { worldId: book?.world_id, error: error instanceof Error ? error.message : 'Unknown' }
        });
      }
    }

    return {
      ...deleteResult,
      cascaded,
    };
  }

  /**
   * Delete a series with optional cascade options
   *
   * @param seriesId - The series ID to delete
   * @param userId - The user ID (for authorization)
   * @param cascadeOptions - Optional cascade options
   * @returns Result with deletion info
   */
  static async deleteSeries(
    seriesId: string,
    userId: string,
    cascadeOptions?: CascadeDeleteOptions
  ): Promise<{ success: boolean; deleted: { episodes: number; books: number; world: boolean }; errors: string[] }> {
    const errors: string[] = [];
    let episodesDeleted = 0;
    let booksDeleted = 0;
    let worldDeleted = false;

    logger.info('Starting cascade delete for series', {
      context: 'EntityCascadeService.deleteSeries',
      metadata: { seriesId, userId, cascadeOptions }
    });

    const supabase = await createClient();

    // 1. Get series info
    const { data: series, error: seriesError } = await supabase
      .from('cnt_series')
      .select('id, world_id')
      .eq('id', seriesId)
      .eq('user_id', userId)
      .single();

    if (seriesError || !series) {
      return { success: false, deleted: { episodes: 0, books: 0, world: false }, errors: ['Series not found'] };
    }

    // 2. Get episodes and their linked books
    const { data: episodes } = await supabase
      .from('cnt_series_episodes')
      .select('id, book_id')
      .eq('series_id', seriesId);

    episodesDeleted = episodes?.length || 0;

    // 3. Delete linked books if requested
    if (cascadeOptions?.deleteBooks && episodes) {
      const bookIds = episodes.map(e => e.book_id).filter(Boolean) as string[];

      for (const bookId of bookIds) {
        try {
          await EntityCascadeService.deleteBook(bookId, userId);
          booksDeleted++;
        } catch (error) {
          errors.push(`Failed to delete book ${bookId}: ${error instanceof Error ? error.message : 'Unknown'}`);
        }
      }
    }

    // 4. Delete the series (episodes CASCADE via DB)
    try {
      const { error } = await supabase
        .from('cnt_series')
        .delete()
        .eq('id', seriesId)
        .eq('user_id', userId);

      if (error) throw error;

      logger.info('Series deleted', {
        context: 'EntityCascadeService.deleteSeries',
        metadata: { seriesId, episodesDeleted, booksDeleted }
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      errors.push(`Failed to delete series: ${errorMessage}`);
    }

    // 5. Delete empty world if requested
    if (cascadeOptions?.deleteEmptyWorld && series.world_id) {
      try {
        const { count: remainingSeries } = await supabase
          .from('cnt_series')
          .select('*', { count: 'exact', head: true })
          .eq('world_id', series.world_id);

        if (remainingSeries === 0) {
          await supabase
            .from('cnt_worlds')
            .delete()
            .eq('id', series.world_id)
            .eq('user_id', userId);
          worldDeleted = true;

          logger.info('Deleted empty world after series deletion', {
            context: 'EntityCascadeService.deleteSeries',
            metadata: { worldId: series.world_id }
          });
        }
      } catch (error) {
        // Non-fatal
        logger.warn('Failed to delete empty world', {
          context: 'EntityCascadeService.deleteSeries',
          metadata: { worldId: series.world_id }
        });
      }
    }

    return {
      success: errors.length === 0,
      deleted: { episodes: episodesDeleted, books: booksDeleted, world: worldDeleted },
      errors,
    };
  }

  /**
   * Delete an episode with optional cascade options
   *
   * @param episodeId - The episode ID to delete
   * @param seriesId - The series ID (for authorization)
   * @param userId - The user ID (for authorization)
   * @param cascadeOptions - Optional cascade options
   * @returns Result with deletion info
   */
  static async deleteEpisode(
    episodeId: string,
    seriesId: string,
    userId: string,
    cascadeOptions?: CascadeDeleteOptions
  ): Promise<{ success: boolean; deleted: { book: boolean; series: boolean }; errors: string[] }> {
    const errors: string[] = [];
    let bookDeleted = false;
    let seriesDeleted = false;

    logger.info('Starting cascade delete for episode', {
      context: 'EntityCascadeService.deleteEpisode',
      metadata: { episodeId, seriesId, userId, cascadeOptions }
    });

    const supabase = await createClient();

    // 1. Get episode info
    const { data: episode, error: episodeError } = await supabase
      .from('cnt_series_episodes')
      .select('id, book_id')
      .eq('id', episodeId)
      .eq('series_id', seriesId)
      .single();

    if (episodeError || !episode) {
      return { success: false, deleted: { book: false, series: false }, errors: ['Episode not found'] };
    }

    // 2. Delete linked book if requested
    if (cascadeOptions?.deleteBook && episode.book_id) {
      try {
        await EntityCascadeService.deleteBook(episode.book_id, userId);
        bookDeleted = true;

        logger.info('Deleted linked book', {
          context: 'EntityCascadeService.deleteEpisode',
          metadata: { bookId: episode.book_id, episodeId }
        });
      } catch (error) {
        errors.push(`Failed to delete linked book: ${error instanceof Error ? error.message : 'Unknown'}`);
      }
    }

    // 3. Delete the episode
    try {
      const { error } = await supabase
        .from('cnt_series_episodes')
        .delete()
        .eq('id', episodeId)
        .eq('series_id', seriesId);

      if (error) throw error;

      logger.info('Episode deleted', {
        context: 'EntityCascadeService.deleteEpisode',
        metadata: { episodeId }
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      errors.push(`Failed to delete episode: ${errorMessage}`);
    }

    // 4. Delete empty series if requested
    if (cascadeOptions?.deleteEmptySeries) {
      try {
        const { count: remainingEpisodes } = await supabase
          .from('cnt_series_episodes')
          .select('*', { count: 'exact', head: true })
          .eq('series_id', seriesId);

        if (remainingEpisodes === 0) {
          await supabase
            .from('cnt_series')
            .delete()
            .eq('id', seriesId)
            .eq('user_id', userId);
          seriesDeleted = true;

          logger.info('Deleted empty series after episode deletion', {
            context: 'EntityCascadeService.deleteEpisode',
            metadata: { seriesId }
          });
        }
      } catch (error) {
        // Non-fatal
        logger.warn('Failed to delete empty series', {
          context: 'EntityCascadeService.deleteEpisode',
          metadata: { seriesId }
        });
      }
    }

    return {
      success: errors.length === 0,
      deleted: { book: bookDeleted, series: seriesDeleted },
      errors,
    };
  }

  /**
   * Delete a world with optional cascade options
   *
   * @param worldId - The world ID to delete
   * @param userId - The user ID (for authorization)
   * @param cascadeOptions - Optional cascade options
   * @returns Result with deletion info
   */
  static async deleteWorld(
    worldId: string,
    userId: string,
    cascadeOptions?: CascadeDeleteOptions
  ): Promise<{ success: boolean; deleted: { books: number; series: number; entities: number }; errors: string[] }> {
    const errors: string[] = [];
    let booksDeleted = 0;
    let seriesDeleted = 0;
    let entitiesDeleted = 0;

    logger.info('Starting cascade delete for world', {
      context: 'EntityCascadeService.deleteWorld',
      metadata: { worldId, userId, cascadeOptions }
    });

    const supabase = await createClient();

    // 1. Count entities before deletion (for audit)
    const { count: entityCount } = await supabase
      .from('cnt_entities')
      .select('*', { count: 'exact', head: true })
      .eq('world_id', worldId);
    entitiesDeleted = entityCount || 0;

    // 2. Delete books if requested (otherwise they get world_id = NULL)
    if (cascadeOptions?.deleteWorldBooks) {
      const { data: worldBooks } = await supabase
        .from('cnt_books')
        .select('id')
        .eq('world_id', worldId)
        .eq('user_id', userId);

      if (worldBooks) {
        for (const book of worldBooks) {
          try {
            await EntityCascadeService.deleteBook(book.id, userId);
            booksDeleted++;
          } catch (error) {
            errors.push(`Failed to delete book ${book.id}: ${error instanceof Error ? error.message : 'Unknown'}`);
          }
        }
      }
    }

    // 3. Count series before deletion (for audit)
    const { count: seriesCount } = await supabase
      .from('cnt_series')
      .select('*', { count: 'exact', head: true })
      .eq('world_id', worldId);
    seriesDeleted = seriesCount || 0;

    // 4. Delete the world (series and entities CASCADE via DB)
    try {
      const { error } = await supabase
        .from('cnt_worlds')
        .delete()
        .eq('id', worldId)
        .eq('user_id', userId);

      if (error) throw error;

      logger.info('World cascade deleted', {
        context: 'EntityCascadeService.deleteWorld',
        metadata: { worldId, booksDeleted, seriesDeleted, entitiesDeleted }
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      errors.push(`Failed to delete world: ${errorMessage}`);
    }

    return {
      success: errors.length === 0,
      deleted: { books: booksDeleted, series: seriesDeleted, entities: entitiesDeleted },
      errors,
    };
  }

  // =========================================================================
  // Whiteboard Story Regeneration — Cleanup before pipeline restart
  // =========================================================================
  //
  // The Whiteboard "Story neu erstellen" ("recreate story") flow re-runs the story-only pipeline
  // and UPSERTs new character entities. The OLD entities, pivots, sections,
  // and `book_data.illustration` were never reset, so the Modal showed
  // "old + new" and the Export Studio Advanced Mode showed "only old".
  //
  // These two methods are the gate before the pipeline starts:
  //   1. checkBookRegenerationDependencies — server-side dependency check
  //      against other books / series-episodes. Returns a per-entity verdict.
  //   2. cleanupBookForRegeneration — when the check is green, wipe pivots,
  //      orphan-entities, sections, export-job DB-rows, and reset
  //      book_data.illustration. GDrive files survive (user-owned).
  //
  // TODO(deeper-cleanup): when blockingUsages exist on some entities, allow
  // the user to per-entity unlink (drop the pivot from this book) and then
  // proceed with a partial regenerate. Today we hard-block in that case and
  // surface a "Regenerate aktuell nicht möglich" ("regenerate not possible
  // right now") hint.

  /**
   * Check whether the book's character entities can be safely cleaned up
   * before regeneration. An entity is BLOCKED if it is referenced from
   * another book (cnt_book_entities pivot) or from a series-episode whose
   * book is not the current book.
   *
   * @param bookId - The book about to regenerate
   * @param userId - The user (auth scope; cnt_books.user_id check)
   */
  static async checkBookRegenerationDependencies(
    bookId: string,
    userId: string
  ): Promise<RegenerationDependencyCheck> {
    const supabase = await createClient();
    const context = 'EntityCascadeService.checkBookRegenerationDependencies';

    logger.info('Starting regeneration dependency check', {
      context,
      metadata: { bookId, userId },
    });

    // 1. Auth-check: book must belong to user
    const { data: book, error: bookError } = await supabase
      .from('cnt_books')
      .select('id, book_data')
      .eq('id', bookId)
      .eq('user_id', userId)
      .single();

    if (bookError || !book) {
      throw new Error('Book not found or access denied');
    }

    // 2. Load all entity-pivots for this book + the joined entity (name, image_data)
    type PivotJoined = {
      entity_id: string;
      cnt_entities: { id: string; name: string; image_data: unknown } | null;
    };
    const { data: pivotsRaw, error: pivotsError } = await supabase
      .from('cnt_book_entities')
      .select('entity_id, cnt_entities!inner(id, name, image_data)')
      .eq('book_id', bookId);

    if (pivotsError) throw pivotsError;
    const pivots = (pivotsRaw || []) as unknown as PivotJoined[];

    const entityIds = pivots
      .map((p) => p.cnt_entities?.id)
      .filter((id): id is string => !!id);

    // Early-exit: book has no character entities → trivially canCleanup.
    if (entityIds.length === 0) {
      const bookData = (book.book_data as Record<string, unknown>) || {};
      const illustration = (bookData.illustration as Record<string, unknown>) || {};
      const charactersArr = Array.isArray(illustration.characters) ? illustration.characters : [];
      const sectionsObj = (illustration.sections as Record<string, unknown>) || {};
      return {
        bookId,
        canCleanup: true,
        entities: [],
        blockedBy: [],
        willDelete: { bookEntityPivots: 0, orphanEntities: 0, bookSections: 0, ttiImagesEstimate: 0 },
        willReset: {
          illustrationCharacters: charactersArr.length,
          illustrationSections: Object.keys(sectionsObj).length,
        },
      };
    }

    // 3. Other-book pivots for these entities (same user — RLS handles scope)
    const { data: otherPivots, error: otherErr } = await supabase
      .from('cnt_book_entities')
      .select('entity_id, book_id')
      .in('entity_id', entityIds)
      .neq('book_id', bookId);
    if (otherErr) throw otherErr;

    const otherBookIds = [...new Set((otherPivots || []).map((p) => p.book_id as string))];

    // 4. Resolve titles for those other books in one query
    const { data: otherBooks } = otherBookIds.length
      ? await supabase.from('cnt_books').select('id, title').in('id', otherBookIds)
      : { data: [] as Array<{ id: string; title: string }> };
    const bookTitleById = new Map<string, string>();
    for (const b of otherBooks || []) bookTitleById.set(b.id, (b.title as string) || 'Unbekanntes Buch');

    // 5. Look up series-episode rows referencing those other books — gives
    //    us series-context per entity. Series usage is transitive (entity
    //    → other book → episode) but the UX wants "in Series 'X'" not just
    //    "in Buch 'AB'", so we surface both kinds in blockingUsages.
    type EpisodeJoined = {
      id: string;
      title: string;
      series_id: string;
      book_id: string | null;
      cnt_series: { id: string; title: string } | null;
    };
    const { data: episodesRaw } = otherBookIds.length
      ? await supabase
          .from('cnt_series_episodes')
          .select('id, title, series_id, book_id, cnt_series!inner(id, title)')
          .in('book_id', otherBookIds)
      : { data: [] as EpisodeJoined[] };
    const episodes = (episodesRaw || []) as unknown as EpisodeJoined[];

    // Index episodes by other-book-id
    const episodesByBookId = new Map<string, EpisodeJoined[]>();
    for (const ep of episodes) {
      if (!ep.book_id) continue;
      const list = episodesByBookId.get(ep.book_id) || [];
      list.push(ep);
      episodesByBookId.set(ep.book_id, list);
    }

    // 6. Build per-entity verdict
    const otherPivotsByEntity = new Map<string, string[]>();
    for (const p of otherPivots || []) {
      const list = otherPivotsByEntity.get(p.entity_id as string) || [];
      list.push(p.book_id as string);
      otherPivotsByEntity.set(p.entity_id as string, list);
    }

    const entityChecks: RegenerationEntityCheck[] = [];
    const blockedByFlat: Array<{ entityName: string; usage: string }> = [];
    let orphanCount = 0;
    for (const pivot of pivots) {
      const entity = pivot.cnt_entities;
      if (!entity) continue;
      const eId = entity.id;
      const eName = entity.name || 'Unbenannt';
      const otherBooks = otherPivotsByEntity.get(eId) || [];
      const blockingUsages: RegenerationBlockingUsage[] = [];
      for (const otherBookId of otherBooks) {
        const eps = episodesByBookId.get(otherBookId) || [];
        if (eps.length > 0) {
          // Surface as series-episode (richer context)
          for (const ep of eps) {
            blockingUsages.push({
              kind: 'series-episode',
              episodeId: ep.id,
              episodeTitle: ep.title || 'Unbenannt',
              seriesId: ep.cnt_series?.id || ep.series_id,
              seriesTitle: ep.cnt_series?.title || 'Unbekannte Serie',
            });
            blockedByFlat.push({
              entityName: eName,
              usage: `Episode "${ep.title}" in Serie "${ep.cnt_series?.title}"`,
            });
          }
        } else {
          blockingUsages.push({
            kind: 'other-book',
            bookId: otherBookId,
            bookTitle: bookTitleById.get(otherBookId) || 'Unbekanntes Buch',
          });
          blockedByFlat.push({
            entityName: eName,
            usage: `Buch "${bookTitleById.get(otherBookId) || 'Unbekannt'}"`,
          });
        }
      }

      const isOrphan = blockingUsages.length === 0;
      if (isOrphan) orphanCount++;

      const imageData = entity.image_data as Record<string, unknown> | null | undefined;
      const hasWorldImage =
        !!imageData &&
        typeof imageData === 'object' &&
        Array.isArray((imageData as { images?: unknown[] }).images) &&
        ((imageData as { images: unknown[] }).images.length > 0);

      entityChecks.push({
        entityId: eId,
        name: eName,
        isOrphan,
        blockingUsages,
        hasWorldImage,
      });
    }

    // 7. Aggregate willDelete / willReset counts
    const { count: sectionCount } = await supabase
      .from('cnt_book_sections')
      .select('*', { count: 'exact', head: true })
      .eq('book_id', bookId);

    const bookData = (book.book_data as Record<string, unknown>) || {};
    const illustration = (bookData.illustration as Record<string, unknown>) || {};
    const charactersArr = Array.isArray(illustration.characters) ? illustration.characters : [];
    const sectionsObj = (illustration.sections as Record<string, unknown>) || {};

    // Estimate TTI images: characters + section moments. Rough — we don't
    // call GDrive. Used for UX ("X Bilder werden in eurem Google Drive
    // verbleiben", "X images will remain in your Google Drive"); GDrive files
    // are user-owned and survive anyway.
    let ttiImagesEstimate = charactersArr.length;
    for (const sectionVal of Object.values(sectionsObj)) {
      const moments = (sectionVal as { moments?: unknown[] })?.moments;
      if (Array.isArray(moments)) ttiImagesEstimate += moments.length;
    }

    const canCleanup = entityChecks.every((e) => e.isOrphan);

    logger.info('Regeneration dependency check completed', {
      context,
      metadata: {
        bookId,
        canCleanup,
        entityCount: entityChecks.length,
        orphanCount,
        blockedCount: entityChecks.length - orphanCount,
      },
    });

    return {
      bookId,
      canCleanup,
      entities: entityChecks,
      blockedBy: blockedByFlat,
      willDelete: {
        bookEntityPivots: pivots.length,
        orphanEntities: orphanCount,
        bookSections: sectionCount || 0,
        ttiImagesEstimate,
      },
      willReset: {
        illustrationCharacters: charactersArr.length,
        illustrationSections: Object.keys(sectionsObj).length,
      },
    };
  }

  /**
   * Execute regeneration cleanup. Re-runs the dependency check defensively
   * before any destructive op (TOCTOU mitigation).
   *
   * Order:
   *   0. Re-check dependencies (race-protection)
   *   1. **CRITICAL — Reset book_data overlays FIRST.** Sets:
   *        * `illustration.characters = []`
   *        * `illustration.sections = {}`
   *        * drops `book.whiteboardStoryConfig` (forces the whiteboard
   *          page-bootstrap gate into the "no concept" branch — without this,
   *          the user gets an infinite spinner if they open the whiteboard
   *          outside a fresh regenerate flow, because `bookHasStoryConfig`
   *          stays true while sections/illustration are empty)
   *      If this step fails, abort with `success: false` BEFORE any destructive
   *      operation runs. Reason: when this reset never lands, the Export Studio
   *      Advanced Mode shows stale character slots whose entityIds no longer
   *      exist in `cnt_entities` (because the orphan-delete in step 5 succeeded
   *      but the overlay still points at deleted rows). The reset is the most
   *      load-bearing step — if we can't reset book_data, we must not run the
   *      destructive deletes that depend on the overlay being cleared.
   *   2. Delete sys_jobs_export rows for the book (DB-only; GDrive files are
   *      user-owned and survive)
   *   3. Delete cnt_book_sections for the book
   *   4. Delete cnt_book_entities pivots for the book
   *   5. Delete orphan cnt_entities rows (those with no remaining pivots)
   *   6. Delete sys_jobs_llm + sys_jobs_pipeline rows for the book — critical
   *      to neutralise the Export-Studio orphan-job-resume effect
   *      (`useIllustrationExport.ts`) which would otherwise resurrect stale
   *      `result_data.characters` (with deleted entityIds) into the overlay.
   *
   * Steps 2-6 are idempotent across each other — a partial failure in any of
   * them is logged in `errors[]` but does not prevent later steps. Only Step 1
   * is fatal-fail.
   */
  static async cleanupBookForRegeneration(
    bookId: string,
    userId: string
  ): Promise<RegenerationCleanupResult> {
    const errors: string[] = [];
    let pivotsDeleted = 0;
    let orphanEntitiesDeleted = 0;
    let sectionsDeleted = 0;
    let exportJobsDeleted = 0;
    let resetCharacters = false;
    let resetSections = false;
    const context = 'EntityCascadeService.cleanupBookForRegeneration';

    logger.info('Starting regeneration cleanup', {
      context,
      metadata: { bookId, userId },
    });

    // Step 0: Defensive re-check (TOCTOU)
    let check: RegenerationDependencyCheck;
    try {
      check = await EntityCascadeService.checkBookRegenerationDependencies(bookId, userId);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      errors.push(`Defensive re-check failed: ${msg}`);
      return {
        success: false,
        deleted: { pivots: 0, orphanEntities: 0, sections: 0, exportJobs: 0 },
        reset: { illustrationCharacters: false, illustrationSections: false },
        errors,
      };
    }

    if (!check.canCleanup) {
      logger.warn('Regeneration cleanup blocked by dependencies', {
        context,
        metadata: { bookId, blockedBy: check.blockedBy },
      });
      errors.push('Cleanup blocked: entities still referenced elsewhere');
      return {
        success: false,
        deleted: { pivots: 0, orphanEntities: 0, sections: 0, exportJobs: 0 },
        reset: { illustrationCharacters: false, illustrationSections: false },
        errors,
      };
    }

    const orphanIds = check.entities.filter((e) => e.isOrphan).map((e) => e.entityId);
    const supabase = await createClient();

    // Step 1 — CRITICAL: Reset book_data.illustration.{characters, sections}.
    // Runs FIRST so that a silent failure aborts before any destructive op.
    // Verifies the post-write state by re-reading book_data and comparing,
    // since a wedged supabase client can return success without persisting.
    try {
      const bookDataRepo = createBookDataRepository(supabase);

      // Capture pre-write counts for diagnostic logging
      const preBookData = (await bookDataRepo.readBookData(bookId)).bookData;
      const preIllustration = (preBookData.illustration as Record<string, unknown>) || {};
      const preCharsCount = Array.isArray(preIllustration.characters)
        ? (preIllustration.characters as unknown[]).length
        : 0;
      const preSectionsCount = Object.keys(
        (preIllustration.sections as Record<string, unknown>) || {}
      ).length;

      logger.info('Pre-reset illustration state', {
        context,
        metadata: { bookId, preCharsCount, preSectionsCount },
      });

      await bookDataRepo.updateBookData(bookId, (current) => {
        const illustration = (current.illustration as Record<string, unknown>) || {};
        const book = (current.book as Record<string, unknown>) || {};
        // Drop `whiteboardStoryConfig` from `book.*` — keeping it would leave
        // the whiteboard page-bootstrap gate in `bookHasStoryConfig=true`
        // territory while sections/illustration are empty, which falls
        // through all four "ready" branches → infinite "Whiteboard wird
        // vorbereitet" ("preparing whiteboard") spinner if the user opens the page outside a fresh
        // regenerate flow. The pipeline rewrites this config a few seconds
        // later anyway.
        const { whiteboardStoryConfig: _drop, ...bookWithoutConfig } = book as {
          whiteboardStoryConfig?: unknown;
          [key: string]: unknown;
        };
        void _drop;
        return {
          ...current,
          book: bookWithoutConfig,
          illustration: {
            ...illustration,
            characters: [],
            sections: {},
          },
        };
      });

      // Verify the write actually landed. If RLS silently filters the row,
      // updateBookData returns without throwing but characters stays stale.
      const postBookData = (await bookDataRepo.readBookData(bookId)).bookData;
      const postIllustration = (postBookData.illustration as Record<string, unknown>) || {};
      const postCharsCount = Array.isArray(postIllustration.characters)
        ? (postIllustration.characters as unknown[]).length
        : -1;
      const postSectionsCount = Object.keys(
        (postIllustration.sections as Record<string, unknown>) || {}
      ).length;

      if (postCharsCount !== 0 || postSectionsCount !== 0) {
        throw new Error(
          `Post-write verification failed: characters.length=${postCharsCount}, ` +
            `sections.keys=${postSectionsCount} (expected 0/0). ` +
            `Pre-write was ${preCharsCount}/${preSectionsCount}.`
        );
      }

      resetCharacters = true;
      resetSections = true;
      logger.info('Reset book_data.illustration.{characters, sections}', {
        context,
        metadata: {
          bookId,
          preCharsCount,
          preSectionsCount,
          postCharsCount,
          postSectionsCount,
        },
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      errors.push(`FATAL: Failed to reset book_data.illustration: ${msg}`);
      logger.error(
        'FATAL: Failed to reset illustration during regeneration cleanup — aborting before destructive ops',
        { context, metadata: { bookId, error: msg } }
      );
      // Abort early: don't delete sections/pivots/entities if the overlay
      // reset failed, otherwise the Advanced Mode would render stale slots
      // whose entityIds point at deleted rows.
      return {
        success: false,
        deleted: { pivots: 0, orphanEntities: 0, sections: 0, exportJobs: 0 },
        reset: { illustrationCharacters: false, illustrationSections: false },
        errors,
      };
    }

    // Step 2: Delete export-job DB rows for the book.
    // GDrive files are user-owned and intentionally retained.
    try {
      const { count, error } = await supabase
        .from('sys_jobs_export')
        .delete({ count: 'exact' })
        .eq('book_id', bookId);
      if (error) throw error;
      exportJobsDeleted = count || 0;
      logger.info('Deleted export job rows for book', {
        context,
        metadata: { bookId, count: exportJobsDeleted },
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      errors.push(`Failed to delete export jobs: ${msg}`);
      logger.error('Failed to delete export jobs during regeneration cleanup', {
        context,
        metadata: { bookId, error: msg },
      });
    }

    // Step 3: Delete book sections.
    // The repository wraps `.delete()` without `{ count: 'exact' }`, so its
    // returned count is unreliable (PostgREST omits the count header by
    // default). Use the pre-check value as the authoritative deletion count
    // — `check.willDelete.bookSections` was queried in the same transaction
    // window and the repo throws on real failure.
    try {
      const sectionRepo = createBookSectionRepository();
      await sectionRepo.deleteByBookId(bookId);
      sectionsDeleted = check.willDelete.bookSections;
      logger.info('Deleted sections for book', {
        context,
        metadata: { bookId, count: sectionsDeleted },
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      errors.push(`Failed to delete sections: ${msg}`);
      logger.error('Failed to delete sections during regeneration cleanup', {
        context,
        metadata: { bookId, error: msg },
      });
    }

    // Step 4: Delete book-entity pivots.
    // Same caveat as Step 3 — repo's count is null without `{ count: 'exact' }`,
    // so we use the pre-check count.
    try {
      const bookEntityRepo = createBookEntityRepository();
      await bookEntityRepo.deleteByBookId(bookId);
      pivotsDeleted = check.willDelete.bookEntityPivots;
      logger.info('Deleted book-entity pivots for book', {
        context,
        metadata: { bookId, count: pivotsDeleted },
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      errors.push(`Failed to delete book-entity pivots: ${msg}`);
      logger.error('Failed to delete pivots during regeneration cleanup', {
        context,
        metadata: { bookId, error: msg },
      });
    }

    // Step 5: Delete orphan entities (those with no remaining pivots).
    // Defensive: filter by user_id even though id-list is already scoped.
    if (orphanIds.length > 0) {
      try {
        const { count, error } = await supabase
          .from('cnt_entities')
          .delete({ count: 'exact' })
          .in('id', orphanIds)
          .eq('user_id', userId);
        if (error) throw error;
        orphanEntitiesDeleted = count || 0;
        logger.info('Deleted orphan entities', {
          context,
          metadata: { bookId, count: orphanEntitiesDeleted, orphanIds },
        });
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Unknown error';
        errors.push(`Failed to delete orphan entities: ${msg}`);
        logger.error('Failed to delete orphan entities during regeneration cleanup', {
          context,
          metadata: { bookId, error: msg },
        });
      }
    }

    // Step 6: Delete `sys_jobs_llm` + `sys_jobs_pipeline` rows for the book.
    // Critical for correctness: `useIllustrationExport.ts` has an orphan-job-
    // resume effect that, when the user opens the Export Studio, looks up the
    // latest `sys_jobs_llm` by `book_id + use_case='illustration-extract-
    // characters'` and — if `status='completed'` — calls
    // `saveIllustrationData({ characters: lastJob.result_data.characters })`,
    // writing the cached characters back into `book_data.illustration`.
    // After regenerate, those cached results carry the OLD entityIds from
    // entity rows we just orphan-deleted. Without removing the LLM-job rows,
    // the resume effect resurrects the stale overlay → entity-id lookup
    // fails → "nameless slots". Symmetric: `sys_jobs_pipeline` rows similarly
    // point at obsolete state — wipe them too.
    //
    // RLS NOTE: `sys_jobs_llm` and `sys_jobs_pipeline` only have
    // `*_select_own` policies — there is no policy authorizing DELETE for the
    // authenticated role. With the user's SSR client this returns
    // `{ count: 0, error: null }` (silent RLS-filter), so the delete is a
    // no-op and the resume effect keeps resurrecting stale state. We use
    // the admin (service-role) client here to bypass RLS. This is safe
    // because we've already verified `cnt_books.user_id = userId` at the
    // start of the cleanup (the auth gate in the route + the dependency
    // check), and we filter by `book_id` which is the user's own book.
    try {
      const admin = getAdminClient();
      // SEQUENTIAL — not Promise.all. The two tables have cross-references
      // (pipeline children → LLM jobs via parent_pipeline_id). Parallel
      // deletes acquire locks in different orders → "deadlock detected"
      // (Postgres rolls one back). Pipeline first because LLM-job rows
      // typically reference pipeline rows, not the other way around.
      const { count: pipelineCount, error: pipelineErr } = await admin
        .from('sys_jobs_pipeline')
        .delete({ count: 'exact' })
        .eq('book_id', bookId);
      if (pipelineErr) throw pipelineErr;

      const { count: llmCount, error: llmErr } = await admin
        .from('sys_jobs_llm')
        .delete({ count: 'exact' })
        .eq('book_id', bookId);
      if (llmErr) throw llmErr;

      logger.info('Deleted stale LLM + pipeline job rows for book', {
        context,
        metadata: { bookId, llmJobs: llmCount || 0, pipelineJobs: pipelineCount || 0 },
      });
    } catch (error) {
      // Extract a useful message from PostgrestError or thrown Error
      const msg =
        error instanceof Error
          ? error.message
          : typeof error === 'object' && error !== null && 'message' in error
            ? String((error as { message: unknown }).message)
            : JSON.stringify(error);
      errors.push(`Failed to delete LLM / pipeline jobs: ${msg}`);
      logger.error('Failed to delete LLM / pipeline jobs during regeneration cleanup', {
        context,
        metadata: { bookId, error: msg, raw: JSON.stringify(error) },
      });
    }

    const success = errors.length === 0;
    logger.info('Regeneration cleanup completed', {
      context,
      metadata: {
        bookId,
        success,
        pivotsDeleted,
        orphanEntitiesDeleted,
        sectionsDeleted,
        exportJobsDeleted,
        errors: errors.length,
      },
    });

    return {
      success,
      deleted: {
        pivots: pivotsDeleted,
        orphanEntities: orphanEntitiesDeleted,
        sections: sectionsDeleted,
        exportJobs: exportJobsDeleted,
      },
      reset: {
        illustrationCharacters: resetCharacters,
        illustrationSections: resetSections,
      },
      errors,
    };
  }
}
