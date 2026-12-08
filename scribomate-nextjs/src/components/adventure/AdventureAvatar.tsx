/**
 * AdventureAvatar — NPC badge with character image re-use.
 *
 * If the NPC has a `bookEntityId` link, looks up the matching book
 * character's `defaultRender.image` MediaRef and renders via
 * useGDriveMedia. Falls back to initials when no image is available
 * (book never ran Illustration-Lite, or NPC is adventure-original).
 *
 * Active NPC (the one currently "speaking" or doing) gets a subtle
 * pulsing glow via CSS.
 */
'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import type { AdventureNPC } from '@/shared/types/adventure.types';

interface AdventureAvatarProps {
  npc: AdventureNPC;
  /** MediaRef looked up from book illustrations (optional). */
  imageUrl?: string | null;
  active?: boolean;
  /** When set, renders as clickable target picker (verb already selected). */
  onClick?: () => void;
  /** Disables click + dims when a turn is in flight. */
  disabled?: boolean;
  /**
   * Phase E — render this avatar as the player-self chip. Marks it visually
   * (mint outline + small "Du"-tag in the role line) so it never gets
   * confused with NPCs even if both have the same first name.
   */
  isSelf?: boolean;
}

export function AdventureAvatar({
  npc,
  imageUrl,
  active = false,
  onClick,
  disabled = false,
  isSelf = false,
}: AdventureAvatarProps) {
  const { t, i18n } = useTranslation();
  const locale: 'de' | 'en' = i18n.language?.startsWith('en') ? 'en' : 'de';
  const baseName = npc.name?.de ?? npc.name?.en ?? '?';
  // Player-self badges append the role label in parens ("Junger Abenteurer (Du)").
  // Pulled from npc.role first (set by AdventureGameShell) with an i18n fallback.
  const selfLabel = isSelf
    ? (npc.role?.[locale] ??
        npc.role?.de ??
        t('adventure.game.you_label', 'Du'))
    : null;
  const name = selfLabel ? `${baseName} (${selfLabel})` : baseName;
  const initials = baseName
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const interactive = !!onClick;
  const baseClasses = `flex items-center gap-1.5 px-2 py-0.5 rounded-full border-2 shrink-0 transition-shadow ${
    active
      ? 'border-violet-500 bg-highlight-hover shadow-[0_0_12px_rgba(139,92,246,0.5)] animate-pulse-soft'
      : isSelf
        ? 'border-mint-500 bg-mint-500/10'
        : 'border-border bg-highlight-hover'
  } ${
    interactive
      ? 'cursor-pointer hover:border-violet-500 hover:bg-violet-500/10 disabled:opacity-40 disabled:cursor-not-allowed'
      : ''
  }`;

  if (interactive) {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className={baseClasses}
        aria-label={name}
      >
        <AvatarContent imageUrl={imageUrl} initials={initials} name={name} />
        <style jsx>{styles}</style>
      </button>
    );
  }

  return (
    <div className={baseClasses}>
      <AvatarContent imageUrl={imageUrl} initials={initials} name={name} />
      <style jsx>{styles}</style>
    </div>
  );
}

function AvatarContent({
  imageUrl,
  initials,
  name,
}: {
  imageUrl?: string | null;
  initials: string;
  name: string;
}) {
  return (
    <>
      <span className="h-6 w-6 rounded-full overflow-hidden bg-violet-500/20 flex items-center justify-center text-violet-500 text-[10px] font-semibold">
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageUrl} alt={name} className="h-full w-full object-cover" />
        ) : (
          initials
        )}
      </span>
      <span className="text-xs text-text-primary pr-1">{name}</span>
    </>
  );
}

const styles = `
  @keyframes pulse-soft {
    0%, 100% { box-shadow: 0 0 12px rgba(139, 92, 246, 0.4); }
    50%      { box-shadow: 0 0 20px rgba(139, 92, 246, 0.7); }
  }
  :global(.animate-pulse-soft) {
    animation: pulse-soft 2s ease-in-out infinite;
  }
`;
