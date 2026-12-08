/**
 * Storage Adapter - localStorage wrapper with AsyncStorage-compatible API
 * Provides SSR-safe storage operations for Next.js
 */

import { logger } from '@/lib/logging';

export const StorageAdapter = {
  /**
   * Get an item from storage
   * @param key - Storage key
   * @returns Promise resolving to the stored value or null
   */
  async getItem(key: string): Promise<string | null> {
    if (typeof window === 'undefined') return null;
    try {
      return localStorage.getItem(key);
    } catch (error) {
      logger.error('getItem failed', { context: 'Storage', error: String(error) });
      return null;
    }
  },

  /**
   * Set an item in storage
   * @param key - Storage key
   * @param value - Value to store
   */
  async setItem(key: string, value: string): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(key, value);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'QuotaExceededError') {
        logger.error('Quota exceeded - consider implementing cleanup', { context: 'Storage' });
        // TODO: Implement automatic cleanup strategy
      }
      throw error;
    }
  },

  /**
   * Remove an item from storage
   * @param key - Storage key
   */
  async removeItem(key: string): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      localStorage.removeItem(key);
    } catch (error) {
      logger.error('removeItem failed', { context: 'Storage', error: String(error) });
    }
  },

  /**
   * Clear all items from storage
   */
  async clear(): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      localStorage.clear();
    } catch (error) {
      logger.error('clear failed', { context: 'Storage', error: String(error) });
    }
  },

  /**
   * Get all keys from storage
   * @returns Promise resolving to array of keys
   */
  async getAllKeys(): Promise<string[]> {
    if (typeof window === 'undefined') return [];
    try {
      return Object.keys(localStorage);
    } catch (error) {
      logger.error('getAllKeys failed', { context: 'Storage', error: String(error) });
      return [];
    }
  },

  /**
   * Get multiple items from storage
   * @param keys - Array of storage keys
   * @returns Promise resolving to array of [key, value] pairs
   */
  async multiGet(keys: string[]): Promise<[string, string | null][]> {
    if (typeof window === 'undefined') return keys.map(key => [key, null]);
    try {
      return keys.map(key => [key, localStorage.getItem(key)]);
    } catch (error) {
      logger.error('multiGet failed', { context: 'Storage', error: String(error) });
      return keys.map(key => [key, null]);
    }
  },

  /**
   * Set multiple items in storage
   * @param keyValuePairs - Array of [key, value] pairs
   */
  async multiSet(keyValuePairs: [string, string][]): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      keyValuePairs.forEach(([key, value]) => {
        localStorage.setItem(key, value);
      });
    } catch (error) {
      logger.error('multiSet failed', { context: 'Storage', error: String(error) });
      throw error;
    }
  },

  /**
   * Remove multiple items from storage
   * @param keys - Array of storage keys
   */
  async multiRemove(keys: string[]): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      keys.forEach(key => {
        localStorage.removeItem(key);
      });
    } catch (error) {
      logger.error('multiRemove failed', { context: 'Storage', error: String(error) });
    }
  }
};

// Export as AsyncStorage for compatibility with existing code
export const AsyncStorage = StorageAdapter;

// Default export
export default StorageAdapter;
