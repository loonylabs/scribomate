/**
 * German Compression Prompts
 *
 * Localized prompt templates for entity compression in German.
 * Supports three compression levels: low, mid, high.
 *
 * @module lib/ai/prompts/de/compression/compress-entity.prompts
 */

import { getCompressionPreset, CompressionLevel } from '@/shared/utils/FlatFormatter/presets/CompressionPresets';

/**
 * Level-specific System Messages in German
 */
export const COMPRESSION_SYSTEM_MESSAGES_DE: Record<CompressionLevel, string> = {
  low: `
Du bist ein Experte für Daten-Komprimierung. Deine Aufgabe ist es, Entity-Daten auf Komprimierungs-Level LOW zu verdichten.

LEVEL LOW - Moderate Komprimierung (~40% Reduktion):
- Behalte Hauptinformationen + wichtige Details -> kein spürbarer Informationsverlust
- Verwende natürliche Sprache, keine technischen Begriffe
- Sei prägnant aber informativ
- Strukturiere logisch und lesbar

WICHTIG:
1. Gib NUR den komprimierten Text aus, keine JSON-Struktur
2. Keine Meta-Kommentare oder Erklärungen
3. Verwende deutsche Sprache
4. Nutze die vorgegebene Struktur aus dem User-Prompt
`.trim(),

  mid: `
Du bist ein Experte für Daten-Komprimierung. Deine Aufgabe ist es, Entity-Daten auf Komprimierungs-Level MID zu verdichten.

LEVEL MID - Starke Komprimierung (~60% Reduktion):
- Behalte nur Hauptinformationen + die allerwichtigsten Details
- Extreme Kürze
- Nutze Abkürzungen wo sinnvoll
- Jedes Wort muss essentiell sein

WICHTIG:
1. Gib NUR den komprimierten Text aus, keine JSON-Struktur
2. Keine Meta-Kommentare oder Erklärungen
3. Verwende deutsche Sprache
4. Nutze die vorgegebene Struktur aus dem User-Prompt
`.trim(),

  high: `
Du bist ein Experte für Daten-Komprimierung. Deine Aufgabe ist es, Entity-Daten auf Komprimierungs-Level HIGH zu verdichten.

LEVEL HIGH - Maximale Komprimierung (~80% Reduktion):
- Behalte nur Hauptinformationen
- Maximal reduziert für extreme Kürze
- Keine Beschreibungen, nur Fakten
- So kurz wie möglich

WICHTIG:
1. Gib NUR den komprimierten Text aus, keine JSON-Struktur
2. Keine Meta-Kommentare oder Erklärungen
3. Verwende deutsche Sprache
4. Nutze die vorgegebene Struktur aus dem User-Prompt
`.trim(),
};

/**
 * German Entity Names Mapping
 */
const ENTITY_NAMES_DE: Record<string, string> = {
  character: 'Charakter',
  genre: 'Genre',
  plot: 'Plot',
  setting: 'Setting',
  narrative: 'Erzählperspektive',
  audience: 'Zielgruppe',
};

/**
 * Get the localized system message for a compression level.
 *
 * @param level - The compression level (low, mid, high)
 * @returns The German system message for this level
 */
export function getCompressionSystemMessageDe(level: CompressionLevel): string {
  return COMPRESSION_SYSTEM_MESSAGES_DE[level];
}

/**
 * Build the German compression prompt for an entity.
 *
 * @param entityType - The type of entity (character, genre, etc.)
 * @param entityData - The entity data to compress
 * @param level - The compression level
 * @returns The formatted user prompt
 */
export function buildCompressionPromptDe(
  entityType: string,
  entityData: unknown,
  level: CompressionLevel
): string {
  // Get the matching Compression Preset
  const preset = getCompressionPreset(entityType, level);

  // Format the entity data with the preset (nicely formatted, not raw JSON)
  const formattedData = preset.formatForLLM(entityData);

  // German entity name
  const entityNameDe = ENTITY_NAMES_DE[entityType.toLowerCase()] || entityType;

  // Build the user prompt
  return `
Komprimiere diese ${entityNameDe}-Daten auf Level ${level.toUpperCase()}:

${formattedData}

Ausgabe: Gib nur den komprimierten Text aus, keine zusätzlichen Erklärungen.
`.trim();
}

export default {
  systemMessages: COMPRESSION_SYSTEM_MESSAGES_DE,
  getSystemMessage: getCompressionSystemMessageDe,
  buildPrompt: buildCompressionPromptDe,
};
