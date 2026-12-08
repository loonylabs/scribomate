'use client';

import React, { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Copy,
  Check,
  Sparkles,
  Loader2,
  Save,
  Tag,
  FileText,
  Type,
  File,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import { cn } from '@/lib/utils';
import { RichTooltip } from '@/components/shared/RichTooltip';
import type { YoutubeSeoMetadata } from '@/types/series.types';
import { computeSeoScore, type SeoScoreResult } from './scoreUtils';

interface Props {
  data: YoutubeSeoMetadata | undefined;
  onChange: (data: YoutubeSeoMetadata) => void;
  isGenerating: boolean;
  isDirty: boolean;
  onGenerate: () => void;
  onSave: () => void;
}

interface CopyState {
  title: boolean;
  description: boolean;
  shortDescription: boolean;
  tags: boolean;
  videoFilename: boolean;
}

export function SeoYoutubeTab({ data, onChange, isGenerating, isDirty, onGenerate, onSave }: Props) {
  const { t } = useTranslation();
  const [copyState, setCopyState] = useState<CopyState>({
    title: false,
    description: false,
    shortDescription: false,
    tags: false,
    videoFilename: false,
  });

  const seoScore = useMemo(() => {
    if (!data) return null;
    return computeSeoScore(data.title, data.description, data.tags);
  }, [data]);

  const handleCopy = useCallback(async (field: keyof CopyState, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopyState((prev) => ({ ...prev, [field]: true }));
      setTimeout(() => {
        setCopyState((prev) => ({ ...prev, [field]: false }));
      }, 2000);
    } catch (error) {
      console.error('Failed to copy:', error);
    }
  }, []);

  const update = useCallback((patch: Partial<YoutubeSeoMetadata>) => {
    if (!data) return;
    onChange({ ...data, ...patch });
  }, [data, onChange]);

  const handleTagsChange = useCallback((tagsString: string) => {
    const tags = tagsString
      .split(',')
      .map((tag) => tag.trim())
      .filter((tag) => tag.length > 0);
    update({ tags });
  }, [update]);

  if (!data) {
    return (
      <div className="text-center py-12">
        <FileText className="h-12 w-12 text-text-muted mx-auto mb-3" />
        <h3 className="font-semibold text-text-primary">
          {t('seo.youtube.empty', 'No YouTube SEO yet')}
        </h3>
        <p className="text-sm text-text-muted mt-1 mb-4">
          {t('seo.youtube.generatePrompt', 'Generate optimized metadata for YouTube.')}
        </p>
        <Button variant="cta" onClick={onGenerate} disabled={isGenerating}>
          {isGenerating ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              {t('seo.generating', 'Generating...')}
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4 mr-2" />
              {t('seo.youtube.generate', 'Generate YouTube SEO')}
            </>
          )}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* SEO Score Panel */}
      {seoScore && <SeoScorePanel score={seoScore} />}

      {/* Title */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-1.5 text-sm font-medium text-text-primary">
            <Type className="w-4 h-4 text-violet-500" />
            {t('seo.title', 'Title')}
            <span className="text-xs text-text-muted">({data.title.length}/100)</span>
          </label>
          <RichTooltip content={t('common.copy', 'Copy')} size="compact">
            <button
              onClick={() => handleCopy('title', data.title)}
              className="p-1 rounded hover:bg-highlight-hover transition-colors"
            >
              {copyState.title ? (
                <Check className="w-4 h-4 text-green-500" />
              ) : (
                <Copy className="w-4 h-4 text-text-muted" />
              )}
            </button>
          </RichTooltip>
        </div>
        <input
          type="text"
          value={data.title}
          onChange={(e) => update({ title: e.target.value.slice(0, 100) })}
          className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500"
          placeholder={t('seo.titlePlaceholder', 'SEO-optimized video title')}
        />
      </div>

      {/* Description */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-1.5 text-sm font-medium text-text-primary">
            <FileText className="w-4 h-4 text-violet-500" />
            {t('seo.description', 'Description')}
            <span className="text-xs text-text-muted">({data.description.length}/5000)</span>
          </label>
          <RichTooltip content={t('common.copy', 'Copy')} size="compact">
            <button
              onClick={() => handleCopy('description', data.description)}
              className="p-1 rounded hover:bg-highlight-hover transition-colors"
            >
              {copyState.description ? (
                <Check className="w-4 h-4 text-green-500" />
              ) : (
                <Copy className="w-4 h-4 text-text-muted" />
              )}
            </button>
          </RichTooltip>
        </div>
        <textarea
          value={data.description}
          onChange={(e) => update({ description: e.target.value.slice(0, 5000) })}
          rows={5}
          className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500 resize-y min-h-[120px]"
          placeholder={t('seo.descriptionPlaceholder', 'YouTube video description with keywords and hashtags')}
        />
      </div>

      {/* Short Description */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-1.5 text-sm font-medium text-text-primary">
            <FileText className="w-4 h-4 text-emerald-500" />
            {t('seo.shortDescription', 'Short Description')}
            <span className="text-xs text-text-muted">({(data.shortDescription?.length ?? 0)}/160)</span>
            <span className="text-xs text-text-muted font-normal">— Google / CMS</span>
          </label>
          <RichTooltip content={t('common.copy', 'Copy')} size="compact">
            <button
              onClick={() => handleCopy('shortDescription', data.shortDescription ?? '')}
              className="p-1 rounded hover:bg-highlight-hover transition-colors"
              disabled={!data.shortDescription}
            >
              {copyState.shortDescription ? (
                <Check className="w-4 h-4 text-green-500" />
              ) : (
                <Copy className="w-4 h-4 text-text-muted" />
              )}
            </button>
          </RichTooltip>
        </div>
        <textarea
          value={data.shortDescription ?? ''}
          onChange={(e) => update({ shortDescription: e.target.value.slice(0, 160) })}
          rows={2}
          className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500 resize-none"
          placeholder={t('seo.shortDescriptionPlaceholder', 'Concise meta description for Google and CMS pages (max 160 chars)')}
        />
      </div>

      {/* Tags */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-1.5 text-sm font-medium text-text-primary">
            <Tag className="w-4 h-4 text-violet-500" />
            {t('seo.tags', 'Tags')}
            <span className="text-xs text-text-muted">({data.tags.length}/30)</span>
            <span className={cn(
              'text-xs',
              seoScore && seoScore.tagCharacters.used > 500
                ? 'text-red-500 font-medium'
                : 'text-text-muted'
            )}>
              &middot; {seoScore?.tagCharacters.used ?? 0}/500 chars
            </span>
          </label>
          <RichTooltip content={t('common.copy', 'Copy')} size="compact">
            <button
              onClick={() => handleCopy('tags', data.tags.join(', '))}
              className="p-1 rounded hover:bg-highlight-hover transition-colors"
            >
              {copyState.tags ? (
                <Check className="w-4 h-4 text-green-500" />
              ) : (
                <Copy className="w-4 h-4 text-text-muted" />
              )}
            </button>
          </RichTooltip>
        </div>
        <textarea
          value={data.tags.join(', ')}
          onChange={(e) => handleTagsChange(e.target.value)}
          rows={4}
          className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500 resize-y min-h-[80px]"
          placeholder={t('seo.tagsPlaceholder', 'Comma-separated tags: Audiobook, Kids Story, ...')}
        />
        <div className="flex flex-wrap gap-1.5 mt-2">
          {data.tags.slice(0, 15).map((tag, i) => (
            <span
              key={i}
              className="px-2 py-0.5 text-xs bg-violet-500/10 text-violet-600 dark:text-violet-400 rounded-full"
            >
              {tag}
            </span>
          ))}
          {data.tags.length > 15 && (
            <span className="px-2 py-0.5 text-xs text-text-muted">
              +{data.tags.length - 15} {t('common.more', 'more')}
            </span>
          )}
        </div>
      </div>

      {/* Filename */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-1.5 text-sm font-medium text-text-primary">
            <File className="w-4 h-4 text-violet-500" />
            {t('seo.filename', 'Video Filename')}
          </label>
          <RichTooltip content={t('common.copy', 'Copy')} size="compact">
            <button
              onClick={() => handleCopy('videoFilename', data.videoFilename)}
              className="p-1 rounded hover:bg-highlight-hover transition-colors"
            >
              {copyState.videoFilename ? (
                <Check className="w-4 h-4 text-green-500" />
              ) : (
                <Copy className="w-4 h-4 text-text-muted" />
              )}
            </button>
          </RichTooltip>
        </div>
        <input
          type="text"
          value={data.videoFilename}
          onChange={(e) => update({ videoFilename: e.target.value.slice(0, 200) })}
          className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary text-sm font-mono focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500"
          placeholder={t('seo.filenamePlaceholder', 'video-filename.mp4')}
        />
      </div>

      {/* Generated timestamp */}
      {data.generatedAt && (
        <p className="text-xs text-text-muted">
          {t('seo.generatedAt', 'Generated: {{date}}', { date: new Date(data.generatedAt).toLocaleString() })}
        </p>
      )}

      {/* Per-tab actions */}
      <div className="flex items-center justify-between gap-2 pt-2 border-t border-border">
        <Button variant="primary" onClick={onGenerate} disabled={isGenerating}>
          {isGenerating ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              {t('seo.regenerating', 'Regenerating...')}
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4 mr-2" />
              {t('seo.youtube.regenerate', 'Regenerate YouTube SEO')}
            </>
          )}
        </Button>
        <Button variant="cta" onClick={onSave} disabled={!isDirty}>
          <Save className="w-4 h-4 mr-2" />
          {t('common.save', 'Save')}
        </Button>
      </div>
    </div>
  );
}

function SeoScorePanel({ score }: { score: SeoScoreResult }) {
  const { t } = useTranslation();

  const scoreColor = score.totalScore >= 80
    ? 'text-green-500'
    : score.totalScore >= 50
      ? 'text-yellow-500'
      : 'text-red-500';

  const scoreBg = score.totalScore >= 80
    ? 'bg-green-500/10 border-green-500/20'
    : score.totalScore >= 50
      ? 'bg-yellow-500/10 border-yellow-500/20'
      : 'bg-red-500/10 border-red-500/20';

  const checks = [
    { label: t('seo.score.tagsInTitle', 'Tags in Title'),         detail: `${score.tagsInTitle.matched}/3+`,                              pass: score.tagsInTitle.pass,         points: score.tagsInTitle.score },
    { label: t('seo.score.tagsInDescription', 'Tags in Description'), detail: `${score.tagsInDescription.matched}/6+`,                    pass: score.tagsInDescription.pass,   points: score.tagsInDescription.score },
    { label: t('seo.score.tagsInBoth', 'Tags in Title & Description'), detail: `${score.tagsInBoth.matched}/3+ shared`,                   pass: score.tagsInBoth.pass,          points: score.tagsInBoth.score },
    { label: t('seo.score.tagCharacters', 'Tag Characters'),       detail: `${score.tagCharacters.used}/${score.tagCharacters.max}`,      pass: score.tagCharacters.pass,       points: score.tagCharacters.score },
    { label: t('seo.score.titleWordsInDesc', 'Title Words in Description'), detail: `${score.titleWordsInDescription.matched}/${score.titleWordsInDescription.total}`, pass: score.titleWordsInDescription.pass, points: score.titleWordsInDescription.score },
  ];

  return (
    <div className={cn('rounded-lg border p-3', scoreBg)}>
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm font-medium text-text-primary">
          {t('seo.score.title', 'TubeBuddy SEO Score')}
        </span>
        <span className={cn('text-lg font-bold', scoreColor)}>
          {score.totalScore}/{score.maxScore}
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
        {checks.map((check) => (
          <div key={check.label} className="flex items-center gap-2 text-xs">
            {check.pass ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-green-500 shrink-0" />
            ) : (
              <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
            )}
            <span className="text-text-secondary truncate">{check.label}</span>
            <span className="text-text-muted ml-auto shrink-0">
              {check.detail} ({check.points}/20)
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
