'use client';

/**
 * AtelierBottomSheet — mobile-only Atelier bottom sheet for inventory/knowledge.
 *
 * Two snap points (collapsed 22vh, expanded 45vh). Drag ONLY on the header,
 * body scrollable. Cards as two tilted `DashedRuledCard`s per row (TiltedDuo).
 *
 * Uses framer-motion (not Vaul) so the existing push behaviour (the sheet as
 * a `flex-shrink-0` sibling shrinks the main area) is preserved and inner
 * scrolling works without conflicts (drag gestures start only on the header,
 * not on the body).
 */

import React, { useState } from 'react';
import { motion, type PanInfo } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { AdventureItem, KnowledgeFact } from '@/shared/types/adventure.types';
import {
  AtelierEyebrow,
  DashedRuledCard,
  ItemGlyph,
  LinedSheetShell,
  TiltedDuo,
  type ItemGlyphKind,
} from '@/design-system/atelier';
import { itemGlyphForPurpose } from '@/lib/adventure/itemGlyph';

const COLLAPSED_VH = 22;
const EXPANDED_VH = 45;
const DRAG_THRESHOLD = 40;

interface AtelierBottomSheetProps {
  activeTab: 'inventory' | 'knowledge';
  onTabChange: (tab: 'inventory' | 'knowledge') => void;
  inventory: AdventureItem[];
  knowledge: KnowledgeFact[];
  selectedVerb: string | null;
  interactionLocked: boolean;
  onPickItem: (itemId: string) => void;
}

export function AtelierBottomSheet({
  activeTab,
  onTabChange,
  inventory,
  knowledge,
  selectedVerb,
  interactionLocked,
  onPickItem,
}: AtelierBottomSheetProps) {
  const { t, i18n } = useTranslation();
  const [isExpanded, setIsExpanded] = useState(false);
  const targetHeight = isExpanded ? `${EXPANDED_VH}vh` : `${COLLAPSED_VH}vh`;
  const locale: 'de' | 'en' = i18n.language?.startsWith('en') ? 'en' : 'de';

  const handleDragEnd = (_e: unknown, info: PanInfo) => {
    if (info.offset.y < -DRAG_THRESHOLD) setIsExpanded(true);
    else if (info.offset.y > DRAG_THRESHOLD) setIsExpanded(false);
  };

  const toggleExpanded = () => setIsExpanded((v) => !v);

  return (
    <motion.div
      animate={{ height: targetHeight }}
      initial={false}
      transition={{ type: 'spring', stiffness: 320, damping: 32 }}
      className="lg:hidden flex-shrink-0 flex flex-col overflow-hidden relative z-[1]"
      style={{
        height: targetHeight,
        boxShadow:
          '0 -16px 32px -10px rgba(60,40,20,.35), 0 -2px 6px -2px rgba(60,40,20,.18)',
      }}
      role="region"
      aria-label={t('adventure.game.bottom_panel', 'Aktionen und Inventar')}
    >
      <LinedSheetShell>
        {/* Drag header — drag area + handle + tabs. Dragging is initiated ONLY here. */}
        <motion.div
          drag="y"
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={0.2}
          dragMomentum={false}
          onDragEnd={handleDragEnd}
          className="flex-shrink-0 touch-pan-x relative z-[1]"
        >
          {/* Handle — clickable + draggable. A tap toggles collapsed↔expanded. */}
          <button
            type="button"
            onClick={toggleExpanded}
            aria-label={t(
              'adventure.game.panels.sheet_collapse_label',
              'Inventar ein- oder ausklappen',
            )}
            aria-expanded={isExpanded}
            className="w-full flex justify-center pt-2.5 pb-1.5 cursor-grab active:cursor-grabbing"
          >
            <span
              aria-hidden="true"
              className="rounded-sm"
              style={{ width: 42, height: 4, background: 'rgba(110,80,40,.4)' }}
            />
          </button>

          {/* Tabs */}
          <div role="tablist" className="flex items-end px-4 pt-1 pb-2 gap-6">
            <SheetTab
              active={activeTab === 'inventory'}
              onClick={() => onTabChange('inventory')}
              label={t('adventure.game.panels.inventory', 'Inventar')}
            />
            <SheetTab
              active={activeTab === 'knowledge'}
              onClick={() => onTabChange('knowledge')}
              label={t('adventure.game.panels.knowledge', 'Wissen')}
            />
            <span
              className="ml-auto font-serif italic text-[11.5px]"
              style={{ color: 'var(--color-text-muted)' }}
            >
              {activeTab === 'inventory'
                ? t('adventure.game.panels.from_backpack', 'aus dem Rucksack')
                : ''}
            </span>
          </div>
          <div
            aria-hidden="true"
            style={{
              borderTop: '1px dotted rgba(146,130,141,.55)',
              marginLeft: 16,
              marginRight: 16,
            }}
          />
        </motion.div>

        {/* Body — scrollable */}
        <div
          role="tabpanel"
          className="flex-1 min-h-0 overflow-y-auto px-4 pt-4 pb-5"
          style={{ overscrollBehavior: 'contain' }}
        >
          {activeTab === 'inventory' ? (
            <InventoryGrid
              items={inventory}
              onPickItem={selectedVerb ? onPickItem : undefined}
              disabled={interactionLocked}
              locale={locale}
              t={t}
            />
          ) : (
            <KnowledgeGrid facts={knowledge} locale={locale} t={t} />
          )}
        </div>
      </LinedSheetShell>
    </motion.div>
  );
}

// ─── Tab ──────────────────────────────────────────────────────────────────────

interface SheetTabProps {
  active: boolean;
  onClick: () => void;
  label: string;
}

function SheetTab({ active, onClick, label }: SheetTabProps) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className="font-serif text-[15px] pb-1 transition-colors"
      style={{
        fontStyle: 'italic',
        fontWeight: 500,
        color: active ? 'var(--color-violet-ink)' : 'var(--color-text-secondary)',
        borderBottom: active
          ? '1.5px solid var(--color-violet-ink)'
          : '1.5px solid transparent',
      }}
    >
      {label}
    </button>
  );
}

// ─── Grid helpers ─────────────────────────────────────────────────────────────

type TFn = TFunction;

function chunkPairs<T>(arr: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += 2) out.push(arr.slice(i, i + 2));
  return out;
}

function localizedString(
  s: { de?: string; en?: string } | undefined,
  locale: 'de' | 'en',
): string {
  if (!s) return '';
  return s[locale] ?? s.de ?? s.en ?? '';
}

// ─── Inventory Grid ───────────────────────────────────────────────────────────

interface InventoryGridProps {
  items: AdventureItem[];
  onPickItem?: (itemId: string) => void;
  disabled: boolean;
  locale: 'de' | 'en';
  t: TFn;
}

function InventoryGrid({
  items,
  onPickItem,
  disabled,
  locale,
  t,
}: InventoryGridProps) {
  if (items.length === 0) {
    return <EmptyHint label={t('adventure.game.panels.inventory_empty', 'Noch nichts gefunden.')} />;
  }
  const rows = chunkPairs(items);
  return (
    <div className="flex flex-col gap-5">
      {rows.map((pair, rowIdx) => (
        <TiltedDuo
          key={rowIdx}
          items={[pair[0] ?? null, pair[1] ?? null]}
          render={(item, i) => {
            if (!item) return null;
            return (
              <ItemCard
                item={item as AdventureItem}
                index={i as 0 | 1}
                onClick={onPickItem ? () => onPickItem(item.id) : undefined}
                disabled={disabled || !onPickItem}
                locale={locale}
                t={t}
                indexInList={rowIdx * 2 + i + 1}
              />
            );
          }}
        />
      ))}
    </div>
  );
}

interface ItemCardProps {
  item: AdventureItem;
  index: 0 | 1;
  onClick?: () => void;
  disabled?: boolean;
  locale: 'de' | 'en';
  t: TFn;
  indexInList: number;
}

function ItemCard({
  item,
  index,
  onClick,
  disabled,
  locale,
  t,
  indexInList,
}: ItemCardProps) {
  const glyph: ItemGlyphKind = itemGlyphForPurpose(item.purpose);
  const isLeft = index === 0;
  const stampTint = isLeft ? 'violet' : 'burgundy';
  const eyebrowKey = isLeft ? 'eyebrow_find' : 'eyebrow_gift';
  const stampLabel = isLeft
    ? t('adventure.game.panels.stamp_find', 'Fund')
    : t('adventure.game.panels.stamp_gift', 'Gabe');

  return (
    <DashedRuledCard
      index={index}
      spineColor={isLeft ? 'var(--color-violet-700)' : 'var(--color-mint-400)'}
      onClick={onClick}
      disabled={disabled}
      ariaLabel={localizedString(item.name, locale)}
      stampSlot={
        <MiniLabelStamp
          label={stampLabel}
          tint={stampTint}
          rotate={isLeft ? 7 : -5}
        />
      }
    >
      <AtelierEyebrow tone={isLeft ? 'ink' : 'text2'} className="text-[9px]">
        {t(`adventure.game.panels.${eyebrowKey}`, isLeft ? 'Fund · {{n}}' : 'Gabe · {{n}}', {
          n: toRoman(indexInList),
        })}
      </AtelierEyebrow>
      <div className="flex items-start gap-2 mt-1.5">
        <ItemGlyph
          kind={glyph}
          size={26}
          color={
            isLeft ? 'var(--color-violet-ink)' : 'var(--color-mint-dark)'
          }
        />
        <div className="min-w-0 flex-1">
          <div
            className="font-serif text-[13px] leading-tight"
            style={{
              fontWeight: 500,
              color: 'var(--color-text-primary)',
            }}
          >
            {localizedString(item.name, locale)}
          </div>
          {item.description && (
            <div
              className="font-serif italic text-[11px] mt-0.5"
              style={{ color: 'var(--color-text-secondary)' }}
            >
              {localizedString(item.description, locale)}
            </div>
          )}
        </div>
      </div>
    </DashedRuledCard>
  );
}

// ─── Knowledge Grid ───────────────────────────────────────────────────────────

interface KnowledgeGridProps {
  facts: KnowledgeFact[];
  locale: 'de' | 'en';
  t: TFn;
}

function KnowledgeGrid({ facts, locale, t }: KnowledgeGridProps) {
  if (facts.length === 0) {
    return <EmptyHint label={t('adventure.game.panels.knowledge_empty', 'Noch nichts gelernt.')} />;
  }
  const rows = chunkPairs(facts);
  return (
    <div className="flex flex-col gap-5">
      {rows.map((pair, rowIdx) => (
        <TiltedDuo
          key={rowIdx}
          items={[pair[0] ?? null, pair[1] ?? null]}
          render={(fact, i) => {
            if (!fact) return null;
            return (
              <KnowledgeCard
                fact={fact as KnowledgeFact}
                index={i as 0 | 1}
                locale={locale}
                t={t}
                indexInList={rowIdx * 2 + i + 1}
              />
            );
          }}
        />
      ))}
    </div>
  );
}

interface KnowledgeCardProps {
  fact: KnowledgeFact;
  index: 0 | 1;
  locale: 'de' | 'en';
  t: TFn;
  indexInList: number;
}

function KnowledgeCard({ fact, index, locale, t, indexInList }: KnowledgeCardProps) {
  const isLeft = index === 0;
  return (
    <DashedRuledCard
      index={index}
      spineColor={isLeft ? 'var(--color-violet-700)' : 'var(--color-mint-400)'}
      stampSlot={
        <MiniLabelStamp
          label={t('adventure.game.panels.stamp_note', 'Notiz')}
          tint={isLeft ? 'violet' : 'burgundy'}
          rotate={isLeft ? 7 : -5}
        />
      }
    >
      <AtelierEyebrow tone={isLeft ? 'ink' : 'text2'} className="text-[9px]">
        {t('adventure.game.panels.eyebrow_note', 'Notiz · {{n}}', {
          n: toRoman(indexInList),
        })}
      </AtelierEyebrow>
      <div className="flex items-start gap-2 mt-1.5">
        <ItemGlyph
          kind="quill"
          size={24}
          color={isLeft ? 'var(--color-violet-ink)' : 'var(--color-mint-dark)'}
        />
        <div
          className="font-serif italic text-[12px] leading-snug"
          style={{ color: 'var(--color-text-primary)' }}
        >
          {localizedString(fact.summary, locale)}
        </div>
      </div>
    </DashedRuledCard>
  );
}

// ─── Empty-Hint ───────────────────────────────────────────────────────────────

function EmptyHint({ label }: { label: string }) {
  return (
    <div className="h-full min-h-[80px] flex items-center justify-center px-6">
      <AtelierEyebrow tone="muted">{label}</AtelierEyebrow>
    </div>
  );
}

// ─── MiniLabelStamp (local — the global Stamp is date-only) ──────────────────

interface MiniLabelStampProps {
  label: string;
  tint: 'violet' | 'burgundy' | 'mint';
  rotate?: number;
}

const STAMP_PALETTES: Record<MiniLabelStampProps['tint'], { dark: string; light: string }> = {
  violet:   { dark: 'var(--color-violet-ink)', light: '#ede9fe' },
  burgundy: { dark: 'var(--color-burgundy)',   light: '#fef9ef' },
  mint:     { dark: 'var(--color-mint-dark)',  light: '#edfcf9' },
};

function MiniLabelStamp({ label, tint, rotate = 4 }: MiniLabelStampProps) {
  const { dark, light } = STAMP_PALETTES[tint];
  const W = 40;
  const H = 22;
  return (
    <div
      style={{
        width: W,
        height: H,
        padding: 2,
        transform: `rotate(${rotate}deg)`,
        boxShadow: '0 3px 6px -2px rgba(0,0,0,.25)',
        background: dark,
        backgroundImage: `radial-gradient(circle at 3px 3px, transparent 1.8px, ${dark} 2.2px)`,
        backgroundSize: '6px 6px',
      }}
    >
      <div
        style={{
          width: '100%',
          height: '100%',
          background: dark,
          border: `1px dashed ${light}66`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0 3px',
        }}
      >
        <span
          style={{
            fontFamily: 'Lora, serif',
            fontStyle: 'italic',
            fontWeight: 500,
            fontSize: 9,
            color: light,
            lineHeight: 1,
            letterSpacing: '0.04em',
          }}
        >
          {label}
        </span>
      </div>
    </div>
  );
}

// ─── Roman numerals (for "Fund · I / II / III …", "find · I") ────────────────

function toRoman(num: number): string {
  if (num < 1) return String(num);
  const lookup: Array<[number, string]> = [
    [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
  ];
  let n = num;
  let out = '';
  for (const [val, sym] of lookup) {
    while (n >= val) {
      out += sym;
      n -= val;
    }
  }
  return out;
}
