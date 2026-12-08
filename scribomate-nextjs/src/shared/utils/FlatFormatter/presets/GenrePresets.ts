// src/shared/utils/FlatFormatter/presets/GenrePresets.ts
import { BasePreset } from './BasePreset';
import { Genre } from './types/EntityTypes';
import { ProcessedGenre } from './types/ProcessedEntityTypes';

export class GenrePreset extends BasePreset<Genre, ProcessedGenre> {
  constructor() {
    super('Genre');
  }

  protected preprocessEntity(genre: Genre): ProcessedGenre {
    return {
      'Name': genre.name,
      'Beschreibung': genre.description,
      'Kernelemente': genre.coreElements?.join(', ') || 'Keine angegeben'
    };
  }
}

// Singleton Instance
export const genrePreset = new GenrePreset();
