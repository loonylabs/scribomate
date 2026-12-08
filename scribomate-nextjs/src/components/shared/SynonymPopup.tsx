'use client';

// src/components/shared/SynonymPopup.tsx
// Popup component for displaying and selecting synonym suggestions
import React, { useState, useEffect, useRef } from 'react';
import {
  Lightbulb,
  X,
  AlertCircle,
  Check,
  Copy,
  Briefcase,
  Feather,
  MessageCircle,
  MinusCircle,
  Heart,
  Zap,
  Info
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SynonymSuggestion } from '@/lib/services/synonymService';
import { logger } from '@/lib/logging';

interface SynonymPopupProps {
  /** The original word being replaced */
  word: string;
  /** Array of synonym suggestions */
  suggestions: SynonymSuggestion[];
  /** Callback when user wants to replace the word */
  onReplace: (synonym: string) => void;
  /** Callback when user wants to copy a synonym */
  onCopy: (synonym: string) => void;
  /** Callback when popup is closed */
  onClose: () => void;
  /** Optional context explanation from AI */
  contextExplanation?: string;
  /** Whether the popup is visible */
  visible: boolean;
}

/**
 * Maps nuance categories to colors and icons
 */
const nuanceStyles: Record<string, { colorClass: string; Icon: React.ElementType }> = {
  formal: { colorClass: 'text-blue-600 dark:text-blue-400', Icon: Briefcase },
  literarisch: { colorClass: 'text-purple-600 dark:text-purple-400', Icon: Feather },
  umgangssprachlich: { colorClass: 'text-orange-600 dark:text-orange-400', Icon: MessageCircle },
  neutral: { colorClass: 'text-text-secondary', Icon: MinusCircle },
  emotional: { colorClass: 'text-red-600 dark:text-red-400', Icon: Heart },
  dynamisch: { colorClass: 'text-green-600 dark:text-green-400', Icon: Zap },
  default: { colorClass: 'text-text-muted', Icon: Info }
};

/**
 * Gets style configuration for a nuance category
 */
function getNuanceStyle(nuance: string): { colorClass: string; Icon: React.ElementType } {
  const normalizedNuance = nuance.toLowerCase();
  return nuanceStyles[normalizedNuance] || nuanceStyles.default;
}

/**
 * SynonymPopup Component
 *
 * Displays synonym suggestions in a floating popup with options to
 * replace the word in text or copy it to clipboard.
 */
export const SynonymPopup: React.FC<SynonymPopupProps> = ({
  word,
  suggestions,
  onReplace,
  onCopy,
  onClose,
  contextExplanation,
  visible
}) => {
  const { t } = useTranslation();
  // Note: isDarkMode available but not needed as we use Tailwind dark: classes
  const [selectedSynonym, setSelectedSynonym] = useState<string | null>(null);
  const [copiedSynonym, setCopiedSynonym] = useState<string | null>(null);
  const popupRef = useRef<HTMLDivElement>(null);

  // Reset selection when popup opens/closes or suggestions change
  useEffect(() => {
    if (visible) {
      setSelectedSynonym(null);
      setCopiedSynonym(null);
    }
  }, [visible, suggestions]);

  // Close on escape key
  useEffect(() => {
    if (!visible) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [visible, onClose]);

  // Close when clicking outside
  useEffect(() => {
    if (!visible) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (popupRef.current && !popupRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    // Small delay to prevent immediate close on open
    const timer = setTimeout(() => {
      document.addEventListener('mousedown', handleClickOutside);
    }, 100);

    return () => {
      clearTimeout(timer);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [visible, onClose]);

  /**
   * Handle copy to clipboard
   */
  const handleCopy = async (synonym: string) => {
    try {
      await navigator.clipboard.writeText(synonym);
      setCopiedSynonym(synonym);
      // Reset after 2 seconds
      setTimeout(() => setCopiedSynonym(null), 2000);
    } catch (error) {
      logger.error('Failed to copy', { context: 'SynonymPopup', error: String(error) });
    }
  };

  /**
   * Handle replace action
   */
  const handleReplace = (synonym: string) => {
    onReplace(synonym);
    onClose();
  };

  if (!visible) return null;

  return (
    <div
      ref={popupRef}
      className="absolute z-50 bg-panel rounded-xl shadow-2xl border border-border w-80 max-h-[400px] overflow-hidden"
      role="dialog"
      aria-label={`Synonym suggestions for ${word}`}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-surface">
        <div className="flex items-center gap-2">
          <Lightbulb className="w-5 h-5 text-amber-500" />
          <h4 className="font-semibold text-text-primary">
            {t('contentDialog.synonyms.title', 'Synonyms for')} &quot;{word}&quot;
          </h4>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-md hover:bg-highlight-hover transition-colors"
          aria-label="Close"
        >
          <X className="w-4 h-4 text-text-muted" />
        </button>
      </div>

      {/* Suggestions List */}
      <div className="overflow-y-auto max-h-[250px]">
        {suggestions.length === 0 ? (
          <div className="p-4 text-center text-text-muted">
            <AlertCircle className="w-6 h-6 mx-auto mb-2 text-text-muted" />
            <p>
              {t('contentDialog.synonyms.noSuggestions', 'No synonyms found')}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {suggestions.map((suggestion, index) => {
              const style = getNuanceStyle(suggestion.nuance);
              const NuanceIcon = style.Icon;
              const isSelected = selectedSynonym === suggestion.synonym;
              const isCopied = copiedSynonym === suggestion.synonym;

              return (
                <li
                  key={`${suggestion.synonym}-${index}`}
                  className={`
                    px-4 py-3 cursor-pointer transition-colors
                    ${isSelected
                      ? 'bg-indigo-50 dark:bg-indigo-900/30'
                      : 'hover:bg-highlight-hover/50'
                    }
                  `}
                  onClick={() => setSelectedSynonym(
                    isSelected ? null : suggestion.synonym
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <NuanceIcon className="w-4 h-4 text-text-muted" />
                      <span className="font-medium text-text-primary">
                        {suggestion.synonym}
                      </span>
                    </div>
                    <span className={`text-xs ${style.colorClass}`}>
                      {suggestion.nuance}
                    </span>
                  </div>

                  {/* Action buttons when selected */}
                  {isSelected && (
                    <div className="flex gap-2 mt-3">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCopy(suggestion.synonym);
                        }}
                        className={`
                          flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-sm font-medium transition-colors
                          ${isCopied
                            ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300'
                            : 'bg-highlight text-text-secondary hover:bg-highlight-hover'
                          }
                        `}
                      >
                        {isCopied ? (
                          <Check className="w-4 h-4" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                        {isCopied
                          ? t('common.copied', 'Copied!')
                          : t('common.copy', 'Copy')
                        }
                      </button>
                      {/*
                        TODO: Replace button temporarily hidden - UX needs improvement
                        Current behavior: Replaces first occurrence of the word, which is
                        too uncontrolled. Future UX should allow user to select which
                        specific occurrence to replace (e.g., click-on-occurrence or
                        show all occurrences with individual replace options).

                        Re-enable once improved UX is implemented.
                        See: handleSynonymReplace in ContentDialog.tsx for replacement logic.
                      */}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Context explanation */}
      {contextExplanation && (
        <div className="px-4 py-3 border-t border-border bg-surface">
          <p className="text-xs text-text-muted flex items-start gap-1">
            <Info className="w-3 h-3 mt-0.5 flex-shrink-0" />
            {contextExplanation}
          </p>
        </div>
      )}

      {/* Footer hint */}
      <div className="px-4 py-2 border-t border-border bg-surface">
        <p className="text-xs text-text-muted text-center">
          {t('contentDialog.synonyms.hint', 'Click a synonym to see actions')}
        </p>
      </div>
    </div>
  );
};

export default SynonymPopup;
