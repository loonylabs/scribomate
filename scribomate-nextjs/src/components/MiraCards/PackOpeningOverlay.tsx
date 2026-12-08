'use client';

/**
 * PackOpeningOverlay — production pack-opening animation.
 *
 * Renders the full reveal flow on top of the page as a fixed overlay with
 * backdrop blur. Accepts the drawn cards from the API and a single
 * `onComplete` callback fired after the user clicks "Einsammeln" and the
 * cards have flown away.
 *
 * Stages (state machine, auto-advances on user gestures):
 *   envelope-opening → flap rotates open, cards rise out clustered + small
 *   envelope-flying  → brief slides down, cards grow + spread to rest pose
 *   waiting          → cards facedown, wackel-animation, await tap
 *   flipping[i]      → tapped card: pre-glow → flip → wuuush + confetti
 *   showcasing       → all cards revealed, rarity-coloured glow + sparkles,
 *                      duplicate cards show "+N ✦" badge top-right
 *   collecting       → cards fall away, overlay calls onComplete
 *
 * Supports 1-card AND 2-card draws + the duplicate badge. (Grew out of an
 * effect prototype that is not part of this repository.)
 */

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import { MiraCardReveal } from './MiraCardReveal';
import { getCardById, type Card, type CardRarity } from '@/lib/miraCards/loadCards';
import { useTranslation } from 'react-i18next';

const Fireworks = dynamic(
  () => import('react-canvas-confetti/dist/presets/fireworks'),
  { ssr: false },
) as unknown as React.ComponentType<{
  autorun?: { speed: number; duration?: number; delay?: number };
  onInit?: (args: { conductor: ConductorInstance }) => void;
}>;

interface ConductorInstance {
  shoot: () => void;
  run: (params: { speed: number; duration: number; delay?: number }) => void;
  stop: () => void;
}

// ────────────────────────────────────────────────────────────────────────────
// Public API
// ────────────────────────────────────────────────────────────────────────────

export interface DrawnCard {
  card_id: string;
  rarity: CardRarity;
  is_duplicate: boolean;
  dust_delta: number;
}

interface PackOpeningOverlayProps {
  /** 1 or 2 cards as returned by /api/mira-cards/pack/open. */
  cards: DrawnCard[];
  /** signed image URLs for the drawn cards (and optionally others). */
  imageUrls: Map<string, string>;
  /** Fired after the user clicks "Einsammeln" and the cards have flown away. */
  onComplete: () => void;
}

// ────────────────────────────────────────────────────────────────────────────
// Rarity palette
// ────────────────────────────────────────────────────────────────────────────

const RARITY_GLOW_PRIMARY: Record<CardRarity, string> = {
  common: 'rgba(196,184,162,0.65)',
  magic: 'rgba(168,124,232,0.85)',
  epic: 'rgba(212,141,46,0.85)',
  legendary: 'rgba(245,200,90,0.9)',
};

const RARITY_GLOW_HALO: Record<CardRarity, string> = {
  common: 'rgba(196,184,162,0.4)',
  magic: 'rgba(168,124,232,0.5)',
  epic: 'rgba(212,141,46,0.55)',
  legendary: 'rgba(255,180,0,0.5)',
};

const SPARK_COLOR = '#ffe080';

// ────────────────────────────────────────────────────────────────────────────
// State machine + timing
// ────────────────────────────────────────────────────────────────────────────

type Stage =
  | 'envelope-opening'
  | 'envelope-flying'
  | 'waiting'
  | 'flipping'
  | 'showcasing'
  | 'collecting';

const T_FLAP_OPEN = 700;
const T_CARD_EMERGE = 700;
const T_ENVELOPE_FLY = 600;
const T_PRE_GLOW = 450;
const T_FLIP = 650;
const T_COLLECT = 900;

const CARD_W = 160;

// ────────────────────────────────────────────────────────────────────────────
// Layout — computes per-card position vars based on draw size.
// 1-card: centred, no tilt. 2-card: ±100px / ±7deg spread.
// ────────────────────────────────────────────────────────────────────────────

interface CardLayout {
  /** Position during the rise stage (still clustered + small). */
  xNear: number;
  rotNear: number;
  /** Final position after grow + spread. */
  xFinal: number;
  rotFinal: number;
  /** Rotation that the card collects with (falls toward). */
  collectRotation: number;
}

function computeLayout(count: number, idx: number): CardLayout {
  if (count === 1) {
    return {
      xNear: 0,
      rotNear: 0,
      xFinal: 0,
      rotFinal: 0,
      collectRotation: 0,
    };
  }
  // 2-card draw
  const sign = idx === 0 ? -1 : 1;
  return {
    xNear: 20 * sign,
    rotNear: 3 * sign,
    xFinal: 100 * sign,
    rotFinal: 7 * sign,
    collectRotation: 28 * sign,
  };
}

// ────────────────────────────────────────────────────────────────────────────
// Component
// ────────────────────────────────────────────────────────────────────────────

export function PackOpeningOverlay({
  cards,
  imageUrls,
  onComplete,
}: PackOpeningOverlayProps) {
  const { t } = useTranslation();
  const [stage, setStage] = useState<Stage>('envelope-opening');
  const [revealedIndices, setRevealedIndices] = useState<Set<number>>(new Set());
  const [flippingIndex, setFlippingIndex] = useState<number | null>(null);
  const [flipPhase, setFlipPhase] = useState<'pre-glow' | 'flipping' | null>(null);

  const conductorRef = useRef<ConductorInstance | null>(null);

  // envelope-opening → envelope-flying → waiting
  useEffect(() => {
    const cardsRisenAt = T_FLAP_OPEN * 0.5 + T_CARD_EMERGE;
    const t1 = window.setTimeout(
      () => setStage('envelope-flying'),
      cardsRisenAt,
    );
    const t2 = window.setTimeout(
      () => setStage('waiting'),
      cardsRisenAt + T_ENVELOPE_FLY,
    );
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);

  // Stop confetti when the overlay unmounts so it doesn't keep firing.
  useEffect(() => {
    return () => {
      conductorRef.current?.stop();
    };
  }, []);

  const handleCardTap = (idx: number) => {
    if (
      revealedIndices.has(idx) ||
      flippingIndex !== null ||
      stage !== 'waiting'
    ) {
      return;
    }
    setFlippingIndex(idx);
    setStage('flipping');
    setFlipPhase('pre-glow');

    window.setTimeout(() => {
      setFlipPhase('flipping');
      conductorRef.current?.shoot();
    }, T_PRE_GLOW);

    window.setTimeout(() => {
      setFlipPhase(null);
      const next = new Set(revealedIndices);
      next.add(idx);
      setRevealedIndices(next);
      setFlippingIndex(null);
      setStage(next.size === cards.length ? 'showcasing' : 'waiting');
    }, T_PRE_GLOW + T_FLIP);
  };

  const handleCollect = () => {
    setStage('collecting');
    conductorRef.current?.stop();
    window.setTimeout(onComplete, T_COLLECT);
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[9999] flex items-center justify-center"
      style={{
        background: 'rgba(10,5,30,0.55)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
      }}
    >
      <Fireworks
        onInit={({ conductor }) => {
          conductorRef.current = conductor;
        }}
      />

      {stage === 'showcasing' && (
        <SparklesCanvas color={SPARK_COLOR} density={70} />
      )}

      <div
        className="relative flex flex-col items-center justify-center"
        style={{ height: 540 }}
      >
        {(stage === 'envelope-opening' || stage === 'envelope-flying') && (
          <EnvelopeVisual
            cards={cards}
            flying={stage === 'envelope-flying'}
            showCards={stage === 'envelope-opening'}
          />
        )}

        {stage === 'envelope-flying' && <EmergedCardsStanding cards={cards} />}

        {stage !== 'envelope-opening' && stage !== 'envelope-flying' && (
          <div
            style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, calc(-50% - 90px))',
            }}
          >
            <CardsArena
              cards={cards}
              imageUrls={imageUrls}
              stage={stage}
              revealedIndices={revealedIndices}
              flippingIndex={flippingIndex}
              flipPhase={flipPhase}
              onCardTap={handleCardTap}
            />
          </div>
        )}

        {stage === 'showcasing' && (
          <button
            type="button"
            onClick={handleCollect}
            className="absolute left-1/2 -translate-x-1/2 px-6 py-3 rounded-lg text-sm font-sans font-bold uppercase bg-mint-dark text-white hover:opacity-80 transition-opacity"
            style={{
              bottom: 30,
              letterSpacing: '0.22em',
              boxShadow: '0 4px 14px rgba(0,128,128,0.4)',
            }}
          >
            {t('miraCards.pack.collect')}
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}

// ────────────────────────────────────────────────────────────────────────────
// Envelope visual — 5 stacked layers.
// Cards inside emerge with packOpening* keyframes, CSS-var driven.
// ────────────────────────────────────────────────────────────────────────────

interface EnvelopeVisualProps {
  cards: DrawnCard[];
  flying: boolean;
  showCards: boolean;
}

function EnvelopeVisual({ cards, flying, showCards }: EnvelopeVisualProps) {
  const envW = 300;
  const envH = 200;
  return (
    <div
      style={{
        position: 'relative',
        width: envW,
        height: envH,
        perspective: 1200,
        animation: flying
          ? `sandboxPackEnvelopeFlyDown ${T_ENVELOPE_FLY}ms ease-in forwards`
          : undefined,
      }}
    >
      {/* Layer 1: INSIDE */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'linear-gradient(180deg, #2a2010 0%, #18120a 50%, #2a2010 100%)',
          borderRadius: 4,
          boxShadow: 'inset 0 4px 14px rgba(0,0,0,0.55)',
        }}
      />

      {/* Layer 2: TOP FLAP — behind cards */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: '55%',
          background:
            'linear-gradient(160deg, #e9d4a8 0%, #d3b475 50%, #c4a060 100%)',
          border: '1.5px solid rgba(146,108,46,0.5)',
          borderBottom: 'none',
          borderRadius: '4px 4px 0 0',
          clipPath: 'polygon(0 0, 100% 0, 50% 100%)',
          transformOrigin: '50% 0%',
          animation: `sandboxPackEnvelopeFlap ${T_FLAP_OPEN}ms cubic-bezier(0.34,0.05,0.34,1) forwards`,
          boxShadow: 'inset 0 -2px 4px rgba(146,108,46,0.25)',
        }}
      />

      {/* Layer 3: EMERGING CARDS */}
      {showCards &&
        cards.map((_, idx) => {
          const layout = computeLayout(cards.length, idx);
          return (
            <div
              key={idx}
              style={
                {
                  position: 'absolute',
                  top: '50%',
                  left: '50%',
                  animation: `packOpeningCardEmerge ${T_CARD_EMERGE}ms ease-out ${T_FLAP_OPEN * 0.5}ms forwards`,
                  opacity: 0,
                  transformOrigin: 'center center',
                  ['--x-near']: `${layout.xNear}px`,
                  ['--rot-near']: `${layout.rotNear}deg`,
                } as React.CSSProperties
              }
            >
              <CardBack width={CARD_W} />
            </div>
          );
        })}

      {/* Layer 4: FRONT POCKET — over cards */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'linear-gradient(135deg, #f5ecd6 0%, #ead7b3 100%)',
          borderRadius: 4,
          border: '1.5px solid rgba(146,108,46,0.5)',
          boxShadow:
            '0 12px 28px -6px rgba(60,40,20,0.55), inset 0 0 16px rgba(146,108,46,0.15)',
          clipPath: 'polygon(0 0, 50% 50%, 100% 0, 100% 100%, 0 100%)',
          pointerEvents: 'none',
        }}
      />

      {/* Layer 5: WAX SEAL */}
      <div
        style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          width: 36,
          height: 36,
          borderRadius: '50%',
          background:
            'radial-gradient(circle at 30% 30%, #b03a3a 0%, #6a1a1a 70%, #4a0e0e 100%)',
          boxShadow:
            '0 2px 4px rgba(0,0,0,0.4), inset 0 1px 2px rgba(255,200,200,0.3)',
          color: '#f5d8b8',
          fontFamily: 'Lora, serif',
          fontStyle: 'italic',
          fontSize: 18,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          opacity: 0.95,
          pointerEvents: 'none',
        }}
      >
        ✦
      </div>
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// EmergedCardsStanding — sibling cards during envelope-flying, grow + spread.
// ────────────────────────────────────────────────────────────────────────────

function EmergedCardsStanding({ cards }: { cards: DrawnCard[] }) {
  return (
    <>
      {cards.map((_, idx) => {
        const layout = computeLayout(cards.length, idx);
        return (
          <div
            key={idx}
            style={
              {
                position: 'absolute',
                top: '50%',
                left: '50%',
                animation: `packOpeningCardGrow ${T_ENVELOPE_FLY}ms ease-out forwards`,
                transformOrigin: 'center center',
                pointerEvents: 'none',
                ['--x-near']: `${layout.xNear}px`,
                ['--rot-near']: `${layout.rotNear}deg`,
                ['--x-final']: `${layout.xFinal}px`,
                ['--rot-final']: `${layout.rotFinal}deg`,
              } as React.CSSProperties
            }
          >
            <CardBack width={CARD_W} />
          </div>
        );
      })}
    </>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// CardsArena — interactive cards from waiting onwards.
// ────────────────────────────────────────────────────────────────────────────

interface CardsArenaProps {
  cards: DrawnCard[];
  imageUrls: Map<string, string>;
  stage: Stage;
  revealedIndices: Set<number>;
  flippingIndex: number | null;
  flipPhase: 'pre-glow' | 'flipping' | null;
  onCardTap: (idx: number) => void;
}

function CardsArena({
  cards,
  imageUrls,
  stage,
  revealedIndices,
  flippingIndex,
  flipPhase,
  onCardTap,
}: CardsArenaProps) {
  // gap-10 (40px) so card centres land at ±100 for 2-card layout — matches
  // the emerge-end translateX(±100). For 1-card layout the single card sits
  // centred (which is also the layout's xFinal=0).
  return (
    <div className="flex items-center justify-center gap-10">
      {cards.map((drawn, idx) => {
        const layout = computeLayout(cards.length, idx);
        const isFlipping = flippingIndex === idx;
        const isRevealed = revealedIndices.has(idx);
        const card = getCardById(drawn.card_id);
        return (
          <CardSlot
            key={`${drawn.card_id}-${idx}`}
            drawn={drawn}
            card={card}
            imageUrl={imageUrls.get(drawn.card_id)}
            restRotation={layout.rotFinal}
            collectRotation={layout.collectRotation}
            stage={stage}
            isFlipping={isFlipping}
            isRevealed={isRevealed}
            flipPhase={flipPhase}
            onTap={() => onCardTap(idx)}
          />
        );
      })}
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// CardSlot — single card with wobble / pre-glow / flip / revealed states.
// ────────────────────────────────────────────────────────────────────────────

interface CardSlotProps {
  drawn: DrawnCard;
  card: Card | null;
  imageUrl: string | undefined;
  restRotation: number;
  collectRotation: number;
  stage: Stage;
  isFlipping: boolean;
  isRevealed: boolean;
  flipPhase: 'pre-glow' | 'flipping' | null;
  onTap: () => void;
}

function CardSlot({
  drawn,
  card,
  imageUrl,
  restRotation,
  collectRotation,
  stage,
  isFlipping,
  isRevealed,
  flipPhase,
  onTap,
}: CardSlotProps) {
  const glow = RARITY_GLOW_PRIMARY[drawn.rarity];
  const halo = RARITY_GLOW_HALO[drawn.rarity];

  const isWobbling = stage === 'waiting' && !isRevealed;
  const isCollecting = stage === 'collecting';

  // Stay flipped at 180deg once revealed so the card doesn't spring back.
  const flipDeg =
    isRevealed || (isFlipping && flipPhase === 'flipping') ? 180 : 0;

  return (
    <div
      style={{
        position: 'relative',
        width: CARD_W,
        height: Math.round((CARD_W * 7) / 5),
        cursor: isWobbling ? 'pointer' : 'default',
        perspective: 1200,
        ['--rest-rotation' as string]: `${restRotation}deg`,
        ['--collect-rotation' as string]: `${collectRotation}deg`,
        transform: `rotate(${restRotation}deg)`,
        transition: 'transform 0.45s cubic-bezier(0.22, 0.95, 0.34, 1)',
        animation: isWobbling
          ? 'sandboxPackCardWobble 1.8s ease-in-out infinite'
          : isCollecting
            ? `sandboxPackCardCollect ${T_COLLECT}ms ease-in forwards`
            : undefined,
      }}
      onClick={isWobbling ? onTap : undefined}
    >
      {/* Smooth pulse glow — visible once revealed */}
      {isRevealed && stage !== 'collecting' && (
        <div
          aria-hidden
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            borderRadius: 4,
            boxShadow: `0 0 36px 10px ${glow}, 0 0 72px 28px ${halo}`,
            animation: 'sandboxGoldenSmoothPulse 6s ease-in-out infinite',
            pointerEvents: 'none',
            zIndex: 0,
          }}
        />
      )}

      {/* Pre-glow build-up */}
      {isFlipping && flipPhase === 'pre-glow' && (
        <div
          aria-hidden
          style={{
            position: 'absolute',
            inset: -30,
            borderRadius: '50%',
            background: `radial-gradient(circle, ${glow} 0%, transparent 65%)`,
            animation: `sandboxFlipPreGlow ${T_PRE_GLOW}ms ease-out forwards`,
            pointerEvents: 'none',
            mixBlendMode: 'screen',
            zIndex: 1,
          }}
        />
      )}

      {/* Wuuush flash at the midpoint of the flip */}
      {isFlipping && flipPhase === 'flipping' && (
        <div
          aria-hidden
          style={{
            position: 'absolute',
            inset: -50,
            borderRadius: '50%',
            background: `radial-gradient(circle, white 0%, ${glow} 30%, transparent 70%)`,
            animation: `sandboxWuuushFlash ${T_FLIP}ms ease-out forwards`,
            pointerEvents: 'none',
            mixBlendMode: 'screen',
            zIndex: 1,
          }}
        />
      )}

      {/* Card flip container */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          transformStyle: 'preserve-3d',
          transition: `transform ${T_FLIP}ms cubic-bezier(0.22,0.95,0.34,1)`,
          transform: `rotateY(${flipDeg}deg)`,
          zIndex: 2,
        }}
      >
        {/* Back face */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backfaceVisibility: 'hidden',
            WebkitBackfaceVisibility: 'hidden',
          }}
        >
          <CardBack width={CARD_W} />
        </div>
        {/* Front face */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backfaceVisibility: 'hidden',
            WebkitBackfaceVisibility: 'hidden',
            transform: 'rotateY(180deg)',
          }}
        >
          {card && (
            <MiraCardReveal
              card={card}
              imageUrl={imageUrl}
              width={CARD_W}
              animationProfile={isRevealed ? 'full' : 'reduced'}
              showName={false}
            />
          )}
        </div>
      </div>

      {/* Duplicate dust badge — Option A: small "+N ✦" top-right.
          Only shown once the card is revealed, and only if it's a duplicate. */}
      {isRevealed && drawn.is_duplicate && stage !== 'collecting' && (
        <div
          style={{
            position: 'absolute',
            top: -8,
            right: -10,
            padding: '3px 8px',
            background: '#fdfbf7',
            border: '1.2px solid var(--color-violet-ink)',
            borderRadius: 2,
            transform: 'rotate(-6deg)',
            boxShadow: '0 4px 8px -2px rgba(60,40,20,0.35)',
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            zIndex: 3,
            pointerEvents: 'none',
          }}
        >
          <span style={{ color: '#caa14a', fontSize: 14, lineHeight: 1 }}>✦</span>
          <span
            className="font-serif italic font-semibold text-violet-ink"
            style={{ fontSize: 13, lineHeight: 1 }}
          >
            +{drawn.dust_delta}
          </span>
        </div>
      )}
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// CardBack — facedown card graphic.
// ────────────────────────────────────────────────────────────────────────────

function CardBack({ width }: { width: number }) {
  return (
    <div
      style={{
        width,
        height: Math.round((width * 7) / 5),
        borderRadius: 4,
        backgroundImage:
          'repeating-linear-gradient(135deg, transparent 0 8px, rgba(202,161,74,0.08) 8px 9px), linear-gradient(135deg, #2a1d44 0%, #4c1d95 40%, #2a1d44 100%)',
        border: '2px solid rgba(202,161,74,0.6)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#caa14a',
        fontFamily: 'Lora, serif',
        fontStyle: 'italic',
        fontSize: width * 0.25,
        textShadow: '0 0 12px rgba(202,161,74,0.6)',
        boxShadow: '0 8px 18px rgba(0,0,0,0.45)',
      }}
    >
      ✦
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// SparklesCanvas — rising particle field during showcasing.
// ────────────────────────────────────────────────────────────────────────────

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  size: number;
}

interface SparklesCanvasProps {
  color: string;
  density: number;
}

function SparklesCanvas({ color, density }: SparklesCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sparksRef = useRef<SparkParticle[]>([]);
  const dimsRef = useRef({ w: 0, h: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      dimsRef.current = { w: canvas.width, h: canvas.height };
    };
    resize();
    window.addEventListener('resize', resize);

    const spawn = (): SparkParticle => ({
      x: Math.random() * dimsRef.current.w,
      y: dimsRef.current.h + 20,
      vx: (Math.random() - 0.5) * 0.4,
      vy: -0.5 - Math.random() * 0.8,
      life: 1,
      size: 1.5 + Math.random() * 2.5,
    });

    let rafId = 0;
    const tick = () => {
      while (sparksRef.current.length < density) sparksRef.current.push(spawn());
      ctx.clearRect(0, 0, dimsRef.current.w, dimsRef.current.h);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = sparksRef.current.length - 1; i >= 0; i--) {
        const s = sparksRef.current[i]!;
        s.x += s.vx;
        s.y += s.vy;
        s.life -= 0.0035;
        if (s.life <= 0 || s.y < -20) {
          sparksRef.current[i] = spawn();
          continue;
        }
        const alpha = Math.max(0, Math.min(1, s.life));
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.globalAlpha = alpha;
        ctx.shadowColor = color;
        ctx.shadowBlur = s.size * 3;
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('resize', resize);
      cancelAnimationFrame(rafId);
    };
  }, [color, density]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        zIndex: 1,
      }}
    />
  );
}
