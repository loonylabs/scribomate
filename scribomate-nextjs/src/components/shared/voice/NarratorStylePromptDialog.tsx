'use client';

/**
 * NarratorStylePromptDialog — book-level narrator-style configuration modal.
 *
 * Recycles the BookAudio narrator-style picker so Multi-Voice can reuse the
 * same UX. The dialog edits `book_data.book.audioNarratorStylePrompt` via
 * PATCH /api/books/{bookId}; both BookAudio (single-voice TTS) and the
 * Multi-Voice parser-route consume that same field as the narrator anchor.
 */

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/design-system';
import { cn } from '@/lib/utils/cn';
import {
  getStylePromptPresets,
  resolveNarratorStylePrompt,
  type StylePreset,
} from '@/lib/voice/stylePromptPresets';
import { getDefaultSingleVoiceStylePrompt } from '@/lib/voice/stylePromptDefaults';
import type { BookType } from '@/shared/config/book-types.config';

import { apiFetch } from '@/lib/api/apiFetch';
export interface NarratorStylePromptDialogProps {
  /** Book ID — PATCH target for persistence. */
  bookId: string;
  /** Currently saved value (null when unset). */
  currentPrompt: string | null;
  /** Book type drives the preset list per locale (presets are gender-free). */
  bookType: BookType | null;
  bookLanguage: 'de' | 'en';
  onClose: () => void;
  /**
   * Called after successful save with the new prompt (or `null` if user
   * resets to default and saves an empty value).
   */
  onSave: (value: string | null) => void;
}

export function NarratorStylePromptDialog({
  bookId,
  currentPrompt,
  bookType,
  bookLanguage,
  onClose,
  onSave,
}: NarratorStylePromptDialogProps) {
  const { t } = useTranslation();
  const presets: StylePreset[] = getStylePromptPresets(bookType, bookLanguage);
  const defaultPrompt =
    presets[0]?.prompt ?? getDefaultSingleVoiceStylePrompt(bookLanguage);
  // A retired gender-specific preset stored in the book shows as its successor.
  const [value, setValue] = useState(
    resolveNarratorStylePrompt(currentPrompt, bookType, bookLanguage) ?? defaultPrompt,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    const trimmed = value.trim() || null;
    try {
      const res = await apiFetch(`/api/books/${bookId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ book: { audioNarratorStylePrompt: trimmed } }),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      onSave(trimmed);
    } catch {
      setError(t('common.saveFailed', 'Speichern fehlgeschlagen'));
    } finally {
      setSaving(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[10000] flex items-center justify-center p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="bg-panel rounded-xl shadow-2xl w-full max-w-md p-5 space-y-4"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div>
          <h3 className="text-base font-semibold text-text-primary">
            {t('bookAudio.stylePromptTitle', 'Erzählstil anpassen')}
          </h3>
          <p className="text-xs text-text-muted mt-1">
            {t(
              'bookAudio.stylePromptHint',
              'Beeinflusst, wie die Erzählerstimme den Text spricht. Leer lassen für automatischen Standard basierend auf der Stimme.',
            )}
          </p>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-text-secondary block" htmlFor="narrator-style-prompt">
            {t('bookAudio.stylePromptLabel', 'Style-Anweisung')}
          </label>
          {presets.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {presets.map((preset) => {
                const isActive = value === preset.prompt;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setValue(preset.prompt)}
                    className={cn(
                      'px-2 py-1 text-xs rounded-md border transition-colors',
                      isActive
                        ? 'bg-violet-500/20 border-violet-500/40 text-violet-400'
                        : 'bg-surface border-border text-text-secondary hover:bg-highlight-hover',
                    )}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          )}
          <textarea
            id="narrator-style-prompt"
            rows={6}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            disabled={saving}
            autoFocus
            placeholder={defaultPrompt}
            className="w-full px-3 py-2 text-sm bg-surface border border-border rounded-md text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-accent-violet/40 resize-none disabled:opacity-50"
          />
          <button
            type="button"
            onClick={() => setValue('')}
            className="text-xs text-text-muted hover:text-text-secondary transition-colors"
          >
            {t('bookAudio.stylePromptReset', 'Auf Standard zurücksetzen')}
          </button>
        </div>

        {error && (
          <div className="text-xs text-red-500 bg-red-500/10 border border-red-500/20 rounded-md px-3 py-2">
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onClose} disabled={saving}>
            {t('common.cancel', 'Abbrechen')}
          </Button>
          <Button variant="cta" size="sm" onClick={handleSave} disabled={saving}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            {t('common.save', 'Speichern')}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
