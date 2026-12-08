/**
 * Feature Flags and Configuration
 */

export interface FeatureConfig {
  id: string;
  name: string;
  enabled: boolean;
  description?: string;
  tier?: 'free' | 'basic' | 'pro' | 'enterprise';
  beta?: boolean;
}

// Feature Flags
export const FEATURES: Record<string, FeatureConfig> = {
  // Core Features
  BOOK_CREATION: {
    id: 'book-creation',
    name: 'Book Creation',
    enabled: true,
    description: 'Create and generate books with AI'
  },
  WHITEBOARD: {
    id: 'whiteboard',
    name: 'Whiteboard',
    enabled: true,
    description: 'Brainstorming and ideation canvas'
  },
  WHITEBOARD_STORY_PREVIEW: {
    id: 'whiteboard-story-preview',
    name: 'Whiteboard Story Preview',
    enabled: false,
    beta: true,
    description: 'Visual story preview with characters, settings, and relationships on extraction page'
  },
  SECTION_CREATOR: {
    id: 'section-creator',
    name: 'Section Creator',
    enabled: true,
    description: 'Create book sections with AI'
  },

  // TTS Features
  TTS_ENABLED: {
    id: 'tts',
    name: 'Text-to-Speech',
    enabled: true,
    description: 'Read content aloud'
  },
  TTS_MULTIPLE_VOICES: {
    id: 'tts-voices',
    name: 'Multiple TTS Voices',
    enabled: true,
    tier: 'basic',
    description: 'Choose from multiple voices'
  },

  // Synonym Features
  SYNONYM_FINDER: {
    id: 'synonym-finder',
    name: 'Synonym Finder',
    enabled: true,
    description: 'Find word alternatives'
  },
  SYNONYM_AI_POWERED: {
    id: 'synonym-ai',
    name: 'AI-Powered Synonyms',
    enabled: true,
    tier: 'basic',
    description: 'AI-enhanced synonym suggestions'
  },

  // Pro Features
  ADVANCED_MODELS: {
    id: 'advanced-models',
    name: 'Advanced AI Models',
    enabled: true,
    tier: 'pro',
    description: 'Access to premium AI models'
  },
  EXPORT_EPUB: {
    id: 'export-epub',
    name: 'EPUB Export',
    enabled: true,
    tier: 'pro',
    description: 'Export books as EPUB'
  },
  EXPORT_PDF: {
    id: 'export-pdf',
    name: 'PDF Export',
    enabled: true,
    tier: 'pro',
    description: 'Export books as PDF'
  },

  // Beta Features
  COLLABORATIVE_EDITING: {
    id: 'collaborative',
    name: 'Collaborative Editing',
    enabled: false,
    beta: true,
    description: 'Real-time collaboration'
  },
  AI_ILLUSTRATIONS: {
    id: 'ai-illustrations',
    name: 'AI Illustrations',
    enabled: false,
    beta: true,
    tier: 'enterprise',
    description: 'Generate book illustrations with AI'
  }
};

/**
 * Check if a feature is enabled
 */
export function isFeatureEnabled(featureId: string): boolean {
  const feature = Object.values(FEATURES).find(f => f.id === featureId);
  return feature?.enabled ?? false;
}

/**
 * Check if a feature is available for a tier
 */
export function isFeatureAvailableForTier(
  featureId: string,
  userTier: 'free' | 'basic' | 'pro' | 'enterprise'
): boolean {
  const feature = Object.values(FEATURES).find(f => f.id === featureId);
  if (!feature) return false;
  if (!feature.enabled) return false;

  // No tier requirement means available to all
  if (!feature.tier) return true;

  const tierOrder = ['free', 'basic', 'pro', 'enterprise'];
  const featureTierIndex = tierOrder.indexOf(feature.tier);
  const userTierIndex = tierOrder.indexOf(userTier);

  return userTierIndex >= featureTierIndex;
}

/**
 * Get all enabled features
 */
export function getEnabledFeatures(): FeatureConfig[] {
  return Object.values(FEATURES).filter(f => f.enabled);
}

/**
 * Get beta features
 */
export function getBetaFeatures(): FeatureConfig[] {
  return Object.values(FEATURES).filter(f => f.beta);
}

export default {
  FEATURES,
  isFeatureEnabled,
  isFeatureAvailableForTier,
  getEnabledFeatures,
  getBetaFeatures
};
