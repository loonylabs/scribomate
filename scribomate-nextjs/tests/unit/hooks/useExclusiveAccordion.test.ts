// @vitest-environment jsdom
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { useExclusiveAccordion } from '@/lib/hooks/useExclusiveAccordion';

type TestGroup = 'a' | 'b' | 'c';

describe('useExclusiveAccordion', () => {
  it('should initialize with null when no initial value', () => {
    const { result } = renderHook(() => useExclusiveAccordion<TestGroup>());
    expect(result.current.expandedId).toBeNull();
    expect(result.current.isExpanded('a')).toBe(false);
  });

  it('should initialize with provided value', () => {
    const { result } = renderHook(() => useExclusiveAccordion<TestGroup>('b'));
    expect(result.current.expandedId).toBe('b');
    expect(result.current.isExpanded('b')).toBe(true);
    expect(result.current.isExpanded('a')).toBe(false);
  });

  it('should toggle open a closed section', () => {
    const { result } = renderHook(() => useExclusiveAccordion<TestGroup>());
    act(() => result.current.toggle('a'));
    expect(result.current.expandedId).toBe('a');
    expect(result.current.isExpanded('a')).toBe(true);
  });

  it('should close an already-open section', () => {
    const { result } = renderHook(() => useExclusiveAccordion<TestGroup>('a'));
    act(() => result.current.toggle('a'));
    expect(result.current.expandedId).toBeNull();
    expect(result.current.isExpanded('a')).toBe(false);
  });

  it('should switch from one section to another (exclusive)', () => {
    const { result } = renderHook(() => useExclusiveAccordion<TestGroup>('a'));
    act(() => result.current.toggle('b'));
    expect(result.current.expandedId).toBe('b');
    expect(result.current.isExpanded('a')).toBe(false);
    expect(result.current.isExpanded('b')).toBe(true);
  });

  it('should maintain stable toggle reference across renders', () => {
    const { result, rerender } = renderHook(() => useExclusiveAccordion<TestGroup>());
    const firstToggle = result.current.toggle;
    rerender();
    expect(result.current.toggle).toBe(firstToggle);
  });
});
