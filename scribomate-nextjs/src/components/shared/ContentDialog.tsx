'use client';

// ContentDialog.tsx
// Enhanced dialog for viewing and editing content with TTS, text analysis, and synonyms
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  FileText,
  FileEdit,
  X,
  Maximize2,
  Minimize2,
  Wand2,
  Check,
  Volume2,
  VolumeX,
  Loader2,
  BarChart2,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { Drawer } from 'vaul';
import { useMediaQuery } from '@/lib/hooks/useMediaQuery';
import { useTranslation } from 'react-i18next';
import { MarkdownRenderer } from './MarkdownRenderer';
import { HighlightedText } from './HighlightedText';
import { HighlightedContentEditable } from './HighlightedContentEditable';
import { TextStatsPanel, TextStats, CachedSynonyms } from './TextStatsPanel';
import { SynonymPopup } from './SynonymPopup';
import { useTTS } from '@/lib/hooks/useTTS';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { useModelSelection } from '@/lib/contexts/ModelSelectionContext';
import { useToast } from '@/lib/hooks/useToast';
import { logger } from '@/lib/logging';
import { countWords } from '@/lib/utils/textAnalysis';
import { fetchSynonyms, SynonymSuggestion } from '@/lib/services/synonymService';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { IconButton } from '@/components/design-system/IconButton';

import type { CritiqueCategoryResult } from '@/types/ScribomateBookData';
import type { UseCase } from '@/lib/contexts/ModelSelectionContext';

// Constants
const TTS_CONTENT_LIMIT = 50000; // Browser TTS becomes unreliable above 50k chars

/** Convert vaul snap point to a CSS height string (mirrors PDFViewerModal). */
function snapToCssHeight(snap: number | string | null): string {
  if (snap == null) return '120px';
  if (typeof snap === 'string') return snap;
  return `${Math.round(snap * 100)}vh`;
}

const MOBILE_SNAP_POINTS = ['120px', 0.65] as const;

export type ContentDialogMode = 'read' | 'write';

export interface ContentDialogConfig {
  fieldKey: string;
  readButtonIcon?: string;
  writeButtonIcon?: string;
  readButtonLabel?: string;
  writeButtonLabel?: string;
  aiRewriteEnabled?: boolean;
}

interface ContentDialogProps {
  visible: boolean;
  mode: ContentDialogMode;
  title: string;
  content: string;
  entityType: string;
  onClose: () => void;
  onSave?: (content: string) => void;
  onAiRewrite?: () => void;
  config?: ContentDialogConfig;
  features?: {
    tts?: boolean;
    export?: boolean;
    renderMarkdown?: boolean;
    textAnalysis?: boolean;
  };
  headerActions?: Array<{
    id: string;
    icon: React.ElementType;
    onClick: () => void;
    disabled?: boolean;
    title?: string;
    ariaLabel?: string;
  }>;
  /** Critique categories from AI analysis - shown in MAX MODE panel */
  critiqueCategories?: CritiqueCategoryResult[];
  /** Callback when rewrite button is clicked for a critique category */
  onRewriteCategory?: (category: CritiqueCategoryResult) => void;
  /** Category ID currently being rewritten (for loading state) */
  rewritingCategoryId?: string | null;
  /** Callback to generate critique - enables the generate critique UI when no critique exists */
  onGenerateCritique?: () => void;
  /** Whether critique generation is in progress */
  isGeneratingCritique?: boolean;
  /** Use case for model selection when generating critique */
  critiqueUseCase?: UseCase;
  /** Open in maximized mode immediately (default: false). */
  defaultMaximized?: boolean;
  /** Navigate to previous section (renders ChevronLeft button when set). */
  onNavigatePrev?: () => void;
  /** Navigate to next section (renders ChevronRight button when set). */
  onNavigateNext?: () => void;
  canNavigatePrev?: boolean;
  canNavigateNext?: boolean;
  prevSectionName?: string;
  nextSectionName?: string;
}

export const ContentDialog: React.FC<ContentDialogProps> = ({
  visible,
  mode,
  title,
  content,
  entityType,
  onClose,
  onSave,
  onAiRewrite,
  config,
  features,
  headerActions,
  critiqueCategories,
  onRewriteCategory,
  rewritingCategoryId,
  onGenerateCritique,
  isGeneratingCritique,
  critiqueUseCase = 'generate-critique',
  defaultMaximized = false,
  onNavigatePrev,
  onNavigateNext,
  canNavigatePrev,
  canNavigateNext,
  prevSectionName,
  nextSectionName,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const { data: bookData, updateData, getActiveBookId } = useScribomateBookStorage();

  const isMobile = useMediaQuery('(max-width: 767px)');

  // Content state
  const [editableContent, setEditableContent] = useState(content);
  const [hasChanges, setHasChanges] = useState(false);
  // Auto-maximize when defaultMaximized, critique categories are present, or critique generation is available
  const [isMaximized, setIsMaximized] = useState(defaultMaximized || !!critiqueCategories?.length || !!onGenerateCritique);

  // Mobile: vaul bottom sheet state for TextStatsPanel
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [mobileSnap, setMobileSnap] = useState<number | string | null>('120px');
  const [activeHighlight, setActiveHighlight] = useState<string | null>(null);
  const [activePhrase, setActivePhrase] = useState<string | null>(null);
  const [isDialogueHighlightActive, setIsDialogueHighlightActive] = useState(false);
  const [mounted, setMounted] = useState(false);

  // TTS state
  const tts = useTTS();
  const [ttsText, setTtsText] = useState<string | null>(null);

  // Model selection (for synonym generation)
  const { getSelectedModel } = useModelSelection();

  // Text analysis state (lazy loaded)
  const [stats, setStats] = useState<TextStats | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const analysisTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Synonym state
  const [synonymPopup, setSynonymPopup] = useState<{
    visible: boolean;
    word: string;
    suggestions: SynonymSuggestion[];
    contextExplanation?: string;
  }>({ visible: false, word: '', suggestions: [] });
  const [isLoadingSynonyms, setIsLoadingSynonyms] = useState(false);
  const [loadingSynonymWord, setLoadingSynonymWord] = useState<string | null>(null);

  // Get cached synonyms from book data
  const synonymCache = bookData?.book?.synonyms ?? {};

  // Handle client-side mounting for portal
  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setEditableContent(content);
    setHasChanges(false);
  }, [content, visible]);

  // Auto-maximize when dialog opens with critique categories OR when critique generation is available
  const hasCritiqueFeature = !!critiqueCategories?.length || !!onGenerateCritique;
  useEffect(() => {
    if (visible && hasCritiqueFeature) {
      setIsMaximized(true);
    }
  }, [visible, hasCritiqueFeature]);

  // Run text analysis when maximized
  useEffect(() => {
    if (!isMaximized || features?.textAnalysis === false) {
      setStats(null);
      return;
    }

    const textToAnalyze = mode === 'read' ? content : editableContent;
    if (!textToAnalyze || textToAnalyze.length < 10) {
      setStats(null);
      return;
    }

    // Debounce analysis
    if (analysisTimeoutRef.current) {
      clearTimeout(analysisTimeoutRef.current);
    }

    setIsAnalyzing(true);

    analysisTimeoutRef.current = setTimeout(async () => {
      try {
        // Dynamic import for code splitting
        const { analyzeText } = await import('@/lib/utils/textAnalysis');
        const result = analyzeText(textToAnalyze);
        setStats(result);
      } catch (error) {
        logger.error('Text analysis failed', { context: 'ContentDialog', error: String(error) });
        setStats(null);
      } finally {
        setIsAnalyzing(false);
      }
    }, 500);

    return () => {
      if (analysisTimeoutRef.current) {
        clearTimeout(analysisTimeoutRef.current);
      }
    };
  }, [isMaximized, content, editableContent, mode, features?.textAnalysis]);

  // Close dialog on Escape key
  useEffect(() => {
    if (!visible) return;

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleCancel();
      }
    };

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [visible, hasChanges]);

  // Cleanup TTS on unmount
  useEffect(() => {
    return () => {
      tts.stop();
    };
  }, []);

  const handleContentChange = (text: string) => {
    setEditableContent(text);
    setHasChanges(text !== content);
  };

  const handleSave = () => {
    if (hasChanges && onSave) {
      onSave(editableContent);
    }
    onClose();
  };

  const handleCancel = () => {
    if (hasChanges) {
      setEditableContent(content);
      setHasChanges(false);
    }
    tts.stop();
    onClose();
  };

  // TTS handlers
  const handleTTSToggle = useCallback(() => {
    const textToPlay = mode === 'read' ? content : editableContent;

    if (tts.isSpeaking) {
      tts.stop();
      setTtsText(null);
    } else {
      setTtsText(textToPlay);
      tts.speak(textToPlay, { lang: 'de-DE' });
    }
  }, [mode, content, editableContent, tts]);

  // Synonym handlers
  const handleSynonymRequest = useCallback(async (word: string) => {
    if (isLoadingSynonyms) return;

    const cachedSynonyms = synonymCache[word.toLowerCase()];
    if (cachedSynonyms) {
      if (!isMaximized) {
        setSynonymPopup({
          visible: true,
          word,
          suggestions: cachedSynonyms.suggestions,
          contextExplanation: cachedSynonyms.contextExplanation
        });
      }
      return;
    }

    setIsLoadingSynonyms(true);
    setLoadingSynonymWord(word);

    try {
      const textToAnalyze = mode === 'read' ? content : editableContent;
      const model = getSelectedModel('generate-synonyms');
      const bookId = getActiveBookId() || undefined;
      const response = await fetchSynonyms(textToAnalyze, word, { model, bookId });

      // Cache in book data
      await updateData(prev => ({
        ...prev,
        book: {
          ...prev.book,
          synonyms: {
            ...(prev.book.synonyms ?? {}),
            [word.toLowerCase()]: {
              suggestions: response.suggestions,
              contextExplanation: response.contextExplanation
            }
          }
        }
      }));

      if (response.quotaInfo) {
        toast.successWithQuota(
          t('contentDialog.synonyms.generated', 'Synonyms generated'),
          response.quotaInfo
        );
      }

      if (!isMaximized) {
        setSynonymPopup({
          visible: true,
          word,
          suggestions: response.suggestions,
          contextExplanation: response.contextExplanation
        });
      }
    } catch (error) {
      logger.error('Synonym request failed', { context: 'ContentDialog', error: String(error) });
      toast.error(t('contentDialog.synonyms.error', 'Failed to load synonyms'));
    } finally {
      setIsLoadingSynonyms(false);
      setLoadingSynonymWord(null);
    }
  }, [isLoadingSynonyms, synonymCache, isMaximized, mode, content, editableContent, getActiveBookId, updateData, toast, t]);

  const handleWordClick = useCallback((word: string) => {
    if (synonymPopup.visible) {
      setSynonymPopup({ visible: false, word: '', suggestions: [] });
    }
    setActiveHighlight(word === activeHighlight ? null : word);
    // Clear phrase and dialogue highlight when word is clicked
    if (word) {
      setActivePhrase(null);
      setIsDialogueHighlightActive(false);
    }
  }, [activeHighlight, synonymPopup.visible]);

  const handlePhraseClick = useCallback((phrase: string) => {
    if (synonymPopup.visible) {
      setSynonymPopup({ visible: false, word: '', suggestions: [] });
    }
    setActivePhrase(phrase === activePhrase ? null : phrase);
    // Clear word and dialogue highlight when phrase is clicked
    if (phrase) {
      setActiveHighlight(null);
      setIsDialogueHighlightActive(false);
    }
  }, [activePhrase, synonymPopup.visible]);

  const handleToggleDialogueHighlight = useCallback(() => {
    setIsDialogueHighlightActive(prev => {
      if (!prev) {
        // Activating dialogue highlight: clear other highlights
        setActiveHighlight(null);
        setActivePhrase(null);
      }
      return !prev;
    });
  }, []);

  const handleSynonymCopy = useCallback(async (synonym: string) => {
    try {
      await navigator.clipboard.writeText(synonym);
      toast.success(t('common.copied', 'Copied!'));
    } catch (error) {
      logger.error('Copy failed', { context: 'ContentDialog', error: String(error) });
    }
  }, [toast, t]);

  const handleSynonymReplace = useCallback((synonym: string, originalWord?: string) => {
    const wordToReplace = originalWord || synonymPopup.word;
    if (!wordToReplace || mode === 'read') return;

    const regex = new RegExp(`\\b${wordToReplace.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    const newContent = editableContent.replace(regex, (match) => {
      // Preserve case
      if (match === match.toUpperCase() && match.length > 1) {
        return synonym.toUpperCase();
      }
      if (match[0] === match[0].toUpperCase()) {
        return synonym.charAt(0).toUpperCase() + synonym.slice(1);
      }
      return synonym;
    });

    if (newContent !== editableContent) {
      setEditableContent(newContent);
      setHasChanges(true);
      toast.success(t('contentDialog.synonyms.replaced', 'Word replaced'));
    }

    setSynonymPopup({ visible: false, word: '', suggestions: [] });
    setActiveHighlight(null);
  }, [synonymPopup.word, editableContent, mode, toast, t]);

  if (!visible || !mounted) return null;

  const textToPlay = mode === 'read' ? content : editableContent;
  const contentTooLarge = textToPlay.length >= TTS_CONTENT_LIMIT;
  const shouldShowTTS = features?.tts !== false && textToPlay.trim().length > 0 && !contentTooLarge;

  const renderHeader = () => {
    return (
      <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-highlight/50">
        <div className="flex items-center flex-1 gap-3">
          {mode === 'read' ? (
            <FileText className="w-6 h-6 text-indigo-500" />
          ) : (
            <FileEdit className="w-6 h-6 text-indigo-500" />
          )}
          <div className="flex-1">
            <h2 id="content-dialog-title" className="text-lg font-semibold text-text-primary">
              {title}
            </h2>
            <p className="text-sm text-text-secondary mt-0.5">
              {mode === 'read'
                ? t('contentDialog.readMode', 'Read Mode')
                : t('contentDialog.writeMode', 'Edit Mode')
              }
              {' · '}
              {countWords(mode === 'read' ? content : editableContent).toLocaleString()}{' '}
              {t('contentDialog.words', 'words')}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {/* TTS Button */}
          {shouldShowTTS && tts.isSupported && (
            <RichTooltip content={tts.isSpeaking ? t('contentDialog.stopTTS', 'Stop') : t('contentDialog.playTTS', 'Play')} size="compact">
              <button
                type="button"
                onClick={handleTTSToggle}
                className={`
                  p-2 rounded-md border transition-all
                  ${tts.isSpeaking
                    ? 'bg-green-500/10 border-green-500'
                    : 'bg-panel border-border hover:bg-highlight-hover'
                  }
                `}
                aria-label={tts.isSpeaking ? 'Stop text-to-speech' : 'Play with text-to-speech'}
              >
                {tts.isSpeaking ? (
                  <VolumeX className="w-5 h-5 text-green-600" />
                ) : (
                  <Volume2 className="w-5 h-5 text-indigo-600" />
                )}
              </button>
            </RichTooltip>
          )}

          {/* Mobile: Analyse-Sheet-Button (only when stats panel would be shown) */}
          {isMobile && isMaximized && (stats || onGenerateCritique) && (
            <RichTooltip content={t('contentDialog.analyse', 'Analyse')} size="compact">
              <button
                type="button"
                onClick={() => {
                  setIsSheetOpen(true);
                  setMobileSnap(0.65);
                }}
                className="p-2 rounded-md bg-panel border border-border hover:bg-highlight-hover hover:border-indigo-500 transition-colors"
                aria-label="Open text analysis"
              >
                <BarChart2 className="w-5 h-5 text-indigo-600" />
              </button>
            </RichTooltip>
          )}

          {/* Desktop: Maximize/Minimize Button */}
          {!isMobile && (
            <RichTooltip content={isMaximized ? t('contentDialog.minimize', 'Minimize') : t('contentDialog.maximize', 'Maximize')} size="compact">
              <button
                type="button"
                onClick={() => {
                  setIsMaximized(!isMaximized);
                  if (!isMaximized) {
                    setActiveHighlight(null);
                  }
                }}
                className="p-2 rounded-md bg-panel border border-border hover:bg-highlight-hover hover:border-indigo-500 transition-colors"
                aria-label={isMaximized ? 'Minimize dialog' : 'Maximize dialog'}
              >
                {isMaximized ? (
                  <Minimize2 className="w-5 h-5 text-indigo-600" />
                ) : (
                  <Maximize2 className="w-5 h-5 text-indigo-600" />
                )}
              </button>
            </RichTooltip>
          )}

          {/* Generic header actions */}
          {headerActions && headerActions.length > 0 && headerActions.map((action) => {
            const ActionIcon = action.icon;
            const btn = (
              <button
                key={action.id}
                type="button"
                onClick={action.onClick}
                disabled={action.disabled}
                className={`
                  p-2 rounded-md border transition-all
                  ${action.disabled
                    ? 'bg-highlight border-border cursor-not-allowed opacity-50'
                    : 'bg-panel border-border hover:bg-highlight-hover hover:border-blue-500'
                  }
                `}
                aria-label={action.ariaLabel || action.title || `Action ${action.id}`}
                aria-disabled={action.disabled}
              >
                <ActionIcon className={`w-5 h-5 ${action.disabled ? 'text-text-muted' : 'text-indigo-600'}`} />
              </button>
            );
            return action.title ? (
              <RichTooltip key={action.id} content={action.title} size="compact">{btn}</RichTooltip>
            ) : (
              btn
            );
          })}

          {(onNavigatePrev || onNavigateNext) && (
            <>
              <IconButton
                onClick={onNavigatePrev}
                disabled={!canNavigatePrev}
                size="sm"
                styleMode="outline"
                rounded="full"
                tooltip={prevSectionName ?? t('common.previous', 'Previous')}
              >
                <ChevronLeft className="w-4 h-4" />
              </IconButton>
              <IconButton
                onClick={onNavigateNext}
                disabled={!canNavigateNext}
                size="sm"
                styleMode="outline"
                rounded="full"
                tooltip={nextSectionName ?? t('common.next', 'Next')}
              >
                <ChevronRight className="w-4 h-4" />
              </IconButton>
            </>
          )}

          <RichTooltip content="Close" size="compact">
            <button
              type="button"
              onClick={handleCancel}
              className="p-2 rounded-md bg-panel hover:bg-highlight-hover transition-colors"
              aria-label="Close dialog"
            >
              <X className="w-6 h-6 text-text-muted" />
            </button>
          </RichTooltip>
        </div>
      </div>
    );
  };

  const renderContent = () => {
    // Determine which highlighting mode is active
    const hasAnyHighlight = activeHighlight || activePhrase || isDialogueHighlightActive;

    // Text area for edit mode (write)
    const textArea = mode === 'write' && (
      <HighlightedContentEditable
        value={editableContent}
        onChange={handleContentChange}
        highlightWord={activeHighlight || undefined}
        highlightPhrase={activePhrase || undefined}
        highlightDialogues={isDialogueHighlightActive}
        highlightColor={activePhrase ? 'orange' : 'yellow'}
        placeholder={t('contentDialog.writePlaceholder', 'Enter content...')}
        minHeight="200px"
        className="h-full"
      />
    );

    // Text display for read mode
    const textDisplay = mode === 'read' && (
      features?.renderMarkdown ? (
        <MarkdownRenderer content={content} />
      ) : hasAnyHighlight ? (
        <HighlightedText
          text={content}
          highlightWord={activeHighlight || undefined}
          highlightPhrase={activePhrase || undefined}
          highlightDialogues={isDialogueHighlightActive}
          highlightColor={activePhrase ? 'orange' : 'yellow'}
          className="text-base leading-relaxed text-text-primary"
        />
      ) : (
        <p className="text-base leading-relaxed text-text-primary whitespace-pre-wrap">
          {content}
        </p>
      )
    );

    // Non-maximized layout: simple content area with optional popup
    if (!isMaximized) {
      return (
        <div className="flex-1 p-6 bg-panel overflow-y-auto relative">
          {textArea || textDisplay}

          {/* Synonym popup - only shown in non-maximized mode */}
          {synonymPopup.visible && (
            <div className="absolute top-4 right-4 z-50">
              <SynonymPopup
                word={synonymPopup.word}
                suggestions={synonymPopup.suggestions}
                contextExplanation={synonymPopup.contextExplanation}
                visible={synonymPopup.visible}
                onReplace={handleSynonymReplace}
                onCopy={handleSynonymCopy}
                onClose={() => setSynonymPopup({ visible: false, word: '', suggestions: [] })}
              />
            </div>
          )}
        </div>
      );
    }

    // Mobile maximized: text fullscreen + TextStatsPanel as vaul bottom sheet
    if (isMobile) {
      const hasStatsPanel = !!(stats || onGenerateCritique);
      return (
        <Drawer.Root
          open={isSheetOpen}
          onOpenChange={(open) => {
            setIsSheetOpen(open);
            if (!open) setMobileSnap('120px');
          }}
          snapPoints={[...MOBILE_SNAP_POINTS]}
          activeSnapPoint={mobileSnap}
          setActiveSnapPoint={setMobileSnap}
          modal={false}
          dismissible={true}
          autoFocus={true}
        >
          {/* Text content fills the flex-1 area from the outer dialog shell */}
          <div className="flex-1 overflow-y-auto p-6 bg-panel" style={{ paddingBottom: hasStatsPanel ? '6rem' : undefined }}>
            {textArea || textDisplay}
          </div>

          {hasStatsPanel && (
            <Drawer.Portal>
              <Drawer.Content className="fixed bottom-0 inset-x-0 z-[10001] flex flex-col bg-panel border-t border-border rounded-t-xl shadow-2xl h-full max-h-[92vh]">
                <Drawer.Title style={{ position: 'absolute', width: 1, height: 1, padding: 0, margin: -1, overflow: 'hidden', clip: 'rect(0,0,0,0)', whiteSpace: 'nowrap', border: 0 }}>
                  {t('contentDialog.textAnalysis', 'Text Analysis')}
                </Drawer.Title>
                <Drawer.Description style={{ position: 'absolute', width: 1, height: 1, padding: 0, margin: -1, overflow: 'hidden', clip: 'rect(0,0,0,0)', whiteSpace: 'nowrap', border: 0 }}>
                  {title}
                </Drawer.Description>

                {/* Drag handle + close button */}
                <div className="shrink-0 flex items-center justify-between px-3 pt-2 pb-1">
                  <div className="w-6" />
                  <div className="w-12 h-1.5 rounded-full bg-border" />
                  <button
                    type="button"
                    onClick={() => { setIsSheetOpen(false); setMobileSnap('120px'); }}
                    className="p-1 rounded-md hover:bg-highlight-hover transition-colors"
                    aria-label="Close analysis panel"
                  >
                    <X className="w-4 h-4 text-text-muted" />
                  </button>
                </div>

                {/* Sheet body — paddingBottom trick from PDFViewerModal enables vaul inner scroll */}
                <div
                  className="flex-1 min-h-0 overflow-y-auto overscroll-contain"
                  style={{ paddingBottom: `calc(92vh - ${snapToCssHeight(mobileSnap)} + 80px)` }}
                >
                  {(stats || onGenerateCritique) && (
                    <TextStatsPanel
                      stats={stats || { wordRepetitions: [], weakVerbs: [], fillerWords: [], sentenceLength: { tooLong: 0, tooShort: 0, total: 0, averageLength: 0 }, dialogues: { count: 0, percentage: 0 } }}
                      activeWord={activeHighlight}
                      onWordClick={handleWordClick}
                      onSynonymRequest={handleSynonymRequest}
                      isLoadingSynonyms={isLoadingSynonyms}
                      loadingSynonymWord={loadingSynonymWord || undefined}
                      synonymCache={synonymCache as Record<string, CachedSynonyms>}
                      onSynonymReplace={handleSynonymReplace}
                      onSynonymCopy={handleSynonymCopy}
                      isWriteMode={mode === 'write'}
                      critiqueCategories={critiqueCategories}
                      activePhrase={activePhrase}
                      onPhraseClick={handlePhraseClick}
                      onRewriteCategory={onRewriteCategory}
                      rewritingCategoryId={rewritingCategoryId}
                      onGenerateCritique={onGenerateCritique}
                      isGeneratingCritique={isGeneratingCritique}
                      critiqueUseCase={critiqueUseCase}
                      isDialogueHighlightActive={isDialogueHighlightActive}
                      onToggleDialogueHighlight={handleToggleDialogueHighlight}
                      style={{ width: '100%', minWidth: 0, borderLeft: 'none', overflowY: 'visible', height: 'auto', flexShrink: 0 }}
                    />
                  )}
                </div>
              </Drawer.Content>
            </Drawer.Portal>
          )}
        </Drawer.Root>
      );
    }

    // Maximized layout: side-by-side with stats panel
    return (
      <div className="flex-1 flex flex-row bg-panel overflow-hidden">
        {/* Main content area */}
        <div className="flex-1 p-6 overflow-y-auto relative">
          {textArea || textDisplay}
        </div>

        {/* Stats panel - shown when stats available OR when critique generation is available */}
        {(stats || onGenerateCritique) && (
          <TextStatsPanel
            stats={stats || { wordRepetitions: [], weakVerbs: [], fillerWords: [], sentenceLength: { tooLong: 0, tooShort: 0, total: 0, averageLength: 0 }, dialogues: { count: 0, percentage: 0 } }}
            activeWord={activeHighlight}
            onWordClick={handleWordClick}
            onSynonymRequest={handleSynonymRequest}
            isLoadingSynonyms={isLoadingSynonyms}
            loadingSynonymWord={loadingSynonymWord || undefined}
            synonymCache={synonymCache as Record<string, CachedSynonyms>}
            onSynonymReplace={handleSynonymReplace}
            onSynonymCopy={handleSynonymCopy}
            isWriteMode={mode === 'write'}
            critiqueCategories={critiqueCategories}
            activePhrase={activePhrase}
            onPhraseClick={handlePhraseClick}
            onRewriteCategory={onRewriteCategory}
            rewritingCategoryId={rewritingCategoryId}
            onGenerateCritique={onGenerateCritique}
            isGeneratingCritique={isGeneratingCritique}
            critiqueUseCase={critiqueUseCase}
            isDialogueHighlightActive={isDialogueHighlightActive}
            onToggleDialogueHighlight={handleToggleDialogueHighlight}
          />
        )}

        {/* Loading indicator for stats analysis */}
        {isAnalyzing && !stats && (
          <div className="w-80 min-w-[320px] bg-highlight/50 border-l border-border flex items-center justify-center">
            <div className="text-center">
              <Loader2 className="w-8 h-8 animate-spin text-indigo-600 mx-auto mb-2" />
              <p className="text-sm text-text-muted">
                {t('contentDialog.analyzing', 'Analyzing text...')}
              </p>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderFooter = () => (
    <div className="flex items-center justify-between px-6 py-4 border-t border-border bg-highlight/50">
      <div className="flex-1">
        {mode === 'write' && config?.aiRewriteEnabled && (
          <button
            type="button"
            onClick={onAiRewrite}
            className="flex items-center gap-2 px-4 py-2 rounded-md border border-amber-500 text-amber-500 hover:bg-amber-500/10 transition-colors"
          >
            <Wand2 className="w-4 h-4" />
            <span className="text-sm font-medium">
              {t('contentDialog.aiRewrite', 'AI Rewrite')}
            </span>
          </button>
        )}
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handleCancel}
          className="px-5 py-2.5 rounded-md bg-panel border border-border text-text-secondary hover:bg-highlight-hover transition-colors"
        >
          <span className="text-base font-medium">
            {t('common.cancel', 'Cancel')}
          </span>
        </button>

        {mode === 'write' && (
          <button
            type="button"
            onClick={handleSave}
            disabled={!hasChanges}
            className={`
              flex items-center gap-2 px-5 py-2.5 rounded-md transition-colors
              ${hasChanges
                ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                : 'bg-highlight text-text-muted cursor-not-allowed'
              }
            `}
          >
            <Check className="w-4 h-4" />
            <span className="text-base font-semibold">
              {t('common.save', 'Save')}
            </span>
          </button>
        )}
      </div>
    </div>
  );

  // Mobile + maximized: fixed fullscreen shell, vaul handles its own portal for the sheet
  if (isMobile && isMaximized) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="content-dialog-title"
        className="fixed inset-0 z-[9999] bg-panel flex flex-col"
      >
        {renderHeader()}
        {renderContent()}
        {renderFooter()}
      </div>
    );
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="content-dialog-title"
      className={`fixed inset-0 bg-black/50 backdrop-blur-sm z-[9999] flex items-center justify-center${isMaximized ? '' : ' p-4'}`}
      onClick={handleCancel}
    >
      {/* Modal Dialog */}
      <div
        className={`
          bg-panel shadow-2xl flex flex-col overflow-hidden transition-all duration-200
          ${isMaximized
            ? 'w-screen h-screen max-w-none rounded-none'
            : 'w-full max-w-4xl h-[90vh] rounded-xl'
          }
        `}
        onClick={(e) => e.stopPropagation()}
      >
        {renderHeader()}
        {renderContent()}
        {renderFooter()}
      </div>
    </div>,
    document.body
  );
};

export default ContentDialog;
