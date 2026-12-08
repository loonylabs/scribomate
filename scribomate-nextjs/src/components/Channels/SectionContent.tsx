/**
 * Section content renderer with optional audio player.
 * Adapted from ShowcaseSectionContent for channel book pages.
 *
 * @since Story cms04: Public Channel Pages
 */

'use client';

import { useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
export interface ChannelBookSection {
  id: string;
  order: number;
  name: string;
  content: string;
  wordCount: number;
  hasAudio?: boolean;
  audioUrl?: string;
}

interface Props {
  section: ChannelBookSection;
  sectionNumber: number;
}

export function SectionContent({ section, sectionNumber }: Props) {
  const { t } = useTranslation();
  const [isAudioExpanded, setIsAudioExpanded] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);

  const toggleAudio = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
    } else {
      audioRef.current.play();
    }
    setIsPlaying(!isPlaying);
  };

  return (
    <article
      id={`section-${section.order}`}
      className="mb-12 scroll-mt-24"
    >
      <header className="flex items-center justify-between mb-4">
        <h2 className="text-xl font-semibold text-text-primary">
          <span className="text-accent-violet mr-2">{sectionNumber}.</span>
          {section.name}
        </h2>
        {section.hasAudio && section.audioUrl && (
          <button
            onClick={() => setIsAudioExpanded(!isAudioExpanded)}
            className="text-sm text-accent-mint hover:text-accent-mint/80
                       transition-colors flex items-center gap-1.5
                       px-2.5 py-1 rounded-lg border border-accent-mint/20
                       hover:bg-accent-mint/5"
            title={t('channels.listenAudio', 'Listen to audio')}
          >
            <span>{'\u266B'}</span>
            <span className="hidden sm:inline">
              {t('channels.audioLabel', 'Audio')}
            </span>
          </button>
        )}
      </header>

      {section.hasAudio && isAudioExpanded && section.audioUrl && (
        <div className="mb-6 p-4 bg-panel rounded-lg border border-border">
          <div className="flex items-center gap-3">
            <button
              onClick={toggleAudio}
              className="w-10 h-10 rounded-full bg-accent-mint/10 border border-accent-mint/20
                         flex items-center justify-center text-accent-mint
                         hover:bg-accent-mint/20 transition-colors shrink-0"
            >
              {isPlaying ? '\u23F8' : '\u25B6'}
            </button>
            <audio
              ref={audioRef}
              src={section.audioUrl}
              onEnded={() => setIsPlaying(false)}
              onPause={() => setIsPlaying(false)}
              onPlay={() => setIsPlaying(true)}
              className="flex-1"
              controls
            />
          </div>
        </div>
      )}

      <div className="max-w-none">
        {section.content.split('\n\n').map((paragraph, idx) => (
          <p key={idx} className="text-text-primary leading-relaxed mb-4">
            {paragraph}
          </p>
        ))}
      </div>

      <footer className="mt-4 text-xs text-text-muted">
        {section.wordCount.toLocaleString()} {t('channels.words', 'Words')}
      </footer>
    </article>
  );
}
