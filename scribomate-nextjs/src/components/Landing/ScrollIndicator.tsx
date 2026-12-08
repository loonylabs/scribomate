'use client';

import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';

/**
 * Scroll indicator with animated arrow fixed at viewport bottom.
 * Visible only when the user is at the top of the page; hides on scroll.
 *
 * Owns its own scroll state so its parent (LandingPageUnauth) can stay a
 * Server Component.
 */
export function ScrollIndicator() {
  const [atTop, setAtTop] = useState(true);

  useEffect(() => {
    const onScroll = () => setAtTop(window.scrollY <= 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  if (!atTop) return null;

  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-10 pointer-events-none animate-bounce">
      <ChevronDown className="w-6 h-6 text-text-muted" />
    </div>
  );
}

export default ScrollIndicator;
