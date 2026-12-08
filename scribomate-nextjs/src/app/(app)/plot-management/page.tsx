'use client';

import React from 'react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { OfflineGate } from '@/components/pwa/OfflineFallback';
import { PlotManagementContent } from '@/components/PlotManagement/PlotManagementContent';

export default function PlotManagementPage() {
  return (
    <ScreenLayout>
      <OfflineGate>
        <PlotManagementContent />
      </OfflineGate>
    </ScreenLayout>
  );
}
