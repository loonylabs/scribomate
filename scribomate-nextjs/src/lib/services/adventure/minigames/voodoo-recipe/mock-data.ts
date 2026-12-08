/**
 * Voodoo Recipe — Sandbox Mock-Data
 *
 * Bundles candidate item-ids + their display names. Production reads the
 * correct + reachable distractor ids from skeleton and resolves names via
 * MiniGameContext.resolveItemName.
 */

import type { MiniGameConfig } from '@/shared/types/adventure.minigames.types';
import type { LocaleString } from '@/shared/types/adventure.types';

export interface VoodooRecipeMockVariant {
  id: string;
  label: string;
  config: MiniGameConfig & { kind: 'voodoo-recipe' };
  /** Sandbox-provided distractor item ids (production: AdventureGameShell pulls from skeleton). */
  distractorItemIds: string[];
  /** Sandbox-provided item-id → display-name lookup table. */
  itemNames: Record<string, LocaleString>;
}

export const VOODOO_RECIPE_MOCK_VARIANTS: VoodooRecipeMockVariant[] = [
  {
    id: 'stinky-glow-dead-easy',
    label: 'Easy (5 candidates)',
    config: {
      kind: 'voodoo-recipe',
      difficulty: 'easy',
      recipeDescription: {
        de: 'Ich brauche etwas das stinkt, etwas das leuchtet, und etwas von einem Toten.',
        en: 'I need something that stinks, something that glows, and something from the dead.',
      },
      correctItemIds: ['alter_kaese', 'gluehwuermchen', 'knochen'],
      narrativeHook: {
        de: 'Die Hexe wartet ungeduldig. Das Rezept ist seltsam — aber präzise.',
        en: 'The witch waits impatiently. The recipe is strange — but precise.',
      },
    },
    distractorItemIds: ['rose', 'wasserflasche'],
    itemNames: {
      alter_kaese: { de: 'Alter Käse', en: 'Old cheese' },
      gluehwuermchen: { de: 'Glühwürmchen im Glas', en: 'Firefly in a jar' },
      knochen: { de: 'Knochen', en: 'Bone' },
      rose: { de: 'Frische Rose', en: 'Fresh rose' },
      wasserflasche: { de: 'Wasserflasche', en: 'Water bottle' },
    },
  },
  {
    id: 'stinky-glow-dead-medium',
    label: 'Medium (7 candidates)',
    config: {
      kind: 'voodoo-recipe',
      difficulty: 'medium',
      recipeDescription: {
        de: 'Ich brauche etwas das stinkt, etwas das leuchtet, und etwas von einem Toten.',
        en: 'I need something that stinks, something that glows, and something from the dead.',
      },
      correctItemIds: ['alter_kaese', 'gluehwuermchen', 'knochen'],
    },
    distractorItemIds: ['rose', 'wasserflasche', 'apfel', 'schluessel'],
    itemNames: {
      alter_kaese: { de: 'Alter Käse', en: 'Old cheese' },
      gluehwuermchen: { de: 'Glühwürmchen im Glas', en: 'Firefly in a jar' },
      knochen: { de: 'Knochen', en: 'Bone' },
      rose: { de: 'Frische Rose', en: 'Fresh rose' },
      wasserflasche: { de: 'Wasserflasche', en: 'Water bottle' },
      apfel: { de: 'Roter Apfel', en: 'Red apple' },
      schluessel: { de: 'Rostiger Schlüssel', en: 'Rusty key' },
    },
  },
  {
    id: 'stinky-glow-dead-hard',
    label: 'Hard (9 candidates)',
    config: {
      kind: 'voodoo-recipe',
      difficulty: 'hard',
      recipeDescription: {
        de: 'Ich brauche etwas das stinkt, etwas das leuchtet, und etwas von einem Toten.',
        en: 'I need something that stinks, something that glows, and something from the dead.',
      },
      correctItemIds: ['alter_kaese', 'gluehwuermchen', 'knochen'],
    },
    distractorItemIds: ['rose', 'wasserflasche', 'apfel', 'schluessel', 'feder', 'muenze'],
    itemNames: {
      alter_kaese: { de: 'Alter Käse', en: 'Old cheese' },
      gluehwuermchen: { de: 'Glühwürmchen im Glas', en: 'Firefly in a jar' },
      knochen: { de: 'Knochen', en: 'Bone' },
      rose: { de: 'Frische Rose', en: 'Fresh rose' },
      wasserflasche: { de: 'Wasserflasche', en: 'Water bottle' },
      apfel: { de: 'Roter Apfel', en: 'Red apple' },
      schluessel: { de: 'Rostiger Schlüssel', en: 'Rusty key' },
      feder: { de: 'Schwarze Feder', en: 'Black feather' },
      muenze: { de: 'Alte Goldmünze', en: 'Old gold coin' },
    },
  },
];
