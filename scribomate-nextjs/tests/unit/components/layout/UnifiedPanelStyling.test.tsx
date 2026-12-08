// @vitest-environment jsdom
// @ts-nocheck - SidepanelConfig type mismatch
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { UnifiedSidepanel } from '@/components/layout/UnifiedSidepanel';
import { UnifiedPageBase } from '@/components/layout/UnifiedPageBase/UnifiedPageBase';
import React from 'react';

// Mock the dependencies
vi.mock('@/lib/contexts/ThemeContext', () => ({
  useTheme: () => ({ isDarkMode: false }),
}));

vi.mock('@/components/shared/TabBar', () => ({
  TabBar: () => <div data-testid="tab-bar">TabBar</div>,
}));

vi.mock('@/components/layout/UnifiedSidepanel/PanelRenderer', () => ({
  PanelRenderer: () => <div data-testid="panel-renderer">Content</div>,
}));

describe('UnifiedPanelStyling', () => {
  describe('UnifiedSidepanel', () => {
    it('should apply correct background tokens for panel (bg-panel)', () => {
      const config = {
        defaultTab: 'tab1',
        tabs: { tab1: { defaultLabel: 'Tab 1' } },
        panels: { tab1: { type: 'test' } },
      };
      const data = { tab1: {} };

      render(
        <UnifiedSidepanel
          config={config}
          data={data}
          isCollapsed={false}
          otherPanelCollapsed={false}
          width={50}
        />
      );

      // We are looking for the Inner Card Container which previously had bg-white dark:bg-gray-800
      // We expect it to now have bg-light-paper and dark:bg-dark-panel
      // Note: We need to find the element that contains the content.
      // Based on the code, it's the div wrapping the header/tabbar/content.
      // We can look for the container that has the specific classes.
      
      // Since we can't easily query by class, we might inspect the container structure.
      // Or we can rely on the fact that we will update the code to have these classes.
      // For the red phase, we assert the presence of these classes.
      
      // The TabBar is inside the inner card container which has bg-panel
      const panelContainer = screen.getByText('TabBar').parentElement;
      expect(panelContainer).toHaveClass('bg-panel');
    });
  });

  describe('UnifiedPageBase', () => {
    it('should apply correct background tokens for canvas (bg-canvas)', () => {
      render(
        <UnifiedPageBase
          isCollapsed={false}
          otherPanelCollapsed={false}
          width={50}
          onToggleCollapse={() => {}}
          className="test-class"
        >
          <div>Content</div>
        </UnifiedPageBase>
      );

      // The outer container should have the canvas background
      // or at least be explicit about it if we modify it.
      // The task says "apply bg-canvas to the left panel".
      // We expect bg-light-bg and dark:bg-dark-bg
      
      // We can find the outer div by the custom class we passed "test-class"
      // But we need to make sure we modify UnifiedPageBase to accept/apply these defaults or we pass them.
      // If we decide to pass them via usage, we should test the usage. 
      // But here we are testing the component changes if any.
      // If we modify UnifiedPageBase default, it should appear here.
      
      // Let's assume we modify UnifiedPageBase to have these classes by default.
      // Since it's the "PageBase", defaulting to "Page Background" makes sense.
      
      // Note: We need to find the element.
      // The outer div carries the passed className — most reliable selector
      const pageContainer = screen.getByText('Content').closest('.test-class');
      
      expect(pageContainer).toHaveClass('bg-background');
    });
  });
});
