// @vitest-environment jsdom
/**
 * UnifiedSidepanel Unit Tests
 *
 * Tests the controlled/uncontrolled tab behavior.
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { UnifiedSidepanel } from '@/components/layout/UnifiedSidepanel';
import type { SidepanelConfig } from '@/components/layout/UnifiedSidepanel/types';

// Mock ThemeContext
vi.mock('@/lib/contexts/ThemeContext', () => ({
  useTheme: () => ({ isDarkMode: false }),
}));

// Mock i18next
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback: string) => fallback,
  }),
}));

// Helper to create minimal config
const createConfig = (defaultTab: string = 'tab1'): SidepanelConfig => ({
  tabs: {
    tab1: {
      icon: 'FileText',
      labelKey: 'test.tab1',
      defaultLabel: 'Tab 1',
    },
    tab2: {
      icon: 'Settings',
      labelKey: 'test.tab2',
      defaultLabel: 'Tab 2',
    },
    tab3: {
      icon: 'Info',
      labelKey: 'test.tab3',
      defaultLabel: 'Tab 3',
    },
  },
  defaultTab,
  panels: {
    tab1: {
      renderStrategy: 'custom',
      customRenderer: () => <div data-testid="panel-tab1">Panel 1 Content</div>,
    },
    tab2: {
      renderStrategy: 'custom',
      customRenderer: () => <div data-testid="panel-tab2">Panel 2 Content</div>,
    },
    tab3: {
      renderStrategy: 'custom',
      customRenderer: () => <div data-testid="panel-tab3">Panel 3 Content</div>,
    },
  },
});

const createData = () => ({
  tab1: {},
  tab2: {},
  tab3: {},
});

describe('UnifiedSidepanel', () => {
  describe('Uncontrolled Mode (default)', () => {
    it('should render with defaultTab selected', () => {
      render(
        <UnifiedSidepanel
          config={createConfig('tab1')}
          data={createData()}
        />
      );

      expect(screen.getByTestId('panel-tab1')).toBeInTheDocument();
    });

    it('should switch tabs when user clicks tab button', () => {
      render(
        <UnifiedSidepanel
          config={createConfig('tab1')}
          data={createData()}
        />
      );

      // Initially tab1 is shown
      expect(screen.getByTestId('panel-tab1')).toBeInTheDocument();

      // Click on Tab 2
      const tab2Button = screen.getByRole('button', { name: /Tab 2/i });
      fireEvent.click(tab2Button);

      // Now tab2 should be shown
      expect(screen.getByTestId('panel-tab2')).toBeInTheDocument();
      expect(screen.queryByTestId('panel-tab1')).not.toBeInTheDocument();
    });

    it('should call onTabChange callback when tab changes', () => {
      const onTabChange = vi.fn();

      render(
        <UnifiedSidepanel
          config={createConfig('tab1')}
          data={createData()}
          onTabChange={onTabChange}
        />
      );

      // Click on Tab 2
      const tab2Button = screen.getByRole('button', { name: /Tab 2/i });
      fireEvent.click(tab2Button);

      expect(onTabChange).toHaveBeenCalledWith('tab2');
    });

    it('should update when defaultTab in config changes', () => {
      const { rerender } = render(
        <UnifiedSidepanel
          config={createConfig('tab1')}
          data={createData()}
        />
      );

      expect(screen.getByTestId('panel-tab1')).toBeInTheDocument();

      // Rerender with different defaultTab
      rerender(
        <UnifiedSidepanel
          config={createConfig('tab2')}
          data={createData()}
        />
      );

      expect(screen.getByTestId('panel-tab2')).toBeInTheDocument();
    });
  });

  describe('Controlled Mode (activeTab prop)', () => {
    it('should render the tab specified by activeTab prop', () => {
      render(
        <UnifiedSidepanel
          config={createConfig('tab1')}
          data={createData()}
          activeTab="tab2"
        />
      );

      // Should show tab2 even though defaultTab is tab1
      expect(screen.getByTestId('panel-tab2')).toBeInTheDocument();
      expect(screen.queryByTestId('panel-tab1')).not.toBeInTheDocument();
    });

    it('should NOT change tab internally when user clicks (controlled mode)', () => {
      const onTabChange = vi.fn();

      render(
        <UnifiedSidepanel
          config={createConfig('tab1')}
          data={createData()}
          activeTab="tab1"
          onTabChange={onTabChange}
        />
      );

      // Initially tab1 is shown
      expect(screen.getByTestId('panel-tab1')).toBeInTheDocument();

      // Click on Tab 2
      const tab2Button = screen.getByRole('button', { name: /Tab 2/i });
      fireEvent.click(tab2Button);

      // onTabChange should be called
      expect(onTabChange).toHaveBeenCalledWith('tab2');

      // But since we're in controlled mode and didn't change activeTab prop,
      // the displayed tab should still be tab1
      expect(screen.getByTestId('panel-tab1')).toBeInTheDocument();
    });

    it('should update display when activeTab prop changes', () => {
      const { rerender } = render(
        <UnifiedSidepanel
          config={createConfig('tab1')}
          data={createData()}
          activeTab="tab1"
        />
      );

      expect(screen.getByTestId('panel-tab1')).toBeInTheDocument();

      // Parent updates activeTab
      rerender(
        <UnifiedSidepanel
          config={createConfig('tab1')}
          data={createData()}
          activeTab="tab3"
        />
      );

      expect(screen.getByTestId('panel-tab3')).toBeInTheDocument();
      expect(screen.queryByTestId('panel-tab1')).not.toBeInTheDocument();
    });

    it('should allow external control for Judy integration', () => {
      // Simulate the Judy use case: external event changes the tab
      const onTabChange = vi.fn();
      let currentTab = 'tab1';

      const { rerender } = render(
        <UnifiedSidepanel
          config={createConfig('tab1')}
          data={createData()}
          activeTab={currentTab}
          onTabChange={onTabChange}
        />
      );

      expect(screen.getByTestId('panel-tab1')).toBeInTheDocument();

      // Simulate Judy event changing tab to 'export' (tab3 in our test)
      currentTab = 'tab3';
      rerender(
        <UnifiedSidepanel
          config={createConfig('tab1')}
          data={createData()}
          activeTab={currentTab}
          onTabChange={onTabChange}
        />
      );

      expect(screen.getByTestId('panel-tab3')).toBeInTheDocument();
    });
  });

  describe('Tab Visibility', () => {
    it('should hide tabs when hideTabsWhenSingle is true and only one tab visible', () => {
      const configWithOneTab: SidepanelConfig = {
        tabs: {
          onlyTab: {
            icon: 'FileText',
            labelKey: 'test.onlyTab',
            defaultLabel: 'Only Tab',
          },
        },
        defaultTab: 'onlyTab',
        panels: {
          onlyTab: {
            renderStrategy: 'custom',
            customRenderer: () => <div data-testid="panel-only">Only Content</div>,
          },
        },
      };

      render(
        <UnifiedSidepanel
          config={configWithOneTab}
          data={{ onlyTab: {} }}
          hideTabsWhenSingle={true}
        />
      );

      // Tab bar should not be visible
      expect(screen.queryByRole('button', { name: /Only Tab/i })).not.toBeInTheDocument();
      // But content should still be shown
      expect(screen.getByTestId('panel-only')).toBeInTheDocument();
    });

    it('should show tabs when hideTabsWhenSingle is true but multiple tabs exist', () => {
      render(
        <UnifiedSidepanel
          config={createConfig('tab1')}
          data={createData()}
          hideTabsWhenSingle={true}
        />
      );

      // Tab bar should be visible with multiple tabs
      expect(screen.getByRole('button', { name: /Tab 1/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Tab 2/i })).toBeInTheDocument();
    });
  });

  describe('Collapsed State', () => {
    it('should render collapsed view when isCollapsed is true', () => {
      render(
        <UnifiedSidepanel
          config={createConfig('tab1')}
          data={createData()}
          isCollapsed={true}
          onToggleCollapse={() => {}}
        />
      );

      // Panel content should not be visible
      expect(screen.queryByTestId('panel-tab1')).not.toBeInTheDocument();
      // Collapsed view should show the tab label vertically
      expect(screen.getByText('Tab 1')).toBeInTheDocument();
    });

    it('should call onToggleCollapse when expand button is clicked', () => {
      const onToggleCollapse = vi.fn();

      render(
        <UnifiedSidepanel
          config={createConfig('tab1')}
          data={createData()}
          isCollapsed={true}
          onToggleCollapse={onToggleCollapse}
        />
      );

      // Find and click the expand button
      const expandButton = screen.getByRole('button');
      fireEvent.click(expandButton);

      expect(onToggleCollapse).toHaveBeenCalled();
    });
  });
});
