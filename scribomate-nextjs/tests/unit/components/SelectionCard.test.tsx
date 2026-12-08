// @vitest-environment jsdom
/**
 * Unit tests for SelectionCard component
 * Tests the disabled prop functionality and interaction states
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SelectionCard } from '@/components/shared/SelectionCard';
import { BookOpen } from 'lucide-react';

// Mock ThemeContext
vi.mock('@/lib/contexts/ThemeContext', () => ({
  useTheme: () => ({ isDarkMode: false }),
}));

describe('SelectionCard', () => {
  const defaultProps = {
    title: 'Test Card',
    description: 'Test description',
    icon: BookOpen,
    onPress: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('disabled state', () => {
    it('should be clickable when not disabled', () => {
      const onPress = vi.fn();
      render(<SelectionCard {...defaultProps} onPress={onPress} />);

      const button = screen.getByRole('button');
      fireEvent.click(button);

      expect(onPress).toHaveBeenCalledTimes(1);
    });

    it('should not be clickable when disabled is true', () => {
      const onPress = vi.fn();
      render(<SelectionCard {...defaultProps} onPress={onPress} disabled={true} />);

      const button = screen.getByRole('button');
      fireEvent.click(button);

      expect(onPress).not.toHaveBeenCalled();
    });

    it('should apply disabled styling when disabled is true', () => {
      render(<SelectionCard {...defaultProps} disabled={true} />);

      const button = screen.getByRole('button');
      expect(button).toHaveClass('opacity-50');
      expect(button).toHaveClass('cursor-default');
    });

    it('should not apply disabled styling when disabled is false', () => {
      render(<SelectionCard {...defaultProps} disabled={false} />);

      const button = screen.getByRole('button');
      expect(button).not.toHaveClass('opacity-50');
    });

    it('should have disabled attribute when disabled is true', () => {
      render(<SelectionCard {...defaultProps} disabled={true} />);

      const button = screen.getByRole('button');
      expect(button).toBeDisabled();
    });
  });

  describe('isComingSoon state', () => {
    it('should not be clickable when isComingSoon is true', () => {
      const onPress = vi.fn();
      render(<SelectionCard {...defaultProps} onPress={onPress} isComingSoon={true} />);

      const button = screen.getByRole('button');
      fireEvent.click(button);

      expect(onPress).not.toHaveBeenCalled();
    });

    it('should show SOON badge when isComingSoon is true', () => {
      render(<SelectionCard {...defaultProps} isComingSoon={true} />);

      expect(screen.getByText('SOON')).toBeInTheDocument();
    });
  });

  describe('isLoading state', () => {
    it('should not be clickable when isLoading is true', () => {
      const onPress = vi.fn();
      render(<SelectionCard {...defaultProps} onPress={onPress} isLoading={true} />);

      const button = screen.getByRole('button');
      fireEvent.click(button);

      expect(onPress).not.toHaveBeenCalled();
    });
  });

  describe('combined disabled states', () => {
    it('should be disabled when any of disabled, isComingSoon, or isLoading is true', () => {
      const onPress = vi.fn();

      // Test disabled
      const { rerender } = render(<SelectionCard {...defaultProps} onPress={onPress} disabled={true} />);
      expect(screen.getByRole('button')).toBeDisabled();

      // Test isComingSoon
      rerender(<SelectionCard {...defaultProps} onPress={onPress} isComingSoon={true} />);
      expect(screen.getByRole('button')).toBeDisabled();

      // Test isLoading
      rerender(<SelectionCard {...defaultProps} onPress={onPress} isLoading={true} />);
      expect(screen.getByRole('button')).toBeDisabled();
    });
  });

  describe('title and description rendering', () => {
    it('should render title and description', () => {
      render(<SelectionCard {...defaultProps} />);

      expect(screen.getByText('Test Card')).toBeInTheDocument();
      expect(screen.getByText('Test description')).toBeInTheDocument();
    });

    it('should render children instead of description when provided', () => {
      render(
        <SelectionCard {...defaultProps}>
          <div>Custom content</div>
        </SelectionCard>
      );

      expect(screen.getByText('Custom content')).toBeInTheDocument();
      expect(screen.queryByText('Test description')).not.toBeInTheDocument();
    });
  });

  describe('arrow visibility', () => {
    it('should show arrow by default', () => {
      render(<SelectionCard {...defaultProps} />);

      // Arrow should be present (ArrowRight icon)
      const button = screen.getByRole('button');
      const arrowContainer = button.querySelector('.w-10.h-10.rounded-full');
      expect(arrowContainer).toBeInTheDocument();
    });

    it('should not show arrow when showArrow is false', () => {
      render(<SelectionCard {...defaultProps} showArrow={false} />);

      const button = screen.getByRole('button');
      const arrowContainer = button.querySelector('.w-10.h-10.rounded-full');
      expect(arrowContainer).not.toBeInTheDocument();
    });

    it('should not show arrow when isComingSoon is true', () => {
      render(<SelectionCard {...defaultProps} isComingSoon={true} />);

      const button = screen.getByRole('button');
      const arrowContainer = button.querySelector('.w-10.h-10.rounded-full');
      expect(arrowContainer).not.toBeInTheDocument();
    });
  });
});
