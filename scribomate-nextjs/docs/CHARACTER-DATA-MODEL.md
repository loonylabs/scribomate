# Character Data Model

Single source of truth for character metadata, with a 3-level override hierarchy for book-scope and variant-scope customization.

**When to read this:** working on character base data, book-overrides, character variants, illustration rendering, voice cast, or any of `cnt_entities` / `cnt_book_entities` / `book_data.illustration.characters`.

---

## Single source of truth

`cnt_entities` is the only canonical source for character metadata (world-global).

Per R39-SQL-Migration these legacy paths are dropped:

- `book_data.book.whiteboardStoryConfig.concept.mainCharacter / supportingCharacters`
- `book_data.concept.mainCharacter`

The `data` JSONB schema is `characterEntityDataSchema` in `src/lib/api/schemas/entity.schemas.ts`. `gender` is a strict enum (`'male' | 'female' | 'nonbinary' | 'unknown'`, default `'unknown'`).

### Gender coercion on read

`coerceGender()` in `entity.schemas.ts` normalizes loose string values (`'m'`, `'männlich'`, `'non-binary'`, …) to the enum.

`coerceGender(null)` / `coerceGender('')` / unknown strings → `undefined` → cast falls back to `ALL_VOICES` (legacy-compatible, no regression for old entities without gender).

---

## 3-level override hierarchy (R40)

```
variant.details (L3) > cnt_book_entities.overrides (L2) > cnt_entities.data (L1)
```

| Level | Source | Scope | Use case |
|---|---|---|---|
| **L1** | `cnt_entities.data` | World-global base | Default for all books with this character |
| **L2** | `cnt_book_entities.overrides` | Book-scope override | Spin-offs / flashbacks (e.g. "Max ist im Prequel 20 statt 30") |
| **L3** | `cnt_book_entities.variants[].details` | Variant-scope override | Character modes ("Kind-Max", "Pyjama-Max", "Ritter-Max"). Active only when `book_data.illustration.characters[i].activeVariantId` points to this variant |

`loadBookCharacterDetails(bookId, supabase, { activeVariantByEntity? })` merges all three levels automatically.

- **TTI prompts** read the merged view (L1+L2+L3).
- **TTS** reads only L1+L2 (variant-aware cast comes in R41 via `variant.voiceOverride`).

---

## Rendering artifacts vs. variant definition (R40)

**Variant definition** (name, details, visualDescriptionPrompt) lives in `cnt_book_entities.variants[]`.

**Rendering artifacts per variant** (generated image, cached TTI prompt, `detailsReviewed` flag) live in `book_data.illustration.characters[i].variantRenders[variantId]`.

The default render (no active variant) lives in `book_data.illustration.characters[i].defaultRender`.

The legacy `outfits[]` structure is gone since the R40 SQL migration.

---

## Write paths — four separate APIs, clear scopes

| Endpoint | Writes to | Scope |
|---|---|---|
| `PATCH /api/books/[bookId]/characters/[entityId]/base` | `cnt_entities.data` | L1 — world-global |
| `PATCH /api/books/[bookId]/characters/[entityId]/book-override` | `cnt_book_entities.overrides` | L2 — book-scope |
| `PATCH /api/books/[bookId]/characters/[entityId]/variants` | `cnt_book_entities.variants[]` | L3 definition (action discriminator: create / update / delete) |
| `PATCH /api/books/[bookId]/illustration` | `book_data.illustration.characters[i].variantRenders[variantId]` or `defaultRender` | Rendering artifacts |

### Upsert helpers

`upsertCharacterEntity()` in `src/lib/services/entities/` is the idempotent find-or-create function for new characters.

`ensureCharactersFromConcept()` calls it during the whiteboard-agent flow.

The `afterUseCaseSuccess` hook of the extract-characters route (Story-Spark / Book-Creator) upserts characters after each LLM extract, then writes slim `IllustrationCharacter` overlays into `book_data.illustration.characters[]`.

---

## Read paths

**Server:** `loadBookCharacterDetails(bookId, supabase, options?)` merges L1+L2, optionally L3 via `activeVariantByEntity` map. Returns `CharacterDetail[]` including `variants[]` (L3 definitions) for UI consumers.

**Client:** `useBookCharacters(bookId, { includeProvenance? })` → `GET /api/books/[bookId]/characters?provenance=1`.

**Integrated hook:** `useCharacterIllustrations` zips entity data + rendering overlay (`defaultRender` / `variantRenders[activeVariantId]`) into the `CharacterWithStatus` shape for UI components. Computed BC fields (`name / gender / species / visualDescription / image / details`) come from this merge.

---

## Hook methods for variants (R40)

| Method | Behavior |
|---|---|
| `createCharacterVariant(characterId, name, details?, description?)` | PATCH `/variants` + initializes `variantRenders[newId] = { detailsReviewed: false }` + sets `activeVariantId = newId` |
| `updateCharacterVariant(characterId, variantId, patch)` | PATCH `/variants`. If `visualDescriptionPrompt` in patch → cache invalidation for `variantRenders[variantId].{visualDescriptionEnglish, optimizedPrompt}` |
| `deleteCharacterVariant(characterId, variantId)` | PATCH `/variants` + removes `variantRenders[variantId]` + clears `activeVariantId` if matched |
| `selectCharacterVariant(characterId, variantId \| null)` | Writes `activeVariantId` to illustration overlay. `null` = default render |
| `markVariantDetailsReviewed(characterId, variantId?)` | Flag `variantRenders[variantId].detailsReviewed = true` (no-op for defaultRender) |
| `regenerateVariantRenderPrompt(characterId, variantId?)` | LLM call → writes to `variantRenders[variantId].optimizedPrompt` or `defaultRender.optimizedPrompt` |
| `createCharacterImageVariant(characterId, data)` | Image-variant generator (source image + prompt → new image). R40 rename away from `createCharacterVariant` (that name is now reserved for variant definition) |

---

## IllustrationCharacter shape (R40)

After R40, `IllustrationCharacter` is **purely rendering overlay**:

```typescript
{
  id, entityId, source,
  defaultRender?,
  activeVariantId?,
  variantRenders?
}
```

No identity fields (`name`, `gender`, `species`, `details`) and no outfit fields (`outfits`, `activeOutfitId`) anymore.

UI readers get `name / gender / species / details` via the entity merge in the hook as **computed BC fields**.

### CharacterOutfit type

Gone. Replaced by `CharacterVariant` in `entity.schemas.ts`.

The `CharacterOutfitModal` component was rebuilt as `CharacterVariantModal` — legacy alias export remains for existing imports, new imports go directly to the new name.

---

## Legacy compatibility

**In-flight job migration:** Realtime job-status and polling code in the hook reads both `metadata.image.variant_id` (new) and falls back to `metadata.image.outfit_id` (legacy in-flight jobs from before R40 prod deploy). In-flight jobs survive the deploy.

---

## UI edits (R39 + R40)

`CharacterMetadataModal` (Export-Studio) writes **only** book-override (no scope-switch anymore — replaced by info banner + WorldEditor link button at modal bottom for world-global edits). Override badge per field shows whether a book-override is currently active.

`CharacterVariantModal` lists all variants + defaultRender, allows create / rename / delete / activate per variant.

`character.config` in Book-Creator / WorldEditor gets gender-select + species-text + traits-tags via the generic `EntityPanel`.

---

## Story regeneration (Whiteboard) — cleanup contract

When the user runs "Story neu erstellen" on a Whiteboard book that already has a concept, the **story-only pipeline** would otherwise UPSERT new entities alongside the old ones — leaving the Concept-Modal showing a mix and the Export-Studio Advanced Mode stuck on stale entries. The fix is a **pre-pipeline gate** + a deterministic cleanup step.

**Service:** `EntityCascadeService.checkBookRegenerationDependencies` + `EntityCascadeService.cleanupBookForRegeneration` (`src/lib/services/entityCascade.service.ts`).

**API:** `GET /api/books/[bookId]/regenerate-preview` for the dependency check, `POST /api/books/[bookId]/regenerate-cleanup` to execute. Both auth-scoped to `cnt_books.user_id`.

**Gate UI:** `RegenerationPreviewDialog` (`src/components/shared/RegenerationPreviewDialog.tsx`) hangs off `RegenerationPreviewProvider` in `AppProviders`. The Whiteboard page (`src/app/(app)/whiteboard/conversation/page.tsx` in `handleBookPipelineStart`) awaits the modal's promise and proceeds with `bookPipeline.start()` only on `'confirmed'`.

### Block rules

For each entity currently linked via `cnt_book_entities.book_id = X`, the check looks for usages elsewhere:

- **Other-book pivot:** another `cnt_book_entities` row with `entity_id = E AND book_id != X` → block
- **Series-episode:** any episode in `cnt_series_episodes` whose `book_id` is one of those other-book ids → block (surfaced with series title for richer UX)

**Series-usage is transitive** through `cnt_book_entities` — a Series-Episode without a book pivot cannot reference an entity. The episode-table lookup is therefore only a context-enrichment pass, not a separate gate.

`hasWorldImage` (entity has populated `cnt_entities.image_data`) is **info-only**, never blocks. Surfaced in the Preview branch as a warning row, since orphan world-images go with the entity row.

If any entity is blocked → Block-modal with one button ("Verstanden"); pipeline does not start. **Deeper cleanup (per-entity unlink + selective regenerate) is not implemented yet** — see the `TODO(deeper-cleanup)` marker in the service.

### What gets deleted (when canCleanup)

| Target | Mechanism |
|--------|-----------|
| `cnt_book_entities` (all pivots for the book) | `BookEntityRepository.deleteByBookId` |
| `cnt_entities` (only orphan rows — those with no remaining pivots anywhere) | `.delete().in('id', orphanIds).eq('user_id', userId)` |
| `cnt_book_sections` (all sections for the book — story-only regenerates them anyway) | `BookSectionRepository.deleteByBookId` (CASCADE auf `sys_jobs_export.section_id`) |
| `sys_jobs_export` (book-level export jobs not caught by section-CASCADE) | `.delete().eq('book_id', bookId)` |
| `book_data.illustration.characters` | reset to `[]` via `BookDataRepository.updateBookData` |
| `book_data.illustration.sections` | reset to `{}` |

### What is preserved

- **GDrive image files** — user-owned per **GDS01**; never auto-deleted. Old TTI / TTS / PDF artefacts accumulate in the user's Drive and can be cleaned up via the Drive UI. The `ttiImagesEstimate` count in the preview-modal exists only to inform the user.
- **`cnt_entities` rows that are still pivot-referenced from another book** — entity stays world-global, including its `image_data` and any variants linked via OTHER books' pivot rows. Variants stored on the deleted-book pivot (`cnt_book_entities.variants[]`) go with the pivot — that is a deliberate trade-off because variants are book-scoped by R40.
- **`cnt_books` row itself** — only `book_data` mutates; book metadata, world/series links, and `voice_config` stay.
- **`whiteboardStoryConfig.concept`** is left in place by the cleanup; the pipeline overwrites it on its own. Resetting it would be redundant.

### Race protection

`cleanupBookForRegeneration` re-runs `checkBookRegenerationDependencies` defensively before any destructive op. If a user opens a second tab and creates a pivot between preview and confirm, the cleanup aborts with `success: false` and never touches the DB.

### Order of operations

1. Defensive re-check (TOCTOU)
2. Delete `sys_jobs_export` rows for the book (DB-only; GDrive files survive)
3. Delete `cnt_book_sections` (CASCADE wipes any remaining section-linked jobs)
4. Delete `cnt_book_entities` pivots
5. Delete orphan `cnt_entities` rows (filtered by `user_id` for RLS defense)
6. Reset `book_data.illustration.{characters, sections}` while preserving sibling sub-keys (`videoDirector`, `sttTimestamps`, `sceneMapping`, PDF settings)

Each step runs in its own try/catch — a failure in one step does not block the next, but the result's `success: false` flag tells the caller to surface the partial state.

