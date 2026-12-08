'use client';

import dynamic from 'next/dynamic';
import { MountOnIntersect } from '@/components/shared/MountOnIntersect';

/**
 * Lazily-loaded wrapper around FeaturedChannelContent.
 *
 * `dynamic({ ssr: false })` keeps the heavy fetch + state machine and
 * the on-demand PDFViewerModal out of the initial SSR payload. The
 * MountOnIntersect outer wrapper additionally defers the JS download
 * until the placeholder enters the viewport (with a 300px buffer to
 * keep the section pre-loaded just before it scrolls into view).
 *
 * Together: zero cost on initial Landing render, lazy hydration when
 * the user reaches the FeaturedChannelContent section.
 */
const FeaturedChannelContent = dynamic(
  () =>
    import('./FeaturedChannelContent').then((m) => ({
      default: m.FeaturedChannelContent,
    })),
  {
    ssr: false,
    loading: () => <div className="h-96" aria-hidden="true" />,
  },
);

// `locale`-prop is currently unused (FeaturedChannelContent is a client
// component using i18next via cookie). Accepting it here keeps the parent
// component's locale-prop convention consistent — when FeaturedChannelContent
// migrates to Server-Component, the prop is already wired.
export function FeaturedChannelLazy({ locale: _locale }: { locale?: string }) {
  return (
    <MountOnIntersect rootMargin="300px">
      <FeaturedChannelContent />
    </MountOnIntersect>
  );
}
