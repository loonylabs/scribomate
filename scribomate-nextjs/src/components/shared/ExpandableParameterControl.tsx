'use client';

/**
 * ExpandableParameterControl
 * A compact control that shows current value when collapsed,
 * expands to show a slider on hover (desktop) or click (touch).
 *
 * Used for Temperature and Reasoning Effort in ModelSelectorSimple.
 */

import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ExpandableParameterControlProps {
  /** Icon component to show */
  icon: React.ReactNode;
  /** Label for the parameter */
  label: string;
  /** Current value display text */
  currentValueLabel: string;
  /** Whether this control is expanded */
  isExpanded: boolean;
  /** Called when expansion state should change */
  onExpandedChange: (expanded: boolean) => void;
  /** The slider/control to render when expanded */
  children: React.ReactNode;
  /** Whether the control is disabled */
  disabled?: boolean;
  /** Additional class names */
  className?: string;
}

export const ExpandableParameterControl: React.FC<ExpandableParameterControlProps> = ({
  icon,
  label,
  currentValueLabel,
  isExpanded,
  onExpandedChange,
  children,
  disabled = false,
  className,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isHovering, setIsHovering] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  // Detect touch device
  useEffect(() => {
    setIsTouchDevice('ontouchstart' in window || navigator.maxTouchPoints > 0);
  }, []);

  // Handle hover for desktop
  const handleMouseEnter = () => {
    if (!isTouchDevice && !disabled) {
      setIsHovering(true);
      onExpandedChange(true);
    }
  };

  const handleMouseLeave = () => {
    if (!isTouchDevice && !disabled) {
      setIsHovering(false);
      // Small delay before collapsing to allow interaction with slider
      setTimeout(() => {
        if (!isHovering) {
          onExpandedChange(false);
        }
      }, 150);
    }
  };

  // Handle click for touch devices (and as fallback for desktop)
  const handleClick = () => {
    if (!disabled) {
      onExpandedChange(!isExpanded);
    }
  };

  // Handle click outside to close on touch devices
  useEffect(() => {
    if (!isTouchDevice || !isExpanded) return;

    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        onExpandedChange(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isTouchDevice, isExpanded, onExpandedChange]);

  return (
    <div
      ref={containerRef}
      className={cn(
        "rounded-xl transition-all duration-200",
        isExpanded
          ? "bg-highlight/50 border border-border/40"
          : "bg-transparent border border-transparent hover:border-border/20",
        disabled && "opacity-50 cursor-not-allowed",
        className
      )}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      {/* Header - always visible */}
      <button
        type="button"
        onClick={handleClick}
        disabled={disabled}
        className={cn(
          "w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl transition-colors",
          !disabled && "hover:bg-highlight/30",
          disabled && "cursor-not-allowed"
        )}
      >
        <div className="flex items-center gap-2">
          <span className="text-violet-500">{icon}</span>
          <span className="text-xs font-medium text-text-secondary">
            {label}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-semibold text-violet-600 dark:text-violet-400">
            {currentValueLabel}
          </span>
          <ChevronDown
            className={cn(
              "w-3.5 h-3.5 text-text-muted transition-transform duration-200",
              isExpanded && "rotate-180"
            )}
            strokeWidth={2}
          />
        </div>
      </button>

      {/* Expandable content */}
      <div
        className={cn(
          "overflow-hidden transition-all duration-200 ease-out",
          isExpanded ? "max-h-24 opacity-100" : "max-h-0 opacity-0"
        )}
      >
        <div className="px-3 pb-3 pt-1">
          {children}
        </div>
      </div>
    </div>
  );
};

export default ExpandableParameterControl;
