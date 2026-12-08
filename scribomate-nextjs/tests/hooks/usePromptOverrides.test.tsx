// @vitest-environment jsdom
/**
 * usePromptOverrides Hook Tests
 *
 * Tests the prompt overrides scoping logic
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePromptOverrides, ExtractedPrompts } from '@/lib/hooks/usePromptOverrides';
import { useSearchParams } from 'next/navigation';

// Mock next/navigation
vi.mock('next/navigation', () => ({
  useSearchParams: vi.fn(),
}));

describe('usePromptOverrides', () => {
  const mockUseSearchParams = useSearchParams as unknown as ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockUseSearchParams.mockReturnValue({ get: () => null });
    // Mock sessionStorage
    const store: Record<string, string> = {};
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation((key) => store[key] || null);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      store[key] = value;
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation((key) => {
      delete store[key];
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should use base key when no bookId is provided (legacy behavior)', () => {
    const { result } = renderHook(() => usePromptOverrides());
    
    const overrides: ExtractedPrompts = { genrePrompt: 'Fantasy' };
    
    act(() => {
      result.current.setPromptOverrides(overrides);
    });

    expect(sessionStorage.setItem).toHaveBeenCalledWith(
      'scribomate.promptOverrides',
      JSON.stringify(overrides)
    );
  });

  it('should use scoped key when bookId is provided', () => {
    const bookId = 'book-123';
    const { result } = renderHook(() => usePromptOverrides(bookId));
    
    const overrides: ExtractedPrompts = { genrePrompt: 'Sci-Fi' };
    
    act(() => {
      result.current.setPromptOverrides(overrides);
    });

    expect(sessionStorage.setItem).toHaveBeenCalledWith(
      `scribomate.promptOverrides.${bookId}`,
      JSON.stringify(overrides)
    );
  });

  it('should isolate overrides between books', () => {
    const book1 = 'book-1';
    const book2 = 'book-2';

    // Set overrides for book 1
    const { result: result1 } = renderHook(() => usePromptOverrides(book1));
    act(() => {
      result1.current.setPromptOverrides({ genrePrompt: 'Book 1 Genre' });
    });

    // Set overrides for book 2
    const { result: result2 } = renderHook(() => usePromptOverrides(book2));
    act(() => {
      result2.current.setPromptOverrides({ genrePrompt: 'Book 2 Genre' });
    });

    // Verify book 1
    expect(result1.current.promptOverrides?.genrePrompt).toBe('Book 1 Genre');
    expect(sessionStorage.getItem('scribomate.promptOverrides.book-1')).toContain('Book 1 Genre');

    // Verify book 2
    expect(result2.current.promptOverrides?.genrePrompt).toBe('Book 2 Genre');
    expect(sessionStorage.getItem('scribomate.promptOverrides.book-2')).toContain('Book 2 Genre');
  });

  it('should clear overrides for specific book', () => {
    const bookId = 'book-to-clear';
    const { result } = renderHook(() => usePromptOverrides(bookId));
    
    act(() => {
      result.current.setPromptOverrides({ genrePrompt: 'To Be Cleared' });
    });

    act(() => {
      result.current.clearOverrides();
    });

    expect(result.current.promptOverrides).toBeUndefined();
    expect(sessionStorage.removeItem).toHaveBeenCalledWith(`scribomate.promptOverrides.${bookId}`);
  });
});
