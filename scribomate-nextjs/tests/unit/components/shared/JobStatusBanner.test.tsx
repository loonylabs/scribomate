// @vitest-environment jsdom
/**
 * JobStatusBanner — Render Tests (R42 / lj03)
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { JobStatusBanner } from '@/components/shared/JobStatusBanner';

describe('JobStatusBanner', () => {
  it('renders nothing when status is null', () => {
    const { container } = render(<JobStatusBanner status={null} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders nothing when status is completed (caller renders the result)', () => {
    const { container } = render(<JobStatusBanner status="completed" />);
    expect(container.firstChild).toBeNull();
  });

  it('shows pending label with role=status and aria-live polite', () => {
    render(<JobStatusBanner status="pending" />);
    const banner = screen.getByRole('status');
    expect(banner).toHaveAttribute('aria-live', 'polite');
    expect(banner.textContent).toContain('jobs.status.pending');
  });

  it('shows running label', () => {
    render(<JobStatusBanner status="running" />);
    expect(screen.getByRole('status').textContent).toContain('jobs.status.running');
  });

  it('shows failed label and error message when status=failed', () => {
    render(
      <JobStatusBanner status="failed" error="LLM provider returned an error" />
    );
    const banner = screen.getByRole('status');
    expect(banner.textContent).toContain('jobs.status.failed');
    expect(banner.textContent).toContain('LLM provider returned an error');
  });

  it('shows retry button when onRetry is provided on failed', () => {
    const onRetry = vi.fn();
    render(<JobStatusBanner status="failed" onRetry={onRetry} />);

    const button = screen.getByRole('button', { name: /jobs.cta.retry/ });
    fireEvent.click(button);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('does not show retry button when onRetry is omitted', () => {
    render(<JobStatusBanner status="failed" error="fail" />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
