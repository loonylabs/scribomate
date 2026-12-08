/**
 * SettingsCard
 *
 * Compact navigation row for global Atelier settings (style reference).
 * Renders the V22 ExLibris-bookplate row. Click opens the
 * StyleReferenceModal directly. Status is 'ready' when at least one
 * style reference is selected, 'idle' otherwise.
 *
 * Hidden entirely when illustrations are disabled for the book.
 */

'use client';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useExportStudio } from '../ExportStudioContext';
import { StyleReferenceModal } from '../StyleReferenceModal';
import { ExLibrisRow } from '@/design-system/atelier/ExLibrisRow';
import type { ExLibrisStatus } from '@/design-system/atelier/ExLibrisBookplate';
import { useExLibrisPlateSubtitle } from './useExLibrisPlateSubtitle';
import { getStyleReferenceById } from '@/lib/config/illustration';

export function SettingsCard() {
  const { t } = useTranslation();
  const { enableIllustrations, illustration } = useExportStudio();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const plateSubtitle = useExLibrisPlateSubtitle();

  if (!enableIllustrations) return null;

  const selectedIds = illustration.styleReferenceIds;
  const status: ExLibrisStatus = selectedIds.length > 0 ? 'ready' : 'idle';

  const sub = (() => {
    if (selectedIds.length === 0) {
      return t('exportStudio.exlibris.settings.sub', 'Kein Stil gewählt');
    }
    if (selectedIds.length === 1) {
      const ref = getStyleReferenceById(selectedIds[0]);
      const name = ref ? t(ref.nameKey, ref.description) : selectedIds[0];
      return t('exportStudio.exlibris.settings.subSelected', '{{name}}', { name });
    }
    return t('exportStudio.exlibris.settings.subMultiple', '{{count}} Stile gewählt', {
      count: selectedIds.length,
    });
  })();

  return (
    <>
      <ExLibrisRow
        rowId="settings"
        topLabel={t('exportStudio.exlibris.settings.topLabel', 'ATELIER')}
        plateSubtitle={plateSubtitle}
        eyebrow={t('exportStudio.exlibris.settings.eyebrow', 'Werkstatt')}
        title={t('exportStudio.exlibris.settings.title', 'Stil-Referenz')}
        sub={sub}
        status={status}
        onClick={() => setIsModalOpen(true)}
      />

      <StyleReferenceModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        selectedIds={selectedIds}
        onSelect={illustration.setStyleReferenceIds}
      />
    </>
  );
}
