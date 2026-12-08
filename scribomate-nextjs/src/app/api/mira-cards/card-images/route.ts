/**
 * GET /api/mira-cards/card-images
 *
 * Returns signed Supabase Storage URLs for all 37 Mira cards (24h TTL).
 *
 * Response shape:
 *   { cards: { [cardId]: signedUrl | null } }
 *
 * `null` entries mean the storage object is missing — caller decides whether
 * to surface a fallback (tone-bg + symbol) or skip the entry.
 *
 * The `mira-cards-images` bucket is private (migration 20260526120000), so
 * direct getPublicUrl() doesn't work. URLs are minted server-side.
 *
 * Caching: response is `no-store` (signed URLs are short-lived per-request),
 * but the browser's PWA service worker caches the actual image bytes for
 * 90 days via the dedicated Mira matcher (cacheName `mira-cards-images-v2`,
 * `statuses: [200]`). The Mira <img> tags load with crossOrigin="anonymous"
 * so a failed (400) load is never cached — see src/sw.ts + src/lib/pwa/
 * storageMatchers.ts. Stale signed URLs still serve cached bytes.
 */

import { NextResponse } from 'next/server';
import { getAllCards } from '@/lib/miraCards/loadCards';
import { signMiraCardImagePaths } from '@/lib/miraCards/imageUrls';
import { createClient } from '@/lib/supabase/server';

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Sign by image_path (full bucket key) — required because hero/object
  // cards carry a persona suffix in the bucket key (e.g.
  // cards/object-spectacles-klar.webp) that the card id alone wouldn't
  // produce.
  const cards = getAllCards();
  const signedUrls = await signMiraCardImagePaths(cards.map((c) => c.image_path));

  const cardImageMap: Record<string, string | null> = {};
  cards.forEach((c, i) => {
    cardImageMap[c.id] = signedUrls[i] ?? null;
  });

  return NextResponse.json(
    { cards: cardImageMap },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } },
  );
}
