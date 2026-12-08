// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AddAllActionBar } from '@/components/shared/wizards/AddAllActionBar';
import React from 'react';

// Mock dependencies
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, def: string) => def,
  }),
}));

describe('AddAllActionBar', () => {
  const defaultProps = {
    totalItems: 5,
    addedCount: 0,
    isLoading: false,
    onAddAll: vi.fn(),
    onContinue: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Rendering', () => {
    it('should not render when totalItems is 0', () => {
      const { container } = render(
        <AddAllActionBar {...defaultProps} totalItems={0} />
      );
      expect(container.firstChild).toBeNull();
    });

    it('should render Add All button when no items added', () => {
      render(<AddAllActionBar {...defaultProps} />);
      expect(screen.getByText('Add All')).toBeInTheDocument();
    });

    it('should render Continue button when all items added', () => {
      render(<AddAllActionBar {...defaultProps} addedCount={5} />);
      expect(screen.getByText('Continue')).toBeInTheDocument();
    });
  });

  describe('Add All Button States', () => {
    it('should be enabled when no items added', () => {
      render(<AddAllActionBar {...defaultProps} />);
      const button = screen.getByRole('button', { name: /add all/i });
      expect(button).not.toBeDisabled();
    });

    it('should be disabled when some items already added', () => {
      render(<AddAllActionBar {...defaultProps} addedCount={2} />);
      const button = screen.getByRole('button', { name: /add all/i });
      expect(button).toBeDisabled();
    });

    it('should be disabled when loading', () => {
      render(<AddAllActionBar {...defaultProps} isLoading={true} />);
      const button = screen.getByRole('button', { name: /loading/i });
      expect(button).toBeDisabled();
    });

    it('should show loading text when isLoading', () => {
      render(<AddAllActionBar {...defaultProps} isLoading={true} />);
      expect(screen.getByText('Loading...')).toBeInTheDocument();
    });
  });

  describe('Tooltip', () => {
    it('should show tooltip when button is disabled (some items added)', () => {
      render(<AddAllActionBar {...defaultProps} addedCount={2} />);
      // Tooltip should be present in DOM (visible on hover via CSS)
      expect(
        screen.getByText(/only available when no items have been added/i)
      ).toBeInTheDocument();
    });

    it('should not show tooltip when button is enabled', () => {
      render(<AddAllActionBar {...defaultProps} addedCount={0} />);
      expect(
        screen.queryByText(/only available when no items have been added/i)
      ).not.toBeInTheDocument();
    });
  });

  describe('Click Handlers', () => {
    it('should call onAddAll when Add All button clicked', () => {
      render(<AddAllActionBar {...defaultProps} />);
      const button = screen.getByRole('button', { name: /add all/i });
      fireEvent.click(button);
      expect(defaultProps.onAddAll).toHaveBeenCalledTimes(1);
    });

    it('should not call onAddAll when button is disabled', () => {
      render(<AddAllActionBar {...defaultProps} addedCount={2} />);
      const button = screen.getByRole('button', { name: /add all/i });
      fireEvent.click(button);
      expect(defaultProps.onAddAll).not.toHaveBeenCalled();
    });

    it('should call onContinue when Continue button clicked', () => {
      render(<AddAllActionBar {...defaultProps} addedCount={5} />);
      const button = screen.getByRole('button', { name: /continue/i });
      fireEvent.click(button);
      expect(defaultProps.onContinue).toHaveBeenCalledTimes(1);
    });
  });

  describe('State Transitions', () => {
    it('should transition from Add All to Continue when all items added', () => {
      const { rerender } = render(<AddAllActionBar {...defaultProps} />);
      expect(screen.getByText('Add All')).toBeInTheDocument();
      expect(screen.queryByText('Continue')).not.toBeInTheDocument();

      rerender(<AddAllActionBar {...defaultProps} addedCount={5} />);
      expect(screen.queryByText('Add All')).not.toBeInTheDocument();
      expect(screen.getByText('Continue')).toBeInTheDocument();
    });

    it('should handle edge case where addedCount equals totalItems', () => {
      render(<AddAllActionBar {...defaultProps} totalItems={3} addedCount={3} />);
      expect(screen.getByText('Continue')).toBeInTheDocument();
    });

    it('should handle edge case where addedCount exceeds totalItems', () => {
      render(<AddAllActionBar {...defaultProps} totalItems={3} addedCount={5} />);
      // Should show Continue button (all added)
      expect(screen.getByText('Continue')).toBeInTheDocument();
    });
  });

  describe('Custom ClassName', () => {
    it('should apply custom className', () => {
      const { container } = render(
        <AddAllActionBar {...defaultProps} className="custom-class" />
      );
      expect(container.querySelector('.custom-class')).toBeInTheDocument();
    });
  });

  describe('Icons', () => {
    it('should render CheckCheck icon when not loading', () => {
      const { container } = render(<AddAllActionBar {...defaultProps} />);
      // Icon is rendered as SVG, check for the button containing it
      const button = screen.getByRole('button', { name: /add all/i });
      expect(button.querySelector('svg')).toBeInTheDocument();
    });

    it('should render loading spinner when loading', () => {
      const { container } = render(
        <AddAllActionBar {...defaultProps} isLoading={true} />
      );
      const button = screen.getByRole('button', { name: /loading/i });
      // Button component renders a span with animate-spin class for loading
      const spinner = button.querySelector('.animate-spin');
      expect(spinner).toBeInTheDocument();
    });

    it('should render ArrowRight icon for Continue button', () => {
      render(<AddAllActionBar {...defaultProps} addedCount={5} />);
      const button = screen.getByRole('button', { name: /continue/i });
      expect(button.querySelector('svg')).toBeInTheDocument();
    });
  });
});
