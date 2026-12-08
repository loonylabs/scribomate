/**
 * StoryCard Component
 *
 * Visual representation of story elements with:
 * - HTML Cards for Characters, Settings, Conflicts
 * - SVG Overlay for Bézier relationship curves
 *
 * Layout: Main character centered at top, others arranged below
 * Export-ready for PNG via html-to-image (supports modern CSS color functions)
 */

'use client';

import React, { useRef, useEffect, useState, useMemo } from 'react';
import { User, MapPin, Zap, Package } from 'lucide-react';
import { cn } from '@/lib/utils';
import type {
  StoryCard as StoryCardData,
  StoryCardCharacter,
  StoryCardSetting,
  StoryCardRelationship,
} from '@/usecases/ai-usecases/whiteboard/generate-story-preview.usecase';

// ============================================================================
// TYPES
// ============================================================================

interface StoryCardProps {
  data: StoryCardData;
  title?: string;
  className?: string;
}

interface EntityPosition {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  type: 'character' | 'setting' | 'conflict' | 'object';
}

// ============================================================================
// ENTITY CARDS
// ============================================================================

interface EntityCardProps {
  name: string;
  subtitle?: string;
  trait?: string;
  icon: React.ReactNode;
  type: 'character' | 'setting' | 'conflict' | 'object';
  isMain?: boolean;
  className?: string;
}

function EntityCard({ name, subtitle, trait, icon, type, isMain, className }: EntityCardProps) {
  const typeColors = {
    character: 'from-purple-500/20 to-indigo-500/20 border-purple-400/50',
    setting: 'from-emerald-500/20 to-teal-500/20 border-emerald-400/50',
    conflict: 'from-red-500/20 to-orange-500/20 border-red-400/50',
    object: 'from-amber-500/20 to-yellow-500/20 border-amber-400/50',
  };

  const iconColors = {
    character: 'text-purple-500',
    setting: 'text-emerald-500',
    conflict: 'text-red-500',
    object: 'text-amber-500',
  };

  return (
    <div
      className={cn(
        'flex flex-col items-center p-3 rounded-xl',
        'bg-gradient-to-br border-2',
        'backdrop-blur-sm shadow-lg',
        'transition-transform hover:scale-105',
        typeColors[type],
        isMain && 'ring-2 ring-purple-400 ring-offset-2 ring-offset-panel',
        className
      )}
      style={{ minWidth: isMain ? '140px' : '120px' }}
    >
      {/* Icon */}
      <div className={cn('mb-2', iconColors[type])}>
        {icon}
      </div>

      {/* Name */}
      <span className={cn(
        'font-bold text-white text-center leading-tight',
        isMain ? 'text-base' : 'text-sm'
      )}>
        {name}
      </span>

      {/* Subtitle (role for characters) */}
      {subtitle && (
        <span className="text-xs text-text-muted mt-0.5">
          {subtitle}
        </span>
      )}

      {/* Trait badge */}
      {trait && (
        <span className="mt-2 px-2 py-0.5 text-[10px] font-medium rounded-full bg-white/10 text-white/80">
          {trait}
        </span>
      )}
    </div>
  );
}

// ============================================================================
// SVG RELATIONSHIP LINES
// ============================================================================

interface RelationshipLineProps {
  from: EntityPosition;
  to: EntityPosition;
  label: string;
  index: number;
}

function RelationshipLine({ from, to, label, index }: RelationshipLineProps) {
  // Calculate connection points (center bottom of from, center top of to)
  const startX = from.x + from.width / 2;
  const startY = from.y + from.height;
  const endX = to.x + to.width / 2;
  const endY = to.y;

  // Calculate Bézier control points for smooth curve
  const midY = (startY + endY) / 2;
  const controlOffset = Math.abs(endX - startX) * 0.3;

  // Create Bézier path
  const path = `M ${startX} ${startY} C ${startX} ${midY + controlOffset}, ${endX} ${midY - controlOffset}, ${endX} ${endY}`;

  // Calculate label position (middle of curve)
  const labelX = (startX + endX) / 2;
  const labelY = midY;

  // Unique gradient ID
  const gradientId = `line-gradient-${index}`;

  return (
    <g className="relationship-line">
      {/* Gradient definition */}
      <defs>
        <linearGradient id={gradientId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="rgba(168, 85, 247, 0.6)" />
          <stop offset="100%" stopColor="rgba(99, 102, 241, 0.6)" />
        </linearGradient>
      </defs>

      {/* Main path with glow effect */}
      <path
        d={path}
        fill="none"
        stroke={`url(#${gradientId})`}
        strokeWidth="2"
        strokeLinecap="round"
        className="drop-shadow-[0_0_4px_rgba(168,85,247,0.5)]"
      />

      {/* Animated dots along path */}
      <circle r="3" fill="rgba(168, 85, 247, 0.8)">
        <animateMotion dur="3s" repeatCount="indefinite" path={path} />
      </circle>

      {/* Arrow head at end */}
      <polygon
        points={`${endX},${endY} ${endX - 6},${endY - 10} ${endX + 6},${endY - 10}`}
        fill="rgba(99, 102, 241, 0.7)"
      />

      {/* Label background */}
      <rect
        x={labelX - label.length * 3.5 - 8}
        y={labelY - 10}
        width={label.length * 7 + 16}
        height={20}
        rx="10"
        fill="rgba(17, 24, 39, 0.9)"
        stroke="rgba(168, 85, 247, 0.4)"
        strokeWidth="1"
      />

      {/* Label text */}
      <text
        x={labelX}
        y={labelY + 4}
        textAnchor="middle"
        className="text-[10px] font-medium fill-white/80"
      >
        {label}
      </text>
    </g>
  );
}

// ============================================================================
// BADGES
// ============================================================================

interface GenreBadgeProps {
  genre: string;
  subgenres?: string[];
}

function GenreBadge({ genre, subgenres }: GenreBadgeProps) {
  return (
    <div className="flex items-center gap-2 flex-wrap justify-center">
      <span className="px-3 py-1 text-sm font-bold rounded-full bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-lg">
        {genre}
      </span>
      {subgenres?.map((sub, i) => (
        <span
          key={i}
          className="px-2 py-0.5 text-xs font-medium rounded-full bg-white/10 text-white/70 border border-white/20"
        >
          {sub}
        </span>
      ))}
    </div>
  );
}

interface ToneBadgesProps {
  tones: string[];
}

function ToneBadges({ tones }: ToneBadgesProps) {
  const toneColors = [
    'bg-pink-500/20 text-pink-300 border-pink-500/30',
    'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
    'bg-amber-500/20 text-amber-300 border-amber-500/30',
  ];

  return (
    <div className="flex items-center gap-2 flex-wrap justify-center">
      {tones.map((tone, i) => (
        <span
          key={i}
          className={cn(
            'px-2 py-0.5 text-xs font-medium rounded-full border',
            toneColors[i % toneColors.length]
          )}
        >
          {tone}
        </span>
      ))}
    </div>
  );
}

// ============================================================================
// MAIN COMPONENT
// ============================================================================

export function StoryCard({ data, title, className }: StoryCardProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [positions, setPositions] = useState<Map<string, EntityPosition>>(new Map());
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });

  // Find main character
  const mainCharacter = data.characters.find(c => c.isMain) || data.characters[0];
  const otherCharacters = data.characters.filter(c => c !== mainCharacter);

  // Create entity lookup for relationships
  const entityLookup = useMemo(() => {
    const lookup = new Map<string, { type: 'character' | 'setting' | 'conflict' | 'object' }>();
    data.characters.forEach(c => lookup.set(c.name.toLowerCase(), { type: 'character' }));
    data.settings.forEach(s => lookup.set(s.name.toLowerCase(), { type: 'setting' }));
    if (data.centralConflict) {
      lookup.set(data.centralConflict.toLowerCase().substring(0, 20), { type: 'conflict' });
    }
    return lookup;
  }, [data]);

  // Update positions when elements mount/resize
  useEffect(() => {
    const updatePositions = () => {
      if (!containerRef.current) return;

      const containerRect = containerRef.current.getBoundingClientRect();
      setContainerSize({ width: containerRect.width, height: containerRect.height });

      const newPositions = new Map<string, EntityPosition>();

      // Get all entity elements
      containerRef.current.querySelectorAll('[data-entity-id]').forEach((el) => {
        const id = el.getAttribute('data-entity-id');
        const type = el.getAttribute('data-entity-type') as EntityPosition['type'];
        if (!id) return;

        const rect = el.getBoundingClientRect();
        newPositions.set(id.toLowerCase(), {
          id,
          x: rect.left - containerRect.left,
          y: rect.top - containerRect.top,
          width: rect.width,
          height: rect.height,
          type,
        });
      });

      setPositions(newPositions);
    };

    // Initial update after render
    const timer = setTimeout(updatePositions, 100);

    // Update on resize
    const resizeObserver = new ResizeObserver(updatePositions);
    if (containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

    return () => {
      clearTimeout(timer);
      resizeObserver.disconnect();
    };
  }, [data]);

  // Filter valid relationships (both entities must exist)
  const validRelationships = useMemo(() => {
    return data.relationships.filter(rel => {
      const fromPos = positions.get(rel.from.toLowerCase());
      const toPos = positions.get(rel.to.toLowerCase());
      return fromPos && toPos;
    });
  }, [data.relationships, positions]);

  return (
    <div
      ref={containerRef}
      className={cn(
        'relative p-6 rounded-2xl',
        'bg-gradient-to-br from-gray-900 via-gray-800 to-gray-900',
        'border border-white/10',
        'shadow-2xl',
        className
      )}
    >
      {/* SVG Overlay for relationship lines */}
      <svg
        className="absolute inset-0 pointer-events-none z-10"
        width={containerSize.width}
        height={containerSize.height}
        style={{ overflow: 'visible' }}
      >
        {validRelationships.map((rel, index) => {
          const fromPos = positions.get(rel.from.toLowerCase());
          const toPos = positions.get(rel.to.toLowerCase());
          if (!fromPos || !toPos) return null;

          return (
            <RelationshipLine
              key={`${rel.from}-${rel.to}-${index}`}
              from={fromPos}
              to={toPos}
              label={rel.type}
              index={index}
            />
          );
        })}
      </svg>

      {/* Content Layer */}
      <div className="relative z-20 space-y-6">
        {/* Title */}
        {title && (
          <div className="text-center mb-6">
            <h2 className="text-2xl font-bold text-white tracking-wide">
              📚 "{title}"
            </h2>
          </div>
        )}

        {/* Genre & Subgenres */}
        <div className="text-center">
          <GenreBadge genre={data.genre} subgenres={data.subgenres} />
        </div>

        {/* Main Character - Centered at Top */}
        {mainCharacter && (
          <div className="flex justify-center">
            <div
              data-entity-id={mainCharacter.name}
              data-entity-type="character"
            >
              <EntityCard
                name={mainCharacter.name}
                subtitle={mainCharacter.role}
                trait={mainCharacter.trait}
                icon={<User size={28} />}
                type="character"
                isMain
              />
            </div>
          </div>
        )}

        {/* Second Row: Other Characters + Settings */}
        <div className="flex flex-wrap justify-center gap-4">
          {otherCharacters.slice(0, 2).map((char, i) => (
            <div
              key={i}
              data-entity-id={char.name}
              data-entity-type="character"
            >
              <EntityCard
                name={char.name}
                subtitle={char.role}
                trait={char.trait}
                icon={<User size={22} />}
                type="character"
              />
            </div>
          ))}
          {data.settings.slice(0, 2).map((setting, i) => (
            <div
              key={i}
              data-entity-id={setting.name}
              data-entity-type="setting"
            >
              <EntityCard
                name={setting.name}
                subtitle={setting.description}
                icon={<MapPin size={22} />}
                type="setting"
              />
            </div>
          ))}
        </div>

        {/* Third Row: More Characters/Settings if available */}
        {(otherCharacters.length > 2 || data.settings.length > 2) && (
          <div className="flex flex-wrap justify-center gap-4">
            {otherCharacters.slice(2).map((char, i) => (
              <div
                key={i}
                data-entity-id={char.name}
                data-entity-type="character"
              >
                <EntityCard
                  name={char.name}
                  subtitle={char.role}
                  trait={char.trait}
                  icon={<User size={22} />}
                  type="character"
                />
              </div>
            ))}
            {data.settings.slice(2).map((setting, i) => (
              <div
                key={i}
                data-entity-id={setting.name}
                data-entity-type="setting"
              >
                <EntityCard
                  name={setting.name}
                  subtitle={setting.description}
                  icon={<MapPin size={22} />}
                  type="setting"
                />
              </div>
            ))}
          </div>
        )}

        {/* Central Conflict */}
        {data.centralConflict && (
          <div className="flex justify-center">
            <div
              data-entity-id={data.centralConflict.substring(0, 20)}
              data-entity-type="conflict"
              className="max-w-md"
            >
              <div className="flex items-center gap-3 p-4 rounded-xl bg-gradient-to-r from-red-500/20 to-orange-500/20 border border-red-400/30">
                <Zap className="text-red-400 flex-shrink-0" size={24} />
                <p className="text-sm text-white/80 font-medium">
                  {data.centralConflict}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Tones */}
        {data.tones.length > 0 && (
          <div className="pt-2">
            <ToneBadges tones={data.tones} />
          </div>
        )}

        {/* Time Period (if available) */}
        {data.timePeriod && (
          <div className="text-center">
            <span className="text-xs text-white/50 italic">
              ⏰ {data.timePeriod}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export default StoryCard;
