/**
 * JudyHelpActions — the generic, page-agnostic help actions.
 *
 * Extracted from JudyHelpMenu so the same actions (disable tips, contact
 * support) can be reused at the foot of the reactive Mira FAQ view without
 * duplicating markup.
 */
'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Mail, BellOff } from 'lucide-react';

interface JudyHelpActionsProps {
  /** Disable Judy tips permanently. Omitted → the entry is hidden. */
  onDisableTips?: () => void;
}

export function JudyHelpActions({ onDisableTips }: JudyHelpActionsProps) {
  const { t } = useTranslation();

  return (
    <div className="space-y-2">
      {/* Disable Tips */}
      {onDisableTips && (
        <button
          onClick={onDisableTips}
          className="w-full text-left p-3 rounded-lg bg-highlight hover:bg-highlight-hover border border-border transition-colors"
        >
          <div className="flex items-center gap-2">
            <BellOff className="w-4 h-4 text-text-muted" />
            <span className="font-medium text-text-primary">
              {t('judy.help.disableTips.title', 'Tipps deaktivieren')}
            </span>
          </div>
          <div className="text-sm text-text-muted mt-1">
            {t('judy.help.disableTips.description', 'Judy zeigt keine Tipps mehr automatisch')}
          </div>
        </button>
      )}

      {/* Contact Support */}
      <button
        onClick={() => window.open('mailto:support@example.com', '_blank')}
        className="w-full text-left p-3 rounded-lg bg-highlight hover:bg-highlight-hover border border-border transition-colors"
      >
        <div className="flex items-center gap-2">
          <Mail className="w-4 h-4 text-text-muted" />
          <span className="font-medium text-text-primary">
            {t('judy.help.contactSupport.title')}
          </span>
        </div>
        <div className="text-sm text-text-muted mt-1">
          {t('judy.help.contactSupport.description')}
        </div>
      </button>
    </div>
  );
}

export default JudyHelpActions;
