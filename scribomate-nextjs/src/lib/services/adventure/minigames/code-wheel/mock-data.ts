/**
 * Code Wheel — Sandbox Mock-Data
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';

export interface CodeWheelMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'code-wheel' };
}

export const CODE_WHEEL_MOCK_VARIANTS: CodeWheelMockVariant[] = [
  {
    id: 'sun-mountain-key',
    label: 'Sun · Mountain · Key',
    config: {
      kind: 'code-wheel',
      difficulty: 'easy',
      hintLyric: {
        de: 'Wenn die Morgensonne dem feurigen Berg weicht, öffnet sich das Tor mit dem alten Schlüssel.',
        en: 'When the morning sun yields to the fiery mountain, the gate opens with the old key.',
      },
      rings: [
        { symbols: [{ de: '☀', en: '☀' }, { de: '☾', en: '☾' }, { de: '★', en: '★' }, { de: '☁', en: '☁' }, { de: '⚡', en: '⚡' }, { de: '◯', en: '◯' }], correctIndex: 0 },
        { symbols: [{ de: '🌊', en: '🌊' }, { de: '🌋', en: '🌋' }, { de: '🌳', en: '🌳' }, { de: '🌸', en: '🌸' }, { de: '🍄', en: '🍄' }, { de: '🪨', en: '🪨' }], correctIndex: 1 },
        { symbols: [{ de: '🗝', en: '🗝' }, { de: '🔮', en: '🔮' }, { de: '🪞', en: '🪞' }, { de: '📜', en: '📜' }, { de: '⚔', en: '⚔' }, { de: '🪙', en: '🪙' }], correctIndex: 0 },
      ],
    },
  },
];
