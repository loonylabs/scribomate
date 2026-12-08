// src/shared/utils/FlatFormatter/presets/types/ProcessedEntityTypes.ts
import { ProcessedEntity } from '../BasePreset';

export interface ProcessedCharacter extends ProcessedEntity {
  Name: string;
  Beschreibung: string;
  Aussehen: string;
  Stärken: string;
  Schwächen: string;
  Spezialität: string;
  Beziehungen: string;
  Selbstbild: string;
}

export interface ProcessedGenre extends ProcessedEntity {
  Name: string;
  Beschreibung: string;
  Kernelemente: string;
}

export interface ProcessedSetting extends ProcessedEntity {
  Name: string;
  Beschreibung: string;
  Ort: string;
  Zeit: string;
  Stimmung: string;
  'Sensorische Details': string;
  'Thematische Elemente': string;
  Kernelemente: string;
}

export interface ProcessedPlot extends ProcessedEntity {
  Name: string;
  Beschreibung: string;
  Schlüsselmomente: string;
}

export interface ProcessedAudience extends ProcessedEntity {
  Name: string;
  Beschreibung: string;
  'Übergeordnete Gruppe': string;
  Alter: string;
  Bedürfnisse: string;
  Vorlieben: string;
  Abneigungen: string;
  Intellekt: string;
  Interessen: string;
}

export interface ProcessedNarrativ extends ProcessedEntity {
  Name: string;
  Beschreibung: string;
  Erzähltechnik: string;
  'Zeitliche Struktur': string;
  Perspektive: string;
  Lesererfahrung: string;
  'Narrative Stärken': string;
  Herausforderungen: string;
  'Dialog Anteil': string;
  'Dialog Stil': string;
  'Sprachlicher Stil': string;
  Satzkomplexität: string;
  Rhythmus: string;
}

export interface ProcessedSection extends ProcessedEntity {
  Name: string;
  Beschreibung: string;
}

export interface ProcessedSectionBeat extends ProcessedEntity {
  Ziel: string;
  Konflikt: string;
  Wendung: string;
}

export interface ProcessedPageDraft extends ProcessedEntity {
  Titel: string;
  Ansatz: string;
  'Basiert auf Beat': string;
  'Inhalt (Auszug)': string;
}

export interface ProcessedPolishedPage extends ProcessedEntity {
  Titel: string;
  'Basiert auf Entwurf': string;
  'Inhalt (Auszug)': string;
}

export interface ProcessedSectionSummary extends ProcessedEntity {
  'Section Nr': number;
  'Section Name': string;
  'Zeitrahmen': string;
  'Handlungsfortschritt': string;
  'Charaktere': string;
  'Schauplätze': string;
  'Neue Informationen': string;
  'Wichtige Details': string;
  'Kontinuitätshinweise': string;
  'Stimmung': string;
  'Spezifische Details': string;
  'Offene Fragen': string;
  'Zustand am Ende': string;
}