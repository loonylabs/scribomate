import { Drama, Gem, Laugh, Search, Swords, Users, type LucideIcon } from 'lucide-react';
import type { AdventureGenre } from '@/shared/types/adventure.types';

export const GENRE_ICON: Record<AdventureGenre, LucideIcon> = {
  comedy: Laugh,
  'comedy-snark': Drama,
  mystery: Search,
  'heroic-quest': Swords,
  'treasure-hunt': Gem,
  friendship: Users,
};
