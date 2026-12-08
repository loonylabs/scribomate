// src/lib/storage/config.ts

/**
 * Providers new files can be written to.
 *
 * Only Google Drive: the Supabase export storage backend was removed (GDS02).
 * `StorageProvider` in `./types` still includes `'supabase'` because legacy
 * rows in `sys_jobs_export.metadata.storage` may carry it — that type describes
 * stored references, this one describes where writes go.
 */
export type WritableStorageProvider = 'google_drive';

/** Provider used when `NEXT_PUBLIC_STORAGE_PROVIDER` is unset or blank. */
export const DEFAULT_STORAGE_PROVIDER: WritableStorageProvider = 'google_drive';

/**
 * Configuration object injected into storage adapters.
 *
 * Centralizing this here keeps adapters pure (no `process.env` reads inside
 * adapter code) and makes them trivially testable — pass a config object,
 * no env mocking required.
 */
export interface StorageAdapterConfig {
  /**
   * Base URL of the Scribomate app, used for proxy-URL construction.
   * Local dev: `http://127.0.0.1:3000`. Production: `https://scribomate.ai`.
   */
  appBaseUrl: string;

  /**
   * Root folder name in user's Google Drive.
   * Production: `Scribomate`. Dev: `scribomate_dev`.
   */
  gdriveRootFolder: string;
}

/** Full storage configuration: adapter config plus the provider writes go to. */
export interface StorageConfig extends StorageAdapterConfig {
  /**
   * Provider new files are written to. Defaults to `google_drive` when
   * `NEXT_PUBLIC_STORAGE_PROVIDER` is unset; removed or unknown values throw.
   */
  provider: WritableStorageProvider;
}

/**
 * Thrown when the storage environment names a provider this build cannot write to.
 * Raised by `readStorageConfig()` — i.e. before any credits are reserved or any
 * generation runs — so a misconfigured deployment fails at the boundary with a
 * message that names the variable and the fix, not deep inside an adapter.
 */
export class StorageConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StorageConfigError';
  }
}

const DEFAULT_APP_BASE_URL = 'http://127.0.0.1:3000';
const DEFAULT_GDRIVE_ROOT_FOLDER = 'Scribomate';

function parseStorageProvider(raw: string | undefined): WritableStorageProvider {
  const value = raw?.trim();
  if (!value) return DEFAULT_STORAGE_PROVIDER;
  if (value === 'google_drive') return 'google_drive';
  if (value === 'supabase') {
    throw new StorageConfigError(
      'NEXT_PUBLIC_STORAGE_PROVIDER="supabase" is not supported: the Supabase storage ' +
        "backend was removed and generated files are stored in the user's Google Drive. " +
        'Unset the variable or set it to "google_drive".'
    );
  }
  throw new StorageConfigError(
    `NEXT_PUBLIC_STORAGE_PROVIDER="${value}" is not a known storage provider. ` +
      'The only supported value is "google_drive" (also the default when unset).'
  );
}

/**
 * Read storage configuration from environment variables.
 *
 * This is the single place in the storage subsystem that touches `process.env`,
 * and the only place in the codebase that reads `NEXT_PUBLIC_STORAGE_PROVIDER`
 * (enforced by `tests/unit/ci/storage-provider-single-source.test.ts`).
 * Adapters and helpers receive the resolved config via dependency injection.
 * Read on every call (no caching) so tests and env changes are honoured — note
 * that Next.js inlines `NEXT_PUBLIC_*` values that are set at `next build` into
 * server bundles too, so changing the provider needs a rebuild.
 *
 * @throws StorageConfigError when `NEXT_PUBLIC_STORAGE_PROVIDER` names a removed
 *   or unknown provider.
 */
export function readStorageConfig(): StorageConfig {
  return {
    appBaseUrl: process.env.NEXT_PUBLIC_APP_URL ?? DEFAULT_APP_BASE_URL,
    gdriveRootFolder: process.env.GDRIVE_ROOT_FOLDER ?? DEFAULT_GDRIVE_ROOT_FOLDER,
    provider: parseStorageProvider(process.env.NEXT_PUBLIC_STORAGE_PROVIDER),
  };
}
