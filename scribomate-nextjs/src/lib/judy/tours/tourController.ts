/**
 * TourController - Sequential Tour Logic
 *
 * Manages the lifecycle of first-visit tours:
 * - Starts tours when triggered by JudyEngine
 * - Shows steps sequentially via JudyEventBus
 * - Supports step-synchronized tours (advances when UI step changes)
 * - Activates beacons for tour step targets
 * - Manages tour completion and skip
 *
 * Two Tour Modes:
 * 1. Traditional: Steps advance via "Got it" button or waitForAction events
 * 2. Step-Synchronized: Steps advance when user navigates UI (e.g., Story Spark)
 *    - "Verstanden" button only hides Judy, doesn't advance tour
 *    - Tour shows next step when user reaches the corresponding UI step
 */

import type { TourDefinition, TourState, TourProgress, TourStep } from './tourTypes';
import { DEFAULT_TOUR_BEACON_DURATION } from './tourTypes';
import { TOUR_DEFINITIONS } from './tourDefinitions';
import { judyEventBus } from '../judyEventBus';
import { beaconController } from '../beacon/beaconController';
import { logger } from '@/lib/logging';

class TourController {
  private currentTour: TourState | null = null;
  private tourDefinition: TourDefinition | null = null;
  private stepTimeout: ReturnType<typeof setTimeout> | null = null;
  private actionUnsubscribe: (() => void) | null = null;
  private continueUnsubscribe: (() => void) | null = null;
  private stepSyncUnsubscribes: Array<() => void> = [];
  /** Tracks shown tour steps to prevent re-showing (for step-sync tours) */
  private shownStepIds: Set<string> = new Set();
  /** Whether Judy drawer is currently open */
  private isDrawerOpen: boolean = false;
  /** Target selector of the current step, for show-me pattern beacon firing */
  private currentStepTarget: string | null = null;
  /** Custom beacon duration override of the current step */
  private currentStepBeaconDuration: number | undefined = undefined;

  /**
   * Start a tour by ID
   */
  startTour(tourId: string): void {
    // Find tour definition
    const definition = TOUR_DEFINITIONS.find((t) => t.id === tourId);
    if (!definition) {
      logger.error('Tour not found', { context: 'TourController', metadata: { tourId } });
      return;
    }

    // Cancel any existing tour
    if (this.isActive()) {
      this.cleanup();
    }

    this.tourDefinition = definition;
    this.currentTour = {
      tourId,
      currentStepIndex: 0,
      isActive: true,
      startedAt: Date.now(),
    };
    this.shownStepIds.clear();

    logger.debug('Starting tour', { context: 'TourController', metadata: { tourId } });

    // For step-synchronized tours, set up listeners for ALL steps
    if (definition.stepSyncEventPrefix) {
      this.setupStepSyncListeners();
      // Request current step from UI (UI components will emit their current step)
      // This ensures the tour shows the correct step when restarted mid-flow
      setTimeout(() => {
        judyEventBus.emit('tour:syncRequest', { feature: definition.feature });
      }, 50);
    } else {
      // Traditional tour: show first step
      this.showCurrentStep();
    }
  }

  /**
   * Set up listeners for step-synchronized tours
   * These listen for UI step changes (e.g., tour:whiteboard:step:input-focused)
   */
  private setupStepSyncListeners(): void {
    if (!this.tourDefinition?.stepSyncEventPrefix) return;

    const prefix = this.tourDefinition.stepSyncEventPrefix;

    // Set up a listener for each step with triggerOnStep
    this.tourDefinition.steps.forEach((step, index) => {
      if (step.triggerOnStep) {
        const eventName = `${prefix}${step.triggerOnStep}`;
        const unsubscribe = judyEventBus.onTourAction(eventName, () => {
          logger.debug('Step sync event received', { context: 'TourController', metadata: { eventName } });
          this.showStepByTrigger(step.triggerOnStep!, index);
        });
        this.stepSyncUnsubscribes.push(unsubscribe);
      }
    });

    // Also listen for completion trigger if defined
    const completionStep = this.tourDefinition.steps.find(s => s.triggerOnStep === 'result');
    if (!completionStep) {
      // Listen for result event to complete the tour
      const unsubscribe = judyEventBus.onTourAction(`${prefix}result`, () => {
        logger.debug('Result step reached, completing tour', { context: 'TourController' });
        this.completeTour();
      });
      this.stepSyncUnsubscribes.push(unsubscribe);
    }
  }

  /**
   * Show a specific step based on UI step trigger (for step-sync tours)
   */
  private showStepByTrigger(triggerStep: string, stepIndex: number): void {
    if (!this.currentTour || !this.tourDefinition) return;

    const step = this.tourDefinition.steps[stepIndex];
    if (!step) return;

    // Don't re-show steps that have already been shown
    if (this.shownStepIds.has(step.id)) {
      logger.debug('Step already shown, skipping', { context: 'TourController', metadata: { stepId: step.id } });
      return;
    }

    // Update current step index
    this.currentTour.currentStepIndex = stepIndex;

    // Show the step
    this.showStep(step, stepIndex);
  }

  /**
   * Show the current step
   */
  private showCurrentStep(): void {
    if (!this.currentTour || !this.tourDefinition) return;

    const step = this.tourDefinition.steps[this.currentTour.currentStepIndex];
    if (!step) {
      // No more steps, complete the tour
      this.completeTour();
      return;
    }

    this.showStep(step, this.currentTour.currentStepIndex);
  }

  /**
   * Show a specific step
   */
  private showStep(step: TourStep, stepIndex: number): void {
    if (!this.currentTour || !this.tourDefinition) return;

    // Mark step as shown
    this.shownStepIds.add(step.id);

    // Clean up previous step listeners (but not step sync listeners)
    this.cleanupStepListeners(false);

    // Determine the CTA action based on tour mode
    const isStepSyncTour = !!this.tourDefinition.stepSyncEventPrefix;
    const hasTarget = !!step.target;

    // Build message with appropriate buttons:
    // - Step with target → "Show me" pattern (drawer closes + beacon fires)
    //   On confirmation we fire the beacon via the same showBeacons action used
    //   for non-tour rules. For step-sync tours the next step appears when the
    //   matching UI event fires; for traditional tours the existing advance
    //   logic (continue button OR waitForAction) keeps running on the next
    //   user interaction.
    // - Step without target → classic "Got it" / "Skip" pattern
    const ctaAction = hasTarget
      ? 'showBeacons'
      : (isStepSyncTour ? 'tour:acknowledge' : 'tour:continue');

    const message = {
      ...step.message,
      dismiss: { label: 'Skip Tour' },
      cta: {
        label: 'Got it',
        action: ctaAction as 'showBeacons' | 'tour:acknowledge' | 'tour:continue',
      },
    };

    // Emit event to show Judy drawer with tour step
    judyEventBus.emit('judy:show', {
      rule: this.tourDefinition.id,
      message,
      context: {
        stepId: step.id,
        target: step.target,
      },
      isTour: true,
      tourProgress: {
        current: stepIndex + 1,
        total: this.tourDefinition.steps.length,
      },
      isShowMePattern: hasTarget,
    });

    this.isDrawerOpen = true;
    this.currentStepTarget = step.target ?? null;
    this.currentStepBeaconDuration = step.beaconDuration;

    // For traditional tours, set up action listener if specified
    if (!isStepSyncTour && step.waitForAction) {
      this.actionUnsubscribe = judyEventBus.onTourAction(step.waitForAction, () => {
        logger.debug('Action received', { context: 'TourController', metadata: { action: step.waitForAction } });
        this.advanceStep();
      });
    }

    // Set up button listener
    this.setupButtonListener(isStepSyncTour);
  }

  /**
   * Activate beacon for a tour step target
   * @param target CSS selector for the element to highlight
   * @param duration Optional duration in ms (default: DEFAULT_TOUR_BEACON_DURATION)
   */
  private activateStepBeacon(target: string, duration?: number): void {
    const element = document.querySelector(target);
    if (element) {
      beaconController.activateBeacon({
        type: 'beacon:highlight',
        target,
        intensity: 'soft',
        duration: duration ?? DEFAULT_TOUR_BEACON_DURATION,
      });
    }
  }

  /**
   * Set up listener for the CTA button
   * - For step-sync tours: "Verstanden" only hides Judy
   * - For traditional tours: "Verstanden" advances the tour
   */
  private setupButtonListener(isStepSyncTour: boolean): void {
    // Clean up any existing listener first
    if (this.continueUnsubscribe) {
      this.continueUnsubscribe();
      this.continueUnsubscribe = null;
    }

    // Listen for CTA events
    this.continueUnsubscribe = judyEventBus.on('judy:cta', (event: { action: string }) => {
      if (event.action === 'tour:acknowledge') {
        // Step-sync tour: just hide Judy, don't advance
        logger.debug('Acknowledge received, hiding Judy', { context: 'TourController' });
        this.hideJudy();
      } else if (event.action === 'tour:continue') {
        // Traditional tour: advance to next step
        this.advanceStep();
      }
    });
  }

  /**
   * Hide Judy drawer without advancing tour (for step-sync tours)
   */
  private hideJudy(): void {
    judyEventBus.emit('judy:hide', {});
    this.isDrawerOpen = false;
    // Deactivate beacons when hiding
    beaconController.deactivateAll();
  }

  /**
   * Advance to the next step (for traditional tours)
   */
  advanceStep(): void {
    // Clear listeners and deactivate beacons
    this.cleanupStepListeners(false);

    if (!this.currentTour || !this.tourDefinition) return;

    this.currentTour.currentStepIndex++;

    if (this.currentTour.currentStepIndex >= this.tourDefinition.steps.length) {
      this.completeTour();
    } else {
      this.showCurrentStep();
    }
  }

  /**
   * Skip the tour entirely
   * Note: Skipped tours are NOT marked as completed and will trigger again
   */
  skipTour(): void {
    if (!this.tourDefinition) return;

    logger.debug('Tour skipped', { context: 'TourController', metadata: { tourId: this.tourDefinition.id } });

    // Emit hide event to close the drawer
    judyEventBus.emit('judy:hide', {});

    // Cleanup without marking as completed
    this.cleanup();

    // Note: We do NOT emit 'tour:completed' here
    // The tour will trigger again on next visit
  }

  /**
   * Complete the tour successfully
   */
  private completeTour(): void {
    if (!this.tourDefinition) return;

    const tourId = this.tourDefinition.id;
    logger.debug('Tour completed', { context: 'TourController', metadata: { tourId } });

    // Show completion message
    judyEventBus.emit('judy:show', {
      rule: tourId,
      message: {
        ...this.tourDefinition.completionMessage,
        cta: { label: 'Got it!', action: 'dismiss' },
      },
      context: {
        isCompletion: true,
      },
      isTour: false, // Completion message is not a tour step
    });

    // Emit completion event for persistence
    judyEventBus.emit('tour:completed', { tourId });

    // Cleanup
    this.cleanup();
  }

  /**
   * Cleanup step-level listeners (called between steps)
   * @param includeStepSync - If true, also cleanup step sync listeners (only on full cleanup)
   */
  private cleanupStepListeners(includeStepSync: boolean = false): void {
    if (this.stepTimeout) {
      clearTimeout(this.stepTimeout);
      this.stepTimeout = null;
    }
    if (this.actionUnsubscribe) {
      this.actionUnsubscribe();
      this.actionUnsubscribe = null;
    }
    if (this.continueUnsubscribe) {
      this.continueUnsubscribe();
      this.continueUnsubscribe = null;
    }
    if (includeStepSync) {
      this.stepSyncUnsubscribes.forEach(unsubscribe => unsubscribe());
      this.stepSyncUnsubscribes = [];
    }
    // Deactivate all beacons when changing steps
    beaconController.deactivateAll();
  }

  /**
   * Full cleanup (called on tour end)
   */
  private cleanup(): void {
    this.cleanupStepListeners(true);
    this.currentTour = null;
    this.tourDefinition = null;
    this.shownStepIds.clear();
    this.isDrawerOpen = false;
    this.currentStepTarget = null;
    this.currentStepBeaconDuration = undefined;
  }

  /**
   * Fire the beacon for the current tour step (Show-me pattern).
   * Called when the user clicks "Show me" on a tour step with a target.
   * Does not advance the tour or alter step state — next step is triggered
   * by the regular step-sync or waitForAction mechanism after the beacon.
   */
  fireCurrentStepBeacon(): void {
    if (!this.currentStepTarget) return;
    this.activateStepBeacon(this.currentStepTarget, this.currentStepBeaconDuration);
  }

  /** @deprecated Use fireCurrentStepBeacon() instead. */
  replayCurrentStepBeacon(): void {
    this.fireCurrentStepBeacon();
  }

  /**
   * Check if a tour is currently active
   */
  isActive(): boolean {
    return this.currentTour?.isActive ?? false;
  }

  /**
   * Get current tour progress
   */
  getProgress(): TourProgress | null {
    if (!this.currentTour || !this.tourDefinition) return null;
    return {
      current: this.currentTour.currentStepIndex + 1,
      total: this.tourDefinition.steps.length,
    };
  }

  /**
   * Get current tour ID (for external checks)
   */
  getCurrentTourId(): string | null {
    return this.currentTour?.tourId ?? null;
  }

  /**
   * Check if this is a step-synchronized tour
   */
  isStepSyncTour(): boolean {
    return !!this.tourDefinition?.stepSyncEventPrefix;
  }

  /**
   * Reset controller state (useful for testing)
   */
  reset(): void {
    this.cleanup();
  }
}

// Singleton instance
export const tourController = new TourController();
