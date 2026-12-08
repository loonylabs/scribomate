'use client';

import { Suspense } from 'react';
import { Loader2 } from 'lucide-react';
import { ScreenLayout } from '@/components/layout';
import { ListenPlayerPage } from '@/components/listen/ListenPlayerPage';

/**
 * /listen?bookId=... — fullscreen audio-player route.
 *
 * Convention matches /mira-cards/read (query-param bookId via
 * useBookFromUrl). Thin route page: delegates everything to
 * <ListenPlayerPage>, wrapped in Suspense for useSearchParams
 * compatibility. The container is a Client Component because the
 * engine + MediaSession + scrub-bar all need the browser runtime.
 */
export default function ListenRoutePage() {
  return (
    <Suspense
      fallback={
        <ScreenLayout withHeader={false} withFooter={false}>
          <div className="min-h-screen flex items-center justify-center">
            <Loader2 className="w-8 h-8 animate-spin text-text-muted" />
          </div>
        </ScreenLayout>
      }
    >
      <ListenPlayerPage />
    </Suspense>
  );
}
