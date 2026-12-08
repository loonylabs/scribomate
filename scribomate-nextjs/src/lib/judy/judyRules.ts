/**
 * Judy Rules - Rule Definitions
 *
 * Basic rules:
 * 1. Welcome (First Login)
 * 2. Model Selector Explanation (after 10 messages)
 * 3. Error State (empty input)
 *
 * Tour rules (First Visit):
 * 4. Whiteboard First Visit Tour
 * 5. Book Creator First Visit Tour
 * 6. Section Creator First Visit Tour
 *
 * Advanced rules with Beacon support:
 * 7. Whiteboard Stuck Detection (30s) → Quick Actions highlight
 * 8. Whiteboard Completion → Celebrate
 *
 * Mode-type-selection:
 * 9. Mode Selection First Visit → highlight Mira Cards tile
 */

import type { JudyRule } from './judyTypes';

export const JUDY_RULES: JudyRule[] = [
  // ============================================================================
  // Rule 1: Welcome - First Login
  // ============================================================================
  {
    id: 'welcome',
    name: 'Welcome - First Login',
    trigger: 'firstLogin',
    condition: (state) => state.isFirstLogin,
    delay: 500,
    messages: {
      default: {
        title: 'Welcome to Scribomate! 🦊',
        content:
          "Hey! I'm Judy, your creative guide.\n\nStart your first book — click **Create Book** and I'll walk you through the first steps!",
        cta: { label: 'Got it', action: 'dismiss' },
        dismiss: { label: "Don't show tips" },
      },
    },
    frequency: 'once',
    beacons: [
      {
        type: 'beacon:highlight',
        target: '[data-tour="dashboard-book-creator"]',
        intensity: 'soft',
        duration: 3000,
      },
    ],
  },

  // ============================================================================
  // Rule 2: Model Selector Explanation
  // ============================================================================
  {
    id: 'modelSelectorExplain',
    name: 'Model Selector Explanation',
    trigger: 'messageCount',
    condition: (state) =>
      state.messageCount === 10 &&
      (state.feature === 'whiteboard' ||
        state.feature === 'book-creator' ||
        state.feature === 'section-creator'),
    delay: 0,
    messages: {
      default: {
        title: '💡 AI Model Tip',
        content:
          'Choose your AI model for different results:\n\n• **Flash**: Fast & Budget-friendly\n• **Pro**: Higher quality (recommended)\n\nTry switching models to see what works best for you!',
        cta: { label: 'Got it', action: 'dismiss' },
      },
    },
    frequency: 'once',
    beacons: [
      {
        type: 'beacon:highlight',
        target: '[data-tour="model-selector"]',
        intensity: 'soft',
        duration: 3000,
      },
    ],
  },

  // ============================================================================
  // Rule 3: Error - Empty Input (with Beacon - Story 3)
  // ============================================================================
  {
    id: 'errorEmptyInput',
    name: 'Error - Empty Input',
    trigger: 'error',
    condition: (state) => state.currentInput.trim() === '',
    delay: 0,
    messages: {
      default: {
        title: 'Oops! 🤔',
        content:
          'I need a bit more to work with. How about trying:\n\n"A detective solving a cold case in a small town"',
        cta: {
          label: 'Use this example',
          action: 'fillInput',
          payload: 'A detective solving a cold case in a small town',
        },
        dismiss: { label: "I'll write my own" },
      },
    },
    frequency: 'always', // Can trigger every time
    beacons: [
      {
        type: 'beacon:help',
        target: '[data-tour="whiteboard-input"], [data-tour="bookcreator-input"]',
        intensity: 'spotlight',
        duration: 5000,
      },
    ],
  },

  // ============================================================================
  // Tour Rules (Story 2)
  // ============================================================================

  // Rule 4: Whiteboard First Visit Tour
  {
    id: 'whiteboardFirstVisit',
    name: 'Whiteboard - First Visit Tour',
    trigger: 'pageVisit',
    condition: (state) => state.feature === 'whiteboard' && state.isFirstVisit,
    delay: 500, // Brief delay for page to settle
    messages: {
      default: {
        // Messages are handled by TourController - this is just a placeholder
        content: '',
      },
    },
    frequency: 'once',
    isTour: true,
  },

  // Rule 5: Book Creator First Visit Tour
  {
    id: 'bookCreatorFirstVisit',
    name: 'Book Creator - First Visit Tour',
    trigger: 'pageVisit',
    condition: (state) => state.feature === 'book-creator' && state.isFirstVisit,
    delay: 500,
    messages: {
      default: {
        content: '',
      },
    },
    frequency: 'once',
    isTour: true,
  },

  // Rule 6: Section Creator First Visit Tour
  {
    id: 'sectionCreatorFirstVisit',
    name: 'Section Creator - First Visit Tour',
    trigger: 'pageVisit',
    condition: (state) => state.feature === 'section-creator' && state.isFirstVisit,
    delay: 500,
    messages: {
      default: {
        content: '',
      },
    },
    frequency: 'once',
    isTour: true,
  },

  // ============================================================================
  // Advanced Rules with Beacons
  // ============================================================================

  // Rule 7: Whiteboard Stuck Detection (30s inactivity)
  {
    id: 'whiteboardStuckDetection',
    name: 'Whiteboard - Stuck Detection',
    trigger: 'inactivity',
    condition: (state) =>
      state.feature === 'whiteboard' &&
      (state.inactivitySeconds ?? 0) >= 30 &&
      (!state.currentInput || state.currentInput.trim() === ''),
    delay: 0,
    messages: {
      default: {
        title: 'Stuck? 🤔',
        content:
          "No worries! Try these Quick Actions to spark some ideas:\n\n• Develop a character\n• Add a plot twist\n• Describe a setting",
        cta: { label: 'Show me', action: 'showBeacons' },
        dismiss: { label: "I've got this" },
      },
    },
    frequency: 1, // Once per session
    beacons: [
      {
        type: 'beacon:help',
        target: '[data-tour="whiteboard-quick-actions"]',
        intensity: 'strong',
        duration: 3000,
      },
    ],
  },

  // Rule 8: Whiteboard Completion
  {
    id: 'whiteboardCompletion',
    name: 'Whiteboard - Completion',
    trigger: 'completion',
    condition: (state) =>
      state.feature === 'whiteboard' && state.lastEvent === 'entities:extracted',
    delay: 500,
    messages: {
      default: {
        title: '🎉 Great conversation!',
        content:
          "I've extracted your characters, settings, and plot elements.\n\nThey're ready to use in Book Creator!",
        cta: { label: 'View Ideas', action: 'dismiss' },
        dismiss: { label: 'Continue chatting' },
      },
    },
    frequency: 'once',
    beacons: [
      {
        type: 'beacon:celebrate',
        target: '[data-feature="extracted-entities"]',
        intensity: 'spotlight',
        duration: 3000,
      },
    ],
  },

  // Note: sectionDraftStart rule removed - now covered by Section Creator tour step 2

  // ============================================================================
  // Rule 9: Mode Type Selection First Visit
  // ============================================================================
  {
    id: 'modeSelectionFirstVisit',
    name: 'Mode Selection - First Visit',
    trigger: 'pageVisit',
    condition: (state) => state.feature === 'mode-type-selection' && state.isFirstVisit,
    delay: 800,
    messages: {
      default: {
        title: 'Which path to choose? ✨',
        content:
          'For children\'s books we recommend **Mira Cards** — collect cards daily and turn them into personalized stories!\n\nWhiteboard works better if you already have a rough idea you want to develop.',
        cta: { label: 'Got it', action: 'dismiss' },
      },
    },
    frequency: 'once',
    beacons: [
      {
        type: 'beacon:highlight',
        target: '[data-tour="mode-selection-mira-cards"]',
        intensity: 'soft',
        duration: 3000,
      },
    ],
  },
];

/**
 * Get a rule by ID
 */
export function getJudyRule(ruleId: string): JudyRule | undefined {
  return JUDY_RULES.find((rule) => rule.id === ruleId);
}

/**
 * Get rules by trigger type
 */
export function getRulesByTrigger(trigger: JudyRule['trigger']): JudyRule[] {
  return JUDY_RULES.filter((rule) => rule.trigger === trigger);
}
