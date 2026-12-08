// @vitest-environment jsdom
/**
 * OfflineDisableWrapper — wraps a button with offline-gating overlay.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { OfflineDisableWrapper } from '@/components/pwa/OfflineDisableWrapper';

const isOnlineMock = vi.fn(() => true);
vi.mock('@/lib/hooks/pwa/useOnlineStatus', () => ({
  useOnlineStatus: () => ({ isOnline: isOnlineMock() }),
}));

const toastMock = vi.fn();
vi.mock('@/lib/contexts/ToastContext', () => ({
  showGlobalToast: (...args: unknown[]) => toastMock(...args),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

describe('OfflineDisableWrapper', () => {
  beforeEach(() => {
    toastMock.mockClear();
    isOnlineMock.mockReturnValue(true);
  });

  it('online: child rendered unchanged, click fires', () => {
    const onClick = vi.fn();
    render(
      <OfflineDisableWrapper mode="mutation">
        <button onClick={onClick}>Save</button>
      </OfflineDisableWrapper>,
    );
    fireEvent.click(screen.getByText('Save'));
    expect(onClick).toHaveBeenCalled();
  });

  it('offline: click suppressed and toast emitted', () => {
    isOnlineMock.mockReturnValue(false);
    const onClick = vi.fn();
    const { container } = render(
      <OfflineDisableWrapper mode="mutation">
        <button onClick={onClick}>Save</button>
      </OfflineDisableWrapper>,
    );
    // The overlay sits absolutely positioned on top — clicking the button
    // triggers the overlay handler, not the original click.
    const overlay = container.querySelector('[aria-hidden="true"]');
    expect(overlay).toBeTruthy();
    fireEvent.click(overlay as Element);
    expect(onClick).not.toHaveBeenCalled();
    expect(toastMock).toHaveBeenCalled();
  });

  it('offline: aria-disabled true, child has reduced opacity', () => {
    isOnlineMock.mockReturnValue(false);
    render(
      <OfflineDisableWrapper mode="navigation">
        <button>Go</button>
      </OfflineDisableWrapper>,
    );
    const wrapper = screen.getByText('Go').parentElement;
    expect(wrapper).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Go').className).toContain('opacity-50');
  });

  it('forceDisabled overrides online state', () => {
    isOnlineMock.mockReturnValue(true);
    const onClick = vi.fn();
    const { container } = render(
      <OfflineDisableWrapper mode="bookNotDownloaded" forceDisabled>
        <button onClick={onClick}>Open</button>
      </OfflineDisableWrapper>,
    );
    // Visual disable state must be active even though we're online.
    const wrapper = screen.getByText('Open').parentElement;
    expect(wrapper).toHaveAttribute('aria-disabled', 'true');
    // Overlay still present + intercepts click (does not propagate to button).
    const overlay = container.querySelector('[aria-hidden="true"]');
    fireEvent.click(overlay as Element);
    expect(onClick).not.toHaveBeenCalled();
    // Toast is throttled to one per 8s window; we don't assert it here
    // because earlier tests in this file already exercised the toast path.
  });
});
