'use client';

import type { Locale } from '@/lib/i18n/locale';
import { motion } from 'framer-motion';

/**
 * HeroBookStack — 3 fanned book covers visualizing the brand frame
 * "for everyone who loves stories": kid-book, adult novel, poetic anthology.
 * Upgraded with smooth client-side floating animations and initial fan-out.
 */
export function HeroBookStack({ locale }: { locale: Locale }) {
  const labels = locale === 'de'
    ? {
        kicker1: 'Eine Geschichte für Tilda',
        kicker2: 'Roman',
        kicker3: 'Geschichten-Sammlung',
        title1: 'Tilda und der\nDrachenberg',
        title2: 'Die Stimmen\nder alten Stadt',
        title3: 'Mondlicht und\nNordwind',
      }
    : {
        kicker1: 'A story for Tilda',
        kicker2: 'Novel',
        kicker3: 'Story collection',
        title1: 'Tilda and the\nDragon Mountain',
        title2: 'The Voices of\nthe Old City',
        title3: 'Moonlight and\nNorthwind',
      };

  return (
    <div
      aria-hidden="true"
      className="relative w-full h-[420px] lg:h-[520px]"
    >
      <span className="absolute top-0 right-12 text-2xl text-orange-400/60 select-none animate-pulse">✦</span>
      <span className="absolute bottom-12 left-8 text-xl text-violet-500/60 select-none animate-pulse">✧</span>
      <span className="absolute top-44 right-2 text-lg text-mint-500/60 select-none animate-pulse">✦</span>

      {/* Book 1 — kid-book (warm) */}
      <motion.div
        initial={{ opacity: 0, x: -30, rotate: -2 }}
        animate={{
          opacity: 1,
          x: 0,
          y: [0, -10, 0],
          rotate: [-7, -5, -7],
        }}
        transition={{
          opacity: { duration: 0.8 },
          x: { duration: 0.8 },
          y: { duration: 5, repeat: Infinity, ease: 'easeInOut' },
          rotate: { duration: 5, repeat: Infinity, ease: 'easeInOut' },
        }}
        className="absolute top-[60px] left-[20px] z-10 w-[200px] h-[280px] lg:w-[240px] lg:h-[340px] rounded-md overflow-hidden flex flex-col justify-between p-6 bg-gradient-to-br from-amber-400 via-orange-400 to-orange-500 shadow-2xl"
      >
        <div className="absolute top-8 -right-8 w-28 h-28 rounded-full bg-amber-50/25" />
        <p className="relative text-[10px] uppercase tracking-[0.18em] text-white/75 font-medium">
          {labels.kicker1}
        </p>
        <h3 className="relative font-serif font-semibold text-xl lg:text-[22px] text-white leading-tight whitespace-pre-line">
          {labels.title1}
        </h3>
      </motion.div>

      {/* Book 2 — adult novel (deep violet) */}
      <motion.div
        initial={{ opacity: 0, y: 30, scale: 0.95 }}
        animate={{
          opacity: 1,
          y: [0, -14, 0],
          rotate: [2, 4, 2],
          scale: 1,
        }}
        transition={{
          opacity: { duration: 0.8, delay: 0.15 },
          scale: { duration: 0.8, delay: 0.15 },
          y: { duration: 6, repeat: Infinity, ease: 'easeInOut' },
          rotate: { duration: 6, repeat: Infinity, ease: 'easeInOut' },
        }}
        className="absolute top-[30px] left-1/2 -translate-x-1/2 z-30 w-[200px] h-[280px] lg:w-[240px] lg:h-[340px] rounded-md overflow-hidden flex flex-col justify-between p-6 bg-gradient-to-br from-violet-900 via-violet-700 to-violet-400 shadow-2xl"
      >
        <span className="absolute top-16 right-7 text-2xl text-white/40">✦</span>
        <p className="relative text-[10px] uppercase tracking-[0.18em] text-white/75 font-medium">
          {labels.kicker2}
        </p>
        <h3 className="relative font-serif font-semibold text-xl lg:text-[22px] text-white leading-tight whitespace-pre-line">
          {labels.title2}
        </h3>
      </motion.div>

      {/* Book 3 — anthology (mint) */}
      <motion.div
        initial={{ opacity: 0, x: 30, rotate: 2 }}
        animate={{
          opacity: 1,
          x: 0,
          y: [0, -8, 0],
          rotate: [8, 6, 8],
        }}
        transition={{
          opacity: { duration: 0.8, delay: 0.3 },
          x: { duration: 0.8, delay: 0.3 },
          y: { duration: 5.5, repeat: Infinity, ease: 'easeInOut' },
          rotate: { duration: 5.5, repeat: Infinity, ease: 'easeInOut' },
        }}
        className="absolute top-[90px] right-[20px] z-20 w-[200px] h-[280px] lg:w-[240px] lg:h-[340px] rounded-md overflow-hidden flex flex-col justify-between p-6 bg-gradient-to-br from-mint-900 via-mint-600 to-mint-300 shadow-2xl"
      >
        <div className="absolute top-14 left-14 w-20 h-20 rounded-full border-2 border-white/40" />
        <p className="relative text-[10px] uppercase tracking-[0.18em] text-white/75 font-medium">
          {labels.kicker3}
        </p>
        <h3 className="relative font-serif font-semibold text-xl lg:text-[22px] text-white leading-tight whitespace-pre-line">
          {labels.title3}
        </h3>
      </motion.div>
    </div>
  );
}

export default HeroBookStack;

