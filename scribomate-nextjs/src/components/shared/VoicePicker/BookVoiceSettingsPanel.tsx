'use client';

/**
 * Multi-Voice V2 — Book-level voice settings panel.
 *
 * Narrator picker + ad-hoc speakers registry (for whiteboard stories where
 * no entities exist). Auto-saves on change via PUT /api/voice-config/book/[id].
 */

import React, { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';
import { Button } from '@/components/design-system';
import { SpeakerVoiceRow } from './SpeakerVoiceRow';
import type { BookVoiceConfig, VoiceId } from '@/lib/voice/types';
import { DEFAULT_NARRATOR_VOICE_ID, ELEVENLABS_VOICE_IDS } from '@/lib/voice/adminProviderVoices';
import type { Locale } from '@/lib/ai/schemas/types';
import { logger } from '@/lib/logging';

import { apiFetch } from '@/lib/api/apiFetch';
interface Props {
  bookId: string;
  locale: Locale;
  initialConfig: BookVoiceConfig | null;
}

function emptyConfig(): BookVoiceConfig {
  return {
    narrator: { voiceName: DEFAULT_NARRATOR_VOICE_ID },
    adhocSpeakers: [],
    updatedAt: new Date().toISOString(),
  };
}

export const BookVoiceSettingsPanel: React.FC<Props> = ({ bookId, locale, initialConfig }) => {
  const { t } = useTranslation();
  const [config, setConfig] = useState<BookVoiceConfig>(initialConfig ?? emptyConfig());
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [addingAdhoc, setAddingAdhoc] = useState(false);
  const [adhocName, setAdhocName] = useState('');
  const saveTimer = useRef<NodeJS.Timeout | null>(null);

  const scheduleSave = useCallback((next: BookVoiceConfig) => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    setSaveState('saving');
    saveTimer.current = setTimeout(async () => {
      try {
        const res = await apiFetch(`/api/voice-config/book/${bookId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(next),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        setSaveState('saved');
        setTimeout(() => setSaveState('idle'), 1500);
      } catch (e) {
        logger.error('[BookVoiceSettingsPanel] save failed', {
          context: 'BookVoiceSettingsPanel',
          metadata: { error: e instanceof Error ? e.message : String(e) },
        });
        setSaveState('error');
      }
    }, 600);
  }, [bookId]);

  const handleNarratorChange = (voice: VoiceId) => {
    const next: BookVoiceConfig = {
      ...config,
      narrator: { ...config.narrator, voiceName: voice },
      updatedAt: new Date().toISOString(),
    };
    setConfig(next);
    scheduleSave(next);
  };

  const handleAdhocChange = (name: string, voice: VoiceId) => {
    const next: BookVoiceConfig = {
      ...config,
      adhocSpeakers: config.adhocSpeakers.map((s) =>
        // Any user-driven change promotes the entry to `source: 'manual'` so
        // the cast-book-characters merge logic never overwrites it on re-cast.
        s.name === name ? { ...s, voiceName: voice, source: 'manual' } : s,
      ),
      updatedAt: new Date().toISOString(),
    };
    setConfig(next);
    scheduleSave(next);
  };

  const handleAdhocDelete = (name: string) => {
    const next: BookVoiceConfig = {
      ...config,
      adhocSpeakers: config.adhocSpeakers.filter((s) => s.name !== name),
      updatedAt: new Date().toISOString(),
    };
    setConfig(next);
    scheduleSave(next);
  };

  const handleAddAdhoc = () => {
    const name = adhocName.trim();
    if (!name || config.adhocSpeakers.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
      setAddingAdhoc(false);
      setAdhocName('');
      return;
    }
    const next: BookVoiceConfig = {
      ...config,
      // Manually added entries are never overwritten by the casting UseCase.
      adhocSpeakers: [
        ...config.adhocSpeakers,
        { name, voiceName: ELEVENLABS_VOICE_IDS[0], source: 'manual' },
      ],
      updatedAt: new Date().toISOString(),
    };
    setConfig(next);
    scheduleSave(next);
    setAddingAdhoc(false);
    setAdhocName('');
  };

  return (
    <div className="space-y-6">
      <section>
        <div className="flex items-baseline justify-between mb-3">
          <h3 className="text-text-primary font-bold">{t('voice.bookSettings.narratorTitle')}</h3>
          <SaveIndicator state={saveState} />
        </div>
        <p className="text-text-muted text-sm mb-3">
          {t('voice.bookSettings.narratorDescription')}
        </p>
        <SpeakerVoiceRow
          speakerName="Narrator"
          voice={config.narrator?.voiceName ?? null}
          locale={locale}
          onChange={handleNarratorChange}
        />
      </section>

      <section>
        <h3 className="text-text-primary font-bold mb-1">{t('voice.bookSettings.speakersTitle')}</h3>
        <p className="text-text-muted text-sm mb-3">
          {t('voice.bookSettings.speakersDescription')}
        </p>
        <div className="space-y-2">
          {config.adhocSpeakers.map((s) => (
            <SpeakerVoiceRow
              key={s.name}
              speakerName={s.name}
              voice={s.voiceName}
              locale={locale}
              aliases={s.aliases}
              reasoning={s.reasoning}
              source={s.source}
              onChange={(v) => handleAdhocChange(s.name, v)}
              onDelete={() => handleAdhocDelete(s.name)}
            />
          ))}
          {config.adhocSpeakers.length === 0 && !addingAdhoc && (
            <div className="text-text-muted text-sm italic py-2">
              {t('voice.bookSettings.noSpeakers')}
            </div>
          )}
        </div>
        {addingAdhoc ? (
          <div className="flex items-center gap-2 mt-3">
            <input
              type="text"
              value={adhocName}
              onChange={(e) => setAdhocName(e.target.value)}
              placeholder={t('voice.bookSettings.speakerNamePlaceholder')}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddAdhoc();
                if (e.key === 'Escape') { setAddingAdhoc(false); setAdhocName(''); }
              }}
              className="flex-1 px-3 py-2 rounded-lg border border-border bg-surface text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/50"
            />
            <Button variant="primary" size="sm" onClick={handleAddAdhoc}>{t('voice.bookSettings.addButton')}</Button>
            <Button variant="secondary" size="sm" onClick={() => { setAddingAdhoc(false); setAdhocName(''); }}>{t('voice.bookSettings.cancelButton')}</Button>
          </div>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setAddingAdhoc(true)}
            className="mt-3"
          >
            <Plus className="h-4 w-4 mr-1" /> {t('voice.bookSettings.addSpeaker')}
          </Button>
        )}
      </section>
    </div>
  );
};

const SaveIndicator: React.FC<{ state: 'idle' | 'saving' | 'saved' | 'error' }> = ({ state }) => {
  const { t } = useTranslation();
  if (state === 'idle') return null;
  if (state === 'saving') return <span className="text-text-muted text-xs">{t('voice.saveIndicator.saving')}</span>;
  if (state === 'saved') return <span className="text-accent-mint text-xs">{t('voice.saveIndicator.saved')}</span>;
  return <span className="text-red-500 text-xs">{t('voice.saveIndicator.error')}</span>;
};
