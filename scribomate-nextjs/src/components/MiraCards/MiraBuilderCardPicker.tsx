'use client';

/**
 * MiraBuilderCardPicker — Hearthstone-style picker modal for one builder slot.
 *
 * Layout (blurred backdrop fills the screen):
 *   - Top: dice "Würfeln" ("roll") button (left) + X close (right)
 *   - Middle: large slot with current pick or hatched silhouette + X clear
 *   - Bottom: horizontally scrollable row of owned cards for this archetype
 *
 * Interaction (both work):
 *   - Tap any row card → it animates into the slot, shake + particle burst
 *   - Pointer-drag any row card → release inside slot bounds → same drop anim
 *
 * Empty-state: when the user owns no cards of this archetype, shows a
 * compact "noch keine Karten dieser Art" ("no cards of this kind yet") sheet
 * with an OK button.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { MiraCardReveal } from './MiraCardReveal';
import { MiraCardTile } from './MiraCardTile';
import { DiceGlyph } from './MiraBuilderSlot';
import { getCardsByArchetype, type Card, type CardArchetype } from '@/lib/miraCards/loadCards';
import { getRarityGlow } from '@/lib/miraCards/rarityFX';
import {
  AtelierEyebrow,
  CrystalGem,
  CRYSTAL_PALETTE,
  type CrystalRarity,
} from '@/design-system/atelier';

interface MiraBuilderCardPickerProps {
  archetype: CardArchetype;
  selectedCardId: string | null;
  ownedCardIds: Set<string>;
  imageUrls: Map<string, string>;
  /** cardId → owned upgrade level lookup for the picker thumbnails. */
  upgradeLevels?: Map<string, number>;
  locale?: 'de' | 'en';
  onSelect: (cardId: string) => void;
  onClear: () => void;
  onClose: () => void;
}

interface Particle {
  angle: number;
  distance: number;
  size: number;
  color: string;
}

const DROP_SHAKE_DELAY_MS = 60;
const DROP_CLOSE_DELAY_MS = 950;

function spawnParticles(glowColor: string): Particle[] {
  return Array.from({ length: 32 }).map(() => ({
    angle: Math.random() * 360,
    distance: 60 + Math.random() * 110,
    size: 4 + Math.random() * 7,
    color: Math.random() > 0.5 ? glowColor : '#ffffff',
  }));
}

export function MiraBuilderCardPicker({
  archetype,
  selectedCardId,
  ownedCardIds,
  imageUrls,
  upgradeLevels,
  locale = 'de',
  onSelect,
  onClear,
  onClose,
}: MiraBuilderCardPickerProps) {
  const { t } = useTranslation();

  const availableCards = useMemo(
    () => getCardsByArchetype(archetype).filter((c) => ownedCardIds.has(c.id)),
    [archetype, ownedCardIds],
  );

  const cardById = useMemo(() => {
    const m = new Map<string, Card>();
    for (const c of availableCards) m.set(c.id, c);
    return m;
  }, [availableCards]);

  // Drop animation state
  const [shaking, setShaking] = useState(false);
  const [particles, setParticles] = useState<Particle[]>([]);
  const [droppedCardId, setDroppedCardId] = useState<string | null>(null);

  // Tap-to-detail mini-modal.
  const [detailCardId, setDetailCardId] = useState<string | null>(null);

  const triggerDrop = (cardId: string) => {
    if (cardId === selectedCardId) {
      onClose();
      return;
    }
    const card = cardById.get(cardId);
    const glowColor = card ? getRarityGlow(card.rarity) : getRarityGlow('common');
    setDroppedCardId(cardId);
    window.setTimeout(() => {
      setShaking(true);
      setParticles(spawnParticles(glowColor));
    }, DROP_SHAKE_DELAY_MS);
    window.setTimeout(() => {
      onSelect(cardId);
      onClose();
    }, DROP_CLOSE_DELAY_MS);
  };

  const handleRoll = () => {
    if (availableCards.length === 0) return;
    const remaining = availableCards.filter((c) => c.id !== selectedCardId);
    const pool = remaining.length > 0 ? remaining : availableCards;
    const random = pool[Math.floor(Math.random() * pool.length)]!;
    triggerDrop(random.id);
  };

  // Drag state — pointer events work for both touch and mouse.
  // We capture the card's initial bounding rect so the ghost (position:fixed,
  // OUTSIDE the row's scroll-container) lines up perfectly with the original,
  // even though the original row clips with overflow-x: auto.
  const slotRef = useRef<HTMLDivElement>(null);
  /** PointerDown starts a 'pending' drag — visually nothing happens yet.
      Drag promotes to 'active' on movement > DRAG_THRESHOLD_PX OR after
      HOLD_TO_DRAG_MS. PointerUp while still 'pending' = tap → detail.
      This decouples tap-intent from drag-intent so jittery touch lift-off
      can't accidentally turn a tap into a (cancelled) drag.

      The state is also mirrored in `draggingRef` so handlers can read the
      *current* value synchronously. Without the ref, a same-tick
      pointerdown + pointerup (very fast tap) lets handlePointerUp run with
      the stale render-closure value (`null`) and silently bail out — that
      was the root cause of "upper-half tap doesn't open the detail modal"
      on Chrome/Edge mobile. */
  type DragState = {
    phase: 'pending' | 'active';
    cardId: string;
    glowColor: string;
    startX: number;
    startY: number;
    pointerX: number;
    pointerY: number;
    initialLeft: number;
    initialTop: number;
    initialWidth: number;
    initialHeight: number;
    hovering: boolean;
  };
  const [dragging, setDraggingState] = useState<DragState | null>(null);
  const draggingRef = useRef<DragState | null>(null);
  const updateDragging = (next: DragState | null) => {
    draggingRef.current = next;
    setDraggingState(next);
  };

  const DRAG_THRESHOLD_PX = 12;
  const HOLD_TO_DRAG_MS = 500;
  const holdTimerRef = useRef<number | null>(null);

  const clearHoldTimer = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  useEffect(() => clearHoldTimer, []);

  const handlePointerDown = (cardId: string) => (e: React.PointerEvent<HTMLElement>) => {
    // Don't start drag if the drop animation is in flight
    if (droppedCardId) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const card = cardById.get(cardId);
    updateDragging({
      phase: 'pending',
      cardId,
      glowColor: card ? getRarityGlow(card.rarity) : getRarityGlow('common'),
      startX: e.clientX,
      startY: e.clientY,
      pointerX: e.clientX,
      pointerY: e.clientY,
      initialLeft: rect.left,
      initialTop: rect.top,
      initialWidth: rect.width,
      initialHeight: rect.height,
      hovering: false,
    });
    clearHoldTimer();
    holdTimerRef.current = window.setTimeout(() => {
      const cur = draggingRef.current;
      if (cur && cur.phase === 'pending') {
        updateDragging({ ...cur, phase: 'active' });
      }
      holdTimerRef.current = null;
    }, HOLD_TO_DRAG_MS);
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // pointer capture is best-effort
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const cur = draggingRef.current;
    if (!cur) return;
    const dist = Math.hypot(e.clientX - cur.startX, e.clientY - cur.startY);

    let phase: 'pending' | 'active' = cur.phase;
    if (phase === 'pending' && dist > DRAG_THRESHOLD_PX) {
      phase = 'active';
      clearHoldTimer();
    }

    // Hover-detection is only meaningful once the drag is active.
    let hovering = false;
    if (phase === 'active') {
      const slotRect = slotRef.current?.getBoundingClientRect();
      hovering = !!(
        slotRect &&
        e.clientX >= slotRect.left &&
        e.clientX <= slotRect.right &&
        e.clientY >= slotRect.top &&
        e.clientY <= slotRect.bottom
      );
    }

    updateDragging({
      ...cur,
      phase,
      pointerX: e.clientX,
      pointerY: e.clientY,
      hovering,
    });
  };

  const handlePointerUp = (_e: React.PointerEvent) => {
    const cur = draggingRef.current;
    if (!cur) return;
    const { phase, hovering, cardId } = cur;
    clearHoldTimer();
    updateDragging(null);

    if (droppedCardId) return;
    if (phase === 'pending') {
      // Tap — open mini detail-view, do NOT pick.
      setDetailCardId(cardId);
    } else if (hovering) {
      // Drag released over slot — actual pick.
      triggerDrop(cardId);
    }
    // else: drag released outside slot → silently cancel.
  };

  // ESC closes detail-view first, picker second.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (detailCardId) {
        setDetailCardId(null);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose, detailCardId]);

  // SSR guard — portals require document
  if (typeof document === 'undefined') return null;

  // Empty-state — no owned cards of this archetype
  if (availableCards.length === 0) {
    return createPortal(
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-[9999] flex items-center justify-center p-5"
        style={{ background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(8px)' }}
        onClick={onClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="bg-surface rounded-md max-w-[420px] w-full p-6 text-center shadow-xl"
        >
          <p className="font-serif italic text-text-secondary mb-4">
            {t('miraCards.builder.pickerModal.emptyDeck')}
          </p>
          <button
            type="button"
            onClick={onClose}
            className="font-sans font-bold uppercase text-violet-ink"
            style={{ fontSize: 10, letterSpacing: '0.22em' }}
          >
            OK
          </button>
        </div>
      </div>,
      document.body,
    );
  }

  const slotCard = droppedCardId
    ? cardById.get(droppedCardId)
    : selectedCardId
      ? cardById.get(selectedCardId)
      : null;
  const slotGlowColor = slotCard ? getRarityGlow(slotCard.rarity) : getRarityGlow('common');
  const isDragActive = dragging?.phase === 'active';
  const showHoverPulse = !!isDragActive && !!dragging?.hovering && !droppedCardId;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[9999] flex flex-col"
      style={{ background: 'rgba(20,15,30,0.55)', backdropFilter: 'blur(10px)' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      {/* Header — Roll + Close */}
      <div className="w-full flex items-center justify-between p-3">
        <button
          type="button"
          onClick={handleRoll}
          className="inline-flex items-center gap-1.5 font-sans font-bold uppercase text-white/90 hover:text-white px-3 py-1.5 transition-colors"
          style={{ fontSize: 10, letterSpacing: '0.22em' }}
        >
          <DiceGlyph size={13} />
          {t('miraCards.builder.pickerModal.rollLabel')}
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="text-white/80 hover:text-white p-2 transition-colors"
        >
          <X size={22} strokeWidth={1.8} />
        </button>
      </div>

      {/* Slot — vertically centered */}
      <div className="flex-1 flex flex-col items-center justify-center px-5">
        <div
          className="font-sans font-bold uppercase text-white/90 text-center mb-3"
          style={{ fontSize: 11, letterSpacing: '0.26em' }}
        >
          {t(`miraCards.builder.pickerModal.title.${archetype}`)}
        </div>

        <div
          ref={slotRef}
          className="relative"
          style={{
            animation: shaking ? 'miraSlotShake 0.38s ease-out' : undefined,
            transformOrigin: 'center center',
          }}
        >
          {/* Hover-pulse — ring around the slot while a draggable hovers over it */}
          {showHoverPulse && (
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: -10,
                borderRadius: 8,
                border: `2px solid ${dragging!.glowColor}`,
                boxShadow: `0 0 24px 4px ${dragging!.glowColor}`,
                animation: 'sandboxDropzonePulse 0.9s ease-in-out infinite',
                pointerEvents: 'none',
                zIndex: 5,
              }}
            />
          )}

          {slotCard ? (
            <>
              <MiraCardReveal
                card={slotCard}
                imageUrl={imageUrls.get(slotCard.id)}
                locale={locale}
                width={140}
                showName={false}
              />
              {!droppedCardId && (
                <button
                  type="button"
                  onClick={onClear}
                  aria-label={t('miraCards.builder.pickerModal.clearLabel')}
                  className="absolute w-7 h-7 rounded-full text-white flex items-center justify-center shadow-md hover:scale-110 transition-transform"
                  style={{
                    top: -8,
                    right: -8,
                    background: 'rgba(126,28,28,0.95)',
                    fontSize: 16,
                    lineHeight: 1,
                    zIndex: 4,
                  }}
                >
                  ×
                </button>
              )}
              {/* Particle burst — 50/50 white vs rarity glow */}
              {particles.map((p, i) => (
                <span
                  key={i}
                  aria-hidden="true"
                  style={
                    {
                      position: 'absolute',
                      top: '50%',
                      left: '50%',
                      width: p.size,
                      height: p.size,
                      borderRadius: '50%',
                      background: p.color,
                      boxShadow: `0 0 ${p.size * 1.6}px ${p.color}`,
                      ['--mira-particle-angle']: `${p.angle}deg`,
                      ['--mira-particle-distance']: `${p.distance}px`,
                      animation: 'miraParticleBurst 0.85s ease-out forwards',
                      pointerEvents: 'none',
                    } as React.CSSProperties
                  }
                />
              ))}
              {/* Big radial flash on drop */}
              {droppedCardId && (
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    inset: -40,
                    borderRadius: '50%',
                    background: `radial-gradient(circle, ${slotGlowColor} 0%, transparent 65%)`,
                    animation: 'sandboxBigFlash 0.7s ease-out forwards',
                    pointerEvents: 'none',
                    mixBlendMode: 'screen',
                  }}
                />
              )}
            </>
          ) : (
            <div
              className="rounded-[2px] flex items-center justify-center"
              style={{
                width: 140,
                height: Math.round(140 * (7 / 5)),
                background:
                  'repeating-linear-gradient(135deg, transparent 0 5px, rgba(76,29,149,.18) 5px 6px)',
                border: '1px dashed rgba(255,255,255,0.55)',
                color: 'rgba(255,255,255,0.7)',
                fontFamily: 'Lora, serif',
                fontStyle: 'italic',
                fontSize: 44,
              }}
            >
              ?
            </div>
          )}
        </div>
      </div>

      {/* Floating row */}
      <div className="w-full pb-4">
        <div
          className="text-center mb-2 font-serif italic text-white/70"
          style={{ fontSize: 11 }}
        >
          {t('miraCards.builder.pickerModal.rowHint')}
        </div>
        <div
          className="overflow-x-auto pb-2"
          style={{ scrollSnapType: 'x mandatory' }}
        >
          <div className="flex gap-2.5 px-4 pt-2 w-fit mx-auto">
          {availableCards.map((card) => {
            const isSelected = card.id === selectedCardId;
            const isDragging = isDragActive && dragging?.cardId === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onPointerDown={handlePointerDown(card.id)}
                onDragStart={(e) => e.preventDefault()}
                className="flex-shrink-0 touch-none rounded-[3px] transition-shadow"
                style={{
                  scrollSnapAlign: 'start',
                  // While dragging, the original card stays in place at
                  // reduced opacity as a placeholder. The actual moving card
                  // is rendered as a position:fixed ghost outside this
                  // overflow-clipped container (see below).
                  opacity: isDragging ? 0.25 : 1,
                  cursor: isDragging ? 'grabbing' : 'grab',
                  boxShadow: isSelected
                    ? '0 0 0 3px rgba(202,161,74,0.85), 0 8px 20px -4px rgba(202,161,74,0.45)'
                    : undefined,
                }}
                aria-label={card.i18n[locale].name}
              >
                <MiraCardTile
                  card={card}
                  imageUrl={imageUrls.get(card.id)}
                  upgradeLevel={upgradeLevels?.get(card.id) ?? 0}
                  animationProfile="reduced"
                  size="sm"
                  showName={false}
                  locale={locale}
                />
              </button>
            );
          })}
          </div>
        </div>
      </div>

      {/* Drag-ghost — fixed-position so it can fly past the row's clip-edge
          all the way up to the slot. Pointer-events disabled so it doesn't
          steal capture from the original card.

          V3 Hearthstone FX: scale 1.18 + lean-rotate, rarity drop-shadow,
          + magic-trail glow flicker overlay while moving.

          Ghost renders only once the drag is active (post movement >12px
          or 500ms hold) — keeps taps visually quiet. */}
      {dragging && dragging.phase === 'active' && (() => {
        const card = cardById.get(dragging.cardId);
        if (!card) return null;
        const dx = dragging.pointerX - dragging.startX;
        const dy = dragging.pointerY - dragging.startY;
        const isMoving = Math.abs(dx) > 4 || Math.abs(dy) > 4;
        const rotateDeg = Math.sign(dx) * 4;
        return (
          <div
            aria-hidden="true"
            style={{
              position: 'fixed',
              left: dragging.initialLeft,
              top: dragging.initialTop,
              width: dragging.initialWidth,
              height: dragging.initialHeight,
              transform: `translate(${dx}px, ${dy}px) scale(1.88) rotate(${rotateDeg}deg)`,
              transformOrigin: 'center center',
              pointerEvents: 'none',
              zIndex: 70,
              filter: `drop-shadow(0 0 18px ${dragging.glowColor})`,
              borderRadius: 3,
              willChange: 'transform, filter',
            }}
          >
            <MiraCardTile
              card={card}
              imageUrl={imageUrls.get(card.id)}
              upgradeLevel={upgradeLevels?.get(card.id) ?? 0}
              animationProfile="reduced"
              size="sm"
              showName={false}
              locale={locale}
              className="!w-full !h-full"
            />
            {isMoving && (
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  inset: 0,
                  borderRadius: 6,
                  boxShadow: `0 0 32px 6px ${dragging.glowColor}, inset 0 0 16px ${dragging.glowColor}`,
                  opacity: 0.85,
                  pointerEvents: 'none',
                  animation: 'sandboxTrailFlicker 2.8s ease-in-out infinite',
                }}
              />
            )}
          </div>
        );
      })()}

      {/* Tap-to-detail mini modal — shown when the user taps (no real drag)
          a row card. Stacks above the picker (z-[10000]). Closes via X,
          backdrop click or ESC. No "select" action — keeps tap purely
          informational; picking still requires drag-into-slot. */}
      {detailCardId && (() => {
        const detailCard = cardById.get(detailCardId);
        if (!detailCard) return null;
        const i18nCard = detailCard.i18n[locale];
        const palette = CRYSTAL_PALETTE[detailCard.rarity as CrystalRarity];
        return (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[10000] flex items-center justify-center p-5"
            style={{ background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(10px)' }}
            // Close on pointerdown — NOT onClick. Mobile browsers fire a
            // synthetic click event ~ms after pointerup; that click hit-tests
            // onto the backdrop that React just mounted, and would close the
            // modal immediately. pointerdown is immune to synthetic clicks.
            onPointerDown={(e) => {
              e.stopPropagation();
              if (e.target === e.currentTarget) setDetailCardId(null);
            }}
            onPointerMove={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
          >
            <div
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              className="bg-surface rounded-md w-full max-w-[340px] shadow-xl relative"
              style={{ padding: '18px 20px 20px' }}
            >
              <button
                type="button"
                onClick={() => setDetailCardId(null)}
                aria-label={t('miraCards.builder.pickerModal.clearLabel')}
                className="absolute top-2 right-2 text-text-muted hover:text-text-primary p-1 transition-colors"
              >
                <X size={18} strokeWidth={1.8} />
              </button>

              <div className="flex justify-center pt-1">
                <MiraCardReveal
                  card={detailCard}
                  imageUrl={imageUrls.get(detailCard.id)}
                  locale={locale}
                  width={150}
                  showName={false}
                  upgradeLevel={upgradeLevels?.get(detailCard.id) ?? 0}
                  animationProfile="reduced"
                />
              </div>

              <div className="text-center mt-4">
                <AtelierEyebrow>
                  {t(`miraCards.archetypeLabel.${detailCard.archetype}`)}
                </AtelierEyebrow>
                <h3
                  className="font-serif font-medium text-text-primary mt-1"
                  style={{ fontSize: 18, lineHeight: 1.1, letterSpacing: '-0.01em' }}
                >
                  {i18nCard.name}
                </h3>

                <div className="mt-1.5 inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    style={{ width: 12, height: 1, background: palette.dark }}
                  />
                  <CrystalGem rarity={detailCard.rarity as CrystalRarity} size={14} />
                  <span
                    className="font-sans font-bold uppercase"
                    style={{ fontSize: 8, letterSpacing: '0.26em', color: palette.dark }}
                  >
                    {t(`miraCards.rarity.${detailCard.rarity}`)}
                  </span>
                  <CrystalGem rarity={detailCard.rarity as CrystalRarity} size={14} />
                  <span
                    aria-hidden="true"
                    style={{ width: 12, height: 1, background: palette.dark }}
                  />
                </div>

                <p
                  className="font-serif italic text-text-secondary mt-2"
                  style={{ fontSize: 13, lineHeight: 1.4 }}
                >
                  „{i18nCard.whisper}"
                </p>
              </div>

              {i18nCard.persona && (
                <div className="mt-4 space-y-2.5 border-t border-border pt-3">
                  <div>
                    <AtelierEyebrow className="mb-0.5">
                      {t('miraCards.cardDetail.persona.strength')}
                    </AtelierEyebrow>
                    <p className="font-serif text-[13px] text-text-primary leading-snug">
                      {i18nCard.persona.strength}
                    </p>
                  </div>
                  <div>
                    <AtelierEyebrow className="mb-0.5">
                      {t('miraCards.cardDetail.persona.weakness')}
                    </AtelierEyebrow>
                    <p className="font-serif text-[13px] text-text-primary leading-snug">
                      {i18nCard.persona.weakness}
                    </p>
                  </div>
                  <div>
                    <AtelierEyebrow className="mb-0.5">
                      {t('miraCards.cardDetail.persona.bio')}
                    </AtelierEyebrow>
                    <p className="font-serif italic text-[13px] text-text-secondary leading-snug">
                      {i18nCard.persona.bio}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}
    </div>,
    document.body,
  );
}
