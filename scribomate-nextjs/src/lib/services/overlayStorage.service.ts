/**
 * Overlay Storage Service
 *
 * Manages overlay effect images stored in the private 'overlay-effects' Supabase bucket.
 * Categories are defined by directory structure (sparkles/, stars/, confetti/, frames/).
 * Uses signed URLs (authenticated access only).
 */

import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';

export interface OverlayFile {
  /** File name (e.g., "sparkle-burst.png") */
  name: string;
  /** Category extracted from folder (e.g., "sparkles") */
  category: string;
  /** Signed URL to the overlay image */
  url: string;
  /** Storage path within bucket (e.g., "sparkles/sparkle-burst.png") */
  path: string;
  /** File size in bytes */
  size: number;
}

/**
 * Overlay Storage Service
 * Uses Supabase client with service role key to list files from private bucket.
 * Returns signed URLs (24h expiry) for authenticated access.
 */
export class OverlayStorageService {
  private supabase;
  private readonly bucketName = 'overlay-effects';

  constructor() {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error('Missing Supabase credentials for OverlayStorageService');
    }

    // Use service role key to list files (bypasses RLS)
    this.supabase = createClient<Database>(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    });
  }

  /**
   * List all overlay files from the overlay-effects bucket.
   * Recursively scans all folders and extracts category from file path.
   *
   * @returns Array of overlay files with metadata
   */
  async listOverlayFiles(): Promise<OverlayFile[]> {
    try {
      const overlayFiles: OverlayFile[] = [];

      // Step 1: List top-level folders (categories)
      const { data: topLevel, error: topError } = await this.supabase.storage
        .from(this.bucketName)
        .list('', {
          limit: 100,
        });

      if (topError) {
        console.error('[OverlayStorageService] Failed to list top-level:', topError);
        throw new Error(`Failed to list overlay categories: ${topError.message}`);
      }

      if (!topLevel || topLevel.length === 0) {
        console.warn('[OverlayStorageService] No files or folders found in bucket');
        return [];
      }

      // Step 2: Process each top-level item
      for (const item of topLevel) {
        // If it's a folder, list files inside
        if (!item.metadata) {
          const category = item.name;
          const { data: files, error: filesError } = await this.supabase.storage
            .from(this.bucketName)
            .list(category, {
              limit: 1000,
            });

          if (filesError) {
            console.error(`[OverlayStorageService] Failed to list files in ${category}:`, filesError);
            continue;
          }

          if (!files) continue;

          // Process files in this category
          for (const file of files) {
            // Skip directories and placeholder files
            if (
              !file.metadata ||
              !file.id ||
              file.name.endsWith('/') ||
              file.name === '.emptyFolderPlaceholder'
            ) {
              console.log('[OverlayStorageService] Skipping directory/placeholder:', file.name);
              continue;
            }

            const fullPath = `${category}/${file.name}`;
            const { data: signedUrlData, error: signedUrlError } = await this.supabase.storage
              .from(this.bucketName)
              .createSignedUrl(fullPath, 86400); // 24 hours

            if (signedUrlError || !signedUrlData?.signedUrl) {
              console.warn('[OverlayStorageService] Failed to generate signed URL for:', fullPath);
              continue;
            }

            overlayFiles.push({
              name: file.name,
              category,
              url: signedUrlData.signedUrl,
              path: fullPath,
              size: file.metadata.size || 0,
            });
          }
        } else {
          // It's a file at root level (uncategorized)
          const { data: signedUrlData, error: signedUrlError } = await this.supabase.storage
            .from(this.bucketName)
            .createSignedUrl(item.name, 86400); // 24 hours

          if (signedUrlError || !signedUrlData?.signedUrl) {
            console.warn('[OverlayStorageService] Failed to generate signed URL for:', item.name);
            continue;
          }

          overlayFiles.push({
            name: item.name,
            category: 'uncategorized',
            url: signedUrlData.signedUrl,
            path: item.name,
            size: item.metadata.size || 0,
          });
        }
      }

      console.log(`[OverlayStorageService] Found ${overlayFiles.length} overlay files`);
      return overlayFiles;
    } catch (error) {
      console.error('[OverlayStorageService] Unexpected error:', error);
      throw error;
    }
  }
}

/**
 * Singleton instance
 */
let overlayStorageService: OverlayStorageService | null = null;

/**
 * Get Overlay Storage Service singleton instance
 */
export function getOverlayStorageService(): OverlayStorageService {
  if (!overlayStorageService) {
    overlayStorageService = new OverlayStorageService();
  }
  return overlayStorageService;
}
