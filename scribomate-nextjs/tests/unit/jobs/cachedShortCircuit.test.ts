/**
 * R91 — Unit tests for the cache-hit short-circuit helper.
 *
 * `buildCachedShortCircuit` is a pure function: given a result payload,
 * return a `PreValidateOutcome` that produces a `JobInitiateCachedResponse`
 * body. Lock down the response shape so the discriminator (`cached: true`)
 * and the zero-charge quotaInfo never silently regress — `postViaJobPipeline`
 * relies on both to detect cache hits and return correct quota info.
 */

import { describe, it, expect } from 'vitest';
import { buildCachedShortCircuit } from '@/lib/services/jobs/cachedShortCircuit';

interface BlurbResult {
  blurb: { headline: string; body: string };
}

describe('buildCachedShortCircuit', () => {
  it('returns a short-circuit outcome with HTTP 200', () => {
    const outcome = buildCachedShortCircuit<BlurbResult>({
      blurb: { headline: 'Test', body: 'Body text' },
    });
    expect(outcome.kind).toBe('short-circuit');
    if (outcome.kind !== 'short-circuit') return; // type-narrow
    expect(outcome.status).toBe(200);
  });

  it('emits the cached:true discriminator and inlines data', () => {
    const data: BlurbResult = { blurb: { headline: 'H', body: 'B' } };
    const outcome = buildCachedShortCircuit<BlurbResult>(data);
    if (outcome.kind !== 'short-circuit') throw new Error('expected short-circuit');
    expect(outcome.body.cached).toBe(true);
    expect(outcome.body.success).toBe(true);
    expect(outcome.body.data).toEqual(data);
  });

  it('reports zero-cost quotaInfo (no credits, no dollars)', () => {
    const outcome = buildCachedShortCircuit<BlurbResult>({
      blurb: { headline: 'H', body: 'B' },
    });
    if (outcome.kind !== 'short-circuit') throw new Error('expected short-circuit');
    expect(outcome.body.estimatedCredits).toBe(0);
    expect(outcome.body.quotaInfo).toEqual({ creditsUsed: 0, costDollars: 0 });
  });

  it('keeps the data reference intact (no clone, no mutation)', () => {
    const data = { blurb: { headline: 'H', body: 'B' } };
    const outcome = buildCachedShortCircuit(data);
    if (outcome.kind !== 'short-circuit') throw new Error('expected short-circuit');
    expect(outcome.body.data).toBe(data);
  });

  it('works for arbitrary result shapes (story-preview with rename signal)', () => {
    interface PreviewResult {
      preview: { title: string };
      bookNameUpdated: boolean;
      newBookName?: string;
    }
    const outcome = buildCachedShortCircuit<PreviewResult>({
      preview: { title: 'X' },
      bookNameUpdated: false,
    });
    if (outcome.kind !== 'short-circuit') throw new Error('expected short-circuit');
    expect(outcome.body.data).toEqual({ preview: { title: 'X' }, bookNameUpdated: false });
  });
});
