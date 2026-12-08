/**
 * Export Storage Service
 *
 * Centralized service for export file storage operations.
 * Single source of truth for storage paths and cleanup logic.
 *
 * Handles:
 * - Path generation for all export types
 * - Deletion for individual jobs, books, and users
 * - Batch cleanup for expired exports
 *
 * @since Storage Cleanup Feature v1.0
 */

import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';
import type { ExportType } from '@/lib/config/exports.config';
import { logger } from '@/lib/logging';
import { getStorageProvider } from '@/lib/storage';
import { getStorageRef } from './storageMetadataHelpers';
import type { ExportJobMetadata } from './exportJobMetadata.types';
// Note: getAuthTokenFromMetadata was removed — tokens are now in user_profiles, not job metadata.
// The GDrive deletion path is always skipped via skipGDriveFiles (GDS01), so no auth token needed.

/**
 * Export job data needed for storage operations
 */
export interface ExportJobInfo {
  id: string;
  user_id: string;
  book_id: string;
  section_id: string | null;
  export_type: ExportType;
}

/**
 * Storage path result
 */
export interface StoragePath {
  bucket: string;
  path: string;
}

/**
 * Deletion result
 */
export interface DeletionResult {
  deleted: number;
  errors: string[];
}

/**
 * Export Storage Service Class
 *
 * Provides centralized storage path resolution and deletion logic
 * for all export types (pdf, section-audio, book-audio).
 */
export class ExportStorageService {
  private static instance: ExportStorageService;

  private constructor() {}

  /**
   * Get singleton instance
   */
  static getInstance(): ExportStorageService {
    if (!ExportStorageService.instance) {
      ExportStorageService.instance = new ExportStorageService();
    }
    return ExportStorageService.instance;
  }

  /**
   * Create Supabase client with service role key (bypasses RLS)
   */
  private createServiceClient() {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error('Missing Supabase environment variables');
    }

    return createClient<Database>(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    });
  }

  // REMOVED: getStoragePath() - Adapter handles path logic internally (GDSA-04)

  /**
   * Delete storage file for a single export job
   *
   * Uses storage adapter to delete files from Supabase or Google Drive.
   *
   * @param job - Export job info
   * @param options.skipGDriveFiles - If true, skip deletion of GDrive files (user-owned)
   * @returns true if deleted/skipped or file didn't exist, false on error
   */
  async deleteForJob(
    job: ExportJobInfo,
    options?: { skipGDriveFiles?: boolean }
  ): Promise<boolean> {
    try {
      const supabase = this.createServiceClient();

      // Fetch job metadata
      const { data: jobData, error: fetchError } = await supabase
        .from('sys_jobs_export')
        .select('metadata')
        .eq('id', job.id)
        .single();

      if (fetchError || !jobData) {
        logger.warn('[ExportStorageService] Could not fetch job metadata', {
          context: 'ExportStorageService.deleteForJob',
          metadata: { job_id: job.id },
        });
        return false;
      }

      // Get storage reference from metadata
      const ref = getStorageRef(jobData.metadata as ExportJobMetadata | null);

      if (!ref) {
        logger.warn('[ExportStorageService] No storage ref in metadata', {
          context: 'ExportStorageService.deleteForJob',
          metadata: { job_id: job.id },
        });
        // Legacy job without storage metadata - skip deletion
        return false;
      }

      // Skip GDrive file deletion — files are user-owned (GDS01)
      if (options?.skipGDriveFiles && ref.provider === 'google_drive') {
        logger.info('[ExportStorageService] Skipping GDrive file deletion (user-owned)', {
          context: 'ExportStorageService.deleteForJob',
          metadata: { job_id: job.id, provider: ref.provider },
        });
        return true;
      }

      // Delete via adapter (only reachable for non-GDrive providers since skipGDriveFiles is always true)
      const adapter = getStorageProvider(ref.provider);
      await adapter.deleteFile(ref);

      logger.info('[ExportStorageService] File deleted successfully', {
        context: 'ExportStorageService.deleteForJob',
        metadata: { job_id: job.id, provider: ref.provider },
      });

      return true;
    } catch (error) {
      logger.error('[ExportStorageService] Delete failed', {
        context: 'ExportStorageService.deleteForJob',
        metadata: { job_id: job.id },
        error: String(error),
      });
      return false;
    }
  }

  /**
   * Delete all export storage files for a book
   *
   * Used when a book is deleted. Queries sys_jobs_export for all
   * jobs belonging to the book and deletes their storage files.
   *
   * @param bookId - UUID of the book
   * @param userId - UUID of the user (for path construction)
   * @returns DeletionResult with count and errors
   */
  async deleteAllForBook(bookId: string, userId: string): Promise<DeletionResult> {
    const supabase = this.createServiceClient();
    const errors: string[] = [];
    let deleted = 0;

    logger.info('Starting export storage cleanup for book', {
      context: 'ExportStorageService.deleteAllForBook',
      metadata: { bookId, userId },
    });

    try {
      // Fetch all export jobs for this book
      const { data: jobs, error: fetchError } = await supabase
        .from('sys_jobs_export')
        .select('id, user_id, book_id, section_id, export_type')
        .eq('book_id', bookId);

      if (fetchError) {
        errors.push(`Failed to fetch export jobs: ${fetchError.message}`);
        logger.error('Failed to fetch export jobs for book cleanup', {
          context: 'ExportStorageService.deleteAllForBook',
          metadata: { bookId, error: fetchError.message },
        });
        return { deleted: 0, errors };
      }

      if (!jobs || jobs.length === 0) {
        logger.debug('No export jobs found for book', {
          context: 'ExportStorageService.deleteAllForBook',
          metadata: { bookId },
        });
        return { deleted: 0, errors };
      }

      // Delete storage files for each job
      for (const job of jobs) {
        const success = await this.deleteForJob(job as ExportJobInfo, { skipGDriveFiles: true });
        if (success) {
          deleted++;
        }
      }

      logger.info('Completed export storage cleanup for book', {
        context: 'ExportStorageService.deleteAllForBook',
        metadata: { bookId, totalJobs: jobs.length, deleted },
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      errors.push(`Unexpected error during book cleanup: ${errorMessage}`);
      logger.error('Unexpected error during book export cleanup', {
        context: 'ExportStorageService.deleteAllForBook',
        metadata: { bookId, error: errorMessage },
      });
    }

    return { deleted, errors };
  }

  /**
   * Delete all export storage files for a section
   *
   * Used when a section is deleted. Queries sys_jobs_export for all
   * jobs belonging to the section and deletes their storage files.
   *
   * Note: This should be called BEFORE the section deletion triggers CASCADE.
   *
   * @param sectionId - UUID of the section
   * @param bookId - UUID of the book (for logging)
   * @param userId - UUID of the user (for logging)
   * @returns DeletionResult with count and errors
   */
  async deleteAllForSection(
    sectionId: string,
    bookId: string,
    userId: string
  ): Promise<DeletionResult> {
    const supabase = this.createServiceClient();
    const errors: string[] = [];
    let deleted = 0;

    logger.info('Starting export storage cleanup for section', {
      context: 'ExportStorageService.deleteAllForSection',
      metadata: { sectionId, bookId, userId },
    });

    try {
      // Fetch all export jobs for this section
      const { data: jobs, error: fetchError } = await supabase
        .from('sys_jobs_export')
        .select('id, user_id, book_id, section_id, export_type')
        .eq('section_id', sectionId);

      if (fetchError) {
        errors.push(`Failed to fetch export jobs: ${fetchError.message}`);
        logger.error('Failed to fetch export jobs for section cleanup', {
          context: 'ExportStorageService.deleteAllForSection',
          metadata: { sectionId, error: fetchError.message },
        });
        return { deleted: 0, errors };
      }

      if (!jobs || jobs.length === 0) {
        logger.debug('No export jobs found for section', {
          context: 'ExportStorageService.deleteAllForSection',
          metadata: { sectionId },
        });
        return { deleted: 0, errors };
      }

      // Delete storage files for each job
      for (const job of jobs) {
        const success = await this.deleteForJob(job as ExportJobInfo, { skipGDriveFiles: true });
        if (success) {
          deleted++;
        }
      }

      logger.info('Completed export storage cleanup for section', {
        context: 'ExportStorageService.deleteAllForSection',
        metadata: { sectionId, totalJobs: jobs.length, deleted },
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      errors.push(`Unexpected error during section cleanup: ${errorMessage}`);
      logger.error('Unexpected error during section export cleanup', {
        context: 'ExportStorageService.deleteAllForSection',
        metadata: { sectionId, error: errorMessage },
      });
    }

    return { deleted, errors };
  }

  /**
   * Delete all export storage files for a user
   *
   * Used when a user account is deleted. Queries sys_jobs_export for all
   * jobs belonging to the user and deletes their storage files.
   *
   * Note: This should be called BEFORE deleting the DB records (CASCADE).
   *
   * @param userId - UUID of the user
   * @returns DeletionResult with count and errors
   */
  async deleteAllForUser(userId: string): Promise<DeletionResult> {
    const supabase = this.createServiceClient();
    const errors: string[] = [];
    let deleted = 0;

    logger.info('Starting export storage cleanup for user', {
      context: 'ExportStorageService.deleteAllForUser',
      metadata: { userId },
    });

    try {
      // Fetch all export jobs for this user
      const { data: jobs, error: fetchError } = await supabase
        .from('sys_jobs_export')
        .select('id, user_id, book_id, section_id, export_type')
        .eq('user_id', userId);

      if (fetchError) {
        errors.push(`Failed to fetch export jobs: ${fetchError.message}`);
        logger.error('Failed to fetch export jobs for user cleanup', {
          context: 'ExportStorageService.deleteAllForUser',
          metadata: { userId, error: fetchError.message },
        });
        return { deleted: 0, errors };
      }

      if (!jobs || jobs.length === 0) {
        logger.debug('No export jobs found for user', {
          context: 'ExportStorageService.deleteAllForUser',
          metadata: { userId },
        });
        return { deleted: 0, errors };
      }

      // Delete storage files for each job
      for (const job of jobs) {
        const success = await this.deleteForJob(job as ExportJobInfo, { skipGDriveFiles: true });
        if (success) {
          deleted++;
        }
      }

      logger.info('Completed export storage cleanup for user', {
        context: 'ExportStorageService.deleteAllForUser',
        metadata: { userId, totalJobs: jobs.length, deleted },
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      errors.push(`Unexpected error during user cleanup: ${errorMessage}`);
      logger.error('Unexpected error during user export cleanup', {
        context: 'ExportStorageService.deleteAllForUser',
        metadata: { userId, error: errorMessage },
      });
    }

    return { deleted, errors };
  }

  // REMOVED: deleteExpiredExports() — GDrive files are user-owned, no auto-expiration needed (GDS01)
}

// Export singleton instance
export const exportStorageService = ExportStorageService.getInstance();
