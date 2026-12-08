// src/shared/utils/FlatFormatter/presets/types/EntityTypes.ts
// Re-export entity types from the canonical source

export type {
  Character,
  CharacterRelationships,
  Genre,
  Setting,
  SettingAtmosphere,
  Plot,
  Audience,
  Narrative,
  NarrativeImpact,
  NarrativeStyleElements,
  Section,
} from '@/shared/types/whiteboard.types';

// Section Creator specific types (not in whiteboard.types.ts)

export interface SectionBeat {
  goal: string;
  conflict: string;
  turn: string;
  contentBullets?: string[];
  transition?: string;
  location?: string;
  characters?: string[];
}

export interface PageDraft {
  title: string;
  content: string;
  approach: string;
}

export interface PolishedPage {
  title: string;
  content: string;
  basedOnDraft: string;
}

export interface SectionSummary {
  sectionId: string;
  sectionNr: number;
  sectionName: string;
  hasData: boolean;
  characters: string[];
  timeframe: string;
  plotProgression: string;
  locations: string[];
  newInformation: string;
  importantDetails: string;
  continuityNotes: string;
  mood: string;
  specificDetails: string[];
  openQuestions: string[];
  endState: string;
}

// Extended Section with sectionNr for section creator
export interface SectionWithNumber {
  name: string;
  description: string;
  sectionNr?: number;
}
