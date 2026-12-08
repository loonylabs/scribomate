import { describe, it, expect } from 'vitest';
import type { TFunction } from 'i18next';
import { formatPreflightError, formatPreflightErrors } from '@/lib/voice/preflightMessages';
import type { PreflightError } from '@/lib/voice/preflightValidator';

/**
 * Mock i18n `t` that mimics interpolation: substitutes `{{key}}` from options
 * and falls back to `defaultValue` when the key is unknown. Mirrors the
 * minimal contract the helper relies on.
 */
function makeT(dictionary: Record<string, string>): TFunction {
  return ((key: string, options?: Record<string, unknown>) => {
    const template = dictionary[key];
    if (!template) {
      return (options?.defaultValue as string) ?? key;
    }
    return template.replace(/\{\{(\w+)\}\}/g, (_, k) => String(options?.[k] ?? ''));
  }) as unknown as TFunction;
}

describe('formatPreflightError', () => {
  it('looks up by code and interpolates context', () => {
    const t = makeT({
      'voice.preflight.UNKNOWN_SPEAKER': 'Speaker "{{speaker}}" has no voice.',
    });
    const err: PreflightError = {
      segmentIndex: 0, code: 'UNKNOWN_SPEAKER', context: { speaker: 'Bob' },
    };
    expect(formatPreflightError(t, err)).toBe('Speaker "Bob" has no voice.');
  });

  it('handles missing context (no placeholders to fill)', () => {
    const t = makeT({
      'voice.preflight.EMPTY_SEGMENT': 'A passage has no speaker turns.',
    });
    const err: PreflightError = { segmentIndex: 0, code: 'EMPTY_SEGMENT' };
    expect(formatPreflightError(t, err)).toBe('A passage has no speaker turns.');
  });

  it('falls back to code when both specific and generic keys are missing', () => {
    const t = makeT({});
    const err: PreflightError = { segmentIndex: 0, code: 'EMPTY_SEGMENT' };
    expect(formatPreflightError(t, err)).toBe('EMPTY_SEGMENT');
  });

  it('falls back to generic unknown message when specific code is missing', () => {
    const t = makeT({
      'voice.preflight.unknown': 'Validation failed.',
    });
    const err: PreflightError = { segmentIndex: 0, code: 'EMPTY_SEGMENT' };
    expect(formatPreflightError(t, err)).toBe('Validation failed.');
  });
});

describe('formatPreflightErrors', () => {
  const t = makeT({
    'voice.preflight.UNKNOWN_SPEAKER': 'Speaker "{{speaker}}" has no voice.',
    'voice.preflight.EMPTY_SEGMENT': 'A passage has no turns.',
    'voice.preflight.more': '+ {{count}} more issue(s)',
  });

  it('returns empty string for empty error list', () => {
    expect(formatPreflightErrors(t, [])).toBe('');
  });

  it('returns single message for one error', () => {
    const errs: PreflightError[] = [
      { segmentIndex: 0, code: 'UNKNOWN_SPEAKER', context: { speaker: 'A' } },
    ];
    expect(formatPreflightErrors(t, errs)).toBe('Speaker "A" has no voice.');
  });

  it('appends "+ N more issue(s)" counter when multiple errors', () => {
    const errs: PreflightError[] = [
      { segmentIndex: 0, code: 'UNKNOWN_SPEAKER', context: { speaker: 'A' } },
      { segmentIndex: 1, code: 'EMPTY_SEGMENT' },
      { segmentIndex: 2, code: 'EMPTY_SEGMENT' },
    ];
    const out = formatPreflightErrors(t, errs);
    expect(out).toContain('Speaker "A" has no voice.');
    expect(out).toContain('+ 2 more issue(s)');
  });
});
