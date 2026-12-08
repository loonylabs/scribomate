'use client';

/**
 * PlayerAuthBanner — single banner shown when any track's GDrive resolve
 * landed in `needsAuth` state. Disables the player below until reconnected.
 *
 * Wraps the existing `<ReconnectGDriveBanner>` for visual consistency
 * with the rest of the app.
 */

import React from 'react';
import { ReconnectGDriveBanner } from '@/components/shared/ReconnectGDriveBanner';

export function PlayerAuthBanner() {
  return (
    <div className="mb-4">
      <ReconnectGDriveBanner />
    </div>
  );
}
