'use client';

/**
 * /admin/minigames — Index
 *
 * Dev sandbox for the Adventure Mode mini-games. Lists all 10 games with
 * their metadata (class, genre-affinity, age, skill-type) and links to
 * a per-game detail page where the game can be played in isolation with
 * Difficulty + Mock-Variant toggles.
 *
 * Gated by AdminGuard — accessible in production for isAdmin users only.
 */

import { useRouter } from 'next/navigation';
import { ChevronRight } from 'lucide-react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { AdminGuard } from '@/components/shared';
import { MINIGAME_REGISTRY, isMiniGameEnabled } from '@/lib/services/adventure/minigames/pool';
import type { MiniGameMetadata } from '@/lib/services/adventure/minigames/pool';

function MiniGamesIndexContent() {
  const router = useRouter();
  const games = Object.values(MINIGAME_REGISTRY);
  const enabledCount = games.filter((g) => isMiniGameEnabled(g.kind)).length;

  return (
    <ScreenLayout>
      <div className="container mx-auto max-w-6xl px-6 py-8">
        <div className="mb-8">
          <h1 className="mb-2 text-3xl font-bold text-text-primary">
            Mini-Games Sandbox
          </h1>
          <p className="text-text-secondary">
            Isolated playground for the {games.length} Adventure-Mode mini-games
            (<span className="font-bold text-green-400">{enabledCount} aktiv</span>,{' '}
            <span className="font-bold text-text-muted">{games.length - enabledCount} inaktiv</span>).
            Pick a game to test it in all 3 difficulty levels with mock-data variants.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {games.map((game) => (
            <GameCard
              key={game.kind}
              game={game}
              onClick={() => router.push(`/admin/minigames/${game.kind}`)}
            />
          ))}
        </div>
      </div>
    </ScreenLayout>
  );
}

function GameCard({
  game,
  onClick,
}: {
  game: MiniGameMetadata;
  onClick: () => void;
}) {
  const enabled = isMiniGameEnabled(game.kind);
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        'group flex flex-col rounded-xl border bg-panel p-5 text-left transition-all hover:shadow-lg',
        enabled
          ? 'border-border hover:border-purple-500/50'
          : 'border-border/50 opacity-60 hover:opacity-90 hover:border-border',
      ].join(' ')}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span
            className={[
              'rounded-full px-2.5 py-0.5 text-xs font-bold',
              game.contentClass === 'A'
                ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                : game.contentClass === 'B'
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                  : 'bg-purple-500/20 text-purple-300 border border-purple-500/30',
            ].join(' ')}
          >
            Class {game.contentClass}
          </span>
          <span
            className={[
              'rounded-full px-2.5 py-0.5 text-xs font-bold',
              enabled
                ? 'bg-green-500/20 text-green-300 border border-green-500/30'
                : 'bg-gray-500/20 text-gray-400 border border-gray-500/30',
            ].join(' ')}
          >
            {enabled ? 'Aktiv' : 'Inaktiv'}
          </span>
        </div>
        <ChevronRight className="h-4 w-4 text-text-muted transition-transform group-hover:translate-x-1" />
      </div>

      <h3 className="mb-1 text-base font-bold text-text-primary">{game.label}</h3>
      <p className="mb-3 flex-1 text-xs leading-snug text-text-muted">{game.description}</p>

      <div className="space-y-1 text-xs text-text-secondary">
        <div>
          <strong>Skill:</strong> {game.skillType}
        </div>
        <div>
          <strong>Age:</strong> {game.ageMin}+
        </div>
        <div>
          <strong>Genres:</strong> {game.genreAffinity.join(', ')}
        </div>
        {game.combatSuitable && (
          <div className="mt-2 inline-block rounded bg-orange-500/20 px-2 py-0.5 text-[10px] font-bold text-orange-300 border border-orange-500/30">
            Combat-suitable
          </div>
        )}
      </div>
    </button>
  );
}

export default function MiniGamesIndexPage() {
  return (
    <AdminGuard>
      <MiniGamesIndexContent />
    </AdminGuard>
  );
}
