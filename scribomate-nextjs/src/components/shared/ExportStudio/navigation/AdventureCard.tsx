/**
 * AdventureCard
 *
 * Compact navigation row for Adventure Mode. Renders the V22 ExLibris-
 * bookplate row; status drives the bookplate stamp (gated/running/
 * ready/failed). When the book is below the age gate the row is
 * de-emphasised and an info (i) button in the row's rightSlot opens a
 * Vaul bottom-sheet with the full age-gate explanation — no hover
 * tooltips (mobile blind-spot).
 */

'use client';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Drawer } from 'vaul';
import { Info } from 'lucide-react';
import { useExportStudio } from '../ExportStudioContext';
import { ExLibrisRow } from '@/design-system/atelier/ExLibrisRow';
import type { ExLibrisStatus } from '@/design-system/atelier/ExLibrisBookplate';
import { useExLibrisPlateSubtitle } from './useExLibrisPlateSubtitle';

export function AdventureCard() {
  const { t } = useTranslation();
  const { adventure, setActiveView } = useExportStudio();
  const [ageInfoOpen, setAgeInfoOpen] = useState(false);
  const plateSubtitle = useExLibrisPlateSubtitle();

  if (!adventure) return null;

  const {
    eligibility,
    hooks,
    isPlayable,
    adventuresByHook,
    isExtracting,
    ensureExtracted,
  } = adventure;
  const eligible = eligibility.eligible;

  const adventureList = Object.values(adventuresByHook);
  const anyBuilding = adventureList.some((a) => a.build_status === 'building');
  const anyReady = adventureList.some((a) => a.build_status === 'ready');
  const anyFailed = adventureList.some((a) => a.build_status === 'failed');

  const status: ExLibrisStatus = (() => {
    if (!eligible) return 'gated';
    if (anyFailed) return 'failed';
    if (isExtracting || anyBuilding) return 'running';
    if (anyReady) return 'ready';
    if (isPlayable && hooks.length > 0) return 'idle';
    return 'idle';
  })();

  const handleClick = () => {
    if (!eligible) {
      setActiveView('adventure');
      return;
    }
    void ensureExtracted();
    setActiveView('adventure');
  };

  const handleInfoClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setAgeInfoOpen(true);
  };

  return (
    <>
      <ExLibrisRow
        rowId="adventure"
        topLabel={t('exportStudio.exlibris.adventure.topLabel', 'SPIELEN')}
        plateSubtitle={plateSubtitle}
        eyebrow={t('exportStudio.exlibris.adventure.eyebrow', 'Spielmodus')}
        title={t('export.adventure', 'Abenteuer spielen')}
        sub={t('exportStudio.exlibris.adventure.sub', 'Mit Würfeln durch deine Geschichte')}
        status={status}
        onClick={handleClick}
        dimmed={!eligible}
        rightSlot={
          !eligible ? (
            <button
              type="button"
              onClick={handleInfoClick}
              aria-label={t('adventure.card.age_gate.tooltip_short', 'Spielen ab 8 Jahren')}
              className="rounded-full p-1.5 text-amber-600 hover:bg-amber-500/15 transition-colors"
            >
              <Info className="h-4 w-4" />
            </button>
          ) : undefined
        }
      />

      <Drawer.Root open={ageInfoOpen} onOpenChange={setAgeInfoOpen} modal={false} autoFocus={true}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 bg-black/40 z-40" />
          <Drawer.Content className="fixed bottom-0 left-0 right-0 z-50 rounded-t-xl bg-panel border-t border-border outline-none">
            <div className="mx-auto mt-2 h-1.5 w-12 rounded-full bg-border" />
            <div className="p-6 max-w-md mx-auto">
              <Drawer.Title className="text-lg font-semibold text-text-primary mb-2">
                {t('adventure.card.age_gate.title', 'Spielen empfohlen ab 8 Jahren')}
              </Drawer.Title>
              <Drawer.Description className="text-sm text-text-secondary mb-4">
                {t('adventure.card.age_gate.body', {
                  age: eligibility.ageGroup ?? '?',
                  defaultValue:
                    'Dieses Buch ist für Kinder von {{age}} Jahren erstellt. Das Spielen mit Würfeln und Quests würde die Lesefreude in diesem Alter eher belasten als unterstützen. Spielen wird ab 8 Jahren empfohlen.',
                })}
              </Drawer.Description>
              <button
                type="button"
                onClick={() => setAgeInfoOpen(false)}
                className="w-full rounded-lg bg-violet-500 text-white py-2.5 font-medium hover:bg-violet-600 transition-colors"
              >
                {t('common.close', 'Schließen')}
              </button>
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </>
  );
}
