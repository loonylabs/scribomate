'use client';

import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Copy,
  Check,
  Sparkles,
  Loader2,
  Save,
  FileText,
  Type,
  MessageSquare,
  Hash,
  Megaphone,
} from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import { RichTooltip } from '@/components/shared/RichTooltip';
import type { SocialOverlayMetadata } from '@/types/series.types';

interface Props {
  platform: 'tiktok' | 'instagram';
  data: SocialOverlayMetadata | undefined;
  onChange: (data: SocialOverlayMetadata) => void;
  isGenerating: boolean;
  isDirty: boolean;
  onGenerate: () => void;
  onSave: () => void;
}

interface CopyState {
  overlayHook: boolean;
  overlayCta: boolean;
  caption: boolean;
  hashtags: boolean;
}

const HOOK_MAX = 80;
const CTA_MAX = 60;
const CAPTION_MAX = 150;
const HASHTAGS_MAX = 5;

export function SeoSocialTab({ platform, data, onChange, isGenerating, isDirty, onGenerate, onSave }: Props) {
  const { t } = useTranslation();
  const [copyState, setCopyState] = useState<CopyState>({
    overlayHook: false,
    overlayCta: false,
    caption: false,
    hashtags: false,
  });

  const platformLabel = platform === 'tiktok'
    ? t('seo.tabs.tiktok', 'TikTok')
    : t('seo.tabs.instagram', 'Instagram');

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

  const update = useCallback((patch: Partial<SocialOverlayMetadata>) => {
    if (!data) return;
    onChange({ ...data, ...patch });
  }, [data, onChange]);

  const handleHashtagsChange = useCallback((value: string) => {
    // Normalize whitespace after a `#` first — otherwise "# bedtime" would
    // split into ['#', 'bedtime'] and end up as ['##', '#bedtime'].
    const normalized = value.replace(/#\s+/g, '#');
    const tags = normalized
      .split(/[,\s]+/)
      .map((h) => h.trim())
      .filter((h) => h.length > 0)
      .map((h) => (h.startsWith('#') ? h : `#${h}`))
      .filter((h) => h.length > 1) // drop bare '#' that would slip through
      .slice(0, HASHTAGS_MAX);
    update({ hashtags: tags.length > 0 ? tags : undefined });
  }, [update]);

  if (!data) {
    return (
      <div className="text-center py-12">
        <FileText className="h-12 w-12 text-text-muted mx-auto mb-3" />
        <h3 className="font-semibold text-text-primary">
          {t('seo.social.empty', 'No {{platform}} metadata yet', { platform: platformLabel })}
        </h3>
        <p className="text-sm text-text-muted mt-1 mb-4">
          {platform === 'tiktok'
            ? t('seo.tabs.platformHint.tiktok', 'TikTok-Untertitel + kurze Caption + 3–5 Hashtags. Empfohlen 2026: 3–5 Hashtags.')
            : t('seo.tabs.platformHint.instagram', 'Instagram-Reel-Untertitel + kurze Caption + bis 5 Hashtags. Hartlimit 5 seit Dez. 2025.')}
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
              {t('seo.social.generate', 'Generate {{platform}} metadata', { platform: platformLabel })}
            </>
          )}
        </Button>
      </div>
    );
  }

  const hashtagCharCount = (data.hashtags ?? []).join(' ').length;

  return (
    <div className="space-y-4">
      {/* Platform-context hint banner */}
      <div className="rounded-lg border border-border bg-highlight/30 px-3 py-2 text-xs text-text-secondary">
        {platform === 'tiktok'
          ? t('seo.tabs.platformHint.tiktok', 'TikTok-Untertitel + kurze Caption + 3–5 Hashtags. Empfohlen 2026: 3–5 Hashtags.')
          : t('seo.tabs.platformHint.instagram', 'Instagram-Reel-Untertitel + kurze Caption + bis 5 Hashtags. Hartlimit 5 seit Dez. 2025.')}
      </div>

      {/* Overlay Hook (Videountertitel 1) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-1.5 text-sm font-medium text-text-primary">
            <Type className="w-4 h-4 text-violet-500" />
            {t('seo.social.overlayHook', 'Videountertitel — Hook')}
            <span className="text-xs text-text-muted">({data.overlayHook.length}/{HOOK_MAX})</span>
          </label>
          <RichTooltip content={t('common.copy', 'Copy')} size="compact">
            <button
              onClick={() => handleCopy('overlayHook', data.overlayHook)}
              className="p-1 rounded hover:bg-highlight-hover transition-colors"
            >
              {copyState.overlayHook ? (
                <Check className="w-4 h-4 text-green-500" />
              ) : (
                <Copy className="w-4 h-4 text-text-muted" />
              )}
            </button>
          </RichTooltip>
        </div>
        <input
          type="text"
          value={data.overlayHook}
          onChange={(e) => update({ overlayHook: e.target.value.slice(0, HOOK_MAX) })}
          className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500"
          placeholder={t('seo.social.overlayHookPlaceholder', 'Hook-Text der IM Video erscheint')}
        />
        <p className="text-xs text-text-muted">
          {t('seo.social.overlayHookHint', 'Wird als Texteinblendung IM Video gerendert (du fügst ihn manuell in CapCut/InShot ein).')}
        </p>
      </div>

      {/* Overlay CTA (Videountertitel 2) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-1.5 text-sm font-medium text-text-primary">
            <Megaphone className="w-4 h-4 text-violet-500" />
            {t('seo.social.overlayCta', 'Videountertitel — CTA')}
            <span className="text-xs text-text-muted">({data.overlayCta.length}/{CTA_MAX})</span>
          </label>
          <RichTooltip content={t('common.copy', 'Copy')} size="compact">
            <button
              onClick={() => handleCopy('overlayCta', data.overlayCta)}
              className="p-1 rounded hover:bg-highlight-hover transition-colors"
            >
              {copyState.overlayCta ? (
                <Check className="w-4 h-4 text-green-500" />
              ) : (
                <Copy className="w-4 h-4 text-text-muted" />
              )}
            </button>
          </RichTooltip>
        </div>
        <input
          type="text"
          value={data.overlayCta}
          onChange={(e) => update({ overlayCta: e.target.value.slice(0, CTA_MAX) })}
          className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500"
          placeholder={
            platform === 'tiktok'
              ? t('seo.social.overlayCtaPlaceholderTiktok', 'z.B. ganzes Hörspiel auf scribomate.ai')
              : t('seo.social.overlayCtaPlaceholderInstagram', 'z.B. Ganzes Hörspiel im Link in Bio')
          }
        />
      </div>

      {/* Caption */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-1.5 text-sm font-medium text-text-primary">
            <MessageSquare className="w-4 h-4 text-violet-500" />
            {t('seo.social.caption', 'Videobeschreibung')}
            <span className="text-xs text-text-muted">({data.caption.length}/{CAPTION_MAX})</span>
          </label>
          <RichTooltip content={t('common.copy', 'Copy')} size="compact">
            <button
              onClick={() => handleCopy('caption', data.caption)}
              className="p-1 rounded hover:bg-highlight-hover transition-colors"
            >
              {copyState.caption ? (
                <Check className="w-4 h-4 text-green-500" />
              ) : (
                <Copy className="w-4 h-4 text-text-muted" />
              )}
            </button>
          </RichTooltip>
        </div>
        <textarea
          value={data.caption}
          onChange={(e) => update({ caption: e.target.value.slice(0, CAPTION_MAX) })}
          rows={3}
          className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500 resize-y"
          placeholder={t('seo.social.captionPlaceholder', 'Kurze Beschreibung unter dem Video, ~100 Zeichen')}
        />
      </div>

      {/* Hashtags */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-1.5 text-sm font-medium text-text-primary">
            <Hash className="w-4 h-4 text-violet-500" />
            {t('seo.social.hashtags', 'Hashtags')}
            <span className="text-xs text-text-muted">
              ({(data.hashtags ?? []).length}/{HASHTAGS_MAX} · {hashtagCharCount} chars)
            </span>
          </label>
          <RichTooltip content={t('common.copy', 'Copy')} size="compact">
            <button
              onClick={() => handleCopy('hashtags', (data.hashtags ?? []).join(' '))}
              className="p-1 rounded hover:bg-highlight-hover transition-colors"
              disabled={!data.hashtags?.length}
            >
              {copyState.hashtags ? (
                <Check className="w-4 h-4 text-green-500" />
              ) : (
                <Copy className="w-4 h-4 text-text-muted" />
              )}
            </button>
          </RichTooltip>
        </div>
        <input
          type="text"
          value={(data.hashtags ?? []).join(' ')}
          onChange={(e) => handleHashtagsChange(e.target.value)}
          className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500"
          placeholder={t('seo.social.hashtagsPlaceholder', '#hörspielkinder #gutenachtgeschichte ...')}
        />
        {!!data.hashtags?.length && (
          <div className="flex flex-wrap gap-1.5 mt-2">
            {data.hashtags.map((tag, i) => (
              <span
                key={i}
                className="px-2 py-0.5 text-xs bg-violet-500/10 text-violet-600 dark:text-violet-400 rounded-full"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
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
              {t('seo.social.regenerate', 'Regenerate {{platform}}', { platform: platformLabel })}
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
