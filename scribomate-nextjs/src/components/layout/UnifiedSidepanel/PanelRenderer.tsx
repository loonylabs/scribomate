'use client';

// src/components/layout/UnifiedSidepanel/PanelRenderer.tsx
import React from 'react';
import { PanelConfig, SidepanelBehaviors, PanelRendererProps } from './types';
import { EntityPanelRenderer } from './renderers/EntityPanelRenderer';
import { ConversationPanelRenderer } from './renderers/ConversationPanelRenderer';
import { JsonViewRenderer } from './renderers/JsonViewRenderer';
import { ImportExportRenderer } from './renderers/ImportExportRenderer';

/**
 * Type guard to check if config has required entityConfig
 */
const isEntityConfig = (config: PanelConfig): config is PanelConfig & { entityConfig: NonNullable<PanelConfig['entityConfig']> } => {
  return config.renderStrategy === 'entity' && !!config.entityConfig;
};

/**
 * Type guard to check if config has custom renderer
 */
const isCustomConfig = (config: PanelConfig): config is PanelConfig & { customRenderer: NonNullable<PanelConfig['customRenderer']> } => {
  return config.renderStrategy === 'custom' && !!config.customRenderer;
};

export const PanelRenderer: React.FC<PanelRendererProps> = ({
  config,
  data,
  onUpdate,
  behaviors,
  metadata,
}) => {
  // Type guard for entity strategy
  if (isEntityConfig(config)) {
    return <EntityPanelRenderer config={config.entityConfig} data={data} onUpdate={onUpdate} />;
  }

  switch (config.renderStrategy) {
    case 'conversation':
      if (!config.conversationConfig) {
        return <div className="p-4 text-red-500">Error: Conversation render strategy requires conversationConfig</div>;
      }
      return <ConversationPanelRenderer config={config.conversationConfig} data={data} onUpdate={onUpdate} behaviors={behaviors} metadata={metadata} />;
    case 'json':
      return <JsonViewRenderer data={data} />;
    case 'import-export':
      return <ImportExportRenderer actions={config.additionalActions} />;
    case 'custom':
      if (isCustomConfig(config)) {
        return config.customRenderer({ data, onUpdate, behaviors, metadata });
      }
      return <div className="p-4 text-red-500">Error: Custom render strategy requires customRenderer function</div>;
    default:
      return <div className="p-4 text-red-500">Unknown render strategy: {config.renderStrategy}</div>;
  }
};

export default PanelRenderer;
