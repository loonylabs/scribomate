/**
 * TTI Service Wrapper
 *
 * Provides a wrapper around @loonylabs/tti-middleware for image generation.
 * Handles provider initialization, image generation, and storage operations.
 *
 * Features:
 * - Singleton service pattern
 * - Google Cloud provider with region rotation (EU preferred, global fallback)
 * - Character consistency via reference images
 * - Automatic retry for rate limits with region rotation on 429
 * - Storage upload with signed URL generation
 *
 * @see Story TTI01: Infrastructure
 */

import {
  TTIService,
  GoogleCloudTTIProvider,
  BflProvider,
  AzureFoundryProvider,
  TTIProvider,
  TTIDebugger,
  type TTIRequest,
  type TTIResponse,
  type RegionRotationConfig,
  type GoogleCloudRegion,
} from '@loonylabs/tti-middleware';
import * as path from 'path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';
import {
  type TTIGenerationRequest,
  type TTIGenerationResult,
} from '@/shared/types/tti.types';
import { TTIOperationError } from '@/shared/types/tti.helpers';
import { logger } from '@/lib/logging';
import { getStorageProvider, withRetry, StorageAdapterError, getUserFriendlyErrorMessage } from '@/lib/storage';
import { readStorageConfig } from '@/lib/storage/config';
import { getTTIRegionRotation, getDefaultTTIRegion } from './ttiModelPricing';
import { findJobByStoragePath, resolveJobImageFileId } from '@/lib/services/exports/exportJobLookup';

/** Callback for token refresh on AUTH_EXPIRED during storage upload */
export type OnAuthExpiredCallback = () => Promise<string | null>;

// REMOVED: TTI_STORAGE_BUCKET — Supabase export buckets removed (GDS02). All storage via Google Drive.

/** Default model for TTI generation */
const TTI_DEFAULT_MODEL = 'gemini-flash-image';

/** Default primary region (used when DB config has no regions) */
const TTI_DEFAULT_PRIMARY_REGION = 'europe-west4';

/** Signed URL validity in seconds (1 hour) */
const SIGNED_URL_EXPIRY = 3600;

// Singleton service instance
let ttiServiceInstance: TTIService | null = null;

/** Per-model region order tracking — rotated after successful generation */
const modelRegionOrders = new Map<string, GoogleCloudRegion[]>();

/** Reference to the RegionRotationConfig passed to the provider (mutated before each request) */
let regionRotationRef: RegionRotationConfig | null = null;

/** Original region order from DB — used as template for new models */
let originalRegions: GoogleCloudRegion[] = [];

/**
 * Maps middleware model IDs → owning provider. Built once at service init
 * from `service.listAllModels()`, so each provider's own model registry is
 * the single source of truth for routing (no hardcoded `flux-*` prefix).
 */
const modelProviderMap = new Map<string, TTIProvider>();

/** Reset singleton for testing. Not exported from index.ts. */
export function resetTTIServiceForTesting(): void {
  ttiServiceInstance = null;
  regionRotationRef = null;
  originalRegions = [];
  modelRegionOrders.clear();
  modelProviderMap.clear();
}

/**
 * Resolve the middleware provider that owns a given model ID.
 * Falls back to Google Cloud for unknown / unmapped models.
 */
function resolveProviderForModel(modelId: string): TTIProvider {
  return modelProviderMap.get(modelId) ?? TTIProvider.GOOGLE_CLOUD;
}

/**
 * Expose region rotation internals for unit testing.
 * Not exported from index.ts.
 */
export const _testRegionRotation = {
  applyModelRegionOrder: (modelId: string) => applyModelRegionOrder(modelId),
  rotateRegionToFront: (modelId: string, region: GoogleCloudRegion) => rotateRegionToFront(modelId, region),
  getModelRegionOrders: () => modelRegionOrders,
  getRegionRotationRef: () => regionRotationRef,
  /** Seed module state without going through loadRegionRotationConfig (needs DB) */
  seedState: (regions: GoogleCloudRegion[]) => {
    originalRegions = [...regions];
    const config = { regions: [...regions], fallback: 'us-central1', alwaysTryFallback: true } as RegionRotationConfig;
    regionRotationRef = config;
    return config;
  },
};

/**
 * Load region rotation config from cfg_models DB.
 *
 * Returns null when no active t2image row carries a regionRotation. That is the
 * normal state since the default image model moved to the EU multi-region
 * (migration 20261015220000): a multi-region endpoint is not rotated over single
 * regions, so there is nothing to load. The provider then pins the default
 * model's region (see getTTIService) — still no hardcoded region list.
 */
async function loadRegionRotationConfig(): Promise<RegionRotationConfig | null> {
  const supabase = createServiceClient();
  const dbConfig = await getTTIRegionRotation(supabase);

  if (!dbConfig) {
    return null;
  }

  logger.info('[TTI] Region rotation loaded from cfg_models', {
    context: 'TTIService',
    metadata: {
      regions: dbConfig.regions,
      fallback: dbConfig.fallback,
    },
  });

  const config = {
    regions: [...dbConfig.regions],
    fallback: dbConfig.fallback,
    alwaysTryFallback: dbConfig.alwaysTryFallback ?? true,
  } as RegionRotationConfig;

  regionRotationRef = config;
  originalRegions = [...dbConfig.regions] as GoogleCloudRegion[];

  return config;
}

/**
 * Set the shared regionRotation.regions array to the model-specific order.
 * Must be called before each service.generate() call.
 *
 * Safe because the middleware snapshots the regions array synchronously
 * at request start via [...rotation.regions].
 */
function applyModelRegionOrder(modelId: string): void {
  if (!regionRotationRef) return;

  if (!modelRegionOrders.has(modelId)) {
    modelRegionOrders.set(modelId, [...originalRegions]);
  }

  const modelOrder = modelRegionOrders.get(modelId)!;
  regionRotationRef.regions.length = 0;
  regionRotationRef.regions.push(...modelOrder);
}

/**
 * After successful generation, rotate the model's region list so the
 * successful region is at position 0.
 *
 * Uses rotation (not swap) to preserve relative order of remaining regions.
 * Example: [A, B, C, D, E] + success=C → [C, D, E, A, B]
 */
function rotateRegionToFront(modelId: string, successRegion: GoogleCloudRegion): void {
  const order = modelRegionOrders.get(modelId);
  if (!order) return;

  const idx = order.indexOf(successRegion);
  if (idx <= 0) return; // already at front or not found

  const rotated = [...order.slice(idx), ...order.slice(0, idx)];
  modelRegionOrders.set(modelId, rotated);

  logger.debug('[TTI] Region order rotated for model', {
    context: 'TTIService',
    metadata: { modelId, successRegion, newOrder: rotated },
  });
}

/**
 * Initialize and get the TTI service singleton.
 *
 * Async because region rotation config is loaded from cfg_models DB
 * on first call. Subsequent calls return the cached singleton.
 *
 * @returns Initialized TTI service
 * @throws Error if Google Cloud credentials are not configured
 */
export async function getTTIService(): Promise<TTIService> {
  if (!ttiServiceInstance) {
    ttiServiceInstance = new TTIService();

    // Configure TTI debug logging (analog to LLM middleware)
    // Enable via DEBUG_TTI_REQUESTS=true or automatically in development
    const isDevelopment = process.env.NODE_ENV === 'development';
    const debugEnabled =
      process.env.DEBUG_TTI_REQUESTS === 'true' || isDevelopment;

    if (debugEnabled) {
      TTIDebugger.configure({
        enabled: true,
        logsDir: path.join(process.cwd(), 'logs', 'tti', 'requests'),
        consoleLog: false, // We already have our own logger
      });
      logger.debug('[TTI] Debug logging enabled', {
        context: 'TTIService',
        metadata: { logsDir: TTIDebugger.getLogsDir() },
      });
    }

    // Region config from DB: a rotation if a row carries one, else the pinned
    // region of the default (standard-tier) model, e.g. 'eu'.
    const regionRotation = await loadRegionRotationConfig();
    const pinnedRegion = regionRotation ? null : await getDefaultTTIRegion(createServiceClient());
    const primaryRegion = (regionRotation?.regions[0] ?? pinnedRegion ?? TTI_DEFAULT_PRIMARY_REGION) as GoogleCloudRegion;

    // Register Google Cloud provider with DB-driven region config
    const provider = new GoogleCloudTTIProvider({
      projectId: process.env.GOOGLE_CLOUD_PROJECT!,
      region: primaryRegion,
      ...(regionRotation ? { regionRotation } : {}),
      // Credentials auto-detected from GOOGLE_APPLICATION_CREDENTIALS env var
    });

    ttiServiceInstance.registerProvider(provider);

    // Register Black Forest Labs (FLUX) provider — direct EU endpoint
    // (api.eu.bfl.ai). DEPRECATED in favour of Azure Foundry (see below): the
    // direct-BFL cfg_models rows are deactivated as of migration
    // 20260530120000, so this provider is dormant unless a 'bfl' t2image row is
    // re-activated. Kept (env-guarded) for easy rollback. BflProvider throws if
    // BFL_API_KEY is missing, so only register when configured.
    if (process.env.BFL_API_KEY) {
      ttiServiceInstance.registerProvider(new BflProvider());
      logger.info('[TTI] Black Forest Labs (FLUX) provider registered (dormant — superseded by Azure Foundry)', {
        context: 'TTIService',
        metadata: { endpoint: process.env.BFL_API_URL || 'https://api.eu.bfl.ai' },
      });
    }

    // Register Microsoft Foundry (Azure FLUX) provider — EU data residency via a
    // DataZoneStandard EU deployment under the Microsoft DPA. This is
    // the active FLUX path (cfg_models row 'flux-2-pro-azure', admin-only).
    // Credentials: dedicated AZURE_FOUNDRY_* with fallback to the existing
    // AZURE_OPENAI_* (same Foundry resource). Guarded — only register when both
    // endpoint and key are present (AzureFoundryProvider throws otherwise).
    const azureFoundryEndpoint =
      process.env.AZURE_FOUNDRY_ENDPOINT || process.env.AZURE_OPENAI_ENDPOINT;
    const azureFoundryKey =
      process.env.AZURE_FOUNDRY_API_KEY || process.env.AZURE_OPENAI_API_KEY;
    if (azureFoundryEndpoint && azureFoundryKey) {
      ttiServiceInstance.registerProvider(
        new AzureFoundryProvider({ endpoint: azureFoundryEndpoint, apiKey: azureFoundryKey })
      );
      logger.info('[TTI] Microsoft Foundry (Azure FLUX) provider registered', {
        context: 'TTIService',
        metadata: { endpoint: azureFoundryEndpoint },
      });
    }

    // Build model → provider routing map from each provider's own registry.
    // Used by generateImage to pick the right provider per request.
    modelProviderMap.clear();
    for (const { provider: providerName, models } of ttiServiceInstance.listAllModels()) {
      for (const model of models) {
        modelProviderMap.set(model.id, providerName);
      }
    }

    logger.info('[TTI] Service initialized', {
      context: 'TTIService',
      metadata: {
        primaryRegion,
        regionRotation: regionRotation?.regions ?? null,
        fallback: regionRotation?.fallback ?? null,
        project: process.env.GOOGLE_CLOUD_PROJECT,
        providers: ttiServiceInstance.getAvailableProviders(),
        routableModels: [...modelProviderMap.keys()],
      },
    });
  }

  return ttiServiceInstance;
}

/**
 * Create Supabase client with service role key (bypasses RLS)
 * Used for storage operations
 */
function createServiceClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new TTIOperationError(
      'Missing Supabase environment variables',
      'STORAGE_ERROR'
    );
  }

  return createClient<Database>(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });
}

/**
 * Generate an image using TTI middleware
 *
 * @param request - Generation request with prompt and style
 * @param userId - User ID for storage path
 * @param bookId - Book ID for storage path
 * @param subfolder - Optional subfolder within userId/bookId/ (e.g., 'characters/char-id')
 * @param storageBasePathOverride - Optional full storage base path override (e.g., 'userId/worlds/worldId/characters/entityId'). When set, bookId+subfolder are ignored for path building.
 * @param authToken - Optional Google OAuth token for Google Drive storage (GDSA-04)
 * @param onAuthExpired - Optional callback to refresh token on AUTH_EXPIRED during upload.
 *   When provided, the retry loop calls this to get a fresh token before retrying.
 * @returns Generation result with image data and storage info
 * @throws TTIOperationError on failure
 */
export async function generateImage(
  request: TTIGenerationRequest,
  userId: string,
  bookId: string,
  subfolder?: string,
  storageBasePathOverride?: string,
  authToken?: string,
  onAuthExpired?: OnAuthExpiredCallback
): Promise<TTIGenerationResult> {
  const service = await getTTIService();

  // Prepare TTI request
  const ttiRequest: TTIRequest = {
    prompt: request.prompt,
    model: request.model || TTI_DEFAULT_MODEL,
    aspectRatio: request.aspectRatio || '1:1',
    retry: {
      maxRetries: 8, // Increased from default 3 — Vertex quota limits need more headroom
      timeoutMs: 210000, // 3.5 min per attempt — Gemini image gen takes 2-3 min under load
      timeoutRetries: 1, // 2 total timeout attempts = up to 7 min worst case
      graceMs: 60000, // 60s grace after timeout — captures late-but-valid Vertex responses instead of discarding them
    },
    dry: request.dry, // Pass dry mode flag for development testing
  };

  // Add masking fields (inpainting mode — requires model: 'imagen-capability')
  if (request.baseImage) {
    ttiRequest.baseImage = request.baseImage;
    ttiRequest.maskImage = request.maskImage;
    if (request.editMode !== undefined) {
      ttiRequest.editMode = request.editMode;
    }
    if (request.maskDilation !== undefined) {
      ttiRequest.maskDilation = request.maskDilation;
    }
  }

  // Add reference images for character consistency (multi-character support)
  if (request.referenceImages?.length) {
    ttiRequest.referenceImages = request.referenceImages.map((ref) => ({
      base64: ref.base64,
      mimeType: ref.mimeType,
    }));

    // Only set subjectDescription if at least one reference has it (Template Mode)
    // If no subjectDescription is provided, use Raw Mode (index-based references in prompt)
    const descriptions = request.referenceImages
      .map((ref) => ref.subjectDescription)
      .filter((desc): desc is string => !!desc);

    if (descriptions.length > 0) {
      ttiRequest.subjectDescription = descriptions.join('; ');
    }
    // else: Raw Mode - subjectDescription intentionally omitted
  }

  try {
    const isDryRun = request.dry === true;
    const modelId = request.model || TTI_DEFAULT_MODEL;

    logger.info(`[TTI] Starting image generation${isDryRun ? ' (DRY RUN)' : ''}`, {
      context: 'TTIService.generateImage',
      metadata: {
        referenceImageCount: request.referenceImages?.length || 0,
        aspectRatio: request.aspectRatio || '1:1',
        dryRun: isDryRun,
      },
    });

    // Route to the provider that owns this model (Google Cloud / BFL).
    const provider = resolveProviderForModel(modelId);
    const isGoogleProvider = provider === TTIProvider.GOOGLE_CLOUD;

    // Region rotation is Google-Cloud-specific (Vertex regions). BFL uses a
    // single EU endpoint with no regions — skip rotation entirely for it.
    if (isGoogleProvider) {
      // Apply per-model region order before generating (middleware snapshots regions synchronously)
      applyModelRegionOrder(modelId);
    }

    // Generate image (or get placeholder in dry mode)
    const response: TTIResponse = await service.generate(ttiRequest, provider);

    // Rotate region list so the successful region is tried first next time
    if (isGoogleProvider && response.metadata.region) {
      rotateRegionToFront(modelId, response.metadata.region as GoogleCloudRegion);
    }

    if (!response.images[0]?.base64) {
      throw new TTIOperationError(
        'No image returned from TTI service',
        'PROVIDER_ERROR'
      );
    }

    const imageBase64 = response.images[0].base64;
    const mimeType = response.images[0].contentType || 'image/png';
    const extension = mimeType === 'image/jpeg' ? 'jpg' : 'png';

    // Generate unique filename
    const timestamp = Date.now();
    const filename = `${isDryRun ? 'dry_' : ''}${timestamp}.${extension}`;
    const storagePath = storageBasePathOverride
      ? `${storageBasePathOverride}/${filename}`
      : subfolder
        ? `${userId}/${bookId}/${subfolder}/${filename}`
        : `${userId}/${bookId}/${filename}`;

    // In dry mode: skip storage upload, return placeholder result
    if (isDryRun) {
      logger.info('[TTI] Dry run completed - skipping storage upload', {
        context: 'TTIService.generateImage',
        metadata: {
          storagePath,
          promptLength: request.prompt.length,
          prompt: request.prompt.substring(0, 500) + (request.prompt.length > 500 ? '...' : ''),
        },
      });

      return {
        imageBase64,
        mimeType,
        storagePath, // Placeholder path (not actually uploaded)
        signedUrl: `dry-run://placeholder/${storagePath}`, // Placeholder URL
        usage: {
          imagesGenerated: response.usage.imagesGenerated,
          modelId: response.usage.modelId,
        },
        billing: undefined, // No cost in dry mode
        dryRun: true,
      };
    }

    // Normal mode: Upload via Storage Adapter (GDSA-04)
    const buffer = Buffer.from(imageBase64, 'base64');

    // Determine storage provider
    const { provider: storageProvider } = readStorageConfig();
    const adapter = getStorageProvider(storageProvider);

    // Note: Token validity is ensured by getValidTokenWithLiveCheck() in caller
    // Google OAuth tokens are opaque (not JWTs), so we can't decode them for expiry checks
    if (storageProvider === 'google_drive' && !authToken) {
      throw new TTIOperationError(
        'Google Drive storage requires auth token',
        'AUTH_REQUIRED'
      );
    }

    // Mutable token reference: allows beforeRetry to update the token for the next attempt
    let currentAuthToken = authToken;

    // Upload via adapter with automatic retry (GDSA-06)
    // On AUTH_EXPIRED: beforeRetry refreshes the token so the next attempt uses a fresh one
    const storageRef = await withRetry(
      () =>
        adapter.uploadFile(buffer, {
          fileName: filename,
          folder: storagePath.substring(0, storagePath.lastIndexOf('/')), // Extract folder from full path
          mimeType,
          authToken: currentAuthToken,
        }),
      'TTI Image Upload',
      {},
      // beforeRetry: refresh token on AUTH_EXPIRED
      async (error) => {
        if (
          error instanceof StorageAdapterError &&
          error.code === 'AUTH_EXPIRED' &&
          onAuthExpired
        ) {
          const newToken = await onAuthExpired();
          if (newToken) {
            currentAuthToken = newToken;
            logger.info('[TTI] Auth token refreshed for upload retry', {
              context: 'TTIService.generateImage',
            });
          }
        }
      }
    );

    // TTI images are displayed via `<GDriveImage src={…}>` in the UI —
    // the component accepts a bare GDrive `fileId` and resolves to a blob
    // URL via `mediaRefFromProxyUrl`. Persist the bare ID to keep the
    // round-trip Railway-free.
    const signedUrl = storageRef.provider === 'google_drive' ? storageRef.fileId : '';

    logger.info('[TTI] Image generated and uploaded successfully', {
      context: 'TTIService.generateImage',
      metadata: {
        storagePath,
        mimeType,
        provider: storageRef.provider,
        duration: response.metadata.duration,
        model: response.metadata.model,
      },
    });

    return {
      imageBase64,
      mimeType,
      storagePath, // DEPRECATED: For backward compatibility
      signedUrl, // Still needed for direct display
      storageRef, // NEW: For metadata storage (GDSA-04)
      usage: {
        imagesGenerated: response.usage.imagesGenerated,
        modelId: response.usage.modelId,
      },
      billing: response.billing
        ? {
            cost: response.billing.cost,
            currency: response.billing.currency,
          }
        : undefined,
    };
  } catch (error) {
    // Re-throw TTIOperationError as-is
    if (error instanceof TTIOperationError) {
      throw error;
    }

    // Handle storage adapter errors with user-friendly messages (GDSA-06)
    if (error instanceof StorageAdapterError) {
      const friendlyMessage = getUserFriendlyErrorMessage(error);
      logger.error('[TTI] Storage upload failed', {
        context: 'TTIService.generateImage',
        metadata: { errorCode: error.code, provider: error.provider },
      });

      throw new TTIOperationError(friendlyMessage, 'STORAGE_ERROR', error);
    }

    // Wrap other errors
    const message = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[TTI] Image generation failed', {
      context: 'TTIService.generateImage',
      metadata: { error: message },
    });

    throw new TTIOperationError(
      `Image generation failed: ${message}`,
      'PROVIDER_ERROR',
      error instanceof Error ? error : undefined
    );
  }
}

/**
 * Get a permanent proxy URL for an existing image.
 *
 * GDrive proxy URLs don't expire, so "refreshing" means looking up the
 * GDrive fileId from sys_jobs_export and constructing the proxy URL.
 *
 * @param storagePath - Path to the image in storage
 * @param supabase - Supabase client for DB lookup
 * @param userId - User ID to scope the query
 * @returns Proxy URL or empty string if not found
 */
export async function refreshImageUrl(
  storagePath: string,
  supabase?: SupabaseClient<Database>,
  userId?: string
): Promise<string> {
  if (!supabase || !userId) {
    logger.warn('[TTI] refreshImageUrl called without supabase/userId — cannot resolve proxy URL', {
      context: 'TTIService.refreshImageUrl',
      metadata: { storagePath },
    });
    return '';
  }

  const job = await findJobByStoragePath(supabase, storagePath, userId);
  if (!job) {
    logger.warn('[TTI] No export job found for storagePath', {
      context: 'TTIService.refreshImageUrl',
      metadata: { storagePath },
    });
    return '';
  }

  // Returns the bare GDrive `fileId`. The client wraps it via
  // `<GDriveImage src={…}>` to render a blob URL — no Railway egress.
  return resolveJobImageFileId(job) ?? '';
}

/**
 * Delete an image from storage
 *
 * GDrive: user-owned files, intentionally not deleted (Story 1 decision).
 * Only DB references (sys_jobs_export) are cleaned up via EntityCascadeService.
 *
 * @param storagePath - Path to the image in storage
 */
export async function deleteImage(storagePath: string): Promise<void> {
  // GDrive files are user-owned — intentionally not deleted (GDS01 decision)
  logger.info('[TTI] deleteImage skipped — GDrive files are user-owned', {
    context: 'TTIService.deleteImage',
    metadata: { storagePath },
  });
}

/**
 * Delete all images for a book.
 *
 * GDrive: user-owned files, intentionally not deleted (Story 1 decision).
 * sys_jobs_export records are cleaned up via CASCADE or EntityCascadeService.
 */
export async function deleteAllImagesForBook(
  userId: string,
  bookId: string
): Promise<number> {
  // GDrive files are user-owned — intentionally not deleted (GDS01 decision)
  logger.info('[TTI] deleteAllImagesForBook skipped — GDrive files are user-owned', {
    context: 'TTIService.deleteAllImagesForBook',
    metadata: { userId, bookId },
  });
  return 0;
}

/**
 * Delete all images for a user (all books).
 *
 * GDrive: user-owned files, intentionally not deleted (Story 1 decision).
 * sys_jobs_export records are cleaned up via CASCADE or EntityCascadeService.
 */
export async function deleteAllImagesForUser(userId: string): Promise<number> {
  // GDrive files are user-owned — intentionally not deleted (GDS01 decision)
  logger.info('[TTI] deleteAllImagesForUser skipped — GDrive files are user-owned', {
    context: 'TTIService.deleteAllImagesForUser',
    metadata: { userId },
  });

  return 0;
}
