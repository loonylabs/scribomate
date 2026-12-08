/**
 * Badge Configuration for AI Models
 * Defines styling and labels for model badges
 */

import type { BadgeType } from '@/lib/contexts/ModelSelectionContext';

export interface BadgeConfig {
  label: string;
  labelDe: string;
  className: string;
}

/**
 * Model Badge Configuration
 * All badge types with their styling and labels
 */
export const MODEL_BADGE_CONFIG: Record<BadgeType, BadgeConfig> = {
  // Style badges
  verbose: {
    label: 'Verbose',
    labelDe: 'Ausführlich',
    className: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300',
  },
  concise: {
    label: 'Concise',
    labelDe: 'Knapp',
    className: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300',
  },
  creative: {
    label: 'Creative',
    labelDe: 'Kreativ',
    className: 'bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-300',
  },
  analytical: {
    label: 'Analytical',
    labelDe: 'Analytisch',
    className: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300',
  },
  fast: {
    label: 'Fast',
    labelDe: 'Schnell',
    className: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/30 dark:text-cyan-300',
  },
  balanced: {
    label: 'Balanced',
    labelDe: 'Ausgewogen',
    className: 'bg-gray-100 text-gray-700 dark:bg-gray-700/50 dark:text-gray-300',
  },
  // Cost/tier badges
  'super-budget': {
    label: 'Super Cheap',
    labelDe: 'Super Günstig',
    className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300',
  },
  budget: {
    label: 'Cheap',
    labelDe: 'Günstig',
    className: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300',
  },
  allround: {
    label: 'Allround',
    labelDe: 'Allround',
    className: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300',
  },
  premium: {
    label: 'Premium',
    labelDe: 'Premium',
    className: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300',
  },
} as const;

/**
 * Reasoning Badge Configuration
 * Displayed for models with extended thinking/reasoning capabilities
 */
export const REASONING_BADGE_CONFIG: BadgeConfig = {
  label: 'Reasoning',
  labelDe: 'Reasoning',
  className: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300',
};

/**
 * Get badge label based on locale
 */
export function getBadgeLabel(badge: BadgeType, locale: string = 'en'): string {
  const config = MODEL_BADGE_CONFIG[badge];
  return locale === 'de' ? config.labelDe : config.label;
}

/**
 * Get badge config
 */
export function getBadgeConfig(badge: BadgeType): BadgeConfig {
  return MODEL_BADGE_CONFIG[badge];
}
