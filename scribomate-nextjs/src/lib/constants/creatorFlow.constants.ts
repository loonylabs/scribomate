'use client';

import { useTranslation } from 'react-i18next';

/**
 * Hook that returns the translated steps for the creator flow progress indicator.
 * Used by: ModeTypeSelectionScreen, WhiteboardStrategySelectionScreen,
 * DialogEntryScreen, DecompositionEntryScreen, WildIdeasEntryScreen
 */
export const useCreatorFlowSteps = () => {
  const { t } = useTranslation();

  return [
    { label: t('creatorFlow.steps.outset', 'Starting Point') },
    { label: t('creatorFlow.steps.type', 'Type') },
    { label: t('creatorFlow.steps.details', 'Details') },
  ];
};

/**
 * Step indices for each screen in the creator flow.
 */
export const CREATOR_FLOW_STEP_INDICES = {
  MODE_TYPE_SELECTION: 0,  // Step 1: Type
  STRATEGY_SELECTION: 1,   // Step 2: Mode
  ENTRY_SCREEN: 2,         // Step 3: Create
} as const;
