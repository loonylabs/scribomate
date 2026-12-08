// @vitest-environment jsdom
/**
 * Unit tests for FloatingReadinessDisplay component
 * Tests the responsive readiness score display for FloatingMenu
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { FloatingReadinessDisplay } from '@/components/layout/FloatingMenu/FloatingReadinessDisplay';

describe('FloatingReadinessDisplay', () => {
  describe('full mode (horizontal)', () => {
    it('should render "Ready" label', () => {
      render(<FloatingReadinessDisplay score={0.5} mode="full" />);

      expect(screen.getByText('Ready')).toBeInTheDocument();
    });

    it('should render percentage correctly for 50%', () => {
      render(<FloatingReadinessDisplay score={0.5} mode="full" />);

      expect(screen.getByText('50%')).toBeInTheDocument();
    });

    it('should render percentage correctly for 0%', () => {
      render(<FloatingReadinessDisplay score={0} mode="full" />);

      expect(screen.getByText('0%')).toBeInTheDocument();
    });

    it('should render percentage correctly for 100%', () => {
      render(<FloatingReadinessDisplay score={1} mode="full" />);

      expect(screen.getByText('100%')).toBeInTheDocument();
    });

    it('should round percentage to nearest integer', () => {
      render(<FloatingReadinessDisplay score={0.333} mode="full" />);

      expect(screen.getByText('33%')).toBeInTheDocument();
    });

    it('should have progress bar with correct width', () => {
      const { container } = render(<FloatingReadinessDisplay score={0.75} mode="full" />);

      const progressBar = container.querySelector('[style*="width"]');
      expect(progressBar).toHaveStyle({ width: '75%' });
    });

    it('should have data-tour attribute for onboarding', () => {
      const { container } = render(<FloatingReadinessDisplay score={0.5} mode="full" />);

      expect(container.querySelector('[data-tour="whiteboard-readiness"]')).toBeInTheDocument();
    });
  });

  describe('compact mode (vertical)', () => {
    it('should NOT render "Ready" label', () => {
      render(<FloatingReadinessDisplay score={0.5} mode="compact" />);

      expect(screen.queryByText('Ready')).not.toBeInTheDocument();
    });

    it('should render only percentage', () => {
      render(<FloatingReadinessDisplay score={0.5} mode="compact" />);

      expect(screen.getByText('50%')).toBeInTheDocument();
    });

    it('should have vertical writing mode', () => {
      const { container } = render(<FloatingReadinessDisplay score={0.5} mode="compact" />);

      const element = container.firstChild as HTMLElement;
      expect(element).toHaveStyle({ writingMode: 'vertical-lr' });
    });
  });

  describe('styling', () => {
    it('should apply custom className when provided', () => {
      const { container } = render(
        <FloatingReadinessDisplay score={0.5} mode="full" className="custom-class" />
      );

      expect(container.firstChild).toHaveClass('custom-class');
    });

    it('should apply custom className in compact mode', () => {
      const { container } = render(
        <FloatingReadinessDisplay score={0.5} mode="compact" className="custom-class" />
      );

      expect(container.firstChild).toHaveClass('custom-class');
    });
  });
});
