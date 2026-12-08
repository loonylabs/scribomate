/**
 * Guard: the standard image tier (cfg_models row 'gemini-3.1-flash-image',
 * middleware ID 'gemini-flash-image-2' — the ID this test sends, since it talks
 * to the middleware directly) needs @loonylabs/tti-middleware >= 1.16.0.
 *
 * Older middleware lists the model as global-only and sends every request to the
 * `global` endpoint — no EU data residency, and nothing fails. With 1.16.0 it
 * goes to the `eu` multi-region (aiplatform.eu.rep.googleapis.com), also when
 * the provider carries a rotation over single EU regions. This test reads the
 * INSTALLED middleware, so it stays red until the dependency is bumped.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { GoogleCloudTTIProvider } from '@loonylabs/tti-middleware';

beforeAll(() => {
  process.env.GOOGLE_APPLICATION_CREDENTIALS ??= '/path/to/credentials.json';
});

async function regionUsedFor(model: string, regionRotation?: { regions: string[]; fallback: string }) {
  const provider = new GoogleCloudTTIProvider({
    projectId: 'guard-test',
    region: 'europe-west4',
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ...(regionRotation ? { regionRotation: { ...regionRotation, alwaysTryFallback: false } as any } : {}),
  });
  let used = '';
  // No network: intercept the Vertex call and record the region it would hit.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (provider as any).generateWithGemini = async (_req: unknown, _model: string, region: string) => {
    used = region;
    return {
      images: [{ base64: 'x', contentType: 'image/png' }],
      metadata: { provider: 'google-cloud', model, region, duration: 1 },
      usage: { imagesGenerated: 1, modelId: model },
    };
  };
  await provider.generate({ prompt: 'a red apple', model, retry: false });
  return used;
}

describe('installed tti-middleware vs gemini-flash-image-2', () => {
  it('routes to the eu multi-region from an EU single-region default', async () => {
    expect(await regionUsedFor('gemini-flash-image-2')).toBe('eu');
  });

  it('routes to eu even with a rotation over single EU regions', async () => {
    expect(
      await regionUsedFor('gemini-flash-image-2', { regions: ['europe-west4', 'europe-west1'], fallback: 'europe-west4' }),
    ).toBe('eu');
  });
});
