'use client';

/**
 * AdventureMapCanvas — shared adventure map (background + anchors + player pin).
 *
 * Used both by the map route (AdventureLocationMap) and by the travel
 * overlay. Renders the complete map (Voronoi biomes, sketched roads,
 * location anchors with label/emoji/NPC initials, optional player pin).
 * Both callers get identical visuals — a caller that needs interactivity
 * passes `onLocationClick`; the travel overlay passes additional
 * animation layers through as `children`.
 */

import React, { useEffect, useRef } from 'react';
import { MapPin } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  MAP_W,
  MAP_H,
  edgePath,
  type LayoutNode,
  type VoronoiCell,
} from '@/lib/services/adventure/mapLayout';
import type {
  AdventureLocation,
  AdventureNPC,
  AdventureSessionState,
  AdventureSkeleton,
  Biome,
} from '@/shared/types/adventure.types';

const EDGE_FLIP_X = 140;
const EDGE_FLIP_TOP = 100;
const EDGE_FLIP_BOTTOM = 120;
const LOC_MASK_RADIUS = 78;

const BIOME_GRAD: Record<Biome, string> = {
  forest: 'biome-grad-forest',
  mountain: 'biome-grad-mountain',
  urban: 'biome-grad-urban',
  plains: 'biome-grad-plains',
  water: 'biome-grad-water',
  desert: 'biome-grad-desert',
  snow: 'biome-grad-snow',
  sky: 'biome-grad-sky',
};

const BIOME_GRAD_STOPS: Record<Biome, [string, string]> = {
  forest:   ['#7a9460', '#4f6b3b'],
  mountain: ['#a8a09a', '#6e6a66'],
  urban:    ['#c6a878', '#8a6a44'],
  plains:   ['#d8c685', '#a89455'],
  water:    ['#8cb8d0', '#5a8aa8'],
  desert:   ['#e0c98a', '#b89a55'],
  snow:     ['#e6ebee', '#b8c3ca'],
  sky:      ['#c5d9e8', '#8aa8c0'],
};

const BIOME_ICON: Record<Biome, string> = {
  forest: '🌳',
  mountain: '⛰️',
  urban: '🏛️',
  plains: '🌾',
  water: '🌊',
  desert: '🏜️',
  snow: '❄️',
  sky: '☁️',
};

export interface AdventureMapCanvasProps {
  nodes: LayoutNode[];
  cells: VoronoiCell[];
  seed: number;
  skeleton: AdventureSkeleton;
  state: AdventureSessionState | null;
  locale: 'de' | 'en';
  /** When set, anchors are clickable (map route). Otherwise visual only (travel overlay). */
  onLocationClick?: (loc: AdventureLocation) => void;
  /** Disabled state during a server action — disables the anchor buttons. */
  isProcessing?: boolean;
  /** Travel overlay: the moving character replaces the PlayerPin → hide it here. */
  hidePlayerPin?: boolean;
  /** Travel overlay: no reveal animation for the roads (would clash with the travel). */
  staticRoads?: boolean;
  /** Additional DOM overlay layer (e.g. travel character + footprints). */
  children?: React.ReactNode;
  className?: string;
}

export function AdventureMapCanvas({
  nodes,
  cells,
  seed,
  skeleton,
  state,
  locale,
  onLocationClick,
  isProcessing = false,
  hidePlayerPin = false,
  staticRoads = false,
  children,
  className = '',
}: AdventureMapCanvasProps) {
  const { t } = useTranslation();
  const roadsRef = useRef<SVGGElement | null>(null);

  // Rough.js road injection
  useEffect(() => {
    if (!roadsRef.current || !state) return;
    let cancelled = false;
    (async () => {
      const roughMod = await import('roughjs');
      if (cancelled) return;
      const rough = roughMod.default;
      const svg = roadsRef.current?.ownerSVGElement;
      if (!svg || !roadsRef.current) return;
      const rc = rough.svg(svg);

      while (roadsRef.current.firstChild) {
        roadsRef.current.removeChild(roadsRef.current.firstChild);
      }

      const positionById = new Map<string, LayoutNode>();
      for (const n of nodes) positionById.set(n.id, n);

      const visited = new Set(state.visitedLocations ?? []);
      const seenEdges = new Set<string>();
      let edgeIdx = 0;
      for (const loc of skeleton.locations) {
        for (const targetId of loc.connectionIds) {
          const key = [loc.id, targetId].sort().join('|');
          if (seenEdges.has(key)) continue;
          seenEdges.add(key);
          const a = positionById.get(loc.id);
          const b = positionById.get(targetId);
          if (!a || !b) continue;

          const wasTraveled =
            (visited.has(loc.id) && visited.has(targetId)) ||
            loc.id === state.currentLocationId ||
            targetId === state.currentLocationId;

          const d = edgePath(a, b, 0);
          const rSeed = (seed + edgeIdx * 31) % 2_000_000_000;
          const underNode = rc.path(d, {
            stroke: '#f4ead4',
            strokeWidth: wasTraveled ? 9 : 7,
            roughness: wasTraveled ? 1.8 : 2.4,
            bowing: 1.6,
            seed: rSeed,
            disableMultiStroke: true,
          });
          const overNode = rc.path(d, {
            stroke: wasTraveled ? '#2b1a0a' : '#5c4422',
            strokeWidth: wasTraveled ? 5 : 3.5,
            roughness: wasTraveled ? 1.8 : 2.4,
            bowing: 1.6,
            seed: rSeed,
            disableMultiStroke: false,
          });

          const applyStyle = (n: SVGElement, isOver: boolean) => {
            const paths = n.querySelectorAll('path');
            paths.forEach((p, i) => {
              if (staticRoads) {
                p.style.strokeDasharray = 'none';
                p.style.strokeDashoffset = '0';
                return;
              }
              try {
                const total = p.getTotalLength();
                p.style.strokeDasharray = String(total);
                p.style.strokeDashoffset = String(total);
                p.style.animation = `mapDraw 1.4s ${0.2 + edgeIdx * 0.08 + (isOver ? 0.1 : 0) + i * 0.05}s ease-out forwards`;
              } catch {
                /* jsdom: getTotalLength not supported */
              }
            });
          };
          applyStyle(underNode, false);
          applyStyle(overNode, true);
          roadsRef.current.appendChild(underNode);
          roadsRef.current.appendChild(overNode);
          edgeIdx++;
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [nodes, skeleton, state, seed, staticRoads]);

  const positionById = new Map<string, LayoutNode>();
  for (const n of nodes) positionById.set(n.id, n);

  const visited = new Set(state?.visitedLocations ?? []);
  const currentLocation = state
    ? skeleton.locations.find((l) => l.id === state.currentLocationId)
    : null;
  const directConnections = new Set(currentLocation?.connectionIds ?? []);
  const currentPos = state ? positionById.get(state.currentLocationId) : null;

  return (
    <div
      className={`relative w-full max-h-full ${className}`}
      style={{ aspectRatio: '9 / 13' }}
    >
      <svg
        viewBox={`0 0 ${MAP_W} ${MAP_H}`}
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full rounded-2xl"
        style={{ background: 'radial-gradient(ellipse at 50% 30%, #fbf4dc 0%, #ead8a8 100%)' }}
      >
        <defs>
          <filter id="map-paper-grain">
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" />
            <feColorMatrix
              values="0 0 0 0 0.35
                      0 0 0 0 0.25
                      0 0 0 0 0.12
                      0 0 0 0.08 0"
            />
            <feComposite in2="SourceGraphic" operator="in" />
          </filter>

          <filter id="map-rough" x="-5%" y="-5%" width="110%" height="110%">
            <feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves="2" seed="4" />
            <feDisplacementMap in="SourceGraphic" scale="22" />
          </filter>

          {(Object.keys(BIOME_GRAD_STOPS) as Biome[]).map((b) => (
            <radialGradient key={b} id={BIOME_GRAD[b]} cx="50%" cy="40%">
              <stop offset="0%" stopColor={BIOME_GRAD_STOPS[b][0]} />
              <stop offset="100%" stopColor={BIOME_GRAD_STOPS[b][1]} />
            </radialGradient>
          ))}

          <mask id="map-loc-mask">
            <rect x="0" y="0" width={MAP_W} height={MAP_H} fill="white" />
            {nodes.map((n) => (
              <circle
                key={`mask-${n.id}`}
                cx={n.x}
                cy={n.y}
                r={LOC_MASK_RADIUS}
                fill="black"
              />
            ))}
          </mask>
        </defs>

        <g filter="url(#map-rough)">
          {(() => {
            const byBiome: Record<string, string[]> = {};
            for (const c of cells) {
              (byBiome[c.biome] = byBiome[c.biome] || []).push(c.path);
            }
            return Object.entries(byBiome).map(([biome, paths]) => (
              <g
                key={`biome-${biome}`}
                className={staticRoads ? '' : 'map-region'}
                style={{ opacity: 0.78 }}
              >
                {paths.map((d, i) => (
                  <path
                    key={`${biome}-${i}`}
                    d={d}
                    fill={`url(#${BIOME_GRAD[biome as Biome]})`}
                    stroke="none"
                  />
                ))}
              </g>
            ));
          })()}
        </g>

        <rect
          x="0"
          y="0"
          width={MAP_W}
          height={MAP_H}
          filter="url(#map-paper-grain)"
          opacity="0.5"
        />

        <g ref={roadsRef} mask="url(#map-loc-mask)" />
      </svg>

      <div className="absolute inset-0 pointer-events-none">
        {/* Location anchors (label + emoji + NPC initials).
            Always visible; clickable only when `onLocationClick` is given. */}
        {state &&
          skeleton.locations.map((loc, i) => {
            const pos = positionById.get(loc.id);
            if (!pos) return null;
            const isLocked =
              !!loc.requiredBeatId && loc.requiredBeatId > state.currentBeatId;
            const canMoveTo =
              loc.id !== state.currentLocationId &&
              (directConnections.has(loc.id) || visited.has(loc.id));
            const handleClick = onLocationClick
              ? () => onLocationClick(loc)
              : undefined;
            return (
              <MapLocationAnchor
                key={loc.id}
                loc={loc}
                pos={pos}
                index={i}
                isCurrent={loc.id === state.currentLocationId}
                isLocked={isLocked}
                canMoveTo={canMoveTo}
                isProcessing={isProcessing}
                interactive={!!onLocationClick}
                npcs={skeleton.npcs.filter((n) => loc.npcIds.includes(n.id))}
                locale={locale}
                onClick={handleClick}
                t={t}
              />
            );
          })}

        {/* Player pin at the current location. Hidden in the travel overlay,
            where the animated character replaces the pin. */}
        {!hidePlayerPin && currentPos && <PlayerPin pos={currentPos} t={t} />}

        {/* Additional overlays (travel character + footprints in the travel overlay). */}
        {children}
      </div>

      <style jsx global>{`
        @keyframes mapDraw {
          to {
            stroke-dashoffset: 0;
          }
        }
        @keyframes mapRegionFade {
          from {
            opacity: 0;
          }
        }
        @keyframes mapPopIn {
          from {
            opacity: 0;
            transform: var(--anchor-transform, translate(-50%, -50%)) scale(0.6);
          }
          to {
            opacity: 1;
            transform: var(--anchor-transform, translate(-50%, -50%)) scale(1);
          }
        }
        @keyframes mapBobUp {
          0%, 100% {
            transform: translate(-50%, -130%);
          }
          50% {
            transform: translate(-50%, -150%);
          }
        }
        @keyframes mapIconGlow {
          0%, 100% {
            filter: drop-shadow(0 0 4px rgba(139, 92, 246, 0.5));
          }
          50% {
            filter: drop-shadow(0 0 12px rgba(139, 92, 246, 0.9));
          }
        }
        .map-region {
          animation: mapRegionFade 1.2s ease-out;
        }
        .map-anchor {
          animation: mapPopIn 0.5s ease-out forwards;
          opacity: 0;
        }
        .map-player-pin {
          animation: mapBobUp 2.2s ease-in-out infinite;
        }
        .map-current-icon {
          animation: mapIconGlow 2.2s ease-in-out infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .map-region,
          .map-anchor,
          .map-player-pin,
          .map-current-icon {
            animation: none !important;
            opacity: 1 !important;
          }
        }
      `}</style>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sub-components (moved from AdventureLocationMap so Travel-Overlay shares them)
// ---------------------------------------------------------------------------

type TFn = ReturnType<typeof useTranslation>['t'];

interface MapLocationAnchorProps {
  loc: AdventureLocation;
  pos: LayoutNode;
  index: number;
  isCurrent: boolean;
  isLocked: boolean;
  canMoveTo: boolean;
  isProcessing: boolean;
  interactive: boolean;
  npcs: AdventureNPC[];
  locale: 'de' | 'en';
  onClick?: () => void;
  t: TFn;
}

function MapLocationAnchor({
  loc,
  pos,
  index,
  isCurrent,
  isLocked,
  canMoveTo,
  isProcessing,
  interactive,
  npcs,
  locale,
  onClick,
  t,
}: MapLocationAnchorProps) {
  const name = loc.name?.[locale] ?? loc.name?.de ?? loc.id;
  const clickable = interactive && canMoveTo && !isLocked && !isProcessing;

  const leftPct = (pos.x / MAP_W) * 100;
  const topPct = (pos.y / MAP_H) * 100;

  const tx =
    pos.x < EDGE_FLIP_X
      ? '-10%'
      : pos.x > MAP_W - EDGE_FLIP_X
        ? '-90%'
        : '-50%';
  const ty =
    pos.y < EDGE_FLIP_TOP
      ? '0%'
      : pos.y > MAP_H - EDGE_FLIP_BOTTOM
        ? '-100%'
        : '-50%';
  const anchorTransform = `translate(${tx}, ${ty})`;

  const icon = isLocked ? '🔒' : BIOME_ICON[loc.biome] ?? '📍';

  return (
    <div
      className="map-anchor absolute"
      style={{
        left: `${leftPct}%`,
        top: `${topPct}%`,
        transform: anchorTransform,
        ['--anchor-transform' as string]: anchorTransform,
        animationDelay: `${index * 0.08}s`,
        opacity: isLocked ? 0.55 : 1,
        pointerEvents: interactive ? 'auto' : 'none',
      }}
    >
      {interactive ? (
        <button
          type="button"
          onClick={onClick}
          disabled={!clickable}
          className={`flex flex-col items-center gap-1 ${
            clickable ? 'cursor-pointer' : 'cursor-default'
          }`}
          aria-label={name}
        >
          <AnchorInner
            icon={icon}
            isCurrent={isCurrent}
            name={name}
            isLocked={isLocked}
            requiredBeatId={loc.requiredBeatId}
            npcs={npcs}
            locale={locale}
            t={t}
          />
        </button>
      ) : (
        <div
          className="flex flex-col items-center gap-1"
          aria-label={name}
        >
          <AnchorInner
            icon={icon}
            isCurrent={isCurrent}
            name={name}
            isLocked={isLocked}
            requiredBeatId={loc.requiredBeatId}
            npcs={npcs}
            locale={locale}
            t={t}
          />
        </div>
      )}
    </div>
  );
}

interface AnchorInnerProps {
  icon: string;
  isCurrent: boolean;
  name: string;
  isLocked: boolean;
  requiredBeatId: number | undefined;
  npcs: AdventureNPC[];
  locale: 'de' | 'en';
  t: TFn;
}

function AnchorInner({
  icon,
  isCurrent,
  name,
  isLocked,
  requiredBeatId,
  npcs,
  locale,
  t,
}: AnchorInnerProps) {
  return (
    <>
      <div
        className={`text-[26px] leading-none ${
          isCurrent ? 'map-current-icon' : ''
        }`}
        style={{
          filter: isCurrent
            ? 'drop-shadow(0 0 6px rgba(139,92,246,0.7))'
            : 'drop-shadow(1px 1px 0 rgba(0,0,0,0.2))',
        }}
      >
        {icon}
      </div>
      <div
        className="font-serif font-bold text-amber-950 text-[13px] leading-[1.15] px-2 py-0.5 rounded-md text-center break-words hyphens-auto"
        style={{
          background: 'rgba(248,238,210,0.82)',
          maxWidth: '130px',
          boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
          textShadow: '0 1px 0 rgba(255,255,255,0.5)',
        }}
      >
        {name}
      </div>
      {isLocked && requiredBeatId && (
        <div className="text-[10px] italic text-amber-900/70 mt-0.5">
          {t('adventure.map.unlocks_at_beat', `ab Beat ${requiredBeatId}`).replace(
            '{{n}}',
            String(requiredBeatId),
          )}
        </div>
      )}
      {npcs.length > 0 && (
        <div className="flex items-center mt-1">
          {npcs.slice(0, 4).map((npc, i) => (
            <MapAvatar key={npc.id} npc={npc} locale={locale} stackIndex={i} />
          ))}
          {npcs.length > 4 && (
            <span className="ml-1 text-[10px] text-amber-900/70 font-semibold">
              +{npcs.length - 4}
            </span>
          )}
        </div>
      )}
    </>
  );
}

interface MapAvatarProps {
  npc: AdventureNPC;
  locale: 'de' | 'en';
  stackIndex: number;
}

function MapAvatar({ npc, locale, stackIndex }: MapAvatarProps) {
  const name = npc.name?.[locale] ?? npc.name?.de ?? npc.id;
  const initial = (name[0] ?? '?').toUpperCase();
  return (
    <span
      title={name}
      className="relative inline-flex items-center justify-center rounded-full border-2 border-amber-900/60 bg-amber-50 text-amber-950 text-[10px] font-bold shadow-sm"
      style={{
        width: 22,
        height: 22,
        marginLeft: stackIndex === 0 ? 0 : -6,
        zIndex: 10 - stackIndex,
      }}
    >
      {initial}
    </span>
  );
}

function PlayerPin({ pos, t }: { pos: LayoutNode; t: TFn }) {
  const leftPct = (pos.x / MAP_W) * 100;
  const topPct = (pos.y / MAP_H) * 100;
  return (
    <div
      className="map-player-pin absolute"
      style={{
        left: `${leftPct}%`,
        top: `${topPct}%`,
        transform: 'translate(-50%, -130%)',
        zIndex: 30,
        pointerEvents: 'none',
      }}
      aria-label={t('adventure.map.you_are_here', 'Du bist hier')}
    >
      <MapPin
        className="text-violet-600"
        size={32}
        strokeWidth={2.5}
        style={{
          filter:
            'drop-shadow(0 2px 4px rgba(0,0,0,0.35)) drop-shadow(0 0 6px rgba(139,92,246,0.6))',
        }}
        fill="rgba(139,92,246,0.35)"
      />
    </div>
  );
}
