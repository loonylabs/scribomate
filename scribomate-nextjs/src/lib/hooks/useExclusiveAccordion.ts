'use client';

import { useState, useCallback } from 'react';

/**
 * Minimal hook for exclusive accordion behavior — only one section open at a time.
 * Toggling an already-open section closes it. Opening a new section closes the previous one.
 */
export function useExclusiveAccordion<T extends string>(initialOpen?: T | null) {
  const [expandedId, setExpandedId] = useState<T | null>(initialOpen ?? null);

  const toggle = useCallback((id: T) => {
    setExpandedId((prev) => (prev === id ? null : id));
  }, []);

  const isExpanded = useCallback((id: T) => expandedId === id, [expandedId]);

  return { expandedId, toggle, isExpanded } as const;
}
