# Storage Architecture

How user-content URLs are produced, served, and routed across browser ↔ Scribomate (Railway) ↔ Google Drive after the **Phase 2 re-egress refactor (2026-04)**.

**When to read this:** working on URL builders for exports (`buildMediaRef`, `buildDownloadUrl`, `fetchInternalProxy`), the GDrive adapter, the internal-proxy route, cache policies, or anything that touches `metadata.storage` on `sys_jobs_export`.

---

## Why this exists

User content (PDFs, MP3s, MP4s, generated images) lives in the user's own Google Drive — Scribomate has OAuth access via the user's consent. Three different consumption patterns each demand a different data path. Conflating them produces unbounded Railway egress.

| Pattern | Path | Railway egress |
|---|---|---|
| **Browser streaming / display** (`<audio>`, `<video>`, `<img>`) | Browser → Google Drive API directly, with user OAuth token | **Zero** |
| **User Save-As download** (PDF / MP3 / MP4) | Browser → Google Drive direct download URL, auth via Google session cookie | **Zero** |
| **Server-internal fetch** (book-audio merge, story-video render) | Server → `/api/storage/internal-proxy` → Google Drive | Server-only, never browser |

---

## The single source of truth

**`metadata.storage` JSONB on `sys_jobs_export`.**

The `file_url` column is **deprecated** and is `null` for new completed jobs. Old rows still have it; never read it for URL purposes. The soft-delete signal lives in `metadata.deleted = true` (no longer `file_url IS NULL`).

Read filters use:

```sql
.or('metadata->>deleted.is.null,metadata->>deleted.neq.true')
```

---

## The three replacement builders

Phase 2 (2026-04) removed `buildFileUrl(job, intent)` entirely along with the `'stream' | 'view' | 'download'` intent enum. The file `src/lib/services/exports/buildFileUrl.ts` only keeps the shared `JobRowForUrl` type. **Don't reintroduce it.**

### 1. `buildMediaRef(job, exportType)`

Located in `src/lib/services/exports/buildMediaRef.ts`.

Server returns a typed `MediaRef`:

```typescript
{ kind: 'gdrive', fileId, mimeType, cachePolicy }
```

Browser-side, `useGDriveMedia(mediaRef)` (in `src/lib/hooks/media/useGDriveMedia.ts`):

1. Fetches the blob **directly from the Google Drive API** with the user's OAuth token (`useGDriveToken`).
2. Caches via `blobCache`.
3. Returns a `blob:` URL.

Wrapper components: `<GDriveImage>` / `<GDriveAudio>` / `<GDriveVideo>`.

**Use this for any `<audio>` / `<video>` / `<img>` source.**

### 2. `buildDownloadUrl(job)`

Located in `src/lib/services/exports/buildDownloadUrl.ts`.

Returns:

```
https://drive.google.com/uc?id=…&export=download
```

For user-initiated Save-As. Browser hits Google directly, no Railway involvement.

### 3. `fetchInternalProxy(buildInternalProxyUrl(fileId))`

Located in `src/lib/storage/internalProxyUrl.ts`.

**Server-only path.** Hits `/api/storage/internal-proxy` with `X-Internal-Proxy-Secret` header. Used by `bookAudioMerge.service.ts`, `storyVideoRender.service.ts`, etc. for server-internal asset fetches.

**Client code MUST NOT import this** — `INTERNAL_PROXY_SECRET` is server-only.

---

## Adapter

`GoogleDriveStorageAdapter` (`src/lib/storage/gdrive-adapter.ts`):

- Only `getDownloadUrl` survives from the intent-era methods. `getStreamUrl` / `getViewUrl` are **gone**.
- Constructor takes `StorageAdapterConfig` — env reads happen exclusively in `readStorageConfig()` (`src/lib/storage/config.ts`). No scattered `process.env` reads in adapters or storage services anymore.

### Provider selection

`readStorageConfig().provider` is the only source for where new files go. Unset or blank `NEXT_PUBLIC_STORAGE_PROVIDER` ⇒ `google_drive`; `supabase` (backend removed, GDS02) or any unknown value throws `StorageConfigError` with the variable name and the fix — at the boundary (export orchestrator, `resolveStorageAuth`, upload routes), before credits are reserved. Never read the variable or fall back to `'supabase'` anywhere else; `tests/unit/ci/storage-provider-single-source.test.ts` fails on both. Stored refs keep their own `provider` (legacy rows may say `supabase`) — use `ref.provider`, not the env.

A user without a usable Drive token gets `403` + `X-GDrive-Reconnect: required` (raises the global reconnect modal via `apiFetch`): `errors.gdriveReconnectRequired()` in `ExportJobOrchestrator`, `gdriveReconnectRequiredFlat()` in the upload routes whose bodies are `{ error: string }`.

```typescript
interface StorageAdapter {
  uploadFile(file, options): Promise<StorageReference>;
  getDownloadUrl(ref): Promise<string>;  // only direct-Google URL survives
  deleteFile(ref, authToken?): Promise<void>;
  fileExists(ref, authToken?): Promise<boolean>;
}
```

---

## Cache policy

Lives in `src/lib/storage/cachePolicy.config.ts`:

- `CACHE_POLICIES` map — typed via `satisfies Record<ExportType, CachePolicy>`
- `policyToCacheControl` helper

Adding a new `ExportType` → TS forces a policy entry via the `satisfies` constraint.

The cache policy is attached to the `MediaRef` and used by `useGDriveMedia`'s blob cache.

---

## Code shape

| Concern | Location |
|---|---|
| MediaRef builder (browser display) | `src/lib/services/exports/buildMediaRef.ts` |
| Download URL builder (Save-As) | `src/lib/services/exports/buildDownloadUrl.ts` |
| Internal proxy fetch (server) | `src/lib/storage/internalProxyUrl.ts` |
| Internal proxy route | `src/app/api/storage/internal-proxy/route.ts` |
| Adapter | `src/lib/storage/gdrive-adapter.ts` |
| Adapter config + provider (env injection) | `src/lib/storage/config.ts` → `readStorageConfig()` |
| Factory | `src/lib/storage/index.ts` → `getStorageProvider()` |
| Cache policy table | `src/lib/storage/cachePolicy.config.ts` |
| Storage ref helpers | `src/lib/services/exports/storageMetadataHelpers.ts` |
| Browser hook | `src/lib/hooks/media/useGDriveMedia.ts` |
| Browser components | `<GDriveImage>` / `<GDriveAudio>` / `<GDriveVideo>` |
| Shared type | `src/lib/services/exports/buildFileUrl.ts` (only `JobRowForUrl` left) |

---

## Trust boundaries

| Path | OAuth token visibility | Risk profile |
|---|---|---|
| **Browser display** (`useGDriveMedia`) | User's own OAuth token, browser-side | Token never goes through Railway — direct browser ↔ Google API |
| **User download** (`buildDownloadUrl`) | None — uses user's Google session cookie | Token never crosses the wire to a third party. Downside: signed-out / Incognito browsers see Google's login page |
| **Server-internal** (`fetchInternalProxy`) | Server-side OAuth (Railway has refresh token) | Standard server-side OAuth. Secret-locked endpoint with `X-Internal-Proxy-Secret` header |

---

## Forbidden patterns

- **Hardcoded `/api/storage/proxy?…` strings.** Route was renamed to `/api/storage/internal-proxy` and secret-locked.
- **Browser-side `fetch('/api/storage/internal-proxy?…')`.** Won't have the secret header — will return 401.
- **Reading `job.fileUrl` for URL construction.** The column is deprecated; URLs come from `metadata.storage`.

---

## Edge cases

### Pre-2026-02 jobs (legacy orphans)

Jobs from before February 2026 have no `metadata.storage` and dead Supabase signed URLs. `buildMediaRef` and `buildDownloadUrl` both return `null` — UI should show "Export not available, please regenerate". Not migrating these (test data per user decision).

### Download path in Incognito / signed-out Google session

Acceptable trade-off — alternative would have been burning Railway egress on every download. User opens link, Google shows login prompt, user logs in or opens in standard browser tab.

---

## Open known bug

**`/api/storage/internal-proxy` 401 in story-video render.**

Mysterious interceptor blocks the request with 401 BEFORE the route handler runs. May be related to header-stripping in middleware — the `X-Internal-Proxy-Secret` header appears to be dropped before reaching the route.

Working theory: Next.js middleware or a Remotion rendering quirk. Needs deeper debugging.

---

## What changed (refactor history)

### Phase 1 (Feb 2026) — initial GDrive migration

- `metadata.storage` introduced as canonical storage reference.
- `file_url` set to `null` on new completed jobs.
- Three intent-named adapter methods: `getStreamUrl` / `getViewUrl` / `getDownloadUrl`.
- Cache-Control derived from typed map keyed by `ExportType`.

### Phase 2 (April 2026) — re-egress refactor

- `buildFileUrl(job, intent)` and `intentForExportType` helper **removed**. Replaced by three dedicated builders.
- `getStreamUrl` / `getViewUrl` removed from adapter. Only `getDownloadUrl` survives.
- Browser-side blob fetching via direct Google Drive API (`useGDriveMedia`) — eliminates Railway egress for streaming.
- `/api/storage/proxy` renamed to `/api/storage/internal-proxy` and secret-locked. No browser-side consumer remains.

---

## Future cleanup

- **Drop the `file_url` column.** Currently kept null on new writes for backward-compat. Migrate the few remaining direct DB inserts (media uploads) to omit it entirely, then drop the column.
- **Legacy January 2026 orphan rows** — no storage ref, dead Supabase signed URLs in `file_url`. Could be deleted entirely once UI stops surfacing them.
- **Fix the internal-proxy 401 interceptor** for story-video render flow.
