// @vitest-environment jsdom
/**
 * OfflineFallback + OfflineGate — uniform offline-page primitives.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { OfflineFallback, OfflineFallbackServer, OfflineGate } from '@/components/pwa/OfflineFallback';

const isOnlineMock = vi.fn(() => true);
vi.mock('@/lib/hooks/pwa/useOnlineStatus', () => ({
  useOnlineStatus: () => ({ isOnline: isOnlineMock() }),
}));

// usePwaT() now uses a hardcoded DE/EN fallback table imported from
// public/locales/{de,en}/pwa.json — so even with the legacy mock that
// returns the key, the rendered output is the real fallback string.
// Tests assert against those fallback strings directly.
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k, ready: true, i18n: { language: 'de' } }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ back: vi.fn() }),
}));

describe('OfflineFallback', () => {
  it('renders default title + body + back button', () => {
    isOnlineMock.mockReturnValue(false);
    render(<OfflineFallback />);
    expect(screen.getByText('Offline nicht verfügbar')).toBeInTheDocument();
    expect(screen.getByText(/Diese Seite braucht eine Internetverbindung/)).toBeInTheDocument();
    expect(screen.getByText('Zurück')).toBeInTheDocument();
  });

  it('respects hideBack prop', () => {
    render(<OfflineFallback hideBack />);
    expect(screen.queryByText('Zurück')).toBeNull();
  });
});

describe('OfflineGate', () => {
  it('online: renders children', () => {
    isOnlineMock.mockReturnValue(true);
    render(
      <OfflineGate>
        <div>protected content</div>
      </OfflineGate>,
    );
    expect(screen.getByText('protected content')).toBeInTheDocument();
  });

  it('offline: renders OfflineFallback instead of children', () => {
    isOnlineMock.mockReturnValue(false);
    render(
      <OfflineGate>
        <div>protected content</div>
      </OfflineGate>,
    );
    expect(screen.queryByText('protected content')).toBeNull();
    expect(screen.getByText('Offline nicht verfügbar')).toBeInTheDocument();
  });
});

describe('OfflineFallbackServer', () => {
  it('renders explicit title/body/back as link', () => {
    render(
      <OfflineFallbackServer
        title="Offline T"
        body="Offline B"
        backLabel="Back"
        backHref="/"
      />,
    );
    expect(screen.getByText('Offline T')).toBeInTheDocument();
    const link = screen.getByText('Back').closest('a');
    expect(link?.getAttribute('href')).toBe('/');
  });
});
