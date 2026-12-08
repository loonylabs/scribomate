/**
 * Client component for the channel book detail page.
 * SEO-optimized description page with metadata, keywords, platform links, and CTA.
 * No section content is rendered — header back button handles navigation.
 *
 * @since Story cms04: Public Channel Pages
 * @updated Featured Book Preview: Redesigned from section content to SEO description page
 */

'use client';

import { useTranslation } from 'react-i18next';
import { PlatformLinks } from './PlatformLinks';
import { Button } from '@/components/design-system';
import { BookOpen, Layers } from 'lucide-react';

interface Props {
  channelName: string;
  channelEmoji: string;
  channelTitleKey: string;
  bookTitle: string;
  seoDescription: string | null;
  seoKeywords: string[] | null;
  locale: string;
  nativeLanguage: string;
  platformLinks: Partial<Record<'youtube' | 'spotify', string>>;
  genre?: string;
  audience?: string;
  sectionCount: number;
}

export function ChannelBookDetailClient({
  bookTitle,
  seoDescription,
  seoKeywords,
  locale,
  nativeLanguage,
  platformLinks,
  genre,
  audience,
  sectionCount,
}: Props) {
  const { t } = useTranslation();
  const languageLabel = locale === 'de' ? 'Deutsch' : 'English';
  const isTranslated = locale !== nativeLanguage;

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 sm:py-12">
      {/* Header */}
      <header className="mb-8">
        <div className="flex items-center gap-3 mb-4">
          <BookOpen className="w-8 h-8 text-accent-violet shrink-0" />
          <h1 className="text-3xl sm:text-4xl font-bold text-text-primary">
            {bookTitle}
          </h1>
        </div>

        {/* Metadata badges */}
        <div className="flex flex-wrap items-center gap-2 mb-6">
          {genre && (
            <span className="px-3 py-1 text-sm rounded-lg bg-panel border border-border text-text-secondary">
              {genre}
            </span>
          )}
          {audience && (
            <span className="px-3 py-1 text-sm rounded-lg bg-panel border border-border text-text-secondary">
              {audience}
            </span>
          )}
          <span className="px-3 py-1 text-sm rounded-lg bg-panel border border-border text-text-secondary">
            {languageLabel}
          </span>
          {isTranslated && (
            <span className="px-3 py-1 text-xs rounded-lg bg-accent-violet/10 border border-accent-violet/20 text-accent-violet">
              {t('channels.translated', 'Translated')}
            </span>
          )}
          {sectionCount > 0 && (
            <span className="flex items-center gap-1 px-3 py-1 text-sm rounded-lg bg-panel border border-border text-text-secondary">
              <Layers className="w-3.5 h-3.5" />
              {sectionCount} {t('channels.sections', 'Sections')}
            </span>
          )}
        </div>
      </header>

      {/* Description */}
      {seoDescription && (
        <section className="mb-8">
          <h2 className="text-lg font-semibold text-text-primary mb-3">
            {t('channels.description', 'About this story')}
          </h2>
          <p className="text-text-secondary leading-relaxed text-base">
            {seoDescription}
          </p>
        </section>
      )}

      {/* Keywords */}
      {seoKeywords && seoKeywords.length > 0 && (
        <section className="mb-8">
          <h2 className="text-lg font-semibold text-text-primary mb-3">
            {t('channels.keywords', 'Topics')}
          </h2>
          <div className="flex flex-wrap gap-2">
            {seoKeywords.map((kw) => (
              <span
                key={kw}
                className="px-3 py-1 text-sm rounded-full bg-accent-violet/10 text-accent-violet border border-accent-violet/20"
              >
                {kw}
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Platform Links */}
      {(platformLinks.youtube || platformLinks.spotify) && (
        <section className="mb-8">
          <h2 className="text-lg font-semibold text-text-primary mb-3">
            {t('channels.listenOn', 'Listen on')}
          </h2>
          <PlatformLinks platforms={platformLinks} size="md" />
        </section>
      )}

      {/* Bottom CTA */}
      <div className="mt-12 text-center p-8 bg-panel rounded-lg border border-border">
        <h3 className="text-xl font-semibold text-text-primary mb-2">
          {t('channels.cta.title')}
        </h3>
        <p className="text-text-secondary mb-4">
          {t('channels.cta.subtitle')}
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Button
            variant="cta"
            size="lg"
            onClick={() => { window.location.href = '/login?returnUrl=/mira-cards'; }}
          >
            {t('channels.cta.createOwn', 'Create Your Own Story')}
          </Button>
          <Button
            variant="nav"
            size="lg"
            onClick={() => { window.location.href = '/channels'; }}
          >
            {t('channels.cta.discoverMore', 'Discover More Stories')}
          </Button>
        </div>
      </div>
    </div>
  );
}
