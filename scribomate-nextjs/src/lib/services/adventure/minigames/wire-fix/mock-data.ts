/**
 * Wire Fix — Sandbox Mock-Data
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

export interface WireFixMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'wire-fix' };
}

export const WIRE_FIX_MOCK_VARIANTS: WireFixMockVariant[] = [
  {
    id: 'plain-easy',
    label: 'Plain Easy (6 attempts)',
    config: { kind: 'wire-fix', difficulty: 'easy' },
  },
  {
    id: 'plain-medium',
    label: 'Plain Medium (5 attempts)',
    config: { kind: 'wire-fix', difficulty: 'medium' },
  },
  {
    id: 'plain-hard',
    label: 'Plain Hard (4 attempts)',
    config: { kind: 'wire-fix', difficulty: 'hard' },
  },
  {
    id: 'scifi-console-medium',
    label: 'Sci-Fi: rewire the console (medium)',
    config: {
      kind: 'wire-fix',
      difficulty: 'medium',
      narrativeHook: {
        de: 'Die Konsole funkt — vier Kabel hängen lose. Verbinde sie korrekt, bevor die Sicherung durchbrennt.',
        en: 'The console is sparking — four cables hang loose. Connect them correctly before the fuse blows.',
      },
    },
  },
];
