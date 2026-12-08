/**
 * Shared Authentication Utilities for API Routes
 *
 * Provides consistent authentication handling across all API routes.
 */

import { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';

export interface AuthenticatedUser {
  id: string;
  email?: string;
}

export interface AuthResult {
  user: AuthenticatedUser;
  supabase: SupabaseClient;
}

export class AuthenticationError extends Error {
  constructor(message = 'Authentication required') {
    super(message);
    this.name = 'AuthenticationError';
  }
}

export class ModelAccessError extends Error {
  public readonly modelName: string;

  constructor(modelName: string) {
    super(`Access denied for model: ${modelName}`);
    this.name = 'ModelAccessError';
    this.modelName = modelName;
  }
}

/**
 * Authenticates a user via Supabase (cookie-based)
 * @throws AuthenticationError if user is not authenticated
 * @returns The authenticated user
 * @deprecated Use requireAuthWithClient() for new code that needs Supabase access
 */
export async function requireAuth(): Promise<AuthenticatedUser> {
  const { user } = await requireAuthWithClient();
  return user;
}

/**
 * Authenticates a user and returns both user and Supabase client
 * Use this when you need the Supabase client for subsequent operations
 * @throws AuthenticationError if user is not authenticated
 * @returns Object with authenticated user and Supabase client
 */
export async function requireAuthWithClient(): Promise<AuthResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new AuthenticationError();
  }

  return {
    user: {
      id: user.id,
      email: user.email,
    },
    supabase,
  };
}

/**
 * Gets the authenticated user or null if not authenticated
 * Use this when authentication is optional
 */
export async function getOptionalAuth(): Promise<AuthenticatedUser | null> {
  try {
    return await requireAuth();
  } catch {
    return null;
  }
}
