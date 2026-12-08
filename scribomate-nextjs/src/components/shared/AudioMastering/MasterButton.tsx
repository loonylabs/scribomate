/**
 * MasterButton — single-section Audio Mastering control.
 *
 * Four visual states resolve deterministically from `ttsAudio` + the
 * `useMasterAudio` hook's `status`:
 *
 *   - idle / "Audio mastern"   — original exists, no mastered yet (variant `cta`)
 *   - re-master available      — mastered exists but pipeline version is newer
 *                                (variant `primary` — secondary intent)
 *   - processing               — job in flight (disabled spinner)
 *   - failed                   — terminal error with retry CTA
 *
 * When everything is up-to-date, the button renders nothing (deliberately
 * silent — the audio player is already present and a "✓ Mastered" badge
 * would only add visual noise).
 *
 * Render-nothing also when there is no original audio at all (no
 * `storagePath`) — there is nothing to master.
 *
 * @since AM03 (Master Button UI)
 */

'use client';

import { useTranslation } from 'react-i18next';
import { AlertTriangle, Loader2, Sparkles, Volume2 } from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import { useMasterAudio } from '@/lib/hooks/useMasterAudio';
import { isReMasterAvailable, MASTERING_VERSION } from '@/lib/services/audio-mastering';
import type { SectionTranslationTTS } from '@/shared/types/translation.types';

export interface MasterButtonProps {
  bookId: string;
  sectionId: string;
  locale: string;
  ttsAudio: SectionTranslationTTS | null | undefined;
  /**
   * Optional callback fired on terminal status (COMPLETED or ERROR). Used
   * by ChapterDetail to refresh the section's audio status so the player
   * automatically picks up the new `masteredStoragePath`.
   */
  onCompleted?: (result: { status: 'COMPLETED' | 'ERROR'; jobId: string; error?: string }) => void;
  className?: string;
}

export function MasterButton({
  bookId,
  sectionId,
  locale,
  ttsAudio,
  onCompleted,
  className,
}: MasterButtonProps) {
  const { t } = useTranslation();
  const { trigger, retry, status, error } = useMasterAudio({
    bookId,
    sectionId,
    locale,
    onCompleted,
  });

  // Without an original there is nothing to master.
  if (!ttsAudio?.storagePath) return null;

  // Processing — disabled spinner.
  if (status === 'processing') {
    return (
      <Button variant="primary" size="sm" disabled className={className}>
        <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
        {t('audioMastering.processing', 'Mastering läuft…')}
      </Button>
    );
  }

  // Terminal failure — visible retry CTA + tooltip with the underlying message.
  if (status === 'failed') {
    return (
      <div className={`flex flex-col gap-1 ${className ?? ''}`}>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => void retry()}
          title={error ?? undefined}
          className="border-red-500/40 text-red-500 hover:bg-red-500/10"
        >
          <AlertTriangle className="h-3.5 w-3.5 mr-1.5" />
          {t('audioMastering.retry', 'Erneut versuchen')}
        </Button>
        {error && <p className="text-xs text-text-muted truncate max-w-[240px]">{error}</p>}
      </div>
    );
  }

  // Mastered exists but pipeline version is newer — offer a re-master.
  if (isReMasterAvailable(ttsAudio)) {
    return (
      <Button
        variant="primary"
        size="sm"
        onClick={() => void trigger()}
        title={t(
          'audioMastering.tooltipReMasterAvailable',
          'Neue Pipeline-Version verfügbar — klick für Update',
        )}
        className={className}
      >
        <Sparkles className="h-3.5 w-3.5 mr-1.5" />
        {t('audioMastering.reMaster', 'Re-Master ({{version}})', { version: MASTERING_VERSION })}
      </Button>
    );
  }

  // No mastered yet — primary CTA.
  if (!ttsAudio.masteredStoragePath) {
    return (
      <Button variant="cta" size="sm" onClick={() => void trigger()} className={className}>
        <Volume2 className="h-3.5 w-3.5 mr-1.5" />
        {t('audioMastering.master', 'Audio mastern')}
      </Button>
    );
  }

  // Already mastered with the current version — silent.
  return null;
}
