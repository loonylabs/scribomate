'use client';

/**
 * /admin/minigames/[type] — Per-Game Sandbox
 *
 * Plays the requested mini-game in isolation. Side panel offers:
 *   - Difficulty toggle (easy / medium / hard)
 *   - Mock-Variant dropdown (per-game registered variants)
 *   - Replay button (forces a re-mount of the game)
 *   - Event log (shows the MiniGameResult emitted by the game)
 *
 * Resets the game on any config change. AdminGuard-gated.
 */

import { useState, useCallback, useMemo, use } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { AdminGuard } from '@/components/shared';
import { MINIGAME_REGISTRY } from '@/lib/services/adventure/minigames/pool';
import { SIMON_SAYS_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/simon-says/mock-data';
import { PENDULUM_STRIKE_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/pendulum-strike/mock-data';
import { NUMBER_CRACKER_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/number-cracker/mock-data';
import { WIRE_FIX_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/wire-fix/mock-data';
import { DEDUCTION_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/deduction/mock-data';
import { FREQUENCY_SCAN_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/frequency-scan/mock-data';
import { BUTTON_MASH_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/button-mash/mock-data';
import { INSULT_DUEL_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/insult-duel/mock-data';
import { VOODOO_RECIPE_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/voodoo-recipe/mock-data';
import { IMPERIUS_RESIST_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/imperius-resist/mock-data';
import { SWORD_PARRY_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/sword-parry/mock-data';
import { LOCKBOX_DIAL_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/lockbox-dial/mock-data';
import { VALVE_PRESSURE_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/valve-pressure/mock-data';
import { RUNE_TRACE_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/rune-trace/mock-data';
import { STEALTH_STEP_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/stealth-step/mock-data';
import { PIPE_ROUTING_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/pipe-routing/mock-data';
import { CRANK_PUMP_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/crank-pump/mock-data';
import { CIRCUIT_SWITCHES_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/circuit-switches/mock-data';
import { WORDLE_CIPHER_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/wordle-cipher/mock-data';
import { WHISPER_LISTEN_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/whisper-listen/mock-data';
import { SPELL_DUEL_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/spell-duel/mock-data';
import { SWIPE_JUDGEMENT_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/swipe-judgement/mock-data';
import { SEQUENCE_PUZZLE_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/sequence-puzzle/mock-data';
import { LIAR_DETECTOR_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/liar-detector/mock-data';
import { REIGNS_DECISION_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/reigns-decision/mock-data';
import { MIND_MELD_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/mind-meld/mock-data';
import { CODE_WHEEL_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/code-wheel/mock-data';
import { STRESS_METER_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/stress-meter/mock-data';
import { CONTRADICTION_SPOTTER_MOCK_VARIANTS } from '@/lib/services/adventure/minigames/contradiction-spotter/mock-data';
import type { MiniGameContext } from '@/components/adventure/minigames/MiniGameOverlay';
import { MiniGameOverlay } from '@/components/adventure/minigames/MiniGameOverlay';
import { Button } from '@/components/design-system/Button';
import type {
  MiniGameConfig,
  MiniGameKind,
  MiniGameResult,
} from '@/shared/types/adventure.minigames.types';
import type { DareDifficulty } from '@/shared/types/adventure.types';

interface ResultLogEntry {
  at: string;
  result: MiniGameResult;
}

function isValidKind(kind: string): kind is MiniGameKind {
  return kind in MINIGAME_REGISTRY;
}

function MiniGameDetailContent({ kind }: { kind: MiniGameKind }) {
  const router = useRouter();
  const meta = MINIGAME_REGISTRY[kind];

  const variants = useMemo(() => {
    if (kind === 'simon-says') return SIMON_SAYS_MOCK_VARIANTS;
    if (kind === 'pendulum-strike') return PENDULUM_STRIKE_MOCK_VARIANTS;
    if (kind === 'number-cracker') return NUMBER_CRACKER_MOCK_VARIANTS;
    if (kind === 'wire-fix') return WIRE_FIX_MOCK_VARIANTS;
    if (kind === 'deduction') return DEDUCTION_MOCK_VARIANTS;
    if (kind === 'frequency-scan') return FREQUENCY_SCAN_MOCK_VARIANTS;
    if (kind === 'button-mash') return BUTTON_MASH_MOCK_VARIANTS;
    if (kind === 'insult-duel') return INSULT_DUEL_MOCK_VARIANTS;
    if (kind === 'voodoo-recipe') return VOODOO_RECIPE_MOCK_VARIANTS;
    if (kind === 'imperius-resist') return IMPERIUS_RESIST_MOCK_VARIANTS;
    if (kind === 'sword-parry') return SWORD_PARRY_MOCK_VARIANTS;
    if (kind === 'lockbox-dial') return LOCKBOX_DIAL_MOCK_VARIANTS;
    if (kind === 'valve-pressure') return VALVE_PRESSURE_MOCK_VARIANTS;
    if (kind === 'rune-trace') return RUNE_TRACE_MOCK_VARIANTS;
    if (kind === 'stealth-step') return STEALTH_STEP_MOCK_VARIANTS;
    if (kind === 'pipe-routing') return PIPE_ROUTING_MOCK_VARIANTS;
    if (kind === 'crank-pump') return CRANK_PUMP_MOCK_VARIANTS;
    if (kind === 'circuit-switches') return CIRCUIT_SWITCHES_MOCK_VARIANTS;
    if (kind === 'wordle-cipher') return WORDLE_CIPHER_MOCK_VARIANTS;
    if (kind === 'whisper-listen') return WHISPER_LISTEN_MOCK_VARIANTS;
    if (kind === 'spell-duel') return SPELL_DUEL_MOCK_VARIANTS;
    if (kind === 'swipe-judgement') return SWIPE_JUDGEMENT_MOCK_VARIANTS;
    if (kind === 'sequence-puzzle') return SEQUENCE_PUZZLE_MOCK_VARIANTS;
    if (kind === 'liar-detector') return LIAR_DETECTOR_MOCK_VARIANTS;
    if (kind === 'reigns-decision') return REIGNS_DECISION_MOCK_VARIANTS;
    if (kind === 'mind-meld') return MIND_MELD_MOCK_VARIANTS;
    if (kind === 'code-wheel') return CODE_WHEEL_MOCK_VARIANTS;
    if (kind === 'stress-meter') return STRESS_METER_MOCK_VARIANTS;
    if (kind === 'contradiction-spotter') return CONTRADICTION_SPOTTER_MOCK_VARIANTS;
    return [];
  }, [kind]);

  const [difficulty, setDifficulty] = useState<DareDifficulty>('medium');
  const [variantId, setVariantId] = useState<string>(variants[0]?.id ?? '');
  const [sessionId, setSessionId] = useState(0);
  const [resultLog, setResultLog] = useState<ResultLogEntry[]>([]);
  const [running, setRunning] = useState(true);

  // Pick variant config, override with difficulty toggle
  const variantConfig = variants.find((v) => v.id === variantId);
  const config: MiniGameConfig = useMemo(() => {
    if (variantConfig) {
      return { ...variantConfig.config, difficulty } as MiniGameConfig;
    }
    // Fallback for games without registered variants yet
    return { kind, difficulty } as MiniGameConfig;
  }, [variantConfig, kind, difficulty]);

  // Class C games need skeleton-style lookups. In sandbox, mock-variants
  // carry the resolved values directly — wrap them in a context object
  // that MiniGameOverlay expects.
  const miniGameContext: MiniGameContext | undefined = useMemo(() => {
    if (kind === 'deduction' && variantConfig && 'correctFactText' in variantConfig) {
      const factText = (variantConfig as { correctFactText: typeof variantConfig.config.distractorTexts[0] }).correctFactText;
      const factId = (variantConfig.config as { correctFactId: string }).correctFactId;
      return {
        resolveFactText: (id: string) => (id === factId ? factText : null),
      };
    }
    if (kind === 'voodoo-recipe' && variantConfig && 'itemNames' in variantConfig) {
      const v = variantConfig as {
        itemNames: Record<string, { de?: string; en?: string }>;
        distractorItemIds: string[];
      };
      return {
        resolveItemName: (id: string) => v.itemNames[id] ?? null,
        resolveVoodooDistractorItemIds: (_correct, count) => v.distractorItemIds.slice(0, count),
      };
    }
    if (kind === 'contradiction-spotter' && variantConfig && 'factOptions' in variantConfig) {
      const v = variantConfig as {
        factOptions: Array<{ id: string; text: { de: string; en: string } }>;
      };
      return {
        resolveContradictionFacts: () => v.factOptions,
      };
    }
    return undefined;
  }, [kind, variantConfig]);

  const handleResolve = useCallback((result: MiniGameResult) => {
    setResultLog((log) => [
      { at: new Date().toLocaleTimeString(), result },
      ...log,
    ]);
    setRunning(false);
  }, []);

  const handleReplay = useCallback(() => {
    setSessionId((id) => id + 1);
    setRunning(true);
  }, []);

  return (
    <ScreenLayout>
      <div className="container mx-auto max-w-6xl px-6 py-6">
        <button
          type="button"
          onClick={() => router.push('/admin/minigames')}
          className="mb-4 flex items-center gap-1 text-sm text-text-muted hover:text-text-primary"
        >
          <ArrowLeft className="h-4 w-4" /> Back to index
        </button>

        <div className="mb-6">
          <h1 className="text-2xl font-bold text-text-primary">{meta.label}</h1>
          <p className="text-sm text-text-secondary">{meta.description}</p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
          {/* Game area */}
          <div className="relative min-h-[500px] rounded-xl border border-border bg-panel">
            {running ? (
              <div key={sessionId} className="flex h-full items-center justify-center">
                <MiniGameOverlay
                  config={config}
                  onResolve={handleResolve}
                  context={miniGameContext}
                />
              </div>
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-4 p-8">
                <p className="text-text-secondary">Game ended. See result in side panel.</p>
                <Button variant="cta" onClick={handleReplay}>
                  Replay
                </Button>
              </div>
            )}
          </div>

          {/* Side panel */}
          <aside className="space-y-4 rounded-xl border border-border bg-panel p-5">
            <ConfigSection title="Difficulty">
              <div className="flex gap-1">
                {(['easy', 'medium', 'hard'] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      setDifficulty(d);
                      handleReplay();
                    }}
                    className={[
                      'flex-1 rounded-md border px-2 py-1.5 text-xs font-medium',
                      difficulty === d
                        ? 'border-mint-500 bg-mint-500/20 text-mint-300'
                        : 'border-border text-text-secondary hover:bg-highlight-hover',
                    ].join(' ')}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </ConfigSection>

            {variants.length > 0 && (
              <ConfigSection title="Mock Variant">
                <select
                  value={variantId}
                  onChange={(e) => {
                    setVariantId(e.target.value);
                    handleReplay();
                  }}
                  className="w-full rounded-md border border-border bg-panel px-2 py-1.5 text-xs text-text-primary"
                >
                  {variants.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </ConfigSection>
            )}

            <ConfigSection title="Controls">
              <Button variant="cta" size="sm" onClick={handleReplay} className="w-full">
                Replay
              </Button>
            </ConfigSection>

            <ConfigSection title={`Result Log (${resultLog.length})`}>
              {resultLog.length === 0 ? (
                <p className="text-xs text-text-muted">No runs yet.</p>
              ) : (
                <ul className="space-y-1 text-xs">
                  {resultLog.slice(0, 8).map((entry, i) => (
                    <li
                      key={i}
                      className="flex justify-between border-b border-border/50 py-1 last:border-0"
                    >
                      <span
                        className={
                          entry.result.outcome === 'success'
                            ? 'text-green-500'
                            : entry.result.outcome === 'partial'
                              ? 'text-amber-500'
                              : 'text-red-500'
                        }
                      >
                        {entry.result.outcome}
                      </span>
                      <span className="text-text-muted">{entry.at}</span>
                    </li>
                  ))}
                </ul>
              )}
              {resultLog.length > 0 && (
                <button
                  type="button"
                  onClick={() => setResultLog([])}
                  className="mt-2 text-xs text-text-muted hover:text-text-primary"
                >
                  Clear
                </button>
              )}
            </ConfigSection>

            <ConfigSection title="Metadata">
              <dl className="space-y-1 text-xs text-text-secondary">
                <Row label="Class" value={meta.contentClass} />
                <Row label="Skill" value={meta.skillType} />
                <Row label="Age min" value={String(meta.ageMin)} />
                <Row label="Combat" value={meta.combatSuitable ? 'yes' : 'no'} />
                <Row label="Genres" value={meta.genreAffinity.join(', ')} />
              </dl>
            </ConfigSection>
          </aside>
        </div>
      </div>
    </ScreenLayout>
  );
}

function ConfigSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-1.5 text-xs font-bold uppercase tracking-wide text-text-muted">{title}</h3>
      {children}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <dt>{label}:</dt>
      <dd className="text-text-primary">{value}</dd>
    </div>
  );
}

export default function MiniGameDetailPage({
  params,
}: {
  params: Promise<{ type: string }>;
}) {
  const { type } = use(params);

  if (!isValidKind(type)) {
    return (
      <AdminGuard>
        <ScreenLayout>
          <div className="container mx-auto max-w-2xl px-6 py-12 text-center">
            <h1 className="text-2xl font-bold text-text-primary">Unknown mini-game</h1>
            <p className="mt-2 text-text-secondary">
              The kind <code className="text-red-500">{type}</code> is not in the registry.
            </p>
          </div>
        </ScreenLayout>
      </AdminGuard>
    );
  }

  return (
    <AdminGuard>
      <MiniGameDetailContent kind={type} />
    </AdminGuard>
  );
}
