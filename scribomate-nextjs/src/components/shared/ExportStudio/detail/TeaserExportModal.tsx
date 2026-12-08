'use client';

import React, { useState, useCallback } from 'react';
import { X, Scissors } from 'lucide-react';
import { Button } from '@/components/design-system/Button';

interface TeaserExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  totalDurationSeconds: number;
  onConfirm: (startSeconds: number, endSeconds: number, fadeInSeconds: number, fadeOutSeconds: number) => void;
}

/** Parse a seconds string: strips optional trailing "s", returns null if invalid */
function parseSecondsInput(value: string): number | null {
  const cleaned = value.trim().replace(/s$/i, '');
  const parsed = parseFloat(cleaned);
  if (isNaN(parsed) || !isFinite(parsed)) return null;
  return parsed;
}

function parseFadeInput(value: string): number | null {
  const parsed = parseFloat(value);
  if (isNaN(parsed) || !isFinite(parsed) || parsed < 0 || parsed > 3) return null;
  return parsed;
}

export function TeaserExportModal({
  isOpen,
  onClose,
  totalDurationSeconds,
  onConfirm,
}: TeaserExportModalProps) {
  const [startInput, setStartInput] = useState('');
  const [endInput, setEndInput] = useState('');
  const [fadeIn, setFadeIn] = useState(0.3);
  const [fadeOut, setFadeOut] = useState(0.3);
  const [errors, setErrors] = useState<{ start?: string; end?: string }>({});

  const validate = useCallback((): { start: number; end: number } | null => {
    const errs: { start?: string; end?: string } = {};

    const start = parseSecondsInput(startInput);
    const end = parseSecondsInput(endInput);

    if (start === null) {
      errs.start = 'Ungültige Zahl (z.B. 1.657)';
    } else if (start < 0) {
      errs.start = 'Start muss >= 0 sein';
    } else if (start >= totalDurationSeconds) {
      errs.start = `Start muss < ${totalDurationSeconds.toFixed(3)}s sein`;
    }

    if (end === null) {
      errs.end = 'Ungültige Zahl (z.B. 5.234)';
    } else if (end <= 0) {
      errs.end = 'Ende muss > 0 sein';
    } else if (start !== null && end <= start) {
      errs.end = 'Ende muss nach dem Start liegen';
    } else if (start !== null) {
      const duration = end - start;
      const minDuration = Math.max(fadeIn + fadeOut, 0.5);
      if (duration < minDuration) {
        errs.end = fadeIn + fadeOut > 0
          ? `Mindestlänge: ${minDuration.toFixed(1)}s (Fade-in + Fade-out)`
          : 'Mindestlänge: 0.5s';
      } else if (end > totalDurationSeconds) {
        errs.end = `Ende muss <= ${totalDurationSeconds.toFixed(3)}s sein`;
      }
    }

    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return null;
    }

    setErrors({});
    return { start: start!, end: end! };
  }, [startInput, endInput, totalDurationSeconds, fadeIn, fadeOut]);

  const handleConfirm = useCallback(() => {
    const result = validate();
    if (!result) return;
    onConfirm(result.start, result.end, fadeIn, fadeOut);
    onClose();
  }, [validate, onConfirm, onClose, fadeIn, fadeOut]);

  const handleClose = useCallback(() => {
    setStartInput('');
    setEndInput('');
    setFadeIn(0.3);
    setFadeOut(0.3);
    setErrors({});
    onClose();
  }, [onClose]);

  if (!isOpen) return null;

  const durationHint = (() => {
    const start = parseSecondsInput(startInput);
    const end = parseSecondsInput(endInput);
    if (start !== null && end !== null && end > start) {
      return `${(end - start).toFixed(3)}s`;
    }
    return null;
  })();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={handleClose} />

      {/* Modal */}
      <div className="relative bg-panel flex flex-col w-full border-border overflow-hidden rounded-xl shadow-xl border max-w-sm mx-4">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border">
          <div className="flex items-center gap-2">
            <Scissors className="w-4 h-4 text-violet-500" />
            <h2 className="text-base font-semibold text-text-primary">Export Teaser</h2>
          </div>
          <button
            onClick={handleClose}
            className="p-1 rounded-lg hover:bg-highlight-hover transition-colors"
          >
            <X className="w-4 h-4 text-text-muted" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 space-y-4">
          <p className="text-sm text-text-secondary">
            Zeitstempel aus dem Timeline Editor entnehmen und hier eintragen.
          </p>

          <div className="space-y-3">
            {/* Start */}
            <div>
              <label className="block text-xs font-medium text-text-primary mb-1">
                Start (Sekunden)
              </label>
              <input
                type="text"
                value={startInput}
                onChange={(e) => { setStartInput(e.target.value); setErrors((p) => ({ ...p, start: undefined })); }}
                onKeyDown={(e) => e.key === 'Enter' && handleConfirm()}
                placeholder="z.B. 1.657"
                className="w-full px-3 py-2 border rounded-lg bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500 border-border"
              />
              {errors.start && (
                <p className="text-xs text-red-500 mt-1">{errors.start}</p>
              )}
            </div>

            {/* End */}
            <div>
              <label className="block text-xs font-medium text-text-primary mb-1">
                Ende (Sekunden)
              </label>
              <input
                type="text"
                value={endInput}
                onChange={(e) => { setEndInput(e.target.value); setErrors((p) => ({ ...p, end: undefined })); }}
                onKeyDown={(e) => e.key === 'Enter' && handleConfirm()}
                placeholder="z.B. 5.234"
                className="w-full px-3 py-2 border rounded-lg bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-500 border-border"
              />
              {errors.end && (
                <p className="text-xs text-red-500 mt-1">{errors.end}</p>
              )}
            </div>
          </div>

          {/* Fade controls */}
          <div className="space-y-3 pt-1">
            <FadeSlider
              label="Fade-in"
              value={fadeIn}
              onChange={setFadeIn}
              hint={fadeIn === 0 ? 'Deaktiviert — erster Frame sofort sichtbar' : undefined}
            />
            <FadeSlider
              label="Fade-out"
              value={fadeOut}
              onChange={setFadeOut}
              hint={fadeOut === 0 ? 'Deaktiviert' : undefined}
            />
          </div>

          {/* Duration hint */}
          {durationHint && (
            <p className="text-xs text-text-muted">
              Teaser-Länge: <span className="font-medium text-text-secondary">{durationHint}</span>
              {(fadeIn > 0 || fadeOut > 0) && (
                <span>
                  {' '}(inkl.{fadeIn > 0 ? ` ${fadeIn}s Fade-in` : ''}{fadeIn > 0 && fadeOut > 0 ? ' +' : ''}{fadeOut > 0 ? ` ${fadeOut}s Fade-out` : ''})
                </span>
              )}
            </p>
          )}

          <p className="text-xs text-text-muted">
            Gesamtlänge: {totalDurationSeconds.toFixed(3)}s
          </p>
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 p-4 pt-0">
          <Button variant="secondary" size="sm" onClick={handleClose}>
            Abbrechen
          </Button>
          <Button variant="cta" size="sm" onClick={handleConfirm}>
            <Scissors className="w-4 h-4 mr-1.5" />
            Teaser exportieren
          </Button>
        </div>
      </div>
    </div>
  );
}

// ============================================
// FADE SLIDER SUB-COMPONENT
// ============================================

interface FadeSliderProps {
  label: string;
  value: number;
  onChange: (v: number) => void;
  hint?: string;
}

function FadeSlider({ label, value, onChange, hint }: FadeSliderProps) {
  const handleInput = (raw: string) => {
    const parsed = parseFadeInput(raw);
    if (parsed !== null) onChange(parsed);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <label className="text-xs font-medium text-text-primary">{label}</label>
        <div className="flex items-center gap-1.5">
          <input
            type="number"
            min={0}
            max={3}
            step={0.1}
            value={value}
            onChange={(e) => handleInput(e.target.value)}
            className="w-14 px-1.5 py-0.5 border rounded text-xs text-center bg-surface text-text-primary border-border focus:outline-none focus:ring-1 focus:ring-violet-500/40"
          />
          <span className="text-xs text-text-muted">s</span>
        </div>
      </div>
      <input
        type="range"
        min={0}
        max={3}
        step={0.1}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full accent-violet-500"
      />
      {hint && <p className="text-xs text-text-muted mt-0.5">{hint}</p>}
    </div>
  );
}
