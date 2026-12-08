/**
 * SectionFrame - Bordered group container for the Thumbnail modal controls.
 * Used inside the controls panel to give each settings group a consistent
 * label, optional icon, and visual boundary.
 */

'use client';

import React from 'react';

interface SectionFrameProps {
  title: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
}

export function SectionFrame({ title, icon, children }: SectionFrameProps) {
  return (
    <section className="rounded-lg border border-border bg-surface/30 p-3 space-y-2 min-w-0">
      <div className="flex items-center gap-1.5">
        {icon}
        <h3 className="text-sm font-medium text-text-secondary">{title}</h3>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}
