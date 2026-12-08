'use client';

/**
 * BeaconOverlay Component
 *
 * Container for all active beacons. Subscribes to beacon controller
 * and renders BeaconEffect components for each active beacon.
 *
 * This component should be rendered at the root level of the app
 * to ensure beacons can overlay any element.
 */

import React, { useEffect, useState } from 'react';
import { beaconController, initializeBeaconBridge } from '@/lib/judy/beacon';
import type { BeaconState } from '@/lib/judy/beacon';
import { BeaconEffect } from './BeaconEffect';

export const BeaconOverlay: React.FC = () => {
  const [beacons, setBeacons] = useState<BeaconState[]>([]);

  useEffect(() => {
    // Initialize beacon bridge (connects event bus to controller)
    const cleanupBridge = initializeBeaconBridge();

    // Subscribe to beacon state changes
    const unsubscribe = beaconController.subscribe(setBeacons);

    return () => {
      unsubscribe();
      cleanupBridge();
    };
  }, []);

  // Don't render anything if no beacons are active
  if (beacons.length === 0) return null;

  return (
    <div
      className="beacon-overlay pointer-events-none fixed inset-0 z-[999]"
      aria-hidden="true"
    >
      {beacons.map((beacon) => (
        <BeaconEffect key={beacon.id} beacon={beacon} />
      ))}
    </div>
  );
};
