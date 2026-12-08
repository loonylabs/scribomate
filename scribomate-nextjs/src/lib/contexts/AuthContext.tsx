'use client';

/**
 * AuthContext - Authentication context for Next.js
 * Migrated from React Native Expo
 */

import { createContext, useContext, useEffect, useState, useCallback, useMemo, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Session, User } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';
import { complianceService } from '@/lib/services/compliance.service';
import { logger } from '@/lib/logging';
import { useOAuthTokenSync } from '@/lib/hooks/auth/useOAuthTokenSync';
import { useGDriveTokenHealth } from '@/lib/hooks/auth/useGDriveTokenHealth';
import {
  clearAllOfflineStorage,
  readLastAuthUserId,
  writeLastAuthUserId,
} from '@/lib/storage/offlineStorageReset.service';

import { apiFetch } from '@/lib/api/apiFetch';
export type UserRole = 'user' | 'moderator' | 'admin';
export type AccountStatus = 'pending' | 'approved';

interface AuthContextType {
  session: Session | null;
  user: User | null;
  tier: string | null;
  displayName: string | null;
  role: UserRole;
  accountStatus: AccountStatus;
  isLoading: boolean;
  isAuthenticated: boolean;
  // Google Auth required state (for GDrive reconnect)
  isGoogleAuthRequired: boolean;
  setGoogleAuthRequired: (required: boolean) => void;
  // Login dialog state (for global login modal)
  loginDialogOpen: boolean;
  openLoginDialog: (returnUrl?: string) => void;
  closeLoginDialog: () => void;
  // Auth methods
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  refreshUserProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/**
 * Advanced effects only relevant for authenticated app routes:
 * - OAuth token persistence to database
 * - GDrive token health probe (detects expired refresh-tokens)
 *
 * Skipped on Marketing routes to avoid useless backend calls for
 * anonymous landing-page visitors.
 */
function AuthAdvancedEffects({
  setIsGoogleAuthRequired,
}: {
  setIsGoogleAuthRequired: (required: boolean) => void;
}) {
  useOAuthTokenSync(setIsGoogleAuthRequired);
  useGDriveTokenHealth(setIsGoogleAuthRequired);
  return null;
}

export function AuthProvider({
  children,
  enableAdvancedSync = false,
}: {
  children: ReactNode;
  enableAdvancedSync?: boolean;
}) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [tier, setTier] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [role, setRole] = useState<UserRole>('user');
  const [accountStatus, setAccountStatus] = useState<AccountStatus>('pending');
  const [isLoading, setIsLoading] = useState(true);
  const [loginDialogOpen, setLoginDialogOpen] = useState(false);
  const [isGoogleAuthRequired, setIsGoogleAuthRequired] = useState(false);

  const supabase = createClient();
  const router = useRouter();

  // Login dialog functions
  const openLoginDialog = useCallback((returnUrl?: string) => {
    if (returnUrl && typeof window !== 'undefined') {
      sessionStorage.setItem('scribomate-login-return-url', returnUrl);
    }
    logger.debug('Opening login dialog', { context: 'AuthContext', metadata: { returnUrl } });
    setLoginDialogOpen(true);
  }, []);

  const closeLoginDialog = useCallback(() => {
    logger.debug('Closing login dialog', { context: 'AuthContext' });
    setLoginDialogOpen(false);
  }, []);

  /**
   * Refresh user profile data from database
   * Fetches tier, display_name, and role from user_profiles table
   */
  const refreshUserProfile = useCallback(async () => {
    if (!session?.user) return;

    try {
      const { data, error } = await supabase
        .from('user_profiles')
        .select('tier, display_name, role, account_status')
        .eq('id', session.user.id)
        .single() as { data: { tier: string | null; display_name: string | null; role: UserRole | null; account_status: AccountStatus | null } | null; error: any };

      if (error) {
        const errorMsg = error instanceof Error ? error.message : typeof error === 'object' && error !== null && 'message' in error ? String((error as any).message) : JSON.stringify(error);
        logger.error('Failed to fetch user profile', { context: 'AuthContext', error: errorMsg });
        return;
      }

      if (data) {
        setTier(data.tier);
        setDisplayName(data.display_name);
        setRole((data.role as UserRole) || 'user');
        setAccountStatus((data.account_status as AccountStatus) || 'pending');
        logger.info('User profile refreshed', { context: 'AuthContext', metadata: { tier: data.tier, displayName: data.display_name, role: data.role, accountStatus: data.account_status } });
      }
    } catch (error) {
      logger.error('Error refreshing user profile', { context: 'AuthContext', error: String(error) });
    }
  }, [session?.user, supabase]);

  useEffect(() => {
    // Initial session check
    supabase.auth.getSession().then(({ data: { session } }) => {
      logger.debug('Initial session check', { context: 'AuthContext', metadata: { hasToken: !!session?.access_token } });
      setSession(session);
      setUser(session?.user ?? null);
      setIsLoading(false);
    });

    // Setup auth state change listener
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, session) => {
      logger.info('Auth state changed', { context: 'AuthContext', metadata: { event: _event } });
      setSession(session);
      setUser(session?.user ?? null);
      setIsLoading(false);

      // Clear profile data on sign out; profile refresh is handled by a
      // dedicated useEffect that reacts to session?.user?.id changes.
      if (session) {
        // Note: ToS acceptance is handled in a separate useEffect below
        // to ensure it runs after the page is fully stable (not during OAuth redirect)
      } else {
        setTier(null);
        setDisplayName(null);
        setRole('user');
        setAccountStatus('pending');
        setIsGoogleAuthRequired(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  // Refresh user profile (tier, displayName, role) when session becomes available.
  // This useEffect reacts to session?.user?.id changes, ensuring refreshUserProfile
  // always runs with the correct closure (avoiding the stale closure that would occur
  // if called from inside onAuthStateChange's empty-deps callback).
  useEffect(() => {
    if (session?.user) {
      refreshUserProfile();
    }
  }, [session?.user?.id, refreshUserProfile]);

  // PWA cross-user-bleed defense: if the just-loaded session belongs to a
  // different user than the one who last used this device, wipe persistent
  // offline state before any consumer hook (useGDriveMedia, useOfflineBooks,
  // …) reads from it. Covers the case where signOut was skipped (browser
  // crash, manual cookie deletion).
  const currentUserId = session?.user?.id ?? null;
  useEffect(() => {
    if (!currentUserId) return;
    const previous = readLastAuthUserId();
    if (previous && previous !== currentUserId) {
      // Update lastUserId only AFTER the wipe resolves — a crash mid-wipe
      // would otherwise leave the localStorage marker pointing at the new
      // user while A's data is still partially on disk, and the next login
      // wouldn't re-trigger the wipe.
      void clearAllOfflineStorage().then(() => writeLastAuthUserId(currentUserId));
    } else {
      writeLastAuthUserId(currentUserId);
    }
  }, [currentUserId]);

  // Process pending ToS acceptance after user is logged in (§ 305 BGB compliance)
  // This runs in a separate useEffect to ensure it executes AFTER the OAuth redirect
  // is complete and the page is stable - not during the redirect which gets interrupted
  useEffect(() => {
    // Only process if user is authenticated and page has loaded
    if (!user || isLoading) return;

    const processTos = async () => {
      try {
        logger.debug('Checking for pending ToS acceptance', { context: 'AuthContext' });
        await complianceService.processPendingTosAcceptance();
      } catch (error) {
        logger.error('Failed to process pending ToS acceptance', { context: 'AuthContext', error: String(error) });
      }
    };

    processTos();
  }, [user, isLoading]); // Run when user changes (login) or loading completes

  // Auth methods wrapped in useCallback
  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    logger.info('Email sign in successful', { context: 'AuthContext' });
  }, [supabase]);

  const signUp = useCallback(async (email: string, password: string) => {
    // Persist the user's UI-locale on first sign-up so the `handle_new_user`
    // trigger can populate `user_profiles.preferred_locale`. Drives locale-
    // aware auth emails (Welcome, Password-Reset, Email-Confirmation).
    const cookieMatch =
      typeof document !== 'undefined'
        ? document.cookie.match(/i18nextLng=([^;]+)/)
        : null;
    const cookieLocale = cookieMatch?.[1]?.toLowerCase().slice(0, 2);
    const preferred_locale =
      cookieLocale === 'de' || cookieLocale === 'en' ? cookieLocale : 'de';

    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { preferred_locale } },
    });
    if (error) throw error;
    logger.info('Sign up successful', {
      context: 'AuthContext',
      metadata: { preferred_locale },
    });
  }, [supabase]);

  const signInWithGoogle = useCallback(async () => {
    // Use NEXT_PUBLIC_APP_URL for consistent redirect, falling back to window.location.origin
    // This ensures localhost/127.0.0.1 mismatch doesn't break OAuth
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || (typeof window !== 'undefined' ? window.location.origin : undefined);
    const nextPath = typeof window !== 'undefined' ? window.location.pathname + window.location.search : '';
    const redirectTo = appUrl ? `${appUrl}/auth/callback?next=${encodeURIComponent(nextPath)}` : undefined;

    logger.debug('Google sign in - redirectTo', { context: 'AuthContext', metadata: { redirectTo } });

    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        // Request Google Drive access (drive.file scope = files created by app only)
        scopes: 'https://www.googleapis.com/auth/drive.file',
        queryParams: {
          access_type: 'offline',
          prompt: 'consent',
        },
        redirectTo
      }
    });
    if (error) throw error;
    logger.info('Google sign in initiated', { context: 'AuthContext' });
  }, [supabase]);

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    setTier(null);
    setDisplayName(null);
    setRole('user');
    setAccountStatus('pending');

    // PWA wipe: previous user's downloaded books, cached API responses,
    // listening-position buffers must not be visible to the next user on a
    // shared device. See offlineStorageReset.service for the layer list.
    writeLastAuthUserId(null);
    await clearAllOfflineStorage();

    logger.info('Sign out successful', { context: 'AuthContext' });

    // Navigate to / so the user leaves the authenticated context
    // immediately rather than seeing a stale dashboard until the next
    // click. router.refresh() additionally re-runs the proxy middleware
    // and any Server Components that depend on auth state.
    router.push('/');
    router.refresh();
  }, [supabase, router]);

  const deleteAccount = useCallback(async () => {
    logger.debug('deleteAccount function called', { context: 'AuthContext' });

    if (!session?.access_token) {
      logger.error('No access token in session', { context: 'AuthContext' });
      throw new Error('No access token available');
    }

    try {
      // Use internal Next.js API route
      logger.debug('Calling delete account API', { context: 'AuthContext' });
      const response = await apiFetch('/api/users/account/delete', {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${session.access_token}`,
          'Content-Type': 'application/json'
        }
      });

      logger.debug('API response received', { context: 'AuthContext', metadata: { status: response.status } });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        logger.error('API error during account deletion', { context: 'AuthContext', error: JSON.stringify(errorData) });
        // The envelope is { error: { code, message } }. Passing the object to
        // Error() yields "[object Object]" and swallows the refusal — which for
        // a deletion is the sentence naming the fourteen-day turnaround.
        throw new Error(errorData?.error?.message || 'Failed to delete account');
      }

      logger.debug('API success, signing out', { context: 'AuthContext' });

      // After successful deletion, sign out and clear all local state
      try {
        await supabase.auth.signOut();
      } catch (signOutError) {
        logger.warn('Sign out error (continuing anyway)', { context: 'AuthContext', error: String(signOutError) });
      }

      // Force clear all auth-related state
      setSession(null);
      setUser(null);
      setTier(null);
      setDisplayName(null);
      setRole('user');
      setAccountStatus('pending');

      // Clear localStorage to ensure clean state
      if (typeof window !== 'undefined') {
        // Clear Supabase auth tokens
        const keysToRemove = Object.keys(localStorage).filter(key =>
          key.startsWith('sb-') || key.includes('supabase')
        );
        keysToRemove.forEach(key => localStorage.removeItem(key));
        logger.debug('Cleared localStorage auth keys', { context: 'AuthContext', metadata: { keys: keysToRemove } });
      }

      logger.info('Account deleted and signed out successfully', { context: 'AuthContext' });
    } catch (error) {
      logger.error('Account deletion error', { context: 'AuthContext', error: String(error) });
      throw error;
    }
  }, [session?.access_token, supabase]);

  // Memoized context value to prevent unnecessary re-renders
  const value = useMemo<AuthContextType>(() => ({
    session,
    user,
    tier,
    displayName,
    role,
    accountStatus,
    isLoading,
    isAuthenticated: !!session,
    // Google Auth required state
    isGoogleAuthRequired,
    setGoogleAuthRequired: setIsGoogleAuthRequired,
    // Login dialog state
    loginDialogOpen,
    openLoginDialog,
    closeLoginDialog,
    // Auth methods
    signIn,
    signUp,
    signInWithGoogle,
    signOut,
    deleteAccount,
    refreshUserProfile,
  }), [
    session,
    user,
    tier,
    displayName,
    role,
    accountStatus,
    isLoading,
    isGoogleAuthRequired,
    setIsGoogleAuthRequired,
    loginDialogOpen,
    openLoginDialog,
    closeLoginDialog,
    signIn,
    signUp,
    signInWithGoogle,
    signOut,
    deleteAccount,
    refreshUserProfile,
  ]);

  return (
    <AuthContext.Provider value={value}>
      {enableAdvancedSync && (
        <AuthAdvancedEffects setIsGoogleAuthRequired={setIsGoogleAuthRequired} />
      )}
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
