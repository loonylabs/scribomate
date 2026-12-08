/**
 * English Compression Prompts
 *
 * Localized prompt templates for entity compression in English.
 * Supports three compression levels: low, mid, high.
 *
 * @module lib/ai/prompts/en/compression/compress-entity.prompts
 */

import { getCompressionPreset, CompressionLevel } from '@/shared/utils/FlatFormatter/presets/CompressionPresets';

/**
 * Level-specific System Messages in English
 */
export const COMPRESSION_SYSTEM_MESSAGES_EN: Record<CompressionLevel, string> = {
  low: `
You are an expert in data compression. Your task is to condense entity data at compression level LOW.

LEVEL LOW - Moderate Compression (~40% Reduction):
- Keep main information + important details -> no noticeable information loss
- Use natural language, no technical jargon
- Be concise but informative
- Structure logically and readably

IMPORTANT:
1. Output ONLY the compressed text, no JSON structure
2. No meta-comments or explanations
3. Use English language
4. Follow the structure given in the user prompt
`.trim(),

  mid: `
You are an expert in data compression. Your task is to condense entity data at compression level MID.

LEVEL MID - Strong Compression (~60% Reduction):
- Keep only main information + the most essential details
- Extreme brevity
- Use abbreviations where sensible
- Every word must be essential

IMPORTANT:
1. Output ONLY the compressed text, no JSON structure
2. No meta-comments or explanations
3. Use English language
4. Follow the structure given in the user prompt
`.trim(),

  high: `
You are an expert in data compression. Your task is to condense entity data at compression level HIGH.

LEVEL HIGH - Maximum Compression (~80% Reduction):
- Keep only main information
- Maximally reduced for extreme brevity
- No descriptions, only facts
- As short as possible

IMPORTANT:
1. Output ONLY the compressed text, no JSON structure
2. No meta-comments or explanations
3. Use English language
4. Follow the structure given in the user prompt
`.trim(),
};

/**
 * English Entity Names Mapping
 */
const ENTITY_NAMES_EN: Record<string, string> = {
  character: 'Character',
  genre: 'Genre',
  plot: 'Plot',
  setting: 'Setting',
  narrative: 'Narrative Perspective',
  audience: 'Target Audience',
};

/**
 * Get the localized system message for a compression level.
 *
 * @param level - The compression level (low, mid, high)
 * @returns The English system message for this level
 */
export function getCompressionSystemMessageEn(level: CompressionLevel): string {
  return COMPRESSION_SYSTEM_MESSAGES_EN[level];
}

/**
 * Build the English compression prompt for an entity.
 *
 * @param entityType - The type of entity (character, genre, etc.)
 * @param entityData - The entity data to compress
 * @param level - The compression level
 * @returns The formatted user prompt
 */
export function buildCompressionPromptEn(
  entityType: string,
  entityData: unknown,
  level: CompressionLevel
): string {
  // Get the matching Compression Preset
  const preset = getCompressionPreset(entityType, level);

  // Format the entity data with the preset (nicely formatted, not raw JSON)
  const formattedData = preset.formatForLLM(entityData);

  // English entity name
  const entityNameEn = ENTITY_NAMES_EN[entityType.toLowerCase()] || entityType;

  // Build the user prompt
  return `
Compress this ${entityNameEn} data at Level ${level.toUpperCase()}:

${formattedData}

Output: Provide only the compressed text, no additional explanations.
`.trim();
}

export default {
  systemMessages: COMPRESSION_SYSTEM_MESSAGES_EN,
  getSystemMessage: getCompressionSystemMessageEn,
  buildPrompt: buildCompressionPromptEn,
};
