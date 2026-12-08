import type { AdventureItem } from '@/shared/types/adventure.types';
import type { ItemGlyphKind } from '@/design-system/atelier';

export function itemGlyphForPurpose(
  purpose: AdventureItem['purpose'],
): ItemGlyphKind {
  switch (purpose) {
    case 'critical':
      return 'key';
    case 'reward':
      return 'trophy';
    case 'optional':
      return 'gem';
  }
}
