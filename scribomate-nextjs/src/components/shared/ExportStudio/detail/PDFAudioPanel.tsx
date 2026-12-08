'use client';

import { useTranslation } from 'react-i18next';
import { Loader2, Volume2 } from 'lucide-react';
import { LazyAudioPlayer } from './LazyAudioPlayer';
import type { MediaRef } from '@/lib/storage/mediaRef.types';

export interface PDFAudioPanelSection {
  sectionId: string;
  sectionName: string;
  hasAudio: boolean;
  mediaRef: MediaRef | null;
}

export interface PDFAudioPanelProps {
  sections: PDFAudioPanelSection[];
  isChecking?: boolean;
}

export function PDFAudioPanel({ sections, isChecking }: PDFAudioPanelProps) {
  const { t } = useTranslation();

  if (sections.length === 0 && !isChecking) return null;

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center gap-2">
        <Volume2 className="w-4 h-4 text-violet-500" />
        <h4 className="text-sm font-semibold text-text-primary">
          {t('audio.sectionAudio', 'Section Audio')}
        </h4>
      </div>

      {isChecking ? (
        <div className="flex items-center gap-2 text-text-muted">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span className="text-xs">{t('audio.checkingStatus', 'Checking audio status...')}</span>
        </div>
      ) : (
        <div className="space-y-4">
          {sections.map((section) => (
            <div key={section.sectionId} className="space-y-1.5">
              <p className="text-xs font-medium text-text-secondary truncate">
                {section.sectionName}
              </p>
              {section.hasAudio && section.mediaRef ? (
                <LazyAudioPlayer mediaRef={section.mediaRef} />
              ) : (
                <p className="text-xs text-text-muted italic">
                  {t('audio.noAudioYet', 'Kein Audio — im Export Studio generieren')}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
