/**
 * useOAuthTokenSync Hook
 *
 * Automatically syncs OAuth tokens to persistent storage after login.
 * Listens to Supabase auth state changes and triggers token sync API call.
 *
 * Usage: Call once in root layout or auth provider.
 *
 * @since GDrive Token Persistence Feature
 */

'use client';

import { useEffect, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import { logger } from '@/lib/logging';

import { apiFetch } from '@/lib/api/apiFetch';
export function useOAuthTokenSync(setGoogleAuthRequired?: (required: boolean) => void) {
  const hasInitialized = useRef(false);
  const lastSyncTimestamp = useRef<number>(0);

  useEffect(() => {
    if (hasInitialized.current) return;
    hasInitialized.current = true;

    const supabase = createClient();

    // Listen to auth state changes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      console.log('[OAuthTokenSync] Auth state changed', { 
        event, 
        hasSession: !!session, 
        hasProviderToken: !!session?.provider_token,
        provider: session?.user?.app_metadata?.provider 
      });

      // Sync on SIGNED_IN or INITIAL_SESSION (if tokens are present)
      if (event !== 'SIGNED_IN' && event !== 'INITIAL_SESSION') {
        return;
      }

      // Skip if no session or no user
      if (!session?.user) return;

      // Check if provider is OAuth
      const provider = session.user.app_metadata?.provider;
      if (!provider || (provider !== 'google' && provider !== 'microsoft')) return;

      // Check if session has provider tokens
      if (!session.provider_token) {
        console.log('[OAuthTokenSync] No provider token in session, skipping sync');
        return;
      }

      console.log('[OAuthTokenSync] ✅ Session has provider tokens, proceeding with sync');

      // Sync tokens to persistent storage
      try {
        console.log('[OAuthTokenSync] Calling sync-tokens API...');

        const response = await apiFetch('/api/auth/oauth/sync-tokens', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        });

        if (!response.ok) {
          const data = await response.json();
          logger.warn('[OAuthTokenSync] Sync failed', {
            context: 'useOAuthTokenSync',
            metadata: { status: response.status, code: data.code, message: data.message },
          });
          // Token saved without drive.file scope — show reconnect banner immediately
          if (data.code === 'INSUFFICIENT_SCOPE' && provider === 'google') {
            console.warn('[OAuthTokenSync] Token missing drive.file scope — triggering reconnect UI');
            if (setGoogleAuthRequired) setGoogleAuthRequired(true);
          }
          return;
        }

        lastSyncTimestamp.current = Date.now();

        // Reset re-auth requirement state after successful sync
        if (provider === 'google') {
          console.log('[OAuthTokenSync] Successfully synced Google tokens, resetting re-auth banner');
          if (setGoogleAuthRequired) setGoogleAuthRequired(false);
        }

        logger.info('[OAuthTokenSync] Tokens synced successfully', {
          context: 'useOAuthTokenSync',
          metadata: { event, provider },
        });
      } catch (error) {
        logger.error('[OAuthTokenSync] Sync error', {
          context: 'useOAuthTokenSync',
          error: String(error),
        });
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);
}
