/**
 * Guard: image routes record the cfg_models model name, never the
 * tti-middleware's internal ID.
 *
 * `result.usage.modelId` is the middleware's ID (e.g. 'gemini-flash-image-2'),
 * not the cfg_models row name ('gemini-3.1-flash-image'). Written into
 * bill_usage_logs it does not join its cfg_models row in bill_usage_view (model
 * family/tier go missing — 161 production rows named 'gemini-flash-image' were
 * unjoined until 2026-10-15), and in job metadata the settings image gallery
 * shows it to users. Routes take the name from the pricing lookup instead
 * (`ttiPricing.dbModelName`).
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const API_DIR = join(process.cwd(), 'src', 'app', 'api');

function imageRouteFiles(): string[] {
  return (readdirSync(API_DIR, { recursive: true }) as string[])
    .filter((f) => f.endsWith('.ts'))
    .map((f) => join(API_DIR, f))
    .filter((file) => readFileSync(file, 'utf8').includes('@/lib/tti/ttiService'));
}

describe('image routes record the cfg_models model name', () => {
  it('finds the image routes it guards', () => {
    expect(imageRouteFiles().length).toBeGreaterThanOrEqual(6);
  });

  it('never records the middleware model ID in billing or job metadata', () => {
    const offenders: string[] = [];
    for (const file of imageRouteFiles()) {
      readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
        if (/\b(modelName|model|ttiModel|tti_model)\s*:\s*\w+\.usage\.modelId\b/.test(line)) {
          offenders.push(`${file.slice(process.cwd().length + 1)}:${i + 1}: ${line.trim()}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });
});
