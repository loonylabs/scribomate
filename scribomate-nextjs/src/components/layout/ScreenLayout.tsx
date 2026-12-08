// src/components/layout/ScreenLayout.tsx
//
// Server Component — renders a static layout shell. Child components
// (AnimatedBackground, GridPattern, CustomNavigationHeader, Footer) are
// Client Components and remain so; rendering Client Components from a
// Server Component is supported by the Next.js App Router.
import React, { ReactNode } from 'react';
import { Footer } from './Footer';
import { CustomNavigationHeader } from './CustomNavigationHeader';
import { AnimatedBackground, GridPattern } from '@/components/design-system';

interface ScreenLayoutProps {
  children: ReactNode;
  /** Show the navigation header (default: true) */
  withHeader?: boolean;
  /** Show the footer (default: true) */
  withFooter?: boolean;
  /**
   * Makes the main content fill exactly one viewport height so children can use
   * h-full reliably. The footer is rendered AFTER the h-full block and is only
   * visible when the user scrolls down. Implies withFooter=true. Do not combine
   * with withFooter=false.
   */
  contentFillViewport?: boolean;
  /**
   * Whether the content area can scroll vertically. Default = `withFooter`.
   * - When `withFooter=true`: scrolls (footer is below the fold for short content).
   * - When `withFooter=false`: no scroll by default — fullscreen tools (Conversation,
   *   BookCreator, etc.) constrain themselves with `h-full`.
   *   Set `scrollable={true}` explicitly for footer-less pages that DO need vertical
   *   scroll (e.g. selection / wizard pages with overflowing content).
   */
  scrollable?: boolean;
}

export const ScreenLayout: React.FC<ScreenLayoutProps> = ({
  children,
  withHeader = true,
  withFooter = true,
  contentFillViewport = false,
  scrollable,
}) => {
  // Default: footer-less pages are fullscreen tools (no scroll). Pages that want
  // both no-footer and scroll set scrollable={true} explicitly.
  const isScrollable = scrollable ?? withFooter;

  return (
    <div className="relative w-full h-screen flex flex-col overflow-hidden bg-background">
      {/* Global Background Layer - Fixed */}
      <div className="absolute inset-0 z-0 pointer-events-none">
        <AnimatedBackground />
        <GridPattern />
      </div>

      {/* Header - Fixed at top, outside scroll area */}
      {withHeader && (
        <div className="relative z-50 w-full shrink-0">
          <CustomNavigationHeader />
        </div>
      )}

      {/* Scrollable Content Area - Only this part scrolls */}
      {/* scrollbar-gutter: stable prevents layout shift from font loading */}
      <div
        className={`relative z-10 flex-1 w-full overflow-x-hidden min-h-0 ${
          isScrollable || contentFillViewport ? 'overflow-y-auto' : 'overflow-hidden'
        }`}
        style={{ scrollbarGutter: isScrollable || contentFillViewport ? 'stable' : undefined }}
      >
        {contentFillViewport ? (
          /* contentFillViewport: h-full block fills one viewport, footer sits in
             scroll-overflow below — only visible when the user scrolls down. */
          <>
            <div className="h-full flex flex-col">
              {/* min-h-0 lets flex shrink main below its content height so h-full
                  in children resolves to the scroll-container height, not content height */}
              <main id="main-content" className="flex-1 w-full relative min-h-0" role="main">
                {children}
              </main>
            </div>
            <div className="w-full">
              <Footer />
            </div>
          </>
        ) : (
          /* Default: min-h-full so footer (or short content) is pushed to bottom.
             When isScrollable but no footer, content can grow past viewport. */
          <div className={`flex flex-col ${isScrollable ? 'min-h-full' : 'h-full'}`}>
            <main id="main-content" className="flex-1 w-full relative" role="main">
              {children}
            </main>
            {withFooter && (
              <div className="mt-auto w-full">
                <Footer />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default ScreenLayout;
