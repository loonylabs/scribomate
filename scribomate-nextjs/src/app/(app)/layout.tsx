import { AppProviders } from '@/app/providers/AppProviders';
import type { ReactNode } from 'react';

/**
 * App Layout — wraps authenticated app routes.
 *
 * Routes in this group: /admin, /book-creator, /books, /collections,
 * /credit-packages, /dashboard, /mira-cards, /mode-type-selection,
 * /partner-dashboard, /payment-success, /plot-management, /section-creator,
 * /series-manager, /settings, /whiteboard, /world-editor.
 *
 * Uses the full AppProviders chain (17 contexts). AuthProvider is mounted
 * with enableAdvancedSync to run the OAuth-token-sync and GDrive-token-health
 * effects.
 */
export default function AppLayout({ children }: { children: ReactNode }) {
  return <AppProviders>{children}</AppProviders>;
}
