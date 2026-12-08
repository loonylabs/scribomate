/**
 * Tour Definitions - First Visit Tours
 *
 * Defines the 3 first-visit tours:
 * 1. Whiteboard Tour
 * 2. Book Creator Tour
 * 3. Section Creator Tour
 */

import type { TourDefinition } from './tourTypes';

export const TOUR_DEFINITIONS: TourDefinition[] = [
  // ============================================================================
  // Whiteboard First Visit Tour (Step-Synchronized)
  // ============================================================================
  // Steps are driven by UI events emitted from the Whiteboard page
  // (see useWhiteboardTourEvents). Each step's beacon uses the "Show me"
  // pattern: user confirms, drawer closes, beacon fires, next step opens
  // when its event fires.
  //
  // Step 5a (mobile only) fires when readiness threshold is reached AND
  // the sidepanel is collapsed. On desktop the event is never emitted
  // (sidepanel always visible), so the tour skips directly to 5b.
  {
    id: 'whiteboardFirstVisit',
    name: 'Whiteboard First Visit Tour',
    feature: 'whiteboard',
    stepSyncEventPrefix: 'tour:whiteboard:step:',
    steps: [
      {
        id: 'whiteboard-step-1',
        triggerOnStep: 'initial',
        message: {
          title: "Let's get started!",
          content:
            'This is the Whiteboard - your space to develop story ideas through conversation.\n\nStart by typing your story concept in the input field below.',
        },
        target: '[data-tour="whiteboard-input"]',
      },
      {
        id: 'whiteboard-step-2',
        triggerOnStep: 'input-focused',
        message: {
          title: 'Quick Actions',
          content:
            "Not sure what to write? Use these Quick Actions for instant prompts!\n\nThey help you develop characters, expand plots, and add conflict.",
        },
        target: '[data-tour="whiteboard-quick-actions"]',
      },
      {
        id: 'whiteboard-step-3',
        triggerOnStep: 'input-has-content',
        message: {
          title: 'Send Your Message',
          content:
            'Click Send to start the conversation with the AI.\n\nThe AI will help you develop your idea step by step.',
        },
        target: '[data-tour="whiteboard-send"]',
      },
      {
        id: 'whiteboard-step-4',
        triggerOnStep: 'message-sent',
        message: {
          title: 'Track Your Progress',
          content:
            'This indicator shows how ready your ideas are for the story.\n\nKeep chatting to develop more material!',
        },
        target: '[data-tour="whiteboard-readiness"]',
      },
      // Step 5a — mobile only: highlight the sidepanel toggle.
      // Event is never emitted on desktop, so this step is silently skipped.
      {
        id: 'whiteboard-step-5a',
        triggerOnStep: 'ready-to-extract-mobile',
        message: {
          title: 'Open the Story Panel',
          content:
            'Your idea is taking shape! Tap the panel toggle to switch to the story creation side.',
        },
        target: '[data-tour="whiteboard-sidepanel-toggle"]',
      },
      // Step 5b — final step: highlight the "Create Story" button itself.
      // On desktop fires with `create-story-ready`; on mobile after the user
      // opens the sidepanel (`sidepanel-opened`).
      {
        id: 'whiteboard-step-5b',
        triggerOnStep: 'create-story-ready',
        message: {
          title: 'Ready for your story!',
          content:
            'When you have enough material, click "Create Story" — the AI turns your ideas into a full book.',
        },
        target: '[data-tour="whiteboard-create-story"]',
      },
    ],
    completionMessage: {
      title: "You're all set!",
      content:
        'Great job! You now know how to use the Whiteboard.\n\nTip: The more details you share, the better the AI can help you!',
    },
  },

  // ============================================================================
  // Book Creator First Visit Tour (Step-Synchronized)
  // ============================================================================
  {
    id: 'bookCreatorFirstVisit',
    name: 'Book Creator First Visit Tour',
    feature: 'book-creator',
    // Step-synchronized mode: Tour advances when user navigates Book Creator steps
    stepSyncEventPrefix: 'tour:bookcreator:step:',
    steps: [
      {
        id: 'bookcreator-step-bookType',
        triggerOnStep: 'bookType',
        message: {
          title: 'Welcome to Book Creator!',
          content:
            'Build your book step by step!\n\nStart by choosing the type of book you want to create.',
        },
        target: '[data-tour="bookcreator-booktype"]',
      },
      {
        id: 'bookcreator-step-genre',
        triggerOnStep: 'genre',
        message: {
          title: 'Choose a Genre',
          content:
            'Describe your vision or leave it empty for suggestions.\n\nClick Generate to see AI-created options, then pick one!',
        },
        target: '[data-tour="bookcreator-input"]',
      },
      {
        id: 'bookcreator-step-setting',
        triggerOnStep: 'setting',
        message: {
          title: 'Define the Setting',
          content:
            'Where does your story take place?\n\nThe setting creates the atmosphere and world for your characters.',
        },
        target: '[data-tour="bookcreator-input"]',
      },
      {
        id: 'bookcreator-step-audience',
        triggerOnStep: 'audience',
        message: {
          title: 'Choose Your Audience',
          content:
            'Who is your book for?\n\nThis helps tailor the language and themes to your readers.',
        },
        target: '[data-tour="bookcreator-input"]',
      },
      {
        id: 'bookcreator-step-narrative',
        triggerOnStep: 'narrative',
        message: {
          title: 'Select the Narrative',
          content:
            'First person, third person, or something else?\n\nThe narrative perspective shapes how readers experience your story.',
        },
        target: '[data-tour="bookcreator-input"]',
      },
      {
        id: 'bookcreator-step-style',
        triggerOnStep: 'style',
        message: {
          title: 'Define Your Style',
          content:
            'Poetic, humorous, suspenseful?\n\nYour writing style sets the tone for the entire book.',
        },
        target: '[data-tour="bookcreator-input"]',
      },
      {
        id: 'bookcreator-step-character',
        triggerOnStep: 'character',
        message: {
          title: 'Create Characters',
          content:
            'Add the people (or creatures!) who drive your story.\n\nYou can add multiple characters here!',
        },
        target: '[data-tour="bookcreator-input"]',
      },
      {
        id: 'bookcreator-step-plot',
        triggerOnStep: 'plot',
        message: {
          title: 'Design the Plot',
          content:
            'What happens in your story?\n\nThe plot is the backbone that holds everything together.',
        },
        target: '[data-tour="bookcreator-input"]',
      },
      {
        id: 'bookcreator-step-section',
        triggerOnStep: 'section',
        message: {
          title: 'Plan Your Chapters',
          content:
            'Break your story into chapters or sections.\n\nYou can add multiple sections here!',
        },
        target: '[data-tour="bookcreator-input"]',
      },
      {
        id: 'bookcreator-step-review',
        triggerOnStep: 'review',
        message: {
          title: 'Review Your Book',
          content:
            'Almost done! Review all your choices.\n\nWhen ready, continue to the Section Creator to start writing!',
        },
        target: undefined,
      },
    ],
    completionMessage: {
      title: "You're ready to write!",
      content:
        'Your book structure is complete!\n\nHead to the Section Creator to bring your chapters to life.',
    },
  },

  // ============================================================================
  // Section Creator First Visit Tour (Step-Synchronized)
  // ============================================================================
  {
    id: 'sectionCreatorFirstVisit',
    name: 'Section Creator First Visit Tour',
    feature: 'section-creator',
    // Step-synchronized mode: Tour advances when user navigates Section Creator steps
    stepSyncEventPrefix: 'tour:sectioncreator:step:',
    steps: [
      {
        id: 'sectioncreator-step-beats',
        triggerOnStep: 'beats',
        message: {
          title: 'Welcome to Section Creator!',
          content:
            'This is where you bring your chapters to life!\n\nGood news: No need to type anything here. Just click Generate and let the AI create Story Beats for you!',
        },
        target: '[data-tour="generate-button"]',
      },
      {
        id: 'sectioncreator-step-drafts',
        triggerOnStep: 'drafts',
        message: {
          title: 'This is where the magic happens!',
          content:
            'The AI transforms your beats into flowing narrative.\n\nThis might take a moment - great stories take time!',
        },
        target: '[data-tour="generate-button"]',
      },
      {
        id: 'sectioncreator-step-critique',
        triggerOnStep: 'critique',
        message: {
          title: 'Time for feedback!',
          content:
            'The AI analyzes your draft and gives you helpful tips.\n\nThis will make your text even better!',
        },
        target: '[data-tour="generate-button"]',
      },
      {
        id: 'sectioncreator-step-summary',
        triggerOnStep: 'summary',
        message: {
          title: 'Almost there!',
          content:
            'Create a summary of your chapter.\n\nThis helps the AI keep track of the story thread for upcoming chapters.',
        },
        target: '[data-tour="generate-button"]',
      },
    ],
    completionMessage: {
      title: 'Well done!',
      content:
        'You now know the Section Creator workflow.\n\nRepeat these steps for each chapter - I\'m always here if you need help!',
    },
  },
];

/**
 * Get tour definition by ID
 */
export function getTourDefinition(tourId: string): TourDefinition | undefined {
  return TOUR_DEFINITIONS.find((tour) => tour.id === tourId);
}

/**
 * Get tour definition by feature
 */
export function getTourByFeature(feature: string): TourDefinition | undefined {
  return TOUR_DEFINITIONS.find((tour) => tour.feature === feature);
}
