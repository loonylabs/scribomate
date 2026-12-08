'use client';

import { useEffect } from 'react';
import { useAuth } from '@/lib/contexts/AuthContext';

/**
 * GlobalGDriveWatcher
 * 
 * Injected into the App to monitor for GDrive auth failures.
 * Since <img> tags are silent, we periodically or on specific events 
 * probe a proxy URL if it's not already marked as failed.
 */
export function GlobalGDriveWatcher() {
  const { isGoogleAuthRequired, setGoogleAuthRequired, isAuthenticated } = useAuth();

  useEffect(() => {
    if (!isAuthenticated || isGoogleAuthRequired) return;

    // We don't want to poll constantly, but we can check once on mount 
    // or when the user navigates to a media-heavy area.
    // For now, we rely on GDriveImage component to trigger the state,
    // but we could add a proactive check here if needed.
    
    // Example proactive check (optional):
    /*
    const checkGDrive = async () => {
      try {
        // Probe a "canary" endpoint or a known small file if possible
        // This is just a conceptual placeholder
      } catch (e) {}
    };
    checkGDrive();
    */
  }, [isAuthenticated, isGoogleAuthRequired]);

  return null;
}
