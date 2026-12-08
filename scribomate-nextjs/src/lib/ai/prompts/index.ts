/**
 * Prompt Registry - Central registry for all localized prompts.
 *
 * This module provides access to prompt templates for all entities
 * across all supported locales.
 *
 * @module lib/ai/prompts
 */

import { Locale } from '../schemas/types';
import { PromptTemplate, PromptRegistry, LocalePromptRegistries } from './types';

// Re-export types
export * from './types';

// Import locale-specific prompt registries

// German prompts - Book Creator
import { genrePromptsDe } from './de/book-creator/genre.prompts';
import { worldLorePromptsDe } from './de/book-creator/world-lore.prompts';
import { characterPromptsDe } from './de/book-creator/character.prompts';
import { settingPromptsDe } from './de/book-creator/setting.prompts';
import { audiencePromptsDe } from './de/book-creator/audience.prompts';
import { plotPromptsDe } from './de/book-creator/plot.prompts';
import { narrativePromptsDe } from './de/book-creator/narrative.prompts';
import { stylePromptsDe } from './de/book-creator/style.prompts';
import { sectionPromptsDe } from './de/book-creator/section.prompts';
import { bookTitlePromptsDe } from './de/book-creator/book-title.prompts';

// German prompts - Section Creator
import { beatsPromptsDe } from './de/section-creator/beats.prompts';
import { draftsPromptsDe } from './de/section-creator/drafts.prompts';
import { critiquePromptsDe } from './de/section-creator/critique.prompts';
import { rewritePromptsDe } from './de/section-creator/rewrite.prompts';
import { summaryPromptsDe } from './de/section-creator/summary.prompts';

// German prompts - Text Improvement
import { synonymPromptsDe } from './de/text-improvement/synonym.prompts';

// English prompts - Book Creator
import { genrePromptsEn } from './en/book-creator/genre.prompts';
import { worldLorePromptsEn } from './en/book-creator/world-lore.prompts';
import { characterPromptsEn } from './en/book-creator/character.prompts';
import { settingPromptsEn } from './en/book-creator/setting.prompts';
import { audiencePromptsEn } from './en/book-creator/audience.prompts';
import { plotPromptsEn } from './en/book-creator/plot.prompts';
import { narrativePromptsEn } from './en/book-creator/narrative.prompts';
import { stylePromptsEn } from './en/book-creator/style.prompts';
import { sectionPromptsEn } from './en/book-creator/section.prompts';
import { bookTitlePromptsEn } from './en/book-creator/book-title.prompts';

// English prompts - Section Creator
import { beatsPromptsEn } from './en/section-creator/beats.prompts';
import { draftsPromptsEn } from './en/section-creator/drafts.prompts';
import { critiquePromptsEn } from './en/section-creator/critique.prompts';
import { rewritePromptsEn } from './en/section-creator/rewrite.prompts';
import { summaryPromptsEn } from './en/section-creator/summary.prompts';

// English prompts - Text Improvement
import { synonymPromptsEn } from './en/text-improvement/synonym.prompts';

/**
 * German prompt registry.
 */
export const promptsRegistryDe: PromptRegistry = {
  // Book Creator
  genre: genrePromptsDe,
  worldLore: worldLorePromptsDe,
  character: characterPromptsDe,
  setting: settingPromptsDe,
  audience: audiencePromptsDe,
  plot: plotPromptsDe,
  narrative: narrativePromptsDe,
  style: stylePromptsDe,
  section: sectionPromptsDe,
  bookTitle: bookTitlePromptsDe,
  // Section Creator
  beats: beatsPromptsDe,
  drafts: draftsPromptsDe,
  critique: critiquePromptsDe,
  rewrite: rewritePromptsDe,
  summary: summaryPromptsDe,
  // Text Improvement
  synonym: synonymPromptsDe,
};

/**
 * English prompt registry.
 */
export const promptsRegistryEn: PromptRegistry = {
  // Book Creator
  genre: genrePromptsEn,
  worldLore: worldLorePromptsEn,
  character: characterPromptsEn,
  setting: settingPromptsEn,
  audience: audiencePromptsEn,
  plot: plotPromptsEn,
  narrative: narrativePromptsEn,
  style: stylePromptsEn,
  section: sectionPromptsEn,
  bookTitle: bookTitlePromptsEn,
  // Section Creator
  beats: beatsPromptsEn,
  drafts: draftsPromptsEn,
  critique: critiquePromptsEn,
  rewrite: rewritePromptsEn,
  summary: summaryPromptsEn,
  // Text Improvement
  synonym: synonymPromptsEn,
};

/**
 * All prompt registries by locale.
 */
export const promptRegistries: LocalePromptRegistries = {
  de: promptsRegistryDe,
  en: promptsRegistryEn,
};

/**
 * Get prompts for a specific locale.
 *
 * @param locale - The locale to get prompts for
 * @returns The prompt registry for that locale
 */
export function getPromptsForLocale(locale: Locale): PromptRegistry {
  return promptRegistries[locale];
}

/**
 * Get a specific prompt template.
 *
 * @param entityName - The entity name
 * @param locale - The locale
 * @returns The prompt template or undefined
 */
export function getPromptTemplate(
  entityName: string,
  locale: Locale
): PromptTemplate | undefined {
  return promptRegistries[locale][entityName];
}

/**
 * Check if a prompt exists for an entity and locale.
 *
 * @param entityName - The entity name
 * @param locale - The locale
 * @returns True if prompt exists
 */
export function hasPromptTemplate(entityName: string, locale: Locale): boolean {
  return entityName in promptRegistries[locale];
}

/**
 * Register a prompt template dynamically.
 *
 * @param entityName - The entity name
 * @param locale - The locale
 * @param template - The prompt template
 */
export function registerPromptTemplate(
  entityName: string,
  locale: Locale,
  template: PromptTemplate
): void {
  promptRegistries[locale][entityName] = template;
}

/**
 * Get all entities that have prompts for a locale.
 *
 * @param locale - The locale
 * @returns Array of entity names
 */
export function getEntitiesWithPrompts(locale: Locale): string[] {
  return Object.keys(promptRegistries[locale]);
}
