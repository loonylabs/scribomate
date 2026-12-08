// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ExpirationBadge } from '@/components/shared/ExpirationBadge';
import React from 'react';

describe('ExpirationBadge', () => {
  describe('No expiration (null/undefined)', () => {
    it('renders "Permanent" when expiresAt is null', () => {
      render(<ExpirationBadge expiresAt={null} />);
      expect(screen.getByText('Permanent')).toBeInTheDocument();
    });

    it('renders "Permanent" when expiresAt is undefined', () => {
      render(<ExpirationBadge />);
      expect(screen.getByText('Permanent')).toBeInTheDocument();
    });

    it('renders icon-only in compact mode', () => {
      const { container } = render(<ExpirationBadge expiresAt={null} compact />);
      expect(container.querySelector('svg')).toBeInTheDocument();
      expect(screen.queryByText('Permanent')).not.toBeInTheDocument();
    });
  });

  describe('Legacy dates', () => {
    it('renders formatted date when expiresAt is provided', () => {
      render(<ExpirationBadge expiresAt="2026-12-15T00:00:00Z" />);
      // Should render the date in some format
      const badge = screen.getByText(/12/);
      expect(badge).toBeInTheDocument();
    });
  });
});
