'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Tv, Link2, Sparkles, Loader2 } from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import { SeoEnrichmentPanel } from '../SeoEnrichmentPanel';

interface Props {
  bookId: string;
  channelName: string;
  onChannelNameChange: (value: string) => void;
  footerText: string;
  onFooterTextChange: (value: string) => void;
  isGeneratingAll: boolean;
  onGenerateAll: () => void;
}

export function SeoGeneralTab({
  bookId,
  channelName,
  onChannelNameChange,
  footerText,
  onFooterTextChange,
  isGeneratingAll,
  onGenerateAll,
}: Props) {
  const { t } = useTranslation();

  return (
    <div className="space-y-4">
      {/* Channel Name */}
      <div className="space-y-1.5">
        <label className="flex items-center gap-1.5 text-sm font-medium text-text-primary">
          <Tv className="w-4 h-4 text-violet-500" />
          {t('seo.channelName', 'Channel Name')}
        </label>
        <input
          type="text"
          value={channelName}
          onChange={(e) => onChannelNameChange(e.target.value)}
          className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500"
          placeholder={t('seo.channelNamePlaceholder', 'e.g. Scribomate Kids')}
        />
        <p className="text-xs text-text-muted">
          {t('seo.channelNameHint', 'Used in tags and description for brand SEO.')}
        </p>
      </div>

      {/* Description Footer (backlink) */}
      <div className="space-y-1.5">
        <label className="flex items-center gap-1.5 text-sm font-medium text-text-primary">
          <Link2 className="w-4 h-4 text-violet-500" />
          {t('seo.footerText', 'Description Footer')}
        </label>
        <textarea
          value={footerText}
          onChange={(e) => onFooterTextChange(e.target.value)}
          rows={2}
          className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500 resize-none"
          placeholder={t('seo.footerTextPlaceholder', 'e.g. Created with Scribomate — https://scribomate.ai')}
        />
        <p className="text-xs text-text-muted">
          {t('seo.footerTextHint', 'Appended to every generated YouTube description. Stored per language.')}
        </p>
      </div>

      {/* Keyword research panel */}
      <SeoEnrichmentPanel bookId={bookId} />

      {/* Generate-All */}
      <div className="pt-2 border-t border-border">
        <Button
          variant="cta"
          onClick={onGenerateAll}
          disabled={isGeneratingAll}
          className="w-full"
        >
          {isGeneratingAll ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              {t('seo.generatingAll', 'Generating all platforms...')}
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4 mr-2" />
              {t('seo.generateAll', 'Generate all platforms (YouTube + TikTok + Instagram)')}
            </>
          )}
        </Button>
        <p className="text-xs text-text-muted mt-2">
          {t('seo.generateAllHint', 'Triggers all three platforms in parallel. Each platform can also be (re-)generated from its own tab.')}
        </p>
      </div>
    </div>
  );
}
