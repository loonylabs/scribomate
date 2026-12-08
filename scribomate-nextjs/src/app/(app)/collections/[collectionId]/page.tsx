'use client';

import React from 'react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { OfflineGate } from '@/components/pwa/OfflineFallback';
import { CollectionDetailContent } from '@/components/PlotManagement/CollectionDetailContent';

export default function CollectionDetailPage() {
  return (
    <ScreenLayout>
      <OfflineGate>
        <CollectionDetailContent />
      </OfflineGate>
    </ScreenLayout>
  );
}
