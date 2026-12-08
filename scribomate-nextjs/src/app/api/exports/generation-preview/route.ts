/**
 * GET /api/exports/generation-preview
 *
 * Read-only preview endpoint that returns — per use case — exactly what would
 * be sent to the TTI model (prompt status, reference images, signed URLs).
 * No LLM calls, no TTI calls, no credit usage.
 *
 * @since Generation Preview Feature (Story 1)
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireAuthWithClient, errors, handleAPIError } from '@/lib/api';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import {
  generationPreviewQuerySchema,
  type GenerationPreviewQuery,
  type GenerationPreviewResponse,
  type GenerationPreviewRefImage,
  type GenerationPreviewPromptStatus,
  type CharacterGenerateInputs,
  type MomentGenerateInputs,
} from '@/lib/api/schemas/illustration.schemas';
import { findJobByStoragePath } from '@/lib/services/exports/jobQueries';
import { resolveImageFromMetadata } from '@/lib/services/exports/signedUrlHelper';
import {
  buildCharacterIdentityPrompt,
  buildCharacterVariationPrompt,
  buildMomentVariationPrompt,
} from '@/lib/services/exports/variantPromptBuilder';
import {
  getStyleReferenceById,
  getStyleReferencePublicUrl,
} from '@/lib/config/illustration';
import type {
  IllustrationData,
  IllustrationCharacter,
} from '@/shared/types/tti.types';
import type { SectionIllustration, SectionMoment } from '@/shared/types/tti.moment.types';
import type { VariantRender } from '@/shared/types/tti.character.types';
import type { CharacterVariant } from '@/lib/api/schemas/entity.schemas';
import type { CharacterVisualDetails } from '@/shared/types/tti.character.types';

type AdminClient = ReturnType<typeof getAdminClient>;
type SupabaseClient = Awaited<ReturnType<typeof requireAuthWithClient>>['supabase'];

const CHARACTER_EXPORT_TYPES = ['character-image', 'character-image-variant'];
const MOMENT_EXPORT_TYPES = ['section-image', 'section-image-variant', 'section-image-masking'];

// =============================================================================
// GET handler
// =============================================================================

export async function GET(request: NextRequest) {
  try {
    const { user, supabase } = await requireAuthWithClient();

    const { searchParams } = new URL(request.url);
    const queryData = Object.fromEntries(searchParams);
    const parsed = generationPreviewQuerySchema.safeParse(queryData);

    if (!parsed.success) {
      return errors.validation(parsed.error.issues[0]?.message || 'Invalid query');
    }

    const params = parsed.data;
    const adminClient = getAdminClient();
    const bookData = await loadBookData(supabase, user.id, params.bookId);
    if (!bookData) return errors.notFound('Book');

    const illustration = (bookData.illustration || {}) as IllustrationData;

    switch (params.useCase) {
      case 'character-generate':
        return handleCharacterGenerate(params, user.id, illustration, adminClient);
      case 'character-variant':
        return handleCharacterVariant(params, user.id, illustration, adminClient);
      case 'moment-generate':
        return handleMomentGenerate(params, user.id, illustration, adminClient);
      case 'moment-variant':
        return handleMomentVariant(params, user.id, illustration, adminClient);
    }
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'generation-preview',
      apiPath: 'api/exports/generation-preview.GET',
    });
  }
}

// =============================================================================
// Helpers
// =============================================================================

async function loadBookData(
  supabase: SupabaseClient,
  userId: string,
  bookId: string
): Promise<{ illustration?: IllustrationData } | null> {
  const { data: book, error } = await supabase
    .from('cnt_books')
    .select('book_data')
    .eq('id', bookId)
    .eq('user_id', userId)
    .single();

  if (error || !book) return null;
  return (book as { book_data?: { illustration?: IllustrationData } }).book_data || {};
}

/**
 * R40: resolve the active render for a character. When `variantId` is given,
 * reads `variantRenders[variantId]`; otherwise reads `defaultRender`. Returns
 * `null` when there is no matching render yet (freshly-created variant that
 * has never been generated).
 */
function resolveRender(
  character: IllustrationCharacter,
  variantId?: string,
): VariantRender | null {
  if (variantId) {
    return character.variantRenders?.[variantId] ?? null;
  }
  return character.defaultRender ?? null;
}

/**
 * Resolve a ref image from a storagePath: lookup job → resolve URL → build ref object.
 * Returns null if the job is missing or the image can't be resolved.
 */
async function resolveRefFromStoragePath(
  adminClient: AdminClient,
  userId: string,
  bookId: string,
  storagePath: string,
  exportTypes: string[],
  extra: Partial<GenerationPreviewRefImage> = {}
): Promise<GenerationPreviewRefImage | null> {
  const job = await findJobByStoragePath(adminClient, userId, bookId, storagePath, exportTypes);
  if (!job) return null;
  const resolved = await resolveImageFromMetadata(job.metadata, 'generation-preview');
  if (!resolved) return null;
  return { storagePath, imageUrl: resolved.url, ...extra };
}

/**
 * Build the full character-generate inputs block — reused by the variant
 * handler so the UI shows identical context on both flows.
 *
 * R40: sources character identity from the entity-join (`characterName`,
 * `entityDetails`) rather than the illustration overlay. Variant definition
 * comes from `cnt_book_entities.variants[]`. The render's cached
 * `visualDescription`/`optimizedPrompt` comes from the overlay.
 */
function buildCharacterInputs(
  characterName: string,
  entityDetails: CharacterVisualDetails | undefined,
  render: VariantRender | null,
  variant: CharacterVariant | null,
  entitySeedPrompt?: string,
  entitySeedPromptEnglish?: string,
): CharacterGenerateInputs {
  const visualDescription =
    render?.visualDescriptionEnglish
    || render?.visualDescription
    || variant?.visualDescriptionPromptEnglish
    || variant?.visualDescriptionPrompt
    || entitySeedPromptEnglish
    || entitySeedPrompt
    || '';
  // Default renders skip the metadata-review flow → treat as implicitly
  // reviewed. Variant renders require the user to confirm the copied
  // details before first generation.
  const detailsReviewed = !variant ? true : !!render?.detailsReviewed;
  return {
    characterName,
    variantId: variant?.id ?? '',
    variantName: variant?.name ?? 'Default',
    detailsReviewed,
    visualDescription,
    details: mergeDetails(entityDetails, variant?.details as CharacterVisualDetails | undefined),
  };
}

/**
 * Build the full moment-generate inputs block — reused by the variant handler.
 */
function buildMomentInputs(
  illustration: IllustrationData,
  moment: SectionMoment,
  characterNames: string[],
): MomentGenerateInputs {
  const sceneLocation = moment.sceneLocationId
    ? illustration.locations?.[moment.sceneLocationId]
    : undefined;
  return {
    momentTitle: moment.title,
    momentDescription: moment.description,
    visualElements: moment.visualElements,
    mood: moment.mood,
    cameraPerspective: moment.cameraPerspective,
    sceneLocation: sceneLocation
      ? {
          name: sceneLocation.name,
          description: sceneLocation.description,
          persistentElements: sceneLocation.persistentElements?.map((e) => ({
            name: e.name,
            visualDescription: e.visualDescription,
            category: e.category,
          })),
        }
      : undefined,
    sceneElements: moment.sceneElements?.map((e) => ({
      name: e.name,
      visualDescription: e.visualDescription,
      category: e.category,
    })),
    characterNames,
  };
}

/**
 * Merge entity (L1+L2 merged) and variant (L3) visual details. Variant values
 * override entity values, empty fields fall back to the entity side. Returns
 * undefined when the merged object has no populated keys.
 */
function mergeDetails(
  base: CharacterVisualDetails | undefined,
  overrides: CharacterVisualDetails | undefined
): CharacterVisualDetails | undefined {
  if (!base && !overrides) return undefined;
  const merged: Record<string, unknown> = { ...(base || {}) };
  for (const [k, v] of Object.entries(overrides || {})) {
    if (v !== undefined && v !== null && v !== '') merged[k] = v;
  }
  for (const [k, v] of Object.entries(merged)) {
    if (v === undefined || v === null || v === '') delete merged[k];
  }
  return Object.keys(merged).length > 0 ? (merged as CharacterVisualDetails) : undefined;
}

function resolveStyleRefs(
  styleReferenceIds: string[] | undefined
): GenerationPreviewRefImage[] {
  if (!styleReferenceIds?.length) return [];
  const refs: GenerationPreviewRefImage[] = [];
  for (const id of styleReferenceIds) {
    const ref = getStyleReferenceById(id);
    if (!ref) continue;
    refs.push({
      storagePath: ref.filename,
      imageUrl: getStyleReferencePublicUrl(ref.filename),
      label: ref.description,
    });
  }
  return refs;
}

function buildCharacterPromptStatus(render: VariantRender | null): GenerationPreviewPromptStatus {
  if (render?.optimizedPrompt) {
    return { status: 'cached', value: render.optimizedPrompt };
  }
  return { status: 'pending' };
}

function buildMomentPromptStatus(
  moment: SectionMoment
): GenerationPreviewPromptStatus {
  if (moment.optimizedPrompt) {
    return { status: 'cached', value: moment.optimizedPrompt };
  }
  return { status: 'pending' };
}

// =============================================================================
// Use Case Handlers
// =============================================================================

/**
 * R40: load the canonical character + variants definition from the entity
 * store. The illustration overlay only carries rendering artefacts after
 * R40; every piece of canonical data (name, details, variant definitions)
 * comes from `cnt_entities` + `cnt_book_entities`.
 */
async function loadCharacterContext(
  bookId: string,
  entityId: string | undefined,
  adminClient: AdminClient,
): Promise<{
  name: string;
  entityDetails: CharacterVisualDetails | undefined;
  entityVisualDescriptionPrompt: string | undefined;
  entityVisualDescriptionPromptEnglish: string | undefined;
  variants: CharacterVariant[];
} | null> {
  if (!entityId) return null;
  const { data, error } = await adminClient
    .from('cnt_book_entities')
    .select('overrides, variants, cnt_entities!inner(name, data)')
    .eq('book_id', bookId)
    .eq('entity_id', entityId)
    .single();
  if (error || !data) return null;
  const entity = data.cnt_entities as unknown as { name: string; data: unknown };
  const entityData = (entity.data && typeof entity.data === 'object') ? entity.data as Record<string, unknown> : {};
  const overrides = (data.overrides && typeof data.overrides === 'object') ? data.overrides as Record<string, unknown> : {};
  const merged: Record<string, unknown> = { ...entityData, ...overrides };
  const entityDetails: CharacterVisualDetails = {
    appearance: typeof merged.appearance === 'string' ? merged.appearance : undefined,
    clothing: typeof merged.clothing === 'string' ? merged.clothing : undefined,
    distinctiveFeatures: typeof merged.distinctiveFeatures === 'string' ? merged.distinctiveFeatures : undefined,
    age: typeof merged.age === 'string' ? merged.age : undefined,
    bodyType: typeof merged.bodyType === 'string' ? merged.bodyType : undefined,
    heightCategory: merged.heightCategory as CharacterVisualDetails['heightCategory'],
  };
  const entityVisualDescriptionPrompt =
    typeof merged.visualDescriptionPrompt === 'string' ? merged.visualDescriptionPrompt : undefined;
  const entityVisualDescriptionPromptEnglish =
    typeof merged.visualDescriptionPromptEnglish === 'string' ? merged.visualDescriptionPromptEnglish : undefined;
  const variants = Array.isArray(data.variants) ? (data.variants as unknown as CharacterVariant[]) : [];
  return {
    name: entity.name,
    entityDetails,
    entityVisualDescriptionPrompt,
    entityVisualDescriptionPromptEnglish,
    variants,
  };
}

async function handleCharacterGenerate(
  params: Extract<GenerationPreviewQuery, { useCase: 'character-generate' }>,
  userId: string,
  illustration: IllustrationData,
  adminClient: AdminClient
): Promise<NextResponse> {
  const character = (illustration.characters || []).find(
    (c) => c.id === params.characterId
  );
  if (!character) return errors.notFound('Character');

  const ctx = await loadCharacterContext(params.bookId, character.entityId, adminClient);
  if (!ctx) return errors.notFound('Character entity');

  const variant = params.variantId ? ctx.variants.find((v) => v.id === params.variantId) ?? null : null;
  const render = resolveRender(character, params.variantId);

  const prompt = buildCharacterPromptStatus(render);
  const styleRefs = resolveStyleRefs(illustration.styleReferenceIds);

  // Prefer user-picked identity ref (from CharacterIdentityPickerModal) over
  // the render's stored image — the stored image is empty when generating
  // the first image for a freshly created variant.
  const identityRefPath = params.identityRefStoragePath || render?.image?.storagePath;
  const identityRef = identityRefPath
    ? await resolveRefFromStoragePath(
        adminClient,
        userId,
        params.bookId,
        identityRefPath,
        CHARACTER_EXPORT_TYPES,
        { name: ctx.name, label: 'Identity Reference' }
      )
    : null;

  const finalPrompt =
    prompt.status === 'cached'
      ? identityRef
        ? buildCharacterIdentityPrompt(prompt.value)
        : prompt.value
      : null;

  const response: GenerationPreviewResponse = {
    useCase: 'character-generate',
    prompt,
    finalPrompt,
    inputs: buildCharacterInputs(
      ctx.name,
      ctx.entityDetails,
      render,
      variant,
      ctx.entityVisualDescriptionPrompt,
      ctx.entityVisualDescriptionPromptEnglish,
    ),
    identityRef,
    styleRefs,
  };

  logger.info('[generation-preview] character-generate OK', {
    context: 'api/exports/generation-preview',
    metadata: { bookId: params.bookId, characterId: params.characterId, variantId: params.variantId, cached: prompt.status === 'cached' },
  });

  return NextResponse.json(response, { status: 200 });
}

async function handleCharacterVariant(
  params: Extract<GenerationPreviewQuery, { useCase: 'character-variant' }>,
  userId: string,
  illustration: IllustrationData,
  adminClient: AdminClient
): Promise<NextResponse> {
  const character = (illustration.characters || []).find((c) => c.id === params.characterId);
  if (!character) return errors.notFound('Character');

  const ctx = await loadCharacterContext(params.bookId, character.entityId, adminClient);
  if (!ctx) return errors.notFound('Character entity');

  const sourceImage = await resolveRefFromStoragePath(
    adminClient,
    userId,
    params.bookId,
    params.sourceImageStoragePath,
    CHARACTER_EXPORT_TYPES,
    { label: 'Source' }
  );
  if (!sourceImage) return errors.notFound('Source image');

  const variant = params.variantId ? ctx.variants.find((v) => v.id === params.variantId) ?? null : null;

  const response: GenerationPreviewResponse = {
    useCase: 'character-variant',
    variationPrompt: params.variationPrompt,
    finalPrompt: buildCharacterVariationPrompt(params.variationPrompt),
    sourceImage,
    context: {
      characterName: ctx.name,
      variantName: variant?.name,
    },
  };

  return NextResponse.json(response, { status: 200 });
}

async function handleMomentGenerate(
  params: Extract<GenerationPreviewQuery, { useCase: 'moment-generate' }>,
  userId: string,
  illustration: IllustrationData,
  adminClient: AdminClient
): Promise<NextResponse> {
  const section = illustration.sections?.[params.sectionId] as
    | SectionIllustration
    | undefined;
  if (!section || !('moments' in section)) return errors.notFound('Section');

  const moment = section.moments.find((m) => m.id === params.momentId);
  if (!moment) return errors.notFound('Moment');

  const prompt = buildMomentPromptStatus(moment);

  // Character refs: resolved in parallel. R40: pick the active render
  // (variantRenders[activeVariantId] or defaultRender) and use its image.
  const characterIds = moment.characterIds || [];
  const characterRefPromises = characterIds.map(async (cid) => {
    const character = (illustration.characters || []).find((c) => c.id === cid);
    if (!character) return null;
    const render = resolveRender(character, character.activeVariantId);
    const storagePath = render?.image?.storagePath;
    if (!storagePath) return null;
    const ctx = await loadCharacterContext(params.bookId, character.entityId, adminClient);
    return resolveRefFromStoragePath(
      adminClient,
      userId,
      params.bookId,
      storagePath,
      CHARACTER_EXPORT_TYPES,
      { name: ctx?.name }
    );
  });

  // Scene refs: use user-selected paths when provided, otherwise nothing.
  // moment.refMoments are AI suggestions only — not shown unless user explicitly selected them.
  const selectedStoragePaths = params.sceneRefStoragePaths ?? [];
  const sceneRefPromises = selectedStoragePaths.map(async (storagePath) => {
    return resolveRefFromStoragePath(
      adminClient,
      userId,
      params.bookId,
      storagePath,
      MOMENT_EXPORT_TYPES,
      {}
    );
  });

  const [characterRefsResolved, sceneRefsResolved] = await Promise.all([
    Promise.all(characterRefPromises),
    Promise.all(sceneRefPromises),
  ]);

  const characterRefs = characterRefsResolved.filter(
    (r): r is GenerationPreviewRefImage => r !== null
  );
  const sceneRefs = sceneRefsResolved.filter(
    (r): r is GenerationPreviewRefImage => r !== null
  );

  const styleRefs = resolveStyleRefs(illustration.styleReferenceIds);
  const styleRef = styleRefs[0] || null;

  // Character names for the moment inputs — derived from the already-resolved
  // character refs (which carry `name` from the entity join).
  const characterNames = characterRefs
    .map((r) => r.name)
    .filter((n): n is string => !!n);

  const response: GenerationPreviewResponse = {
    useCase: 'moment-generate',
    prompt,
    inputs: buildMomentInputs(illustration, moment, characterNames),
    characterRefs,
    styleRef,
    sceneRefs,
  };

  return NextResponse.json(response, { status: 200 });
}

async function handleMomentVariant(
  params: Extract<GenerationPreviewQuery, { useCase: 'moment-variant' }>,
  userId: string,
  illustration: IllustrationData,
  adminClient: AdminClient
): Promise<NextResponse> {
  const section = illustration.sections?.[params.sectionId] as
    | SectionIllustration
    | undefined;
  const moment = section && 'moments' in section
    ? section.moments.find((m) => m.id === params.momentId)
    : undefined;
  if (!moment) return errors.notFound('Moment');

  const [sourceImage, contextRef] = await Promise.all([
    resolveRefFromStoragePath(
      adminClient,
      userId,
      params.bookId,
      params.sourceImageStoragePath,
      MOMENT_EXPORT_TYPES,
      { label: 'Source' }
    ),
    params.contextImageStoragePath
      ? resolveRefFromStoragePath(
          adminClient,
          userId,
          params.bookId,
          params.contextImageStoragePath,
          // Context refs may come from either a moment or a character image —
          // the CreateVariantModal picker lets the user select from both pools.
          [...MOMENT_EXPORT_TYPES, ...CHARACTER_EXPORT_TYPES],
          { label: 'Context Reference' }
        )
      : Promise.resolve(null),
  ]);

  if (!sourceImage) return errors.notFound('Source image');

  const response: GenerationPreviewResponse = {
    useCase: 'moment-variant',
    variationPrompt: params.variationPrompt,
    finalPrompt: buildMomentVariationPrompt(params.variationPrompt, !!contextRef),
    sourceImage,
    contextRef,
    context: { momentTitle: moment.title },
  };

  return NextResponse.json(response, { status: 200 });
}
