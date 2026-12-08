'use client';

// src/app/world-editor/page.tsx
/**
 * World Editor Page
 *
 * Dedicated page for viewing and editing a world's details, characters, series, and lore.
 * Uses TwoColumnLayout with:
 * - Left column: World Details + WorldLore (default) or Character Details
 * - Right column (Sidepanel): Navigation - Series, Characters, WorldLore panels
 *
 * Entry: ?worldId=uuid
 *
 * @since BS03 - World Editor Page
 * @since World Editor Restructure - New layout with navigation panels
 */

import React, { useEffect, useMemo, useCallback, Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { OfflineGate } from '@/components/pwa/OfflineFallback';
import { TwoColumnLayout } from '@/components/layout/TwoColumnLayout';
import { UnifiedPageBase } from '@/components/layout/UnifiedPageBase/UnifiedPageBase';
import { UnifiedSidepanel } from '@/components/layout/UnifiedSidepanel/UnifiedSidepanel';
import { useWorld, WorldProvider } from '@/lib/contexts/WorldContext';
import { useSeries, SeriesProvider } from '@/lib/contexts/SeriesContext';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useTwoColumnCollapse } from '@/components/layout/hooks/useTwoColumnCollapse';
import { useWorldEditorSelection } from '@/lib/hooks/worldEditor';
import { useToast } from '@/lib/hooks/useToast';
import { apiClient } from '@/lib/services/api.client';
import { WorldEditorDetailView } from '@/components/WorldEditor/details';
import {
  createWorldEditorSidepanelConfig,
  createWorldEditorSidepanelData,
} from '@/components/WorldEditor/worldEditorSidepanelConfig';
import { entityToCharacter } from '@/types/ScribomateBookData';
import type { WorldLore } from '@/types/world-lore.types';
import type { Character } from '@/types/ScribomateBookData';

function WorldEditorPageContent() {
  const { t } = useTranslation();
  const router = useRouter();
  const toast = useToast();
  const searchParams = useSearchParams();
  const worldId = searchParams.get('worldId');

  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();

  // World Context
  const {
    currentWorld,
    isLoadingWorlds,
    isLoadingEntities,
    worldError,
    loadWorld,
    loadEntities,
    updateWorld,
    setCurrentWorld,
    getEntitiesByType,
    createEntity,
    entities,
  } = useWorld();

  // Series Context
  const {
    seriesList,
    isLoadingSeries,
    createSeries,
  } = useSeries();

  // WorldLore State
  const [worldLore, setWorldLore] = useState<WorldLore | null>(null);
  const [isLoadingWorldLore, setIsLoadingWorldLore] = useState(false);

  // Selection State (World Editor specific)
  const {
    selection,
    expandedPanel,
    selectDefault,
    selectCharacter,
    togglePanel,
    selectedCharacterId,
  } = useWorldEditorSelection();

  // Two Column Layout State
  const {
    leftCollapsed,
    rightCollapsed,
    leftWidth,
    toggleLeft,
    toggleRight,
    handleResize,
    swapPanels,
  } = useTwoColumnCollapse({
    persistKey: 'worldEditor:columnWidth',
    defaultLeftWidth: 55,
  });

  // Get characters from WorldContext
  const characterEntities = getEntitiesByType('character');
  const characters = useMemo<Character[]>(() => {
    return characterEntities.map(entityToCharacter);
  }, [characterEntities]);

  // Filter series for this world
  const worldSeries = useMemo(() => {
    if (!worldId) return [];
    return seriesList.filter((s) => s.worldId === worldId);
  }, [seriesList, worldId]);

  // Load world and entities on mount
  useEffect(() => {
    if (!worldId || !isAuthenticated) return;

    const loadData = async () => {
      const world = await loadWorld(worldId);
      if (world) {
        setCurrentWorld(world);
        await loadEntities(worldId);
      }
    };
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldId, isAuthenticated]);

  // Load WorldLore on mount
  useEffect(() => {
    if (!worldId || !isAuthenticated) return;

    const loadWorldLore = async () => {
      setIsLoadingWorldLore(true);
      try {
        const response = await apiClient.get<{ success: boolean; worldLore: WorldLore | null }>(
          `/api/worlds/${worldId}/lore`
        );
        if (response.success) {
          setWorldLore(response.worldLore);
        }
      } catch (error) {
        console.error('Failed to load WorldLore:', error);
        // Don't show toast - just leave worldLore as null
      } finally {
        setIsLoadingWorldLore(false);
      }
    };
    loadWorldLore();
  }, [worldId, isAuthenticated]);

  // Sidepanel config (memoized)
  const sidepanelConfig = useMemo(() => createWorldEditorSidepanelConfig(), []);

  // Handlers
  const handleUpdateWorld = useCallback(
    async (id: string, updates: Partial<{ name: string; description: string }>) => {
      return updateWorld(id, updates);
    },
    [updateWorld]
  );

  const handleCreateSeries = useCallback(async () => {
    if (!worldId) return;
    try {
      const series = await createSeries(worldId, t('worldEditor.newSeries', 'New Series'));
      toast.success(t('worldEditor.seriesCreated', 'Series created'));
      router.push(`/series-manager?seriesId=${series.id}`);
    } catch {
      toast.error(t('worldEditor.seriesCreateError', 'Failed to create series'));
    }
  }, [worldId, createSeries, toast, t, router]);

  const handleCreateCharacter = useCallback(async () => {
    if (!worldId) return;
    try {
      const newEntity = await createEntity(worldId, 'character', t('worldEditor.newCharacter', 'New Character'));
      toast.success(t('worldEditor.characterCreated', 'Character created'));
      // Select the new character for editing
      if (newEntity?.id) {
        selectCharacter(newEntity.id);
      }
    } catch {
      toast.error(t('worldEditor.characterCreateError', 'Failed to create character'));
    }
  }, [worldId, createEntity, toast, t, selectCharacter]);

  // Sidepanel data (memoized)
  const sidepanelData = useMemo(
    () => createWorldEditorSidepanelData({
      series: worldSeries,
      isLoadingSeries,
      onCreateSeries: handleCreateSeries,
      characters,
      characterEntities,
      isLoadingCharacters: isLoadingEntities,
      selectedCharacterId,
      onSelectCharacter: selectCharacter,
      onCreateCharacter: handleCreateCharacter,
      worldLore,
      isLoadingWorldLore,
      expandedPanel,
      onTogglePanel: togglePanel,
    }),
    [
      worldSeries,
      isLoadingSeries,
      handleCreateSeries,
      characters,
      characterEntities,
      isLoadingEntities,
      selectedCharacterId,
      selectCharacter,
      handleCreateCharacter,
      worldLore,
      isLoadingWorldLore,
      expandedPanel,
      togglePanel,
    ]
  );

  // No worldId in URL
  if (!worldId) {
    return (
      <ScreenLayout withFooter={false} withHeader={false}>
        <div className="min-h-screen flex flex-col items-center justify-center bg-background">
          <p className="text-text-muted mb-4">{t('worldEditor.noWorldSelected', 'No world selected')}</p>
          <button
            onClick={() => router.push('/')}
            className="text-accent-violet hover:underline"
          >
            {t('common.backToHome', 'Back to Home')}
          </button>
        </div>
      </ScreenLayout>
    );
  }

  // Loading (includes auth loading state)
  if (isAuthLoading || isLoadingWorlds || !currentWorld) {
    return (
      <ScreenLayout withFooter={false} withHeader={false}>
        <div className="min-h-screen flex flex-col items-center justify-center bg-background">
          <Loader2 className="w-12 h-12 animate-spin text-accent-violet mb-6" />
          <p className="text-text-muted font-light tracking-widest uppercase text-xs">
            {t('worldEditor.loading', 'Loading world...')}
          </p>
        </div>
      </ScreenLayout>
    );
  }

  // Error
  if (worldError) {
    return (
      <ScreenLayout withFooter={false} withHeader={false}>
        <div className="min-h-screen flex flex-col items-center justify-center bg-background">
          <p className="text-red-500 mb-4">{worldError}</p>
          <button
            onClick={() => router.push('/')}
            className="text-accent-violet hover:underline"
          >
            {t('common.backToHome', 'Back to Home')}
          </button>
        </div>
      </ScreenLayout>
    );
  }

  return (
    <ScreenLayout withFooter={false} withHeader={false}>
      <TwoColumnLayout
        floatingMenu={{
          text: currentWorld.name || t('worldEditor.title', 'World Editor'),
        }}
        leftContent={
          <UnifiedPageBase
            isCollapsed={leftCollapsed}
            otherPanelCollapsed={rightCollapsed}
            width={leftWidth}
            onToggleCollapse={toggleLeft}
            panelSide="left"
            metadata={{ title: t('worldEditor.title', 'World Editor') }}
            hideHeader={true}
          >
            <WorldEditorDetailView
              selection={selection}
              world={currentWorld}
              onUpdateWorld={handleUpdateWorld}
              worldLore={worldLore}
              isLoadingWorldLore={isLoadingWorldLore}
              onBackToOverview={selectDefault}
            />
          </UnifiedPageBase>
        }
        rightContent={
          <UnifiedSidepanel
            config={sidepanelConfig}
            data={sidepanelData}
            isCollapsed={rightCollapsed}
            otherPanelCollapsed={leftCollapsed}
            width={100 - leftWidth}
            onToggleCollapse={toggleRight}
            hideHeader={true}
            variant="flush"
            hideTabsWhenSingle={true}
          />
        }
        externalCollapseState={{
          leftCollapsed,
          rightCollapsed,
          toggleLeft,
          toggleRight,
          handleResize,
          swapPanels,
        }}
      />
    </ScreenLayout>
  );
}

// Loading fallback for Suspense
function LoadingFallback() {
  return (
    <ScreenLayout withFooter={false} withHeader={false}>
      <div className="min-h-screen flex flex-col items-center justify-center bg-background">
        <Loader2 className="w-12 h-12 animate-spin text-accent-violet mb-6" />
        <p className="text-text-muted font-light tracking-widest uppercase text-xs">
          Loading...
        </p>
      </div>
    </ScreenLayout>
  );
}

export default function WorldEditorPage() {
  return (
    <OfflineGate>
      <WorldProvider>
        <SeriesProvider>
          <Suspense fallback={<LoadingFallback />}>
            <WorldEditorPageContent />
          </Suspense>
        </SeriesProvider>
      </WorldProvider>
    </OfflineGate>
  );
}
