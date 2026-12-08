/**
 * Unit tests for return-URL flow.
 * Tests sessionStorage-based return URL storage and retrieval.
 *
 * @since Story uf02: Pending User Experience & Smart Return
 */
import { describe, expect, it, beforeEach, vi } from 'vitest';

const RETURN_URL_KEY = 'scribomate-login-return-url';

/**
 * Replicates the return URL logic from AuthContext + GlobalLoginModal.
 */
function storeReturnUrl(url: string | undefined, storage: Storage): void {
  if (url) {
    storage.setItem(RETURN_URL_KEY, url);
  }
}

function consumeReturnUrl(storage: Storage): string | null {
  const url = storage.getItem(RETURN_URL_KEY);
  storage.removeItem(RETURN_URL_KEY);
  return url;
}

function getPostLoginRedirect(storage: Storage): string {
  const returnUrl = consumeReturnUrl(storage);
  return returnUrl || '/';
}

describe('Return URL Flow', () => {
  let mockStorage: Storage;

  beforeEach(() => {
    const store: Record<string, string> = {};
    mockStorage = {
      getItem: vi.fn((key: string) => store[key] ?? null),
      setItem: vi.fn((key: string, value: string) => { store[key] = value; }),
      removeItem: vi.fn((key: string) => { delete store[key]; }),
      clear: vi.fn(() => { Object.keys(store).forEach(k => delete store[k]); }),
      get length() { return Object.keys(store).length; },
      key: vi.fn((index: number) => Object.keys(store)[index] ?? null),
    };
  });

  describe('storeReturnUrl', () => {
    it('stores return URL in sessionStorage', () => {
      storeReturnUrl('/channels/kids/my-book', mockStorage);
      expect(mockStorage.setItem).toHaveBeenCalledWith(RETURN_URL_KEY, '/channels/kids/my-book');
    });

    it('does not store when URL is undefined', () => {
      storeReturnUrl(undefined, mockStorage);
      expect(mockStorage.setItem).not.toHaveBeenCalled();
    });
  });

  describe('consumeReturnUrl', () => {
    it('retrieves and removes stored URL', () => {
      storeReturnUrl('/channels/kids/my-book', mockStorage);
      const url = consumeReturnUrl(mockStorage);
      expect(url).toBe('/channels/kids/my-book');
      expect(mockStorage.removeItem).toHaveBeenCalledWith(RETURN_URL_KEY);
    });

    it('returns null when no URL stored', () => {
      const url = consumeReturnUrl(mockStorage);
      expect(url).toBeNull();
    });
  });

  describe('getPostLoginRedirect', () => {
    it('redirects to stored return URL after login', () => {
      storeReturnUrl('/channels/kids/my-book', mockStorage);
      const redirect = getPostLoginRedirect(mockStorage);
      expect(redirect).toBe('/channels/kids/my-book');
    });

    it('redirects to / when no return URL stored', () => {
      const redirect = getPostLoginRedirect(mockStorage);
      expect(redirect).toBe('/');
    });

    it('clears return URL after consumption (no stale redirects)', () => {
      storeReturnUrl('/settings', mockStorage);

      // First consumption
      const first = getPostLoginRedirect(mockStorage);
      expect(first).toBe('/settings');

      // Second consumption — should be default
      const second = getPostLoginRedirect(mockStorage);
      expect(second).toBe('/');
    });
  });

  describe('Proxy redirect URL preservation', () => {
    it('builds redirect URL with login and returnUrl params', () => {
      const pathname = '/book-creator';
      const homeUrl = new URL('/', 'http://localhost:3000');
      homeUrl.searchParams.set('login', 'true');
      homeUrl.searchParams.set('returnUrl', pathname);

      expect(homeUrl.searchParams.get('login')).toBe('true');
      expect(homeUrl.searchParams.get('returnUrl')).toBe('/book-creator');
      expect(homeUrl.pathname).toBe('/');
    });

    it('handles complex pathnames', () => {
      const pathname = '/channels/classics/sherlock-holmes';
      const homeUrl = new URL('/', 'http://localhost:3000');
      homeUrl.searchParams.set('login', 'true');
      homeUrl.searchParams.set('returnUrl', pathname);

      expect(homeUrl.searchParams.get('returnUrl')).toBe('/channels/classics/sherlock-holmes');
    });
  });
});
