'use client';

import Image from 'next/image';
import { motion } from 'framer-motion';
import { CrystalGem, type CrystalRarity } from '@/design-system/atelier';

type LandingCardId =
  | 'hero-unicorn-senna'
  | 'setting-echo-wood'
  | 'conflict-cold-winter-day'
  | 'hero-astronaut-mara'
  | 'setting-frost-river'
  | 'setting-lantern-workshop'
  | 'hero-snow-leopard-nuru'
  | 'object-compass-sirius'
  | 'hero-dragon-borian';

interface LandingCard {
  id: LandingCardId;
  rarity: CrystalRarity;
}

const PICKS: LandingCard[] = [
  { id: 'hero-unicorn-senna', rarity: 'legendary' },
  { id: 'setting-echo-wood', rarity: 'epic' },
  { id: 'conflict-cold-winter-day', rarity: 'common' },
];

const HAND: LandingCard[] = [
  { id: 'hero-astronaut-mara', rarity: 'epic' },
  { id: 'setting-frost-river', rarity: 'common' },
  { id: 'setting-lantern-workshop', rarity: 'common' },
  { id: 'hero-snow-leopard-nuru', rarity: 'magic' },
  { id: 'object-compass-sirius', rarity: 'magic' },
  { id: 'hero-dragon-borian', rarity: 'epic' },
];

const RARITY_RING: Record<CrystalRarity, string> = {
  common: '',
  magic: 'ring-2 ring-violet-500/60',
  epic: 'ring-2 ring-orange-500/70',
  legendary: 'ring-2 ring-amber-400 shadow-[0_0_22px_-2px_rgba(245,158,11,0.6)]',
};

interface HandVisualClientProps {
  labels: string[];
  handLabels: {
    fromOf: string;
    tagline: string;
    chosen: string;
    handEyebrow: string;
  };
}

export function HandVisualClient({ labels, handLabels }: HandVisualClientProps) {
  return (
    <div aria-hidden="true" className="relative w-full">
      {/* Top row — eyebrow (left) + italic tagline (right) */}
      <div className="flex items-center justify-between mb-3 sm:mb-4">
        <span className="font-sans text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.22em] text-text-muted pt-1">
          {handLabels.fromOf}
        </span>
        <span className="font-serif italic font-medium text-sm sm:text-base text-violet-700 dark:text-violet-300 text-right leading-tight max-w-[180px]">
          {handLabels.tagline}
        </span>
      </div>

      {/* Picks row — 3 cards with violet tab-labels */}
      <div className="flex justify-center gap-3 sm:gap-5 mb-3 mt-4 sm:mt-6">
        {PICKS.map((card, i) => (
          <PickCard
            key={card.id}
            card={card}
            label={labels[i]}
            tilt={i === 0 ? -2 : i === 1 ? 0 : 2}
            index={i}
          />
        ))}
      </div>

      {/* Divider with center label */}
      <div className="flex items-center gap-3 mt-6 mb-3">
        <span className="flex-1 border-b border-dotted border-violet-700/40 dark:border-violet-300/40" />
        <span className="font-sans text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.28em] text-violet-700 dark:text-violet-300 whitespace-nowrap">
          {handLabels.chosen}
        </span>
        <span className="flex-1 border-b border-dotted border-violet-700/40 dark:border-violet-300/40" />
      </div>

      {/* Hand-fan eyebrow */}
      <div className="font-sans text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.28em] text-text-muted mb-2">
        {handLabels.handEyebrow}
      </div>

      {/* Hand-fan — 6 cards in arc */}
      <HandFan />
    </div>
  );
}

function PickCard({
  card,
  label,
  tilt,
  index,
}: {
  card: LandingCard;
  label: string;
  tilt: number;
  index: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 30, rotate: 0 }}
      whileInView={{ opacity: 1, y: 0, rotate: tilt }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{
        type: 'spring',
        stiffness: 60,
        damping: 12,
        delay: index * 0.1,
      }}
      whileHover={{
        y: -10,
        scale: 1.05,
        rotate: tilt * 1.3,
        zIndex: 10,
      }}
      className="relative cursor-pointer"
    >
      {/* Tab label above */}
      <div
        className="absolute -top-3 left-1/2 z-10 -translate-x-1/2 rotate-[-2deg] bg-violet-700 px-1.5 sm:px-2 py-0.5 text-[8px] sm:text-[9px] font-bold uppercase tracking-[0.22em] text-amber-50 whitespace-nowrap shadow-md rounded-[2px]"
      >
        {label}
      </div>
      <div
        className="relative"
        style={{
          filter: 'drop-shadow(0 14px 18px rgba(60,40,20,.32))',
        }}
      >
        <CardArt card={card} sizeClass="w-20 sm:w-24 lg:w-28" />
        {/* CrystalGem overlay top-left */}
        <span
          className="absolute -top-1.5 -left-2 z-20 pointer-events-none"
          style={{ transform: 'rotate(-8deg)' }}
        >
          <CrystalGem rarity={card.rarity} size={20} />
        </span>
      </div>
    </motion.div>
  );
}

function HandFan() {
  const layout = [
    { leftPct: 0, topPct: 38, rot: -24 },
    { leftPct: 16, topPct: 18, rot: -14 },
    { leftPct: 33, topPct: 6, rot: -5 },
    { leftPct: 50, topPct: 6, rot: 5 },
    { leftPct: 67, topPct: 18, rot: 14 },
    { leftPct: 83, topPct: 38, rot: 24 },
  ];

  return (
    <motion.div
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.15 }}
      className="relative mx-auto w-full max-w-[480px] mt-4"
      style={{ aspectRatio: '12 / 5' }}
    >
      {HAND.map((card, i) => {
        const p = layout[i];
        return (
          <motion.div
            key={card.id}
            custom={p}
            variants={{
              hidden: {
                left: '50%',
                top: '30%',
                rotate: 0,
                scale: 0.8,
                opacity: 0,
              },
              visible: {
                left: `${p.leftPct}%`,
                top: `${p.topPct}%`,
                rotate: p.rot,
                scale: 1,
                opacity: 0.94,
                transition: {
                  type: 'spring',
                  stiffness: 50,
                  damping: 14,
                  delay: i * 0.08,
                },
              },
            }}
            whileHover={{
              scale: 1.15,
              y: -12,
              opacity: 1,
              zIndex: 50,
              transition: { duration: 0.2, ease: 'easeOut' },
            }}
            className="absolute cursor-pointer"
            style={{
              width: '17%',
              transformOrigin: 'bottom center',
              filter: 'drop-shadow(0 6px 8px rgba(60,40,20,.20))',
              zIndex: 10 - Math.abs(i - 2.5),
            }}
          >
            <CardArt card={card} sizeClass="w-full" />
            <span
              className="absolute -top-1 -left-1 z-20 pointer-events-none"
              style={{ transform: 'rotate(-8deg)' }}
            >
              <CrystalGem rarity={card.rarity} size={13} />
            </span>
          </motion.div>
        );
      })}
    </motion.div>
  );
}

function CardArt({ card, sizeClass }: { card: LandingCard; sizeClass: string }) {
  return (
    <div
      className={`relative ${sizeClass} aspect-[5/7] overflow-hidden rounded-md ${RARITY_RING[card.rarity]}`}
      style={{ background: '#1f1b16' }}
    >
      <Image
        src={`/landing/mira-cards/${card.id}.webp`}
        alt=""
        fill
        sizes="(min-width: 1024px) 112px, 80px"
        loading="lazy"
        className="object-cover"
      />
    </div>
  );
}
