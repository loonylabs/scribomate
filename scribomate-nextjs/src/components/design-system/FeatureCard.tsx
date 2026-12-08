'use client';

import React from 'react';
import { BookPlus, Bot, Sparkles, LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface FeatureCardProps {
  title: string;
  description: string;
  icon: string;
  color: 'purple' | 'cyan' | 'pink';
  onPress: () => void;
  animated?: boolean;
  glowIntensity?: number;
  badge?: string;
}

// Icon mapping from MaterialCommunityIcons names to Lucide icons
const iconMap: Record<string, LucideIcon> = {
  'book-plus': BookPlus,
  'robot': Bot,
  'sparkles': Sparkles,
};

const colorConfig = {
  purple: {
    iconClass: 'text-violet-600 dark:text-violet-500',
    borderClass: 'border-border dark:border-white/5',
    hoverBorder: 'group-hover:border-violet-500/30',
    hoverBg: 'group-hover:bg-highlight dark:group-hover:bg-highlight',
    divider: 'from-violet-500 to-violet-500/0',
  },
  cyan: {
    iconClass: 'text-cyan-600 dark:text-cyan-400',
    borderClass: 'border-border dark:border-white/5',
    hoverBorder: 'group-hover:border-cyan-400/30',
    hoverBg: 'group-hover:bg-highlight dark:group-hover:bg-highlight',
    divider: 'from-cyan-400 to-cyan-400/0',
  },
  pink: {
    iconClass: 'text-pink-600 dark:text-pink-500',
    borderClass: 'border-border dark:border-white/5',
    hoverBorder: 'group-hover:border-pink-500/30',
    hoverBg: 'group-hover:bg-highlight dark:group-hover:bg-highlight',
    divider: 'from-pink-500 to-pink-500/0',
  },
};

export const FeatureCard: React.FC<FeatureCardProps> = ({
  title,
  description,
  icon,
  color,
  onPress,
  animated = false,
  badge,
}) => {
  const config = colorConfig[color];
  const IconComponent = iconMap[icon] || Sparkles;

  return (
    <div className="relative h-full">
      {/* Feature Card */}
      <div
        onClick={onPress}
        className={cn(
          'relative group cursor-pointer z-10 h-full',
          'p-8 rounded-3xl border-2',
          config.borderClass,
          config.hoverBorder,
          'bg-panel', // Warm white card
          config.hoverBg,
          'transition-all duration-500 ease-out',
          'min-w-[320px] max-w-[380px] flex-1 flex flex-col',
          'shadow-md hover:shadow-xl dark:shadow-2xl dark:hover:shadow-violet-500/5'
        )}
      >
        {/* Badge - Top Right Corner */}
        {badge && (
          <div className="absolute top-5 right-5 z-20">
            <div className="px-3 py-1 border border-violet-500/20 bg-violet-500/5 rounded-full backdrop-blur-md">
              <span className="text-[10px] uppercase tracking-widest font-bold text-violet-600 dark:text-violet-400">
                {badge}
              </span>
            </div>
          </div>
        )}

        <div className="relative z-10 flex flex-col h-full items-start text-left">
          {/* Icon Container - Minimalist */}
          <div className="mb-8 p-4 rounded-2xl bg-highlight dark:bg-white/[0.03] border border-border-subtle dark:border-white/[0.05] group-hover:border-border dark:group-hover:border-white/[0.1] transition-all duration-500 group-hover:scale-110">
            <IconComponent size={32} className={config.iconClass} strokeWidth={1.2} />
          </div>

          {/* Title */}
          <h3 className="text-3xl font-serif font-medium text-text-primary mb-4 transition-colors">
            {title}
          </h3>

          {/* Elegant Divider */}
          <div className={cn("h-[1px] w-12 bg-gradient-to-r mb-6 opacity-50 group-hover:w-full transition-all duration-700", config.divider)} />

          {/* Description */}
          <p className="text-lg font-sans text-text-secondary dark:text-text-secondary group-hover:text-text-primary dark:group-hover:text-text-primary leading-relaxed flex-1 transition-colors font-light">
            {description}
          </p>

          {/* CTA Link */}
          <div className="mt-10 flex items-center gap-3 text-sm font-medium tracking-widest uppercase text-text-muted dark:text-white/40 group-hover:text-primary dark:group-hover:text-primary transition-all duration-300">
            <span>Explore</span>
            <ArrowRight className="w-4 h-4 transform group-hover:translate-x-2 transition-transform" />
          </div>
        </div>
      </div>
    </div>
  );
};

// Import ArrowRight since I removed the button
import { ArrowRight } from 'lucide-react';
