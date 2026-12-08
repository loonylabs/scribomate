/**
 * Adventure Map Page — Full-screen location-graph route.
 *
 * Pergament-style map: biome-colored radial-gradient blobs + Bezier
 * connection-lines + clickable location cards with player-position
 * highlighting. Layout via d3-force with start-location fixed at center.
 *
 * Server component is minimal — all interaction lives in the client
 * component AdventureLocationMap.
 */
import { AdventureLocationMap } from '@/components/adventure/AdventureLocationMap';

export const dynamic = 'force-dynamic';

export default async function AdventureMapPage({
  params,
}: {
  params: Promise<{ adventureId: string }>;
}) {
  const { adventureId } = await params;
  return <AdventureLocationMap adventureId={adventureId} />;
}
