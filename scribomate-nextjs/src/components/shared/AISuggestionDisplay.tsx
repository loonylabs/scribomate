'use client';

import React from 'react';
import { Bot, X } from 'lucide-react';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { useTranslation } from 'react-i18next';
import { TitleSuggestion } from '@/lib/hooks/useAITitleGeneration';

interface AISuggestionDisplayProps {
  aiSuggestion: TitleSuggestion[] | string | null;
  isGeneratingTitle: boolean;
  applyAISuggestion: (suggestion: string) => void;
  clearSuggestion: () => void;
}

export const AISuggestionDisplay: React.FC<AISuggestionDisplayProps> = ({
  aiSuggestion,
  isGeneratingTitle,
  applyAISuggestion,
  clearSuggestion,
}) => {
  const { t } = useTranslation();

  if (!aiSuggestion && !isGeneratingTitle) return null;

  return (
    <div className="mt-2 p-3 bg-blue-50 dark:bg-blue-900/30 rounded-lg">
      {isGeneratingTitle ? (
        <p className="text-sm text-blue-800 dark:text-blue-200 mb-2 flex items-center gap-2">
          <Bot className="w-4 h-4 text-indigo-600 animate-pulse" />
          {t('bookManagement.aiGenerating', 'Generating AI Suggestions...')}
        </p>
      ) : (
        <>
          <div className="flex items-center justify-between mb-2">
            <p className="text-sm font-medium text-blue-800 dark:text-blue-200">
              {t('bookManagement.aiSuggestions', 'AI Suggestions:')}
            </p>
            <RichTooltip content={t('common.close', 'Close')} size="compact">
              <button
                onClick={clearSuggestion}
                className="p-1 hover:bg-blue-100 dark:hover:bg-blue-800 rounded transition-colors"
              >
                <X className="w-4 h-4 text-blue-600 dark:text-blue-300" />
              </button>
            </RichTooltip>
          </div>
          {/* If aiSuggestion is an array of title objects, display multiple suggestions */}
          {Array.isArray(aiSuggestion) && aiSuggestion.length > 0 ? (
            <div className="space-y-2">
              {aiSuggestion.map((suggestion, index) => (
                <div key={index} className="p-2 bg-panel rounded border border-border">
                  <p className="font-semibold text-text-primary">{suggestion.name}</p>
                  <p className="text-xs text-text-secondary mt-1">{suggestion.description}</p>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {suggestion.coreElements?.map((element, i) => (
                      <span key={i} className="text-xs bg-highlight text-text-primary px-2 py-1 rounded">
                        {element}
                      </span>
                    ))}
                  </div>
                  <div className="mt-2 flex gap-2">
                    <button
                      onClick={() => applyAISuggestion(suggestion.name)}
                      className="flex-1 py-1.5 px-3 text-xs bg-gradient-to-r from-blue-600 to-blue-700 text-white font-semibold rounded-lg hover:shadow-lg transition-all disabled:opacity-50"
                    >
                      {t('bookManagement.useSuggestion', 'Use')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            // If aiSuggestion is a single string (fallback)
            <div>
              <p className="text-sm text-blue-800 dark:text-blue-200 mb-2">
                {t('bookManagement.aiSuggestion', 'AI Suggestion:')} {String(aiSuggestion)}
              </p>
              <div className="flex gap-2">
                <button
                  onClick={() => applyAISuggestion(aiSuggestion as string)}
                  className="flex-1 py-1.5 px-3 text-sm bg-gradient-to-r from-blue-600 to-blue-700 text-white font-semibold rounded-lg hover:shadow-lg transition-all disabled:opacity-50"
                >
                  {t('bookManagement.useSuggestion', 'Use Suggestion')}
                </button>
                <button
                  onClick={clearSuggestion}
                  className="flex-1 py-1.5 px-3 text-sm bg-highlight text-text-secondary rounded-lg hover:bg-highlight-hover transition-colors"
                >
                  {t('bookManagement.discardSuggestion', 'Discard')}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default AISuggestionDisplay;
