'use client';

import { useEffect, useRef, useState } from 'react';

import { apiFetch } from '@/lib/api/apiFetch';
// Module-level singleton — shared across all component instances
let cachedToken: string | null = null;
let expiresAt: number = 0;
let inflight: Promise<string | null> | null = null;
let refreshTimer: ReturnType<typeof setTimeout> | null = null;

async function fetchGDriveToken(): Promise<string | null> {
  try {
    const res = await apiFetch('/api/auth/gdrive-token');
    if (!res.ok) return null;
    const data = await res.json();
    cachedToken = data.token ?? null;
    expiresAt = data.expiresAt ?? 0;
    return cachedToken;
  } catch {
    return null;
  }
}

export function invalidateGDriveTokenCache(): void {
  cachedToken = null;
  expiresAt = 0;
}

export async function getGDriveToken(): Promise<string | null> {
  // Valid cached token — serve immediately
  if (cachedToken && Date.now() < expiresAt - 5 * 60 * 1000) {
    return cachedToken;
  }

  // Deduplicate concurrent callers — one fetch for all
  if (inflight) return inflight;

  inflight = fetchGDriveToken().finally(() => {
    inflight = null;
  });

  return inflight;
}

export interface UseGDriveTokenResult {
  token: string | null;
  isLoading: boolean;
}

export function useGDriveToken(): UseGDriveTokenResult {
  const [token, setToken] = useState<string | null>(cachedToken);
  const [isLoading, setIsLoading] = useState(!cachedToken);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;

    const load = async () => {
      const t = await getGDriveToken();
      if (!mountedRef.current) return;
      setToken(t);
      setIsLoading(false);

      // Schedule auto-refresh 5 min before expiry
      if (t && expiresAt) {
        const delay = expiresAt - Date.now() - 5 * 60 * 1000;
        if (delay > 0) {
          if (refreshTimer) clearTimeout(refreshTimer);
          refreshTimer = setTimeout(async () => {
            cachedToken = null;
            expiresAt = 0;
            const refreshed = await getGDriveToken();
            if (mountedRef.current) setToken(refreshed);
          }, delay);
        }
      }
    };

    load();

    return () => {
      mountedRef.current = false;
    };
  }, []);

  return { token, isLoading };
}
