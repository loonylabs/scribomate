'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import type { AdventureItem, KnowledgeFact } from '@/shared/types/adventure.types';

export function TabButton({
  active,
  onClick,
  icon,
  label,
  count,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  count: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 text-sm font-medium transition-colors ${
        active
          ? 'text-violet-500 border-b-2 border-violet-500'
          : 'text-text-secondary hover:text-text-primary'
      }`}
    >
      {icon}
      <span>{label}</span>
      <span className="text-xs text-text-muted">({count})</span>
    </button>
  );
}

export function InventoryList({
  items,
  onPickItem,
  disabled,
}: {
  items: AdventureItem[];
  onPickItem?: (itemId: string) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  if (items.length === 0) {
    return (
      <div className="py-6 text-center text-sm text-text-muted">
        {t('adventure.game.panels.inventory', 'Inventar')} —{' '}
        <span className="italic">leer</span>
      </div>
    );
  }
  return (
    <ul className="space-y-2">
      {items.map((item) => {
        const interactive = !!onPickItem;
        const inner = (
          <>
            <div className="font-medium text-text-primary text-left">
              {item.name?.de ?? item.name?.en ?? item.id}
            </div>
            {item.description && (
              <div className="text-xs text-text-secondary mt-0.5 text-left">
                {item.description.de ?? item.description.en ?? ''}
              </div>
            )}
          </>
        );
        return (
          <li key={item.id}>
            {interactive ? (
              <button
                type="button"
                onClick={() => onPickItem!(item.id)}
                disabled={disabled}
                className="w-full rounded-md border border-border p-2 text-sm hover:border-violet-500 hover:bg-violet-500/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                {inner}
              </button>
            ) : (
              <div className="rounded-md border border-border p-2 text-sm">
                {inner}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function KnowledgeList({ facts }: { facts: KnowledgeFact[] }) {
  const { t } = useTranslation();
  if (facts.length === 0) {
    return (
      <div className="py-6 text-center text-sm text-text-muted">
        {t('adventure.game.panels.knowledge', 'Was du weißt')} —{' '}
        <span className="italic">noch nichts entdeckt</span>
      </div>
    );
  }
  return (
    <ul className="space-y-2">
      {facts.map((fact) => (
        <li
          key={fact.id}
          className="rounded-md border border-border p-2 text-sm text-text-primary"
        >
          {fact.summary?.de ?? fact.summary?.en ?? ''}
        </li>
      ))}
    </ul>
  );
}
