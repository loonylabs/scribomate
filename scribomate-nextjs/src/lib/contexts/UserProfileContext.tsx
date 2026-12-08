// src/lib/contexts/UserProfileContext.tsx
'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, ReactNode } from 'react';
import { useAuth } from './AuthContext';
import { createClient } from '@/lib/supabase/client';
import { logger } from '@/lib/logging';

// Type for user profile data
export interface UserProfile {
  id: string;
  email: string;
  displayName?: string;
  avatar?: string;
  preferences?: Record<string, any>;
  createdAt?: string;
  updatedAt?: string;
}

// Type for the context
interface UserProfileContextType {
  profile: UserProfile | null;
  loading: boolean;
  error: Error | null;
  refreshProfile: () => Promise<void>;
}

// Create the context
const UserProfileContext = createContext<UserProfileContextType | undefined>(undefined);

// Provider props type
interface ProviderProps {
  children: ReactNode;
}

export const UserProfileProvider: React.FC<ProviderProps> = ({ children }) => {
  const { user } = useAuth();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<Error | null>(null);
  const supabase = createClient();

  // Load user profile from Supabase - wrapped in useCallback
  const loadProfile = useCallback(async () => {
    if (!user) return;

    setLoading(true);
    setError(null);

    try {
      // EGRESS OPTIMIZATION: Select only needed columns instead of *
      // Note: Using 'as any' cast to allow flexible column selection
      const { data, error: fetchError } = await supabase
        .from('user_profiles')
        .select('id, email, display_name, avatar_url, tier, role, created_at, updated_at')
        .eq('id', user.id)
        .single();

      if (fetchError) {
        // If profile doesn't exist, create a basic one
        if (fetchError.code === 'PGRST116') {
          const basicProfile: UserProfile = {
            id: user.id,
            email: user.email || '',
            displayName: user.email?.split('@')[0] || 'User',
          };
          setProfile(basicProfile);
        } else {
          throw fetchError;
        }
      } else {
        setProfile(data as UserProfile);
      }
    } catch (err) {
      logger.error('Error loading profile', { context: 'UserProfileContext', error: err instanceof Error ? err.message : String(err) });
      setError(err as Error);
      // Set basic profile even on error
      if (user) {
        setProfile({
          id: user.id,
          email: user.email || '',
          displayName: user.email?.split('@')[0] || 'User',
        });
      }
    } finally {
      setLoading(false);
    }
  }, [user, supabase]);

  // Load profile when user changes
  useEffect(() => {
    if (user) {
      loadProfile();
    } else {
      setProfile(null);
      setError(null);
    }
  }, [user, loadProfile]);

  // (No updateProfile: the one that lived here upserted columns that do not
  // exist — `avatar`, `preferences` — needed an INSERT grant a browser never had,
  // and had no caller. Removed 2026-10-15 with the client lockdown; profile
  // writes from the browser are limited to CLIENT_WRITABLE_PROFILE_COLUMNS.)

  // Refresh profile from server - wrapped in useCallback
  const refreshProfile = useCallback(async () => {
    await loadProfile();
  }, [loadProfile]);

  // Memoized context value to prevent unnecessary re-renders
  const value = useMemo<UserProfileContextType>(() => ({
    profile,
    loading,
    error,
    refreshProfile,
  }), [profile, loading, error, refreshProfile]);

  return (
    <UserProfileContext.Provider value={value}>
      {children}
    </UserProfileContext.Provider>
  );
};

// Hook to use user profile context
export const useUserProfile = (): UserProfileContextType => {
  const context = useContext(UserProfileContext);
  if (context === undefined) {
    throw new Error('useUserProfile must be used within a UserProfileProvider');
  }
  return context;
};
