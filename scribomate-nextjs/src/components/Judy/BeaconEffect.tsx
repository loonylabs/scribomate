'use client';

/**
 * BeaconEffect Component
 *
 * Renders a single beacon effect overlay on a target element.
 * The beacon follows the element's position and size.
 *
 * NOTE: Inline styles are used for dynamic positioning (left, top, width, height)
 * as these values depend on the target element's position and cannot be
 * pre-defined in CSS classes.
 */

import React, { useEffect, useState } from 'react';
import type { BeaconState, BeaconIntensity } from '@/lib/judy/beacon';

interface BeaconEffectProps {
  beacon: BeaconState;
}

/**
 * Maps intensity to CSS class name
 */
const INTENSITY_CLASSES: Record<BeaconIntensity, string> = {
  soft: 'beacon-soft',
  strong: 'beacon-strong',
  spotlight: 'beacon-spotlight',
};

export const BeaconEffect: React.FC<BeaconEffectProps> = ({ beacon }) => {
  const [rect, setRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    if (!beacon.element) return;

    const updateRect = () => {
      if (beacon.element) {
        setRect(beacon.element.getBoundingClientRect());
      }
    };

    // Initial position
    updateRect();

    // Update on scroll/resize
    window.addEventListener('scroll', updateRect, { passive: true });
    window.addEventListener('resize', updateRect, { passive: true });

    // Use ResizeObserver for element size changes
    const resizeObserver = new ResizeObserver(updateRect);
    resizeObserver.observe(beacon.element);

    return () => {
      window.removeEventListener('scroll', updateRect);
      window.removeEventListener('resize', updateRect);
      resizeObserver.disconnect();
    };
  }, [beacon.element]);

  if (!rect) return null;

  const intensity = beacon.event.intensity ?? 'soft';
  const intensityClass = INTENSITY_CLASSES[intensity];
  const fadeClass = !beacon.isActive ? 'beacon-fade-out' : '';

  // Padding around the target element
  const padding = 4;

  return (
    <div
      className={`
        absolute pointer-events-none rounded-lg
        transition-[left,top,width,height] duration-200 ease-out
        ${intensityClass}
        ${fadeClass}
      `}
      style={{
        left: rect.left - padding,
        top: rect.top - padding,
        width: rect.width + padding * 2,
        height: rect.height + padding * 2,
      }}
      aria-hidden="true"
      data-beacon-id={beacon.id}
    />
  );
};
