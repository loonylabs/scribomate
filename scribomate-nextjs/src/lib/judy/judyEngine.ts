/**
 * Judy Engine - Rule Evaluation Logic
 *
 * Evaluates rules based on user state and manages triggering.
 */

import type { JudyRule, JudyUserState, JudyRuleCache } from './judyTypes';
import { JUDY_RULES } from './judyRules';
import { judyEventBus } from './judyEventBus';
import { getCacheEntry, incrementCacheEntry, createInteraction } from './judyService';
import { tourController } from './tours';
import { activateBeaconsForRule } from './beacon';
import { logger } from '@/lib/logging';
import { getOnlineStatusSync } from '@/lib/hooks/pwa/useOnlineStatus';

export class JudyEngine {
  private rules: JudyRule[] = JUDY_RULES;
  private sessionTriggered: Set<string> = new Set(); // Prevent duplicate triggers in same session

  /**
   * Evaluate all rules and return the first matching rule
   * Returns null if no rule matches or all matching rules are frequency-limited
   *
   * If state.trigger is specified, only rules with matching trigger are evaluated.
   * This prevents unrelated rules from matching (e.g., error rules matching during page visit).
   *
   * Tour precedence: When a tour is active, non-tour rules are blocked entirely
   * so the user is not torn between drawers.
   */
  async shouldShowJudy(state: JudyUserState): Promise<JudyRule | null> {
    // Defense-in-depth: Judy is intrinsically online (her CTAs route to
    // pages that need API calls, her tips reference live features).
    // Block the engine entirely while offline regardless of which code path
    // got here — useFirstVisitTour, useInactivityDetection, checkRules from
    // SectionCreator/BookCreator/Whiteboard/etc. all funnel through this
    // method. The JudyContext render gate is the first line, this is the
    // second. Bypasses the React closure staleness problem.
    if (!getOnlineStatusSync()) {
      return null;
    }

    const tourActive = tourController.isActive();

    for (const rule of this.rules) {
      // Skip if already triggered in this session
      if (this.sessionTriggered.has(rule.id)) {
        continue;
      }

      // Tour precedence: while a tour runs, only allow tour rules through
      if (tourActive && !rule.isTour) {
        continue;
      }

      // If a trigger is specified, only evaluate rules with matching trigger
      if (state.trigger && rule.trigger !== state.trigger) {
        continue;
      }

      // Check if rule condition matches
      if (!rule.condition(state)) {
        continue;
      }

      // Check frequency limits via cache
      const canTrigger = await this.checkFrequency(state.userId, rule);
      if (!canTrigger) {
        continue;
      }

      // Rule matches!
      return rule;
    }

    return null;
  }

  /**
   * Check if rule can trigger based on frequency limit
   */
  private async checkFrequency(
    userId: string,
    rule: JudyRule
  ): Promise<boolean> {
    // 'always' frequency can always trigger
    if (rule.frequency === 'always') {
      return true;
    }

    const cache = await getCacheEntry(userId, rule.id);

    // 'once' frequency: only trigger if never triggered before
    if (rule.frequency === 'once') {
      return !cache || cache.call_count === 0;
    }

    // Numeric frequency: trigger up to N times
    if (typeof rule.frequency === 'number') {
      return !cache || cache.call_count < rule.frequency;
    }

    return true;
  }

  /**
   * Trigger a rule: emit event, persist interaction, update cache
   */
  async triggerRule(
    userId: string,
    rule: JudyRule,
    context: Record<string, unknown>
  ): Promise<void> {
    // Mark as triggered in this session
    this.sessionTriggered.add(rule.id);

    // Handle delay if specified
    if (rule.delay && rule.delay > 0) {
      await new Promise((resolve) => setTimeout(resolve, rule.delay));
    }

    // Handle tour rules specially - delegate to TourController
    if (rule.isTour) {
      logger.debug('Starting tour', { context: 'JudyEngine', metadata: { ruleId: rule.id } });
      tourController.startTour(rule.id);

      // Update cache to mark tour as started (for frequency limiting)
      incrementCacheEntry(userId, rule.id).catch((error) => {
        logger.error('Failed to update cache for tour', { context: 'JudyEngine', error: String(error) });
      });

      // Note: Tour interactions are tracked by TourController on completion
      return;
    }

    // "Show me" pattern: drawer offers explicit confirmation, beacon fires only
    // when the user opts in. Used for all beacon-backed rules except auto-beacon ones.
    const hasBeacon = (rule.beacons?.length ?? 0) > 0;
    const isAutoBeacon = rule.frequency === 'always';
    const isShowMePattern = hasBeacon && !isAutoBeacon;

    // Regular rule: emit event to show Judy UI
    judyEventBus.emit('judy:show', {
      rule: rule.id,
      message: rule.messages.default,
      context,
      isShowMePattern,
    });

    // Auto-fire beacon only for auto-beacon rules (errorEmptyInput).
    // Show-me-pattern rules wait for user confirmation via `showBeacons` CTA.
    if (hasBeacon && isAutoBeacon) {
      setTimeout(() => {
        activateBeaconsForRule(rule.id);
      }, 100);
    }

    // Persist interaction (fire and forget for UX)
    createInteraction({
      user_id: userId,
      rule_id: rule.id,
      context,
    }).catch((error) => {
      logger.error('Failed to persist interaction', { context: 'JudyEngine', error: String(error) });
    });

    // Update cache (fire and forget for UX)
    incrementCacheEntry(userId, rule.id).catch((error) => {
      logger.error('Failed to update cache', { context: 'JudyEngine', error: String(error) });
    });
  }

  /**
   * Preload cache for a user (call on app init for better performance)
   */
  async preloadCache(userId: string, cacheEntries: JudyRuleCache[]): Promise<void> {
    // This can be used to optimize by avoiding individual cache lookups
    // For now, we rely on the API cache
    // Future optimization: store in-memory cache here
  }

  /**
   * Reset session state (useful for testing)
   */
  resetSession(): void {
    this.sessionTriggered.clear();
  }
}

// Singleton instance for use across the app
export const judyEngine = new JudyEngine();
