/**
 * WhiteboardSidepanel Component
 *
 * Matches the old React Native frontend layout:
 * - Tab header with "Story Context" title
 * - Card-based sections with rounded borders and shadow
 * - Sections: Readiness
 * - Privacy controls at bottom (sticky)
 */

import React from 'react';
import { Lightbulb, CheckCircle2, Shield, Trash2, RefreshCw, ChevronDown, ChevronUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ReadinessIndicator } from './ReadinessIndicator';
import { cn } from '@/lib/utils';

interface WhiteboardSidepanelProps {
  // Readiness
  readinessScore: number;
  onExtract: () => void;
  isExtracting?: boolean;

  // Privacy controls
  onDeleteConversation: () => void;
  onStartOver: () => void;
  isDeleting?: boolean;
}

interface SectionCardProps {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
  defaultExpanded?: boolean;
}

function SectionCard({ icon, title, children, defaultExpanded = true }: SectionCardProps) {
  const [isExpanded, setIsExpanded] = React.useState(defaultExpanded);

  return (
    <div className="rounded-xl border border-border bg-panel overflow-hidden shadow-sm">
      {/* Collapsible Header */}
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center justify-between p-3 cursor-pointer hover:bg-highlight border-b border-border/50 transition-colors"
      >
        <div className="flex items-center gap-3">
          {icon}
          <span className="text-sm font-semibold text-text-secondary">
            {title}
          </span>
        </div>
        {isExpanded ? (
          <ChevronUp size={20} className="text-text-muted" />
        ) : (
          <ChevronDown size={20} className="text-text-muted" />
        )}
      </button>

      {/* Content (conditionally rendered) */}
      {isExpanded && (
        <div className="bg-highlight/30">
          {children}
        </div>
      )}
    </div>
  );
}

export function WhiteboardSidepanel({
  readinessScore,
  onExtract,
  isExtracting = false,
  onDeleteConversation,
  onStartOver,
  isDeleting = false,
}: WhiteboardSidepanelProps) {
  const { t } = useTranslation();

  return (
    <div className="h-full flex flex-col">
      {/* Tab Header */}
      <div className="shrink-0 px-4 py-3 border-b-4 border-violet-500">
        <div className="flex items-center gap-2">
          <Lightbulb size={20} className="text-violet-500" />
          <span className="font-semibold text-text-primary">
            {t('whiteboard.tabs.context', 'Story Context')}
          </span>
        </div>
      </div>

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto min-h-0">
        <div className="p-4 space-y-3">
          {/* Readiness Card */}
          <SectionCard
            icon={<CheckCircle2 size={20} className="text-violet-500" />}
            title={t('whiteboard.readiness.title', 'Extraktionsbereitschaft')}
          >
            <ReadinessIndicator
              score={readinessScore}
              onExtract={onExtract}
              isExtracting={isExtracting}
            />
          </SectionCard>

          {/* Privacy Controls Card */}
          <SectionCard
            icon={<Shield size={20} className="text-violet-500" />}
            title={t('whiteboard.sidepanel.privacy', 'Datenschutz')}
            defaultExpanded={true}
          >
            <div className="p-4 space-y-3">
              {/* Delete Conversation Button */}
              <button
                onClick={onDeleteConversation}
                disabled={isDeleting}
                className={cn(
                  'w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg',
                  'border border-red-300 dark:border-red-700',
                  'bg-panel',
                  'hover:bg-red-50 dark:hover:bg-red-900/20',
                  'transition-colors disabled:opacity-50 disabled:cursor-not-allowed'
                )}
              >
                <Trash2 size={16} className="text-red-600 dark:text-red-400" />
                <span className="text-sm font-medium text-red-600 dark:text-red-400">
                  {t('whiteboard.delete.button', 'Gespräch löschen')}
                </span>
              </button>

              {/* Start Over Button */}
              <button
                onClick={onStartOver}
                disabled={isDeleting}
                className={cn(
                  'w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg',
                  'border border-border',
                  'bg-panel',
                  'hover:bg-highlight-hover',
                  'transition-colors disabled:opacity-50 disabled:cursor-not-allowed'
                )}
              >
                <RefreshCw size={16} className="text-text-muted" />
                <span className="text-sm font-medium text-text-secondary">
                  {t('whiteboard.startOver.button', 'Start Over')}
                </span>
              </button>

              {/* Helper text */}
              <p className="text-xs text-text-muted text-center">
                {t('whiteboard.privacy.helper', 'Manage your conversation data')}
              </p>
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}

export default WhiteboardSidepanel;
