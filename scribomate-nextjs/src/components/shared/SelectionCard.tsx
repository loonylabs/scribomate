'use client';

// src/components/shared/SelectionCard.tsx
import React, { useState, ReactNode } from 'react';
import {
  BookPlus,
  BookOpen,
  BookCheck,
  ArrowRight,
  Loader2,
  LucideIcon,
  Bot,
  Zap,
  Sparkles,
  FileText,
  PenTool,
  Settings,
  Users,
  MessageSquare,
  Lightbulb,
  Target,
  Palette,
  Music,
  Film,
  Globe,
  Heart
} from 'lucide-react';
import { useTheme } from '@/lib/contexts/ThemeContext';
import { cn } from '@/lib/utils';

// Icon mapping for string-based icon names
const iconMap: Record<string, LucideIcon> = {
  'book-plus': BookPlus,
  'book-open-variant': BookOpen,
  'book-open': BookOpen,
  'book-check': BookCheck,
  'robot': Bot,
  'lightning-bolt': Zap,
  'sparkles': Sparkles,
  'file-document': FileText,
  'file-text': FileText,
  'pen-tool': PenTool,
  'pencil': PenTool,
  'settings': Settings,
  'cog': Settings,
  'users': Users,
  'account-group': Users,
  'message-square': MessageSquare,
  'chat': MessageSquare,
  'lightbulb': Lightbulb,
  'lightbulb-on': Lightbulb,
  'target': Target,
  'bullseye-arrow': Target,
  'palette': Palette,
  'music': Music,
  'film': Film,
  'video': Film,
  'globe': Globe,
  'earth': Globe,
  'heart': Heart,
};

export interface SelectionCardProps {
  /**
   * Card title displayed prominently at the top
   */
  title: string;

  /**
   * Description text shown below the title
   * Not rendered if `children` prop is provided
   */
  description?: string;

  /**
   * Icon name or LucideIcon component
   * @example "book-plus", "book-open-variant", "book-check"
   */
  icon: string | LucideIcon;

  /**
   * Callback fired when card is pressed
   * Disabled when `isComingSoon` or `isLoading` is true
   */
  onPress: () => void;

  /**
   * Displays "NEW" badge next to title
   * @default false
   */
  isNew?: boolean;

  /**
   * Displays "SOON" badge and disables interaction
   * @default false
   */
  isComingSoon?: boolean;

  /**
   * Disables interaction without showing any badge
   * Use for contextual disabling (e.g., no books available)
   * @default false
   */
  disabled?: boolean;

  /**
   * Shows loading spinner in place of icon
   * @default false
   */
  isLoading?: boolean;

  /**
   * Custom accent color for icon background, hover effects, and badges
   * Falls back to theme.colors.primary if not provided
   * @example "#8B5CF6", "#06B6D4", "#10b981"
   */
  accentColor?: string;

  /**
   * Custom content to render below the title instead of description
   * When provided, `description` is ignored
   */
  children?: ReactNode;

  /**
   * Controls visibility of the arrow icon on the right
   * @default true
   */
  showArrow?: boolean;

  /**
   * Additional CSS classes for the card container
   */
  className?: string;

  /**
   * Additional inline styles for the card container
   */
  style?: React.CSSProperties;
}

/**
 * SelectionCard - Professional, reusable card component for selection screens
 */
export const SelectionCard: React.FC<SelectionCardProps> = ({
  title,
  description,
  icon,
  onPress,
  isNew,
  isComingSoon,
  disabled,
  isLoading,
  accentColor,
  children,
  showArrow = true,
  className,
  style,
}) => {
  const { isDarkMode } = useTheme();
  const [isHovered, setIsHovered] = useState(false);

  const activeAccentColor = accentColor || '#8B5CF6'; // Default purple
  const isDisabled = isComingSoon || isLoading || disabled;

  // Resolve icon - can be string or LucideIcon component
  const IconComponent: LucideIcon = typeof icon === 'string'
    ? (iconMap[icon] || BookOpen)
    : icon;

  return (
    <button
      type="button"
      onClick={isDisabled ? undefined : onPress}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      disabled={isDisabled}
      className={cn(
        "flex flex-row items-center w-full text-left",
        "bg-card dark:bg-panel", // Warm card background
        "p-6 rounded-2xl",
        "border transition-all duration-500",
        isHovered && !isDisabled 
          ? "shadow-xl -translate-y-1 border-violet-500/30 dark:bg-highlight"
          : "shadow-sm border-border",
        isDisabled && "opacity-50 cursor-default",
        className
      )}
      style={{
        height: '100%', // Ensures equal height in flex containers
        ...style,
      }}
    >
      {/* Icon Container */}
      <div
        className="w-16 h-16 rounded-xl flex items-center justify-center mr-5 flex-shrink-0 transition-all duration-500"
        style={{ 
          backgroundColor: isHovered && !isDisabled ? `${activeAccentColor}20` : 'var(--color-highlight)',
          transform: isHovered && !isDisabled ? 'scale(1.1)' : 'scale(1)',
          border: '1px solid var(--color-border)'
        }}
      >
        {isLoading ? (
          <Loader2
            className="w-9 h-9 animate-spin text-violet-500"
          />
        ) : (
          <IconComponent
            className="w-9 h-9"
            style={{ color: isComingSoon ? 'var(--color-text-muted)' : activeAccentColor }}
            strokeWidth={1.5}
          />
        )}
      </div>

      {/* Content Container */}
      <div className="flex-1 mr-3">
        {/* Title Row with Badges */}
        <div className="flex flex-row items-center mb-1.5 gap-2">
          <span
            className={cn(
              "text-xl font-bold font-serif transition-colors",
              isComingSoon
                ? "text-text-muted"
                : "text-text-primary"
            )}
          >
            {title}
          </span>

          {isNew && (
            <span
              className="px-2 py-0.5 rounded-full text-white text-[10px] font-bold tracking-wider bg-violet-600"
            >
              NEW
            </span>
          )}

          {isComingSoon && (
            <span className="px-2 py-0.5 rounded-full bg-highlight text-text-muted text-[10px] font-bold tracking-wider border border-border">
              SOON
            </span>
          )}
        </div>

        {/* Description or Custom Children */}
        {children ? (
          // Custom content provided via children prop
          <div className="mt-2">{children}</div>
        ) : (
          // Default description text
          <p
            className={cn(
              "text-base leading-relaxed font-light transition-colors",
              isComingSoon
                ? "text-text-muted"
                : "text-text-secondary"
            )}
          >
            {description}
          </p>
        )}
      </div>

      {/* Arrow Icon */}
      {showArrow && !isComingSoon && (
        <div
          className={cn(
            "w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 transition-all duration-300",
            isHovered ? "bg-violet-500/10" : "bg-transparent"
          )}
        >
          <ArrowRight
            className={cn(
              "w-6 h-6 transition-all duration-300",
              isHovered ? "text-violet-500 translate-x-1" : "text-text-muted"
            )}
          />
        </div>
      )}
    </button>
  );
};

export default SelectionCard;
