import { MarketingProviders } from '@/app/providers/MarketingProviders';
import type { ReactNode } from 'react';

/**
 * Marketing Layout — wraps anonymous-friendly public routes.
 *
 * Routes in this group: /, /blog, /channels, /credit-promo, /faq,
 * /legal/*, /login, /pricing.
 *
 * Uses the lightweight MarketingProviders chain (Theme + Toast + Consent +
 * AuthProvider lite + LoginModal). The app-only contexts (Quota,
 * UserProfile, Whiteboard, Judy, etc.) are NOT mounted here,
 * keeping anonymous landing-page visits free of useless backend calls and
 * dramatically smaller in initial JS payload.
 */
export default function MarketingLayout({ children }: { children: ReactNode }) {
  return <MarketingProviders>{children}</MarketingProviders>;
}
