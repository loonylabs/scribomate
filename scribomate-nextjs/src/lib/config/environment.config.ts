// src/lib/config/environment.config.ts
/**
 * Centralized environment detection utilities.
 * Used to determine runtime environment (local dev vs cloud).
 */

/**
 * Checks if the app is connected to a local Supabase instance.
 * Local Supabase runs on 127.0.0.1:54321 via Docker.
 *
 * @returns true if connected to local Supabase, false otherwise
 */
export function isLocalSupabase(): boolean {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  return supabaseUrl.includes('127.0.0.1');
}

/**
 * Checks if the app is running in development mode.
 *
 * @returns true if NODE_ENV is 'development'
 */
export function isDevelopment(): boolean {
  return process.env.NODE_ENV === 'development';
}

/**
 * Checks if the app is running in production mode.
 *
 * @returns true if NODE_ENV is 'production'
 */
export function isProduction(): boolean {
  return process.env.NODE_ENV === 'production';
}

/**
 * Environment configuration object for easy destructuring.
 */
export const ENV = {
  isLocalSupabase: isLocalSupabase(),
  isDevelopment: isDevelopment(),
  isProduction: isProduction(),
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
} as const;
