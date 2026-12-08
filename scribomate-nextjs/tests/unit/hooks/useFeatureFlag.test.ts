// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useFeatureFlag } from '@/lib/hooks/useFeatureFlag';
import type { FeatureFlag } from '@/lib/config/featureFlags';

describe('useFeatureFlag', () => {
  it('returns true for enabled features (publicBooks)', () => {
    const { result } = renderHook(() => useFeatureFlag('publicBooks'));
    expect(result.current).toBe(true);
  });

  it('returns false for disabled features (monthlyFeature)', () => {
    const { result } = renderHook(() => useFeatureFlag('monthlyFeature'));
    expect(result.current).toBe(false);
  });

  it('returns false for unknown flag names', () => {
    // Type cast to test runtime behavior with invalid flag
    const { result } = renderHook(() =>
      useFeatureFlag('unknownFlag' as FeatureFlag)
    );
    expect(result.current).toBe(false);
  });

  it('returns consistent values across multiple renders', () => {
    const { result, rerender } = renderHook(() =>
      useFeatureFlag('monthlyFeature')
    );
    const firstValue = result.current;

    rerender();
    expect(result.current).toBe(firstValue);

    rerender();
    expect(result.current).toBe(firstValue);
  });
});
