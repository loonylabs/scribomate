'use client';

/**
 * MiraKidInfoChip — inline chip "Für: Marit, 5 Jahre [ändern]"
 * ("for: Marit, 5 years [change]").
 *
 * Shown at the top of tonight + builder pages. Tapping "[ändern]" opens a
 * sheet/modal for editing name + age. When state.kidName is null,
 * the chip is in "missing" mode prompting the user to fill it first.
 */

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { InkLink } from '@/design-system/atelier';
import { cn } from '@/lib/utils/cn';

interface MiraKidInfoChipProps {
  name: string | null;
  age: number | null;
  onEdit: () => void;
  className?: string;
}

export function MiraKidInfoChip({ name, age, onEdit, className }: MiraKidInfoChipProps) {
  const { t } = useTranslation();
  const isMissing = !name || !age;

  return (
    <div
      className={cn(
        'flex items-center gap-3 px-4 py-2 rounded-full',
        'bg-panel border border-border text-text-secondary',
        'text-sm',
        className,
      )}
    >
      {isMissing ? (
        <span className="font-serif italic">{t('miraCards.kidChip.missing')}</span>
      ) : (
        <span className="font-serif italic">
          {t('miraCards.kidChip.prefix')}: <span className="text-text-primary">{name}</span>,{' '}
          {age} {t('miraCards.kidChip.years')}
        </span>
      )}
      <InkLink size="sm" onClick={onEdit}>
        {t('miraCards.kidChip.edit')}
      </InkLink>
    </div>
  );
}

interface MiraKidInfoSheetProps {
  open: boolean;
  initialName: string | null;
  initialAge: number | null;
  onClose: () => void;
  onSave: (name: string, age: number) => Promise<void>;
}

/**
 * Centered modal for editing name + age. Visual pattern mirrors
 * BookManagementDialog (warm tone overlay + 4px backdrop blur + scale-fade
 * transition + body-portal so the overlay covers the header too).
 */
export function MiraKidInfoSheet({ open, initialName, initialAge, onClose, onSave }: MiraKidInfoSheetProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(initialName ?? '');
  const [age, setAge] = useState(initialAge ?? 5);
  const [saving, setSaving] = useState(false);
  // Two-stage mount/unmount: keep DOM around for the exit transition before
  // unmounting. `shouldRender` controls mount, `isOpen` controls the
  // animation state.
  const [shouldRender, setShouldRender] = useState(open);
  const [isOpen, setIsOpen] = useState(false);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (typeof document !== 'undefined') setPortalTarget(document.body);
  }, []);

  useEffect(() => {
    if (open) {
      setShouldRender(true);
      // Next frame: flip isOpen so the transition runs from closed → open.
      requestAnimationFrame(() => setIsOpen(true));
    } else {
      setIsOpen(false);
      const timeout = setTimeout(() => setShouldRender(false), 280);
      return () => clearTimeout(timeout);
    }
  }, [open]);

  // Reset form state when reopened with new defaults.
  useEffect(() => {
    if (open) {
      setName(initialName ?? '');
      setAge(initialAge ?? 5);
    }
  }, [open, initialName, initialAge]);

  if (!shouldRender || !portalTarget) return null;

  const canSave = name.trim().length > 0 && age >= 2 && age <= 13;

  const handleSave = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      await onSave(name.trim(), age);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 transition-[background-color,backdrop-filter] duration-[280ms] ease-out"
      onClick={onClose}
      style={{
        background: isOpen ? 'rgba(26,24,21,.6)' : 'rgba(26,24,21,0)',
        backdropFilter: isOpen ? 'blur(4px)' : 'blur(0px)',
        WebkitBackdropFilter: isOpen ? 'blur(4px)' : 'blur(0px)',
      }}
    >
      <div
        className="bg-panel w-full sm:max-w-md rounded-2xl p-6 shadow-2xl"
        style={{
          transform: isOpen ? 'scale(1)' : 'scale(0.96)',
          opacity: isOpen ? 1 : 0,
          transition: 'transform 220ms ease-out, opacity 220ms ease-out',
          willChange: 'transform, opacity',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="font-serif text-lg text-text-primary mb-4">
          {t('miraCards.kidChip.sheet.title')}
        </h3>
        <label className="block mb-3">
          <span className="text-sm text-text-secondary">{t('miraCards.kidChip.sheet.name')}</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('miraCards.kidChip.sheet.namePlaceholder')}
            maxLength={40}
            className="w-full mt-1 px-3 py-2 border border-border rounded-md bg-background"
          />
        </label>
        <label className="block mb-5">
          <span className="text-sm text-text-secondary">
            {t('miraCards.kidChip.sheet.age')}: {age}
          </span>
          <input
            type="range"
            min={2}
            max={13}
            value={age}
            onChange={(e) => setAge(Number(e.target.value))}
            className="w-full mt-2"
          />
        </label>
        <div className="flex justify-end gap-3">
          <InkLink onClick={onClose}>{t('miraCards.kidChip.sheet.cancel')}</InkLink>
          <InkLink size="lg" onClick={handleSave}>
            {saving ? '…' : t('miraCards.kidChip.sheet.save')}
          </InkLink>
        </div>
      </div>
    </div>,
    portalTarget,
  );
}
