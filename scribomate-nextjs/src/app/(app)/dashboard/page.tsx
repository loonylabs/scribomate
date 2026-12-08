'use client';

import { AtelierDashboard } from '@/components/Dashboard/AtelierDashboard';

/**
 * Dashboard page — for authenticated users.
 *
 * Atelier-style mobile dashboard: hero with active book, three recent books
 * as gallery cards, ActionsInk footer with Library + New Book.
 * Anonymous users are redirected here from / by Phase 5 middleware
 * once that lands; for now, client-side AuthContext + login redirect on the
 * marketing /page.tsx pushes approved users here.
 */
export default function DashboardPage() {
  return <AtelierDashboard />;
}
