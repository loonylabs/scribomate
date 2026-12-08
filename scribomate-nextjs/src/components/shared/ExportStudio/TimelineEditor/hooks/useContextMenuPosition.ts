'use client';

import { type CSSProperties, useLayoutEffect, useRef, useState } from 'react';

const MIN_VIEWPORT_GAP = 8;

interface CursorPosition {
  x: number;
  y: number;
}

interface UseContextMenuPositionResult<T extends HTMLElement> {
  menuRef: React.RefObject<T | null>;
  style: CSSProperties;
}

const HIDDEN: CSSProperties = {
  position: 'fixed',
  top: -9999,
  left: -9999,
  visibility: 'hidden',
  zIndex: -1,
};

/**
 * Positions a cursor-anchored context menu using actual measured dimensions.
 *
 * Two-phase render: the menu mounts off-screen with `visibility: hidden` so the
 * browser can compute its real size, then `useLayoutEffect` (synchronous, before
 * paint) flips/clamps the position so it stays on-screen — the user never sees
 * the hidden phase.
 *
 * Strategy (vertical): prefer below cursor; if it doesn't fit, flip above; if
 * neither fits, clamp to viewport top.
 * Strategy (horizontal): prefer right of cursor; if it doesn't fit, flip left;
 * clamp to viewport edges as fallback.
 */
export function useContextMenuPosition<T extends HTMLElement = HTMLDivElement>(
  cursor: CursorPosition,
): UseContextMenuPositionResult<T> {
  const menuRef = useRef<T>(null);
  const [style, setStyle] = useState<CSSProperties>(HIDDEN);

  useLayoutEffect(() => {
    if (!menuRef.current) return;
    const { height, width } = menuRef.current.getBoundingClientRect();
    setStyle(computeStyle(cursor, height, width));
  }, [cursor.x, cursor.y]);

  return { menuRef, style };
}

function computeStyle(cursor: CursorPosition, menuH: number, menuW: number): CSSProperties {
  const spaceBelow = window.innerHeight - cursor.y;
  const spaceRight = window.innerWidth - cursor.x;

  // Vertical: prefer below cursor, flip above if needed, clamp as last resort
  let top: number;
  if (menuH + MIN_VIEWPORT_GAP <= spaceBelow) {
    top = cursor.y;
  } else if (menuH + MIN_VIEWPORT_GAP <= cursor.y) {
    top = cursor.y - menuH;
  } else {
    top = Math.max(MIN_VIEWPORT_GAP, window.innerHeight - menuH - MIN_VIEWPORT_GAP);
  }

  // Horizontal: prefer right of cursor, flip left if needed, clamp as last resort
  let left: number;
  if (menuW + MIN_VIEWPORT_GAP <= spaceRight) {
    left = cursor.x;
  } else if (menuW + MIN_VIEWPORT_GAP <= cursor.x) {
    left = cursor.x - menuW;
  } else {
    left = Math.max(MIN_VIEWPORT_GAP, window.innerWidth - menuW - MIN_VIEWPORT_GAP);
  }

  return { position: 'fixed', top, left, zIndex: 50 };
}
