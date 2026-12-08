'use client';

// src/components/shared/TextStatsPanel.tsx
// Stats panel component for displaying text analysis results with inline synonyms
// Also displays critique findings when available (from AI critique analysis)
import React, { useState, useRef, useEffect } from 'react';
import {
  BarChart3,
  Repeat,
  Type,
  MessageSquareOff,
  AlignJustify,
  AlertCircle,
  Info,
  CheckCircle,
  ChevronRight,
  ChevronDown,
  Lightbulb,
  Check,
  Copy,
  FileSearch,
  Quote,
  Wand2,
  Loader2,
  Sparkles,
  MessageSquare,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SynonymSuggestion } from '@/lib/services/synonymService';
import { Button } from '@/components/design-system';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { ModelSelectorSendButton } from '@/components/shared/ModelSelectorSendButton';
import type { UseCase } from '@/lib/contexts/ModelSelectionContext';
import type { CritiqueCategoryResult } from '@/types/ScribomateBookData';

/** Extended text statistics including analysis data */
export interface TextStats {
  wordRepetitions: Array<{ word: string; count: number }>;
  weakVerbs: Array<{ word: string; count: number }>;
  fillerWords: Array<{ word: string; count: number }>;
  sentenceLength: {
    tooLong: number;
    tooShort: number;
    total: number;
    averageLength: number;
  };
  dialogues: {
    count: number;
    percentage: number;
  };
}

/** Cached synonyms for a word */
export interface CachedSynonyms {
  suggestions: SynonymSuggestion[];
  contextExplanation?: string;
}

interface TextStatsPanelProps {
  /** Optional inline styles applied to the root div (e.g. for width overrides in mobile sheets). */
  style?: React.CSSProperties;
  /** The analyzed text statistics */
  stats: TextStats;
  /** Currently highlighted word (if any) */
  activeWord: string | null;
  /** Callback when a word is clicked for highlighting */
  onWordClick: (word: string) => void;
  /** Callback when synonym button is clicked */
  onSynonymRequest: (word: string) => void;
  /** Whether synonym request is loading */
  isLoadingSynonyms: boolean;
  /** Word currently loading synonyms for */
  loadingSynonymWord?: string;
  /** Cached synonyms by word */
  synonymCache?: Record<string, CachedSynonyms>;
  /** Callback when replace is clicked */
  onSynonymReplace?: (synonym: string, originalWord: string) => void;
  /** Callback when copy is clicked */
  onSynonymCopy?: (synonym: string) => void;
  /** Whether in write mode (enables replace) */
  isWriteMode?: boolean;
  /** Optional className for styling */
  className?: string;
  /** Critique categories from AI analysis (optional) */
  critiqueCategories?: CritiqueCategoryResult[];
  /** Currently active phrase for highlighting (from critique examples) */
  activePhrase?: string | null;
  /** Callback when a critique example is clicked for phrase highlighting */
  onPhraseClick?: (phrase: string) => void;
  /** Callback when rewrite button is clicked for a critique category */
  onRewriteCategory?: (category: CritiqueCategoryResult) => void;
  /** Category ID currently being rewritten (for loading state) */
  rewritingCategoryId?: string | null;
  /** Callback to generate critique - when provided, shows generate button if no critique exists */
  onGenerateCritique?: () => void;
  /** Whether critique generation is in progress */
  isGeneratingCritique?: boolean;
  /** Use case for model selection when generating critique */
  critiqueUseCase?: UseCase;
  /** Whether dialogue highlighting is currently active */
  isDialogueHighlightActive?: boolean;
  /** Callback to toggle dialogue highlighting */
  onToggleDialogueHighlight?: () => void;
}

interface StatsItemProps {
  label: string;
  count?: number;
  isActive?: boolean;
  onClick?: () => void;
  showSynonymButton?: boolean;
  onSynonymClick?: () => void;
  isLoadingSynonym?: boolean;
  /** Whether synonyms are expanded for this word */
  isExpanded?: boolean;
  /** Cached synonyms for this word */
  cachedSynonyms?: CachedSynonyms;
  /** Has synonyms been loaded (for cache indicator) */
  hasCachedSynonyms?: boolean;
  /** Callback when replace is clicked */
  onReplace?: (synonym: string) => void;
  /** Callback when copy is clicked */
  onCopy?: (synonym: string) => void;
  /** Whether in write mode */
  isWriteMode?: boolean;
}

/**
 * Maps nuance categories to colors
 */
const nuanceColors: Record<string, string> = {
  formal: 'text-blue-600 dark:text-blue-400',
  literarisch: 'text-purple-600 dark:text-purple-400',
  umgangssprachlich: 'text-orange-600 dark:text-orange-400',
  neutral: 'text-text-secondary',
  emotional: 'text-red-600 dark:text-red-400',
  dynamisch: 'text-green-600 dark:text-green-400',
  default: 'text-text-muted'
};

const getNuanceColor = (nuance: string): string => {
  return nuanceColors[nuance.toLowerCase()] || nuanceColors.default;
};

/**
 * Individual stats item with optional highlight, synonym button, and inline synonyms
 */
const StatsItem: React.FC<StatsItemProps> = ({
  label,
  count,
  isActive = false,
  onClick,
  showSynonymButton = false,
  onSynonymClick,
  isLoadingSynonym = false,
  isExpanded = false,
  cachedSynonyms,
  hasCachedSynonyms = false,
  onReplace,
  onCopy,
  isWriteMode = false
}) => {
  const { t } = useTranslation();
  const [copiedSynonym, setCopiedSynonym] = useState<string | null>(null);
  const copyTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Cleanup timeout on unmount to prevent memory leaks
  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current) {
        clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  const handleCopy = async (synonym: string, e: React.MouseEvent) => {
    e.stopPropagation();
    onCopy?.(synonym);
    setCopiedSynonym(synonym);

    // Clear any existing timeout before setting new one
    if (copyTimeoutRef.current) {
      clearTimeout(copyTimeoutRef.current);
    }
    copyTimeoutRef.current = setTimeout(() => {
      setCopiedSynonym(null);
      copyTimeoutRef.current = null;
    }, 2000);
  };

  const handleReplace = (synonym: string, e: React.MouseEvent) => {
    e.stopPropagation();
    onReplace?.(synonym);
  };

  return (
    <div className="rounded-md overflow-hidden">
      {/* Main item row */}
      <div
        className={`
          flex items-center justify-between p-2 cursor-pointer transition-colors
          ${isActive
            ? 'bg-indigo-100 dark:bg-indigo-900/40 border border-indigo-300 dark:border-indigo-700'
            : 'hover:bg-highlight-hover'
          }
          ${isExpanded ? 'rounded-t-md' : 'rounded-md'}
        `}
        onClick={onClick}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === 'Enter' && onClick?.()}
      >
        <div className="flex items-center gap-1.5 flex-1">
          {/* Expand/collapse indicator when active */}
          {isActive && (
            isExpanded ? (
              <ChevronDown className="w-3.5 h-3.5 text-text-muted" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-text-muted" />
            )
          )}
          <span className="text-sm text-text-secondary">
            {label}
            {count !== undefined && (
              <span className="ml-1 text-text-muted">
                ({count}x)
              </span>
            )}
          </span>
        </div>

        <div className="flex items-center gap-1">
          {/* Cache indicator */}
          {hasCachedSynonyms && !isExpanded && (
            <RichTooltip content={t('contentDialog.synonyms.loaded', 'Synonyms loaded')} size="compact">
              <span className="text-xs text-green-600 dark:text-green-400">
                <CheckCircle className="w-3.5 h-3.5" />
              </span>
            </RichTooltip>
          )}

          {/* Synonym button */}
          {showSynonymButton && (
            <RichTooltip content={t('contentDialog.synonyms.suggest', 'Suggest synonyms')} size="compact">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSynonymClick?.();
                }}
                disabled={isLoadingSynonym}
                className={`
                  p-1.5 rounded-md transition-colors
                  ${isLoadingSynonym
                    ? 'bg-highlight-hover cursor-wait'
                    : 'bg-amber-100 dark:bg-amber-900/40 hover:bg-amber-200 dark:hover:bg-amber-800/60'
                  }
                `}
                aria-label={t('common.aria.synonymSuggest', 'Get synonym suggestions')}
              >
                {isLoadingSynonym ? (
                  <div className="w-4 h-4 border-2 rounded-full animate-spin border-amber-600/30 border-t-amber-600" />
                ) : (
                  <Lightbulb className="w-4 h-4 text-amber-600" />
                )}
              </button>
            </RichTooltip>
          )}
        </div>
      </div>

      {/* Expanded synonyms section */}
      {isExpanded && cachedSynonyms?.suggestions && cachedSynonyms.suggestions.length > 0 && (
        <div className="bg-highlight/50 border-x border-b border-indigo-200 dark:border-indigo-800 rounded-b-md">
          <div className="p-2 space-y-1">
            {cachedSynonyms.suggestions.map((suggestion, index) => (
              <div
                key={`${suggestion.synonym}-${index}`}
                className="flex items-center justify-between p-1.5 rounded bg-panel group"
              >
                <div className="flex-1 min-w-0">
                  <span className="text-sm font-medium text-text-primary">
                    {suggestion.synonym}
                  </span>
                  <span className={`ml-2 text-xs ${getNuanceColor(suggestion.nuance)}`}>
                    ({suggestion.nuance})
                  </span>
                </div>
                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  {/* Copy button */}
                  <button
                    type="button"
                    onClick={(e) => handleCopy(suggestion.synonym, e)}
                    className={`
                      p-1 rounded transition-colors
                      ${copiedSynonym === suggestion.synonym
                        ? 'bg-green-100 dark:bg-green-900/30'
                        : 'hover:bg-highlight-hover'
                      }
                    `}
                    aria-label={t('common.copy', 'Copy')}
                  >
                    {copiedSynonym === suggestion.synonym ? (
                      <Check className="w-3.5 h-3.5 text-green-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-text-muted" />
                    )}
                  </button>
                  {/*
                    TODO: Replace button temporarily hidden - UX needs improvement
                    See: handleSynonymReplace in ContentDialog.tsx for replacement logic.
                  */}
                </div>
              </div>
            ))}
          </div>
          {/* Context explanation */}
          {cachedSynonyms.contextExplanation && (
            <div className="px-2 pb-2">
              <div className="text-xs text-text-muted italic flex items-start gap-1">
                <Info className="w-3 h-3 mt-0.5 flex-shrink-0" />
                <span>{cachedSynonyms.contextExplanation}</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Loading state when expanded but no synonyms yet */}
      {isExpanded && isLoadingSynonym && (
        <div className="bg-highlight/50 border-x border-b border-indigo-200 dark:border-indigo-800 rounded-b-md p-3">
          <div className="flex items-center justify-center gap-2">
            <div className="w-4 h-4 border-2 rounded-full animate-spin border-indigo-600/30 border-t-indigo-600" />
            <span className="text-sm text-text-muted">
              {t('contentDialog.synonyms.loading', 'Loading synonyms...')}
            </span>
          </div>
        </div>
      )}

      {/* No synonyms found */}
      {isExpanded && cachedSynonyms?.suggestions && cachedSynonyms.suggestions.length === 0 && !isLoadingSynonym && (
        <div className="bg-highlight/50 border-x border-b border-indigo-200 dark:border-indigo-800 rounded-b-md p-3">
          <p className="text-sm text-text-muted text-center">
            {t('contentDialog.synonyms.noSuggestions', 'No synonyms found')}
          </p>
        </div>
      )}
    </div>
  );
};

/**
 * Section component for grouping stats
 */
interface StatsSectionProps {
  title: string;
  icon: React.ElementType;
  children: React.ReactNode;
  emptyMessage?: string;
  isEmpty?: boolean;
}

const StatsSection: React.FC<StatsSectionProps> = ({
  title,
  icon: Icon,
  children,
  emptyMessage = 'Keine gefunden',
  isEmpty = false
}) => {
  return (
    <section className="p-4 border-b border-border last:border-b-0">
      <div className="flex items-center gap-2 mb-3">
        <Icon className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
        <h3 className="font-semibold text-text-primary text-sm">
          {title}
        </h3>
      </div>
      {isEmpty ? (
        <p className="text-sm text-text-muted italic">
          {emptyMessage}
        </p>
      ) : (
        <div className="space-y-1">
          {children}
        </div>
      )}
    </section>
  );
};

/**
 * TextStatsPanel Component
 *
 * Displays text analysis statistics including word repetitions, filler words,
 * weak verbs, and sentence length analysis. Supports clicking items to highlight
 * them in the text and requesting synonyms with inline accordion display.
 */
/**
 * Get color classes based on critique score (1-10)
 */
const getScoreColorClasses = (score: number): { bg: string; text: string; border: string } => {
  if (score >= 7) {
    return {
      bg: 'bg-green-50 dark:bg-green-900/20',
      text: 'text-green-700 dark:text-green-400',
      border: 'border-green-300 dark:border-green-700',
    };
  }
  if (score >= 4) {
    return {
      bg: 'bg-yellow-50 dark:bg-yellow-900/20',
      text: 'text-yellow-700 dark:text-yellow-400',
      border: 'border-yellow-300 dark:border-yellow-700',
    };
  }
  return {
    bg: 'bg-red-50 dark:bg-red-900/20',
    text: 'text-red-700 dark:text-red-400',
    border: 'border-red-300 dark:border-red-700',
  };
};

/**
 * CritiqueItem Component - Display a single critique category with expandable details
 * Now includes a rewrite button for focused rewriting
 */
interface CritiqueItemProps {
  category: CritiqueCategoryResult;
  isExpanded: boolean;
  onToggle: () => void;
  onExampleClick?: (example: string) => void;
  activePhrase?: string | null;
  /** Callback when rewrite button is clicked */
  onRewrite?: (category: CritiqueCategoryResult) => void;
  /** Whether this category is currently being rewritten */
  isRewriting?: boolean;
}

const CritiqueItem: React.FC<CritiqueItemProps> = ({
  category,
  isExpanded,
  onToggle,
  onExampleClick,
  activePhrase,
  onRewrite,
  isRewriting = false,
}) => {
  const { t } = useTranslation();
  const colors = getScoreColorClasses(category.score);

  return (
    <div className="rounded-md overflow-hidden">
      {/* Main item row */}
      <div
        className={`
          flex items-center justify-between p-2 cursor-pointer transition-colors
          ${isExpanded
            ? `${colors.bg} border ${colors.border}`
            : 'hover:bg-highlight-hover'
          }
          ${isExpanded ? 'rounded-t-md' : 'rounded-md'}
        `}
        onClick={onToggle}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === 'Enter' && onToggle()}
      >
        <div className="flex items-center gap-2 flex-1">
          {isExpanded ? (
            <ChevronDown className="w-3.5 h-3.5 text-text-muted" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-text-muted" />
          )}
          <span className="text-sm text-text-secondary flex-1">
            {category.categoryLabel}
          </span>
        </div>
        {/* Score Badge */}
        <div className={`px-2 py-0.5 rounded text-xs font-semibold ${colors.bg} ${colors.text}`}>
          {category.score}/10
        </div>
      </div>

      {/* Expanded details */}
      {isExpanded && (
        <div className={`${colors.bg} border-x border-b ${colors.border} rounded-b-md p-3 space-y-3`}>
          {/* Explanation */}
          {category.explanation && (
            <p className="text-xs text-text-secondary italic">
              {category.explanation}
            </p>
          )}

          {/* Issues */}
          {category.issues.length > 0 && (
            <div>
              <h5 className="text-xs font-semibold text-text-muted uppercase mb-1 flex items-center gap-1">
                <AlertCircle className="w-3 h-3" />
                {t('contentDialog.critique.issues', 'Issues')}
              </h5>
              <ul className="space-y-1">
                {category.issues.map((issue, idx) => (
                  <li key={idx} className="text-xs text-red-700 dark:text-red-400 flex items-start gap-1.5">
                    <span className="text-red-500 dark:text-red-400 mt-0.5">•</span>
                    <span>{issue}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Examples - clickable for highlighting */}
          {category.examples.length > 0 && (
            <div>
              <h5 className="text-xs font-semibold text-text-muted uppercase mb-1 flex items-center gap-1">
                <Quote className="w-3 h-3" />
                {t('contentDialog.critique.examples', 'Examples')}
                <span className="font-normal normal-case ml-1">
                  ({t('contentDialog.critique.clickToHighlight', 'click to highlight')})
                </span>
              </h5>
              <ul className="space-y-1">
                {category.examples.map((example, idx) => {
                  const isActive = activePhrase === example;
                  return (
                    <li
                      key={idx}
                      onClick={(e) => {
                        e.stopPropagation();
                        onExampleClick?.(example);
                      }}
                      className={`
                        text-xs flex items-start gap-1.5 cursor-pointer rounded px-1 py-0.5 transition-colors
                        ${isActive
                          ? 'bg-orange-200 dark:bg-orange-800/40 text-orange-900 dark:text-orange-200'
                          : 'text-text-secondary hover:bg-highlight-hover'
                        }
                      `}
                    >
                      <Quote className="w-3 h-3 text-text-muted mt-0.5 flex-shrink-0" />
                      <span className="italic">&ldquo;{example}&rdquo;</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Suggestions */}
          {category.suggestions.length > 0 && (
            <div>
              <h5 className="text-xs font-semibold text-text-muted uppercase mb-1 flex items-center gap-1">
                <Lightbulb className="w-3 h-3" />
                {t('contentDialog.critique.suggestions', 'Suggestions')}
              </h5>
              <ul className="space-y-1">
                {category.suggestions.map((suggestion, idx) => (
                  <li key={idx} className="text-xs text-green-700 dark:text-green-400 flex items-start gap-1.5">
                    <span className="text-green-500 dark:text-green-400 mt-0.5">•</span>
                    <span>{suggestion}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Rewrite Button */}
          {onRewrite && (
            <div className="pt-3 mt-3 border-t border-border">
              <Button
                variant="gradientPurple"
                size="md"
                fullWidth
                onClick={(e) => {
                  e.stopPropagation();
                  onRewrite(category);
                }}
                disabled={isRewriting}
                isLoading={isRewriting}
                title={t('contentDialog.critique.rewriteFocused', 'Rewrite focusing on this category')}
              >
                {!isRewriting && <Wand2 className="w-4 h-4" />}
                {isRewriting
                  ? t('contentDialog.critique.rewriting', 'Rewriting...')
                  : t('contentDialog.critique.rewriteButton', 'Rewrite for this')}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const TextStatsPanel: React.FC<TextStatsPanelProps> = ({
  stats,
  activeWord,
  onWordClick,
  onSynonymRequest,
  isLoadingSynonyms,
  loadingSynonymWord,
  synonymCache = {},
  onSynonymReplace,
  onSynonymCopy,
  isWriteMode = false,
  className = '',
  critiqueCategories,
  activePhrase,
  onPhraseClick,
  onRewriteCategory,
  rewritingCategoryId,
  onGenerateCritique,
  isGeneratingCritique = false,
  critiqueUseCase = 'generate-critique',
  isDialogueHighlightActive = false,
  onToggleDialogueHighlight,
  style,
}) => {
  const { t } = useTranslation();
  // Track which word has its synonyms expanded
  const [expandedWord, setExpandedWord] = useState<string | null>(null);
  // Track which critique category is expanded
  const [expandedCritique, setExpandedCritique] = useState<string | null>(null);

  // Show all critique categories (sorted by score - lowest first)
  const allCritiques = critiqueCategories || [];
  const hasCritiqueData = allCritiques.length > 0;

  const handleWordClick = (word: string) => {
    // Toggle: if same word, deselect; otherwise select new word
    if (activeWord === word) {
      onWordClick(''); // Deselect
      setExpandedWord(null);
    } else {
      onWordClick(word);
      // Auto-expand if synonyms are cached
      if (synonymCache[word]) {
        setExpandedWord(word);
      }
    }
  };

  const handleSynonymRequest = (word: string) => {
    onSynonymRequest(word);
    // Expand to show loading state
    setExpandedWord(word);
  };

  const handleReplace = (synonym: string, originalWord: string) => {
    onSynonymReplace?.(synonym, originalWord);
    // Collapse after replace
    setExpandedWord(null);
  };

  return (
    <div
      className={`
        w-80 min-w-[320px] bg-highlight/50
        border-l border-border
        overflow-y-auto flex flex-col
        ${className}
      `}
      style={style}
    >
      {/* Panel Header */}
      <div className="p-4 border-b border-border bg-panel">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          <h2 className="font-semibold text-text-primary">
            {t('contentDialog.statsPanel.title', 'Text Analysis')}
          </h2>
        </div>
        <p className="text-xs text-text-muted mt-1">
          {t('contentDialog.statsPanel.subtitle', 'Click items to highlight in text')}
        </p>
      </div>

      {/* Word Repetitions */}
      <StatsSection
        title={t('contentDialog.statsPanel.wordRepetitions', 'Word Repetitions')}
        icon={Repeat}
        isEmpty={stats.wordRepetitions.length === 0}
        emptyMessage={t('contentDialog.statsPanel.noRepetitions', 'No repetitions found')}
      >
        {stats.wordRepetitions.map((item) => (
          <StatsItem
            key={item.word}
            label={item.word}
            count={item.count}
            isActive={activeWord === item.word}
            onClick={() => handleWordClick(item.word)}
            showSynonymButton={activeWord === item.word}
            onSynonymClick={() => handleSynonymRequest(item.word)}
            isLoadingSynonym={isLoadingSynonyms && loadingSynonymWord === item.word}
            isExpanded={expandedWord === item.word && activeWord === item.word}
            cachedSynonyms={synonymCache[item.word]}
            hasCachedSynonyms={!!synonymCache[item.word]}
            onReplace={(synonym) => handleReplace(synonym, item.word)}
            onCopy={onSynonymCopy}
            isWriteMode={isWriteMode}
          />
        ))}
      </StatsSection>

      {/* Weak Verbs */}
      <StatsSection
        title={t('contentDialog.statsPanel.weakVerbs', 'Weak Verbs')}
        icon={Type}
        isEmpty={stats.weakVerbs.length === 0}
        emptyMessage={t('contentDialog.statsPanel.noWeakVerbs', 'No weak verbs found')}
      >
        {stats.weakVerbs.map((item) => (
          <StatsItem
            key={item.word}
            label={item.word}
            count={item.count}
            isActive={activeWord === item.word}
            onClick={() => handleWordClick(item.word)}
            showSynonymButton={activeWord === item.word}
            onSynonymClick={() => handleSynonymRequest(item.word)}
            isLoadingSynonym={isLoadingSynonyms && loadingSynonymWord === item.word}
            isExpanded={expandedWord === item.word && activeWord === item.word}
            cachedSynonyms={synonymCache[item.word]}
            hasCachedSynonyms={!!synonymCache[item.word]}
            onReplace={(synonym) => handleReplace(synonym, item.word)}
            onCopy={onSynonymCopy}
            isWriteMode={isWriteMode}
          />
        ))}
      </StatsSection>

      {/* Filler Words */}
      <StatsSection
        title={t('contentDialog.statsPanel.fillerWords', 'Filler Words')}
        icon={MessageSquareOff}
        isEmpty={stats.fillerWords.length === 0}
        emptyMessage={t('contentDialog.statsPanel.noFillerWords', 'No filler words found')}
      >
        {stats.fillerWords.map((item) => (
          <StatsItem
            key={item.word}
            label={item.word}
            count={item.count}
            isActive={activeWord === item.word}
            onClick={() => handleWordClick(item.word)}
            // No synonym button for filler words - they should be removed, not replaced
          />
        ))}
      </StatsSection>

      {/* Sentence Length */}
      <StatsSection
        title={t('contentDialog.statsPanel.sentenceLength', 'Sentence Length')}
        icon={AlignJustify}
        isEmpty={false}
      >
        <div className="space-y-2 text-sm">
          {stats.sentenceLength.tooLong > 0 && (
            <div className="flex items-center gap-2 p-2 rounded-md bg-orange-50 dark:bg-orange-900/20">
              <AlertCircle className="w-4 h-4 text-orange-500" />
              <span className="text-orange-700 dark:text-orange-300">
                {stats.sentenceLength.tooLong} {t('contentDialog.statsPanel.tooLong', 'too long (>40 words)')}
              </span>
            </div>
          )}
          {stats.sentenceLength.tooShort > 0 && (
            <div className="flex items-center gap-2 p-2 rounded-md bg-blue-50 dark:bg-blue-900/20">
              <Info className="w-4 h-4 text-blue-500" />
              <span className="text-blue-700 dark:text-blue-300">
                {stats.sentenceLength.tooShort} {t('contentDialog.statsPanel.tooShort', 'too short (<5 words)')}
              </span>
            </div>
          )}
          {stats.sentenceLength.tooLong === 0 && stats.sentenceLength.tooShort === 0 && (
            <div className="flex items-center gap-2 p-2 rounded-md bg-green-50 dark:bg-green-900/20">
              <CheckCircle className="w-4 h-4 text-green-500" />
              <span className="text-green-700 dark:text-green-300">
                {t('contentDialog.statsPanel.allOptimal', 'All sentences optimal')}
              </span>
            </div>
          )}
          <div className="text-text-muted text-xs mt-2">
            {t('contentDialog.statsPanel.totalSentences', 'Total')}: {stats.sentenceLength.total} |{' '}
            {t('contentDialog.statsPanel.avgLength', 'Avg')}: {stats.sentenceLength.averageLength} {t('contentDialog.statsPanel.words', 'words')}
          </div>
        </div>
      </StatsSection>

      {/* Dialogue Section */}
      {stats.dialogues && (
        <StatsSection
          title={t('contentDialog.statsPanel.dialogues', 'Dialogues')}
          icon={MessageSquare}
          isEmpty={false}
        >
          <div className="space-y-3">
            {/* Stats row */}
            <div className="flex items-center gap-3">
              <div className="flex-1 flex items-center gap-2 p-2 rounded-md bg-blue-50 dark:bg-blue-900/20">
                <span className="text-sm font-medium text-blue-700 dark:text-blue-300">
                  {stats.dialogues.percentage}%
                </span>
                <span className="text-xs text-blue-600 dark:text-blue-400">
                  {t('contentDialog.statsPanel.dialogueShare', 'dialogue')}
                </span>
              </div>
              <div className="text-xs text-text-muted">
                {stats.dialogues.count} {t('contentDialog.statsPanel.dialoguePassages', 'passages')}
              </div>
            </div>

            {/* Highlight toggle button */}
            {onToggleDialogueHighlight && stats.dialogues.count > 0 && (
              <button
                type="button"
                onClick={onToggleDialogueHighlight}
                className={`
                  w-full flex items-center justify-center gap-2 px-3 py-2 rounded-md text-sm font-medium transition-colors
                  ${isDialogueHighlightActive
                    ? 'bg-blue-200 dark:bg-blue-800/60 text-blue-800 dark:text-blue-200 border border-blue-400 dark:border-blue-600'
                    : 'bg-panel border border-border text-text-secondary hover:bg-blue-50 dark:hover:bg-blue-900/20 hover:border-blue-300 dark:hover:border-blue-700'
                  }
                `}
              >
                <MessageSquare className="w-4 h-4" />
                {isDialogueHighlightActive
                  ? t('contentDialog.statsPanel.hideDialogues', 'Hide Highlighting')
                  : t('contentDialog.statsPanel.highlightDialogues', 'Highlight Dialogues')
                }
              </button>
            )}

            {stats.dialogues.count === 0 && (
              <p className="text-xs text-text-muted italic">
                {t('contentDialog.statsPanel.noDialogues', 'No dialogues found')}
              </p>
            )}
          </div>
        </StatsSection>
      )}

      {/* Critique Section - shows either "Generate Critique" prompt or findings */}
      {hasCritiqueData ? (
        /* Critique Findings - shown when critique data is available */
        <StatsSection
          title={t('contentDialog.statsPanel.critiqueFindings', 'Critique Findings')}
          icon={FileSearch}
          isEmpty={false}
        >
          <div className="space-y-2">
            <p className="text-xs text-text-muted mb-2">
              {t('contentDialog.statsPanel.critiqueSubtitle', 'AI analysis of your text')}
            </p>
            {allCritiques
              .sort((a, b) => a.score - b.score) // Show lowest scores first
              .map((category) => (
                <CritiqueItem
                  key={category.id}
                  category={category}
                  isExpanded={expandedCritique === category.id}
                  onToggle={() => {
                    setExpandedCritique(
                      expandedCritique === category.id ? null : category.id
                    );
                  }}
                  onExampleClick={(example) => {
                    // Toggle: if same phrase, deselect; otherwise select
                    if (activePhrase === example) {
                      onPhraseClick?.('');
                    } else {
                      onPhraseClick?.(example);
                    }
                  }}
                  activePhrase={activePhrase}
                  onRewrite={onRewriteCategory}
                  isRewriting={rewritingCategoryId === category.id}
                />
              ))}
            {onGenerateCritique && (
              <div className="pt-3 mt-2 border-t border-border">
                <ModelSelectorSendButton
                  useCase={critiqueUseCase}
                  onSend={onGenerateCritique}
                  canSend={!isGeneratingCritique}
                  loading={isGeneratingCritique}
                  fullWidth
                  sendButtonText={t('contentDialog.critique.regenerateButton', 'Regenerate Critique')}
                />
              </div>
            )}
          </div>
        </StatsSection>
      ) : onGenerateCritique ? (
        /* Generate Critique prompt - shown when no critique exists but generation is available */
        <StatsSection
          title={t('contentDialog.statsPanel.critiqueFindings', 'Critique Findings')}
          icon={FileSearch}
          isEmpty={false}
        >
          <div className="space-y-4">
            {/* Explanation text */}
            <div className="flex items-start gap-3 p-3 rounded-lg bg-violet-50 dark:bg-violet-900/20 border border-violet-200 dark:border-violet-800">
              <Sparkles className="w-5 h-5 text-violet-500 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm text-text-primary font-medium mb-1">
                  {t('contentDialog.critique.generateTitle', 'Generate AI Critique')}
                </p>
                <p className="text-xs text-text-secondary">
                  {t('contentDialog.critique.generateDescription', 'Analyze your text for word variety, sentence structure, logic flow, transitions, and character consistency.')}
                </p>
              </div>
            </div>

            {/* Combined Model Selector + Send Button (like CommandInput) */}
            <ModelSelectorSendButton
              useCase={critiqueUseCase}
              onSend={onGenerateCritique}
              canSend={!isGeneratingCritique}
              loading={isGeneratingCritique}
              fullWidth
              sendButtonText={t('contentDialog.critique.generateButton', 'Generate Critique')}
            />
          </div>
        </StatsSection>
      ) : null}
    </div>
  );
};

export default TextStatsPanel;
