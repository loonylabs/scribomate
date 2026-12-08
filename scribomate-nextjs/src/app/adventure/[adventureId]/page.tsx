/**
 * Adventure Page — Full-screen game route.
 *
 * Lives OUTSIDE the (app) group on purpose: the in-game UI takes the full
 * viewport (no global nav chrome), and is its own immersive experience.
 *
 * Server component: only resolves the dynamic param and renders the
 * client-side shell. All real work happens in AdventureGameShell.
 */
import { AdventureGameShell } from './AdventureGameShell';

export const dynamic = 'force-dynamic';

export default async function AdventurePage({
  params,
}: {
  params: Promise<{ adventureId: string }>;
}) {
  const { adventureId } = await params;
  return <AdventureGameShell adventureId={adventureId} />;
}
