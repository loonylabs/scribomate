// src/lib/services/api.client.ts
import { createClient } from '@/lib/supabase/client';
import { apiEvents } from './api.events';
import { logger } from '@/lib/logging';
import { apiFetch } from '@/lib/api/apiFetch';

interface RequestOptions extends RequestInit {
  requiresAuth?: boolean;
}


/**
 * API Client for backend communication
 * Handles JWT token attachment and automatic refresh on 401 errors
 */
class APIClient {
  private baseURL: string;
  private supabase = createClient();

  constructor() {
    this.baseURL = this.resolveBaseUrl();
    logger.debug('Initialized with baseURL', { context: 'APIClient', metadata: { baseURL: this.baseURL || '(same-origin)' } });
  }

  private resolveBaseUrl(): string {
    // Check for explicit override (useful for external APIs)
    const envUrl = process.env.NEXT_PUBLIC_API_URL;
    if (envUrl && typeof envUrl === 'string' && envUrl.trim().length > 0) {
      return envUrl.replace(/\/$/, '');
    }
    // Default: Use empty string for same-origin API routes (Next.js API Routes)
    // This works because all endpoints already start with /api/
    return '';
  }

  /**
   * Get current auth headers with JWT token
   */
  private async getAuthHeaders(): Promise<HeadersInit> {
    if (!this.supabase) {
      logger.warn('Supabase not initialized, no auth headers', { context: 'APIClient' });
      return {};
    }

    try {
      const { data: { session } } = await this.supabase.auth.getSession();

      if (session?.access_token) {
        return {
          'Authorization': `Bearer ${session.access_token}`
        };
      }
    } catch (error) {
      logger.error('Failed to get auth headers', { context: 'APIClient', error: String(error) });
    }

    return {};
  }

  /**
   * Attempt to refresh the session
   */
  private async refreshSession(): Promise<boolean> {
    if (!this.supabase) return false;

    try {
      const { data, error } = await this.supabase.auth.refreshSession();
      if (error || !data.session) {
        logger.error('Session refresh failed', { context: 'APIClient', error: error?.message || 'No session' });
        return false;
      }
      logger.debug('Session refreshed successfully', { context: 'APIClient' });
      return true;
    } catch (error) {
      logger.error('Session refresh error', { context: 'APIClient', error: String(error) });
      return false;
    }
  }

  /**
   * Main request method with retry logic
   */
  async request<T>(
    endpoint: string,
    options: RequestOptions = {}
  ): Promise<T> {
    const { requiresAuth = true, ...fetchOptions } = options;

    // Build headers
    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      ...fetchOptions.headers
    };

    // Add auth headers if required
    if (requiresAuth) {
      const authHeaders = await this.getAuthHeaders();
      Object.assign(headers, authHeaders);
    }

    // Make request
    const url = `${this.baseURL}${endpoint}`;
    logger.debug('Request', { context: 'APIClient', metadata: { method: fetchOptions.method || 'GET', url } });

    try {
      // Route through apiFetch so network failures flip the global
      // online-status store (noteFetchFailure) — without this, the
      // ~80% of services that go through APIClient never report
      // offline state, and the OfflineBanner / UI gates stay stuck
      // on "online" during Android wifi-without-internet outages.
      const response = await apiFetch(url, {
        ...fetchOptions,
        headers,
      });

      // Handle 401 - try to refresh token and retry once
      if (response.status === 401 && requiresAuth) {
        logger.debug('Got 401, attempting token refresh', { context: 'APIClient' });

        const refreshed = await this.refreshSession();
        if (refreshed) {
          // Retry with new token
          const newAuthHeaders = await this.getAuthHeaders();
          Object.assign(headers, newAuthHeaders);

          const retryResponse = await apiFetch(url, {
            ...fetchOptions,
            headers,
          });

          if (!retryResponse.ok) {
            const errorPayload = await retryResponse.json().catch(() => ({
              error: `HTTP ${retryResponse.status}`
            }));
            apiEvents.emit('apiError', { status: retryResponse.status, payload: errorPayload });
            // Handle both formats: { error: string } and { error: { message: string } }
            const errorMessage = typeof errorPayload.error === 'object'
              ? errorPayload.error?.message
              : errorPayload.error;
            throw new Error(errorMessage || errorPayload.message || `HTTP ${retryResponse.status}`);
          }

          return retryResponse.json();
        } else {
          // Refresh failed, throw auth error
          apiEvents.emit('apiError', { status: 401, payload: { error: 'Authentication expired. Please sign in again.' } });
          throw new Error('Authentication expired. Please sign in again.');
        }
      }

      // Handle other errors
      if (!response.ok) {
        const errorPayload = await response.json().catch(() => ({
          error: `HTTP ${response.status}`
        }));
        apiEvents.emit('apiError', { status: response.status, payload: errorPayload });
        // Handle both formats: { error: string } and { error: { message: string } }
        const errorMessage = typeof errorPayload.error === 'object'
          ? errorPayload.error?.message
          : errorPayload.error;
        throw new Error(errorMessage || errorPayload.message || `HTTP ${response.status}`);
      }

      // Success - parse and return JSON
      return response.json();
    } catch (error) {
      logger.error('Request failed', { context: 'APIClient', error: String(error) });
      // Emit a generic error for network issues or other exceptions
      // that don't have a response object.
      if (!(error as any).status) {
        apiEvents.emit('apiError', {
          status: 0, // Use 0 for network/unknown errors
          payload: { error: (error as Error).message || 'A network error occurred.' },
        });
      }
      throw error;
    }
  }

  /**
   * Convenience method: GET request
   */
  get<T>(endpoint: string, options?: RequestOptions): Promise<T> {
    return this.request<T>(endpoint, { ...options, method: 'GET' });
  }

  /**
   * Convenience method: POST request
   */
  post<T>(endpoint: string, body?: any, options?: RequestOptions): Promise<T> {
    return this.request<T>(endpoint, {
      ...options,
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined
    });
  }

  /**
   * Convenience method: PUT request
   */
  put<T>(endpoint: string, body?: any, options?: RequestOptions): Promise<T> {
    return this.request<T>(endpoint, {
      ...options,
      method: 'PUT',
      body: body ? JSON.stringify(body) : undefined
    });
  }

  /**
   * Convenience method: PATCH request
   */
  patch<T>(endpoint: string, body?: any, options?: RequestOptions): Promise<T> {
    return this.request<T>(endpoint, {
      ...options,
      method: 'PATCH',
      body: body ? JSON.stringify(body) : undefined
    });
  }

  /**
   * Convenience method: DELETE request
   * Supports optional body for cascade delete options
   */
  delete<T>(endpoint: string, body?: any, options?: RequestOptions): Promise<T> {
    return this.request<T>(endpoint, {
      ...options,
      method: 'DELETE',
      body: body ? JSON.stringify(body) : undefined
    });
  }
}

// Export singleton instance
export const apiClient = new APIClient();
