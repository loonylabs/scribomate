/**
 * cfg_models — EU-Safety Invariant
 *
 * Verifies that every ACTIVE text-to-image (t2image) model in cfg_models
 * satisfies AT LEAST ONE of these two conditions:
 *
 *   A) `required_role = 'admin'` — the model is admin-only and never
 *      reachable by regular users. This is the escape hatch for the
 *      two global-only Gemini 3 image models (Nano Banana 2 / Pro)
 *      that Vertex AI exposes only via the `global` endpoint.
 *
 *   B) `capabilities.regionRotation` is EU-only — every region in the
 *      list, the fallback, and `alwaysTryFallback` together guarantee
 *      that no request can leak to a non-EU endpoint. Used by the
 *      regular-user-accessible standard tier (gemini-2.5-flash-image).
 *
 *   C) `capabilities.region` pins an EU-resident region with no rotation.
 *      Used by providers whose residency is a deployment property rather
 *      than a per-call region (e.g. Azure Foundry FLUX via a
 *      `DataZoneStandard` EU deployment → `region: 'eu'`).
 *
 * If none of these invariants holds, a regular user could trigger an image
 * generation that hits the `global` endpoint or a US region — direct
 * GDPR violation. This test catches that immediately.
 *
 * Skips automatically when local Supabase is not reachable.
 *
 *   RUN_LOCAL_DB_TESTS=1 npx vitest run tests/integration/db/cfg-models-eu-safety.test.ts
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const LOCAL_URL = 'http://127.0.0.1:54321';
const LOCAL_SERVICE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

/**
 * EU member-state Vertex AI regions. Switzerland (europe-west6) and the UK
 * (europe-west2) are deliberately excluded — they are not EU/EEA.
 */
const EU_REGIONS: ReadonlySet<string> = new Set([
  'europe-west1',
  'europe-west3',
  'europe-west4',
  'europe-west8',
  'europe-west9',
  'europe-north1',
  'europe-central2',
  'europe-southwest1',
]);

/**
 * EU/EEA-resident regions valid for LLM (text) models. LLMs pin a single
 * `capabilities.region` (no rotation):
 *   - Vertex AI `eu` multi-region (Google's documented EU data boundary)
 *   - Vertex AI EU member single-regions (reused EU_REGIONS)
 *   - AWS Bedrock EU/EEA regions — explicit allowlist that EXCLUDES London
 *     (`eu-west-2`, UK) and Zurich (`eu-central-2`, CH), which are not EU.
 */
const EU_LLM_REGIONS: ReadonlySet<string> = new Set<string>([
  'eu', // Vertex AI EU multi-region
  ...EU_REGIONS,
  // AWS Bedrock EU/EEA member regions
  'eu-north-1', // Stockholm, SE
  'eu-central-1', // Frankfurt, DE
  'eu-west-1', // Dublin, IE
  'eu-west-3', // Paris, FR
  'eu-south-1', // Milan, IT
  'eu-south-2', // Spain
]);

interface LlmModelRow {
  model_name: string;
  required_role: 'user' | 'moderator' | 'admin' | null;
  capabilities:
    | { region?: string; regionRotation?: RegionRotationCapability }
    | null;
}

interface RegionRotationCapability {
  regions?: string[];
  fallback?: string;
  alwaysTryFallback?: boolean;
}

interface ImageModelRow {
  model_name: string;
  required_role: 'user' | 'moderator' | 'admin' | null;
  capabilities: { region?: string; regionRotation?: RegionRotationCapability } | null;
}

/**
 * EU-resident regions valid for a single-region PIN on an image model (path C).
 * Covers Vertex EU member single-regions plus the Azure Foundry marker `eu`
 * (DataZoneStandard EU — residency is the deployment SKU, not a per-call region).
 */
const EU_IMAGE_PIN_REGIONS: ReadonlySet<string> = new Set<string>(['eu', ...EU_REGIONS]);

let admin: SupabaseClient;
let liveDb = false;

async function probeDb(): Promise<boolean> {
  try {
    const client = createClient(LOCAL_URL, LOCAL_SERVICE_KEY, {
      auth: { persistSession: false },
    });
    const { error } = await client
      .from('cfg_models')
      .select('model_name', { head: true, count: 'exact' })
      .limit(1);
    return !error;
  } catch {
    return false;
  }
}

beforeAll(async () => {
  liveDb = await probeDb();
  if (!liveDb) return;
  admin = createClient(LOCAL_URL, LOCAL_SERVICE_KEY, {
    auth: { persistSession: false },
  });
});

describe('cfg_models — EU safety for active t2image models', () => {
  it('skips when local Supabase is not running', () => {
    if (!liveDb) {
      console.warn('[cfg_models EU safety] Local DB not reachable — skipping');
      expect(true).toBe(true);
      return;
    }
  });

  it('every active t2image model is either admin-only OR EU-only-rotation', async () => {
    if (!liveDb) return;

    const { data, error } = await admin
      .from('cfg_models')
      .select('model_name, required_role, capabilities')
      .eq('model_type', 't2image')
      .eq('active', true);

    expect(error).toBeNull();
    expect(data).toBeDefined();
    expect(data!.length).toBeGreaterThan(0);

    const violations: string[] = [];

    for (const row of data as ImageModelRow[]) {
      const isAdminOnly = row.required_role === 'admin';
      if (isAdminOnly) continue; // A) admin-only escape hatch

      // C) EU-resident single-region pin (e.g. Azure Foundry FLUX,
      //    DataZoneStandard EU → capabilities.region = 'eu'). No rotation needed.
      const region = row.capabilities?.region;
      if (region && EU_IMAGE_PIN_REGIONS.has(region)) continue;

      // B) Must have an EU-only regionRotation
      const rot = row.capabilities?.regionRotation;
      if (!rot) {
        violations.push(
          `${row.model_name}: user-level model has neither an EU region pin (capabilities.region) NOR a regionRotation → could use any default region`,
        );
        continue;
      }

      const regions = rot.regions ?? [];
      if (regions.length === 0) {
        violations.push(`${row.model_name}: regionRotation.regions is empty`);
        continue;
      }

      const nonEuRegions = regions.filter((r) => !EU_REGIONS.has(r));
      if (nonEuRegions.length > 0) {
        violations.push(
          `${row.model_name}: regionRotation.regions contains non-EU regions: ${nonEuRegions.join(', ')}`,
        );
      }

      if (!rot.fallback) {
        violations.push(`${row.model_name}: regionRotation.fallback is missing`);
      } else if (!EU_REGIONS.has(rot.fallback)) {
        violations.push(
          `${row.model_name}: regionRotation.fallback="${rot.fallback}" is not an EU region`,
        );
      }

      // alwaysTryFallback defaults to true. If true with a non-EU fallback we
      // already flagged above; with an EU fallback it is safe. We only need
      // to guarantee that even if Google extends the rotation sequence (e.g.
      // by appending the bare fallback at end), the appended region is EU.
      // Since fallback is checked above, no extra assertion needed here.
    }

    if (violations.length > 0) {
      throw new Error(
        `cfg_models EU-safety invariant violated for ${violations.length} model(s):\n  - ` +
          violations.join('\n  - '),
      );
    }
  });

  it('post-migration: gemini-3.1-flash-image is the user-facing standard model on the EU multi-region', async () => {
    // Gemini 3.1 Flash Image is served only by the eu/us multi-regions and
    // global — no single region — so it is pinned to 'eu' without a rotation.
    // Needs @loonylabs/tti-middleware >= 1.16.0 (guard:
    // tests/unit/tti/flashImageEuRoutingGuard.test.ts); older versions route
    // this model to `global`. The row carries Google's model ID as its name;
    // the middleware's internal ID lives only in capabilities.middlewareModelId.
    if (!liveDb) return;

    const { data, error } = await admin
      .from('cfg_models')
      .select('model_name, required_role, tier, active, capabilities')
      .eq('model_name', 'gemini-3.1-flash-image')
      .single();

    expect(error).toBeNull();
    expect(data?.required_role).toBe('user');
    expect(data?.tier).toBe('standard');
    expect(data?.active).toBe(true);
    const caps = data?.capabilities as {
      region?: string; regionRotation?: unknown; pricing?: { perImage?: number }; middlewareModelId?: string;
    } | null;
    expect(caps?.middlewareModelId).toBe('gemini-flash-image-2');
    expect(caps?.region).toBe('eu');
    expect(caps?.regionRotation).toBeUndefined();
    // EU (non-global) price for a 1K image: 1120 tokens × $66 / 1M ≈ $0.074
    expect(caps?.pricing?.perImage).toBe(0.074);
  });

  it('post-migration: no cfg_models row carries a middleware model ID as its name', async () => {
    if (!liveDb) return;

    const { data, error } = await admin
      .from('cfg_models')
      .select('model_name')
      .in('model_name', ['gemini-flash-image-2', 'gemini-flash-image', 'gemini-pro-image']);

    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it('every image usage row joins its cfg_models row (bill_usage_view keeps model and tier)', async () => {
    // bill_usage_view LEFT JOINs cfg_models by model_name. Usage rows written
    // with the middleware ID ('gemini-flash-image', 'gemini-flash-image-2')
    // did not join until migration 20261015230000 renamed them; routes now
    // record the cfg_models name (guard: tests/unit/tti/imageModelNameGuard.test.ts).
    if (!liveDb) return;

    const [{ data: usage, error: usageError }, { data: models, error: modelError }] = await Promise.all([
      admin.from('bill_usage_logs').select('model_name').eq('operation_type', 'image_gen'),
      admin.from('cfg_models').select('model_name').eq('model_type', 't2image'),
    ]);

    expect(usageError).toBeNull();
    expect(modelError).toBeNull();
    const known = new Set((models ?? []).map((m: { model_name: string }) => m.model_name));
    const orphans = [...new Set((usage ?? []).map((u: { model_name: string }) => u.model_name))].filter(
      (name) => !known.has(name),
    );
    expect(orphans).toEqual([]);
  });

  it('post-migration: gemini-2.5-flash-image is retired (row retained for usage joins)', async () => {
    if (!liveDb) return;

    const { data, error } = await admin
      .from('cfg_models')
      .select('active, tier')
      .eq('model_name', 'gemini-2.5-flash-image')
      .single();

    expect(error).toBeNull();
    expect(data?.active).toBe(false);
    expect(data?.tier).toBeNull();
  });

  it('post-migration: gemini-3-pro-image (was gemini-pro-image) is admin-only', async () => {
    if (!liveDb) return;

    const { data, error } = await admin
      .from('cfg_models')
      .select('model_name, required_role, tier')
      .eq('model_name', 'gemini-3-pro-image')
      .single();

    expect(error).toBeNull();
    expect(data?.required_role).toBe('admin');
    expect(data?.tier).toBeNull();
  });

  it('post-migration: gemini-2.5-flash-image rotation has no `global` or US region', async () => {
    if (!liveDb) return;

    const { data, error } = await admin
      .from('cfg_models')
      .select('model_name, capabilities')
      .eq('model_name', 'gemini-2.5-flash-image')
      .single();

    expect(error).toBeNull();
    const rot = (data?.capabilities as { regionRotation?: RegionRotationCapability } | null)?.regionRotation;
    expect(rot).toBeDefined();
    expect(rot!.regions).toBeDefined();
    expect(rot!.regions!.some((r) => r === 'global' || r.startsWith('us-'))).toBe(false);
    expect(rot!.fallback).not.toBe('global');
    expect(rot!.fallback?.startsWith('us-')).toBe(false);
    expect(rot!.alwaysTryFallback).toBe(false);
  });

  it('post-migration: flux-2-pro-azure is retired to admin-only, and stays EU-pinned', async () => {
    // Was user-facing until 20260707120000_deactivate_flux_azure_admin_only,
    // which pulled it from the offer. The row is kept rather than deleted
    // (cfg_models lifecycle rule — deleting it breaks bill_usage_view joins for
    // historical usage), so what is guarded here is the retirement itself.
    //
    // The EU marker is still asserted on purpose: re-enabling is a one-line
    // `active = true`, and it must not come back as a non-EU model.
    if (!liveDb) return;

    const { data, error } = await admin
      .from('cfg_models')
      .select('model_name, provider, required_role, active, capabilities')
      .eq('model_name', 'flux-2-pro-azure')
      .single();

    expect(error).toBeNull();
    expect(data?.active).toBe(false);
    expect(data?.required_role).toBe('admin');
    expect(data?.provider).toBe('azure');
    const caps = data?.capabilities as { region?: string; regionRotation?: unknown } | null;
    expect(caps?.region).toBe('eu'); // DataZoneStandard EU marker (path C)
    expect(caps?.regionRotation).toBeUndefined(); // Azure has no Vertex-style rotation
  });

  it('post-migration: direct-BFL FLUX rows are deactivated (superseded by Azure)', async () => {
    if (!liveDb) return;

    const { data, error } = await admin
      .from('cfg_models')
      .select('model_name, active')
      .eq('provider', 'bfl')
      .eq('model_type', 't2image');

    expect(error).toBeNull();
    expect(data!.length).toBeGreaterThan(0); // rows retained (never deleted: usage joins depend on them)
    expect((data as Array<{ active: boolean }>).every((r) => r.active === false)).toBe(true);
  });
});

describe('cfg_models — EU safety for active LLM models', () => {
  it('every active user-level LLM model is EU-region-pinned with NO global/non-EU rotation', async () => {
    if (!liveDb) return;

    const { data, error } = await admin
      .from('cfg_models')
      .select('model_name, required_role, capabilities')
      .eq('model_type', 'llm')
      .eq('active', true);

    expect(error).toBeNull();
    expect(data).toBeDefined();
    expect(data!.length).toBeGreaterThan(0);

    const violations: string[] = [];

    for (const row of data as LlmModelRow[]) {
      // A) admin-only escape hatch (e.g. gemini-3-flash-preview, non-EU preview)
      if (row.required_role === 'admin') continue;

      // B) user-level LLM MUST pin an EU-resident region and carry NO rotation
      //    that could leak to global / a non-EU region (retries stay in-region).
      const region = row.capabilities?.region;
      if (!region) {
        violations.push(
          `${row.model_name}: user-level LLM has NO capabilities.region → would use the provider default region`,
        );
      } else if (!EU_LLM_REGIONS.has(region)) {
        violations.push(
          `${row.model_name}: capabilities.region="${region}" is not an EU/EEA-resident region`,
        );
      }

      const rot = row.capabilities?.regionRotation;
      if (rot) {
        const offenders = (rot.regions ?? []).filter(
          (r) => r === 'global' || r.startsWith('us-') || !EU_LLM_REGIONS.has(r),
        );
        if (offenders.length > 0) {
          violations.push(
            `${row.model_name}: regionRotation.regions contains non-EU/global regions: ${offenders.join(', ')}`,
          );
        }
        if (rot.fallback && (rot.fallback === 'global' || !EU_LLM_REGIONS.has(rot.fallback))) {
          violations.push(
            `${row.model_name}: regionRotation.fallback="${rot.fallback}" can leak outside the EU`,
          );
        }
      }
    }

    if (violations.length > 0) {
      throw new Error(
        `cfg_models LLM EU-safety invariant violated for ${violations.length} model(s):\n  - ` +
          violations.join('\n  - '),
      );
    }
  });

  it('post-migration: the three LLM tiers map to the EU-resident model mix', async () => {
    if (!liveDb) return;

    const { data, error } = await admin
      .from('cfg_models')
      .select('model_name, provider, tier, required_role, active, capabilities')
      .eq('model_type', 'llm')
      .eq('active', true)
      .not('tier', 'is', null);

    expect(error).toBeNull();

    const byTier = new Map(
      (data as Array<{ model_name: string; provider: string; tier: string; required_role: string; capabilities: { region?: string } }>).map(
        (r) => [r.tier, r],
      ),
    );

    const superBudget = byTier.get('superBudget');
    expect(superBudget?.model_name).toBe('gemini-3.1-flash-lite');
    expect(superBudget?.required_role).toBe('user');
    expect(superBudget?.capabilities?.region).toBe('eu');

    const allround = byTier.get('allround');
    expect(allround?.model_name).toBe('moonshotai.kimi-k2.5');
    expect(allround?.provider).toBe('bedrock');
    expect(allround?.capabilities?.region).toBe('eu-north-1');

    const premium = byTier.get('premium');
    expect(premium?.model_name).toBe('gemini-3.8-flash');
    expect(premium?.required_role).toBe('user');
    expect(premium?.capabilities?.region).toBe('eu');
    expect((premium?.capabilities as { regionRotation?: unknown })?.regionRotation).toBeUndefined();
  });

  it('post-migration: user-facing Vertex LLMs carry the EU (non-global) price', async () => {
    // Since 2026-07-01 Google bills GA Gemini 3+ models 10 % above the global
    // rate on non-global endpoints, and credits are derived 1:1 from these
    // numbers — a global price here undercharges every EU call.
    if (!liveDb) return;

    const { data, error } = await admin
      .from('cfg_models')
      .select('model_name, capabilities')
      .in('model_name', ['gemini-3.1-flash-lite', 'gemini-3.8-flash']);

    expect(error).toBeNull();
    const pricing = new Map(
      (data as Array<{ model_name: string; capabilities: { pricing?: unknown } }>).map(
        (r) => [r.model_name, r.capabilities?.pricing],
      ),
    );
    expect(pricing.get('gemini-3.1-flash-lite')).toEqual({ inputPerMillion: 0.275, outputPerMillion: 1.65 });
    expect(pricing.get('gemini-3.8-flash')).toEqual({ inputPerMillion: 1.65, outputPerMillion: 8.25 });
  });

  it('post-migration: gemini-3.5-flash is retired from premium (row retained for usage joins)', async () => {
    if (!liveDb) return;

    const { data, error } = await admin
      .from('cfg_models')
      .select('model_name, active, tier')
      .eq('model_name', 'gemini-3.5-flash')
      .single();

    expect(error).toBeNull();
    expect(data?.active).toBe(false);
    expect(data?.tier).toBeNull();
  });

  it('post-migration: gemini-3-flash-preview is admin-only (parked, tier=NULL)', async () => {
    if (!liveDb) return;

    const { data, error } = await admin
      .from('cfg_models')
      .select('model_name, required_role, tier, active')
      .eq('model_name', 'gemini-3-flash-preview')
      .single();

    expect(error).toBeNull();
    expect(data?.required_role).toBe('admin');
    expect(data?.tier).toBeNull();
  });

  it('post-migration: gemini-3.1-pro-preview is disabled (row retained for usage joins)', async () => {
    if (!liveDb) return;

    const { data, error } = await admin
      .from('cfg_models')
      .select('model_name, active, tier')
      .eq('model_name', 'gemini-3.1-pro-preview')
      .single();

    expect(error).toBeNull();
    expect(data?.active).toBe(false);
    expect(data?.tier).toBeNull();
  });
});
