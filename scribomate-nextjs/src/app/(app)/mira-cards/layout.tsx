import React from 'react';

/**
 * Shared layout for all /mira-cards/* routes.
 *
 * Wraps children in the Atelier paper-pattern background. The main app nav
 * (header + bottom nav) is provided by the upstream `(app)/layout.tsx` and
 * remains visible — Mira is a sub-section, not a full-screen takeover.
 */
export default function MiraCardsLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-full bg-paper-pattern">{children}</div>;
}
