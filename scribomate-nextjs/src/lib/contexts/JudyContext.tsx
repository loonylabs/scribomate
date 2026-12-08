/**
 * JudyContext - React Context for Judy Assistant
 *
 * Provides:
 * - Judy state management (visibility, drawer, tips)
 * - Integration with JudyEngine for rule evaluation
 * - Event handling for CTA actions
 *
 * Usage:
 * Wrap your app with <JudyProvider> and use the useJudy() hook
 * to access Judy state and actions.
 */
'use client';

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  ReactNode,
} from 'react';
import { usePathname } from 'next/navigation';
import { JudyIcon, JudyDrawer, type FaqViewState } from '@/components/Judy';
import { useDraggableJudy } from '@/components/Judy/hooks/useDraggableJudy';
import { logger } from '@/lib/logging';
import {
  judyEventBus,
  judyEngine,
  tourController,
  incrementCacheEntry,
  getAllCacheEntries,
  isFirstTimeUser,
  getJudyPreferences,
  updateJudyPreference,
  activateBeaconsForRule,
  activateBeaconEvent,
  getJudyRule,
  getMiraFaqScope,
  getMiraFaq,
  miraFaqSeenKey,
  miraBeaconSelector,
  deriveShowHelpDot,
  MIRA_FAQ_SEEN_KEY_PREFIX,
  DEFAULT_BEACON_DURATION,
} from '@/lib/judy';
import type {
  JudyMessage,
  JudyFeature,
  JudyUserState,
  JudyShowEvent,
  JudyTourCompletedEvent,
  MiraFaqItem,
  MiraFaqScope,
} from '@/lib/judy';
import { useAuth } from './AuthContext';
import { isFeatureEnabled } from '@/lib/config/featureFlags';
import { useOnlineStatus, getOnlineStatusSync } from '@/lib/hooks/pwa/useOnlineStatus';

// ============================================================================
// Context Types
// ============================================================================

/** Snapshot of the last dismissed tip — used by help menu's "Tipp für diese Seite" entry */
interface DismissedTipSnapshot {
  ruleId: string;
  message: JudyMessage;
  isShowMePattern: boolean;
}

interface JudyContextValue {
  /** Whether the drawer is currently open */
  isDrawerOpen: boolean;
  /** Whether there's an active tip to show */
  hasTip: boolean;
  /** Current message being displayed */
  currentMessage: JudyMessage | null;
  /** Whether in manual help mode (no active tip) */
  isManualMode: boolean;
  /** Whether current tip uses the "Show me / Later" pattern (drawer closes on confirm) */
  isShowMePattern: boolean;
  /** Snapshot of last dismissed tip on this page (session + path scoped) */
  lastDismissedTip: DismissedTipSnapshot | null;
  /** Current feature based on route */
  currentFeature: JudyFeature | undefined;
  /** Open the Judy drawer */
  openDrawer: () => void;
  /** Close the Judy drawer */
  closeDrawer: () => void;
  /** Handle CTA button click */
  handleCTA: (action: string, payload?: string) => void;
  /** Handle dismiss button click */
  handleDismiss: () => void;
  /** Restore the last dismissed tip into the drawer */
  showLastDismissedTip: () => void;
  /** Check rules with current state */
  checkRules: (state: Partial<JudyUserState>) => Promise<void>;
}

// ============================================================================
// Context
// ============================================================================

const JudyContext = createContext<JudyContextValue | null>(null);

// ============================================================================
// Helper: Determine feature from pathname
// ============================================================================

function getFeatureFromPathname(pathname: string): JudyFeature | undefined {
  if (pathname.startsWith('/whiteboard')) return 'whiteboard';
  if (pathname.startsWith('/book-creator')) return 'book-creator';
  if (pathname.startsWith('/section-creator')) return 'section-creator';
  if (pathname.startsWith('/mode-type-selection')) return 'mode-type-selection';
  return undefined;
}

// Map feature to tour ID
const FEATURE_TO_TOUR_ID: Partial<Record<JudyFeature, string>> = {
  'whiteboard': 'whiteboardFirstVisit',
  'book-creator': 'bookCreatorFirstVisit',
  'section-creator': 'sectionCreatorFirstVisit',
};

function getTourIdForFeature(feature?: JudyFeature): string | undefined {
  if (!feature) return undefined;
  return FEATURE_TO_TOUR_ID[feature];
}

// ============================================================================
// Provider
// ============================================================================

interface JudyProviderProps {
  children: ReactNode;
}

// No-op value when Judy is disabled via feature flag
const JUDY_DISABLED_VALUE: JudyContextValue = {
  isDrawerOpen: false,
  hasTip: false,
  currentMessage: null,
  isManualMode: false,
  isShowMePattern: false,
  lastDismissedTip: null,
  currentFeature: undefined,
  openDrawer: () => {},
  closeDrawer: () => {},
  handleCTA: () => {},
  handleDismiss: () => {},
  showLastDismissedTip: () => {},
  checkRules: async () => {},
};

export function JudyProvider({ children }: JudyProviderProps) {
  // Feature flag check — when disabled, provide stub context (no UI, no logic)
  if (!isFeatureEnabled('judyEnabled')) {
    return (
      <JudyContext.Provider value={JUDY_DISABLED_VALUE}>
        {children}
      </JudyContext.Provider>
    );
  }

  return <JudyProviderInner>{children}</JudyProviderInner>;
}

function JudyProviderInner({ children }: JudyProviderProps) {
  const { user } = useAuth();
  const pathname = usePathname();
  const { isOnline } = useOnlineStatus();

  // Mobile drag for Judy avatar — callback ref attached to JudyIcon (so the
  // listener effect reattaches when the icon mounts later, after tipsEnabled
  // resolves async). Drawer reads dragTop to anchor itself.
  const { dragTop, isDragging, wasDraggedRef, ref: judyIconRef } = useDraggableJudy();

  // State
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [hasTip, setHasTip] = useState(false);
  const [currentMessage, setCurrentMessage] = useState<JudyMessage | null>(null);
  const [isManualMode, setIsManualMode] = useState(false);
  const [currentRuleId, setCurrentRuleId] = useState<string | null>(null);
  const [isShowMePattern, setIsShowMePattern] = useState(false);
  // Snapshot of last dismissed tip for help-menu "Tipp für diese Seite" entry.
  // Cleared on pathname change so it is page-scoped and session-only.
  const [lastDismissedTip, setLastDismissedTip] = useState<DismissedTipSnapshot | null>(null);
  // Tour state
  const [isTour, setIsTour] = useState(false);
  const [tourProgress, setTourProgress] = useState<{
    current: number;
    total: number;
  } | undefined>(undefined);

  // Reactive Mira FAQ — drawer sub-view + per-page "seen" set that drives the dot.
  // miraSeenScopes === null means "cache not loaded yet" (suppresses dot flash).
  const [faqState, setFaqState] = useState<FaqViewState | null>(null);
  const [miraSeenScopes, setMiraSeenScopes] = useState<Set<string> | null>(null);

  // Preferences state
  const [tipsEnabled, setTipsEnabled] = useState(true);
  const preferencesLoadedRef = useRef(false);

  // Derived state
  const currentFeature = getFeatureFromPathname(pathname);
  const miraFaqScope = getMiraFaqScope(pathname);
  const miraFaqItems = miraFaqScope ? getMiraFaq(miraFaqScope) : [];
  const showHelpDot = deriveShowHelpDot(miraFaqScope, miraFaqItems, miraSeenScopes);

  // Clear dismissed-tip memory when navigating to a different page.
  // "Adjusting state during render" pattern from React docs — no effect needed.
  const [trackedPathname, setTrackedPathname] = useState(pathname);
  if (pathname !== trackedPathname) {
    setTrackedPathname(pathname);
    if (lastDismissedTip !== null) {
      setLastDismissedTip(null);
    }
    // Page changed → drop any open FAQ sub-view so the next page never renders
    // with the previous page's items (frame-accurate, no effect needed).
    if (faqState !== null) {
      setFaqState(null);
    }
  }

  // Ref to track if we've already checked for first login (prevent double-check)
  const hasCheckedFirstLoginRef = useRef(false);

  // Close drawer + clear tip when going offline so Judy is fully hidden.
  // She comes back automatically when isOnline flips true (render-gate above).
  useEffect(() => {
    if (!isOnline) {
      setIsDrawerOpen(false);
      setHasTip(false);
      setCurrentMessage(null);
      setIsTour(false);
      setTourProgress(undefined);
      setFaqState(null);
    }
  }, [isOnline]);

  // ============================================================================
  // Load User Preferences
  // ============================================================================

  useEffect(() => {
    if (!user || preferencesLoadedRef.current) return;

    const loadPreferences = async () => {
      try {
        const prefs = await getJudyPreferences();
        setTipsEnabled(prefs.tipsEnabled);
        logger.debug('Loaded preferences', { context: 'JudyContext', metadata: { tipsEnabled: prefs.tipsEnabled } });
      } catch (error) {
        logger.error('Failed to load preferences', { context: 'JudyContext', error: String(error) });
      }
    };

    preferencesLoadedRef.current = true;
    loadPreferences();
  }, [user]);

  // ============================================================================
  // Load per-page Mira FAQ "seen" state — ONE batch read, drives the help dot
  // ============================================================================

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!user) {
        if (!cancelled) setMiraSeenScopes(null);
        return;
      }
      const entries = await getAllCacheEntries(user.id);
      if (cancelled) return;
      const seen = new Set(
        entries
          .filter((e) => e.rule_id.startsWith(MIRA_FAQ_SEEN_KEY_PREFIX) && e.call_count > 0)
          .map((e) => e.rule_id),
      );
      setMiraSeenScopes(seen);
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  // ============================================================================
  // Auto-trigger Welcome Rule for First-Time Users
  // ============================================================================

  useEffect(() => {
    // Only check once per session, and only if user is logged in and tips enabled.
    // Also skip when offline — Judy's content depends on backend state and the
    // tour CTAs route to pages that may not work offline.
    if (!user || hasCheckedFirstLoginRef.current || !tipsEnabled || !isOnline) return;

    hasCheckedFirstLoginRef.current = true;

    // Defer the welcome trigger by ~4s. The React-closure isOnline value is
    // captured at effect-mount time, but on Android wifi-without-internet
    // it starts as true and only flips after `noteFetchFailure` fires from
    // some other code path. The 4s window gives that flip time to happen
    // (noteFetchFailure debounces with STABILIZE_MS=3s). At trigger time
    // we re-read the live store state via getOnlineStatusSync().
    const timeoutId = setTimeout(() => {
      if (!getOnlineStatusSync()) {
        // Real online state turned out to be offline — skip welcome entirely.
        return;
      }
      void (async () => {
        try {
          const isFirstTime = await isFirstTimeUser(user.id);
          if (!isFirstTime) return;
          // One more live-check right before triggering — the previous fetch
          // could itself have failed and just flipped us offline.
          if (!getOnlineStatusSync()) return;
          logger.info('First-time user detected, triggering welcome rule', { context: 'JudyContext' });
          const state: JudyUserState = {
            userId: user.id,
            feature: currentFeature || 'whiteboard',
            messageCount: 0,
            isFirstLogin: true,
            isFirstVisit: false,
            currentInput: '',
            trigger: 'firstLogin',
          };
          const rule = await judyEngine.shouldShowJudy(state);
          if (rule) {
            await judyEngine.triggerRule(user.id, rule, {
              feature: state.feature,
              page: pathname,
            });
          }
        } catch (error) {
          logger.error('Error checking first-time user', { context: 'JudyContext', error: String(error) });
        }
      })();
    }, 4000);

    return () => clearTimeout(timeoutId);
  }, [user, currentFeature, pathname, isOnline, tipsEnabled]);

  // ============================================================================
  // Event Listeners
  // ============================================================================

  useEffect(() => {
    // CRITICAL: Don't set up event listeners for unauthenticated users
    // They cannot access preferences to disable tracking, so we skip entirely
    if (!user) return;

    // Listen for judy:show events from the engine
    const unsubscribeShow = judyEventBus.on('judy:show', (event: JudyShowEvent) => {
      setCurrentMessage(event.message);
      setCurrentRuleId(event.rule);
      setHasTip(true);
      setIsDrawerOpen(true);
      setIsManualMode(false);
      setIsShowMePattern(event.isShowMePattern ?? false);
      // Handle tour-specific state
      setIsTour(event.isTour ?? false);
      setTourProgress(event.tourProgress);
    });

    // Listen for judy:hide events (e.g., when tour is skipped)
    const unsubscribeHide = judyEventBus.on('judy:hide', () => {
      setIsDrawerOpen(false);
      setHasTip(false);
      setCurrentMessage(null);
      setIsManualMode(false);
      setIsShowMePattern(false);
      setCurrentRuleId(null);
      setIsTour(false);
      setTourProgress(undefined);
    });

    // Listen for tour:completed events to persist completion
    const unsubscribeTourCompleted = judyEventBus.on(
      'tour:completed',
      async (event: JudyTourCompletedEvent) => {
        if (user) {
          // Mark tour as completed in cache
          await incrementCacheEntry(user.id, event.tourId);
        }
        // Reset tour state
        setIsTour(false);
        setTourProgress(undefined);
      }
    );

    return () => {
      unsubscribeShow();
      unsubscribeHide();
      unsubscribeTourCompleted();
    };
  }, [user]); // Re-run when user changes to properly subscribe/unsubscribe

  // ============================================================================
  // Actions
  // ============================================================================

  /**
   * Mark this Mira page's FAQ as seen → clears the help dot. Optimistic local
   * update (dot vanishes immediately) + fire-and-forget cache write. Repeated
   * opens only bump the count (idempotent; self-healing if the write fails).
   */
  const markMiraFaqSeen = useCallback(
    (scope: MiraFaqScope) => {
      if (!user) return;
      const key = miraFaqSeenKey(scope);
      setMiraSeenScopes((prev) => {
        const next = new Set(prev ?? []);
        next.add(key);
        return next;
      });
      void incrementCacheEntry(user.id, key);
    },
    [user],
  );

  const openDrawer = useCallback(() => {
    setIsDrawerOpen(true);
    if (hasTip) return;
    // On a Mira FAQ page → open the reactive FAQ list (and consume the dot);
    // anywhere else → the generic manual help menu.
    if (miraFaqScope && miraFaqItems.length > 0) {
      setFaqState({ mode: 'list' });
      markMiraFaqSeen(miraFaqScope);
    } else {
      setIsManualMode(true);
    }
  }, [hasTip, miraFaqScope, miraFaqItems.length, markMiraFaqSeen]);

  const closeDrawer = useCallback(() => {
    setIsDrawerOpen(false);
    setHasTip(false);
    setCurrentMessage(null);
    setIsManualMode(false);
    setIsShowMePattern(false);
    setCurrentRuleId(null);
    setIsTour(false);
    setTourProgress(undefined);
    setFaqState(null);
  }, []);

  // ── Reactive FAQ callbacks ────────────────────────────────────────────────
  const selectFaqQuestion = useCallback((item: MiraFaqItem) => {
    setFaqState({ mode: 'answer', item });
  }, []);

  const backToFaqList = useCallback(() => {
    setFaqState({ mode: 'list' });
  }, []);

  /**
   * Fire a question's beacon, then free the screen. CRITICAL: mutate ONLY local
   * state — emitting judy:hide / judy:dismiss would make the beacon bridge tear
   * the beacon down instantly (it listens for both). The beacon expires on its
   * own DEFAULT_BEACON_DURATION timer instead. Scroll mirrors the showBeacons
   * handler so the pulse is visible even on long pages.
   */
  const showFaqBeacon = useCallback((item: MiraFaqItem) => {
    if (item.beaconTarget) {
      const selector = miraBeaconSelector(item.beaconTarget);
      activateBeaconEvent({
        type: 'beacon:highlight',
        target: selector,
        intensity: item.beaconIntensity ?? 'soft',
        duration: DEFAULT_BEACON_DURATION,
      });
      document
        .querySelector(selector)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    setIsDrawerOpen(false);
    setFaqState(null);
  }, []);

  const handleCTA = useCallback(
    (action: string, payload?: string) => {
      // Emit CTA event for any listeners (e.g., fillInput action)
      judyEventBus.emit('judy:cta', { action, payload });

      // Handle built-in actions
      switch (action) {
        case 'dismiss':
          closeDrawer();
          break;
        case 'fillInput':
          // Close drawer - the feature component should listen for judy:cta
          closeDrawer();
          break;
        case 'navigate':
          if (payload) {
            window.location.href = payload;
          }
          closeDrawer();
          break;
        case 'startTour':
          // Future: Integrate with tour system
          closeDrawer();
          break;
        case 'showBeacons': {
          // "Show me" pattern: drawer closes, beacon fires in the free screen,
          // drawer does NOT auto-reopen. For tours we delegate to the tour
          // controller (knows current step target); otherwise we activate
          // rule-mapped beacons. We scroll to the first target so the user
          // sees the pulse even on long pages.
          const tourActive = isTour && tourController.isActive();
          if (tourActive) {
            tourController.fireCurrentStepBeacon();
          } else if (currentRuleId) {
            activateBeaconsForRule(currentRuleId);
          }
          // Scroll to first known target (rule-based or tour-based). We read
          // the target from the active rule's beacons; tours store it on the
          // controller and the activation will scroll automatically when the
          // beacon component mounts. Best-effort, never blocking.
          if (!tourActive && currentRuleId) {
            const rule = getJudyRule(currentRuleId);
            const firstSelector = rule?.beacons?.[0]?.target?.split(',')[0]?.trim();
            if (firstSelector) {
              const el = document.querySelector(firstSelector);
              el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
          }
          // Show-me confirmed — tip is "seen", do NOT snapshot for re-show
          closeDrawer();
          break;
        }
        case 'openTab':
          // Emit event to open a specific tab (payload = tab name)
          if (payload) {
            judyEventBus.emit('judy:cta', { action: 'openTab', payload });
          }
          closeDrawer();
          break;
        case 'tour:continue':
          // TourController listens for this via event bus - don't close drawer
          // The tour will show the next step or completion
          break;
        case 'tour:acknowledge':
          // Step-sync tours: "Verstanden" only hides Judy, doesn't advance tour
          // TourController handles this via event bus
          break;
        default:
          closeDrawer();
      }

      // TODO: Track analytics
    },
    [closeDrawer, currentRuleId, isTour]
  );

  const handleDismiss = useCallback(() => {
    // Only skip tour if the current message IS a tour step
    // Non-tour messages (like stuck detection) should not interrupt the tour
    if (isTour && tourController.isActive()) {
      tourController.skipTour();
      // Note: skipTour() already emits judy:hide which closes the drawer
      return;
    }

    // Snapshot the dismissed tip so it can be restored via the help-menu
    // "Tipp für diese Seite" entry (only meaningful for non-tour rules — tours
    // are restored via "Tour wiederholen"). Cleared on pathname change.
    if (currentRuleId && currentMessage) {
      setLastDismissedTip({
        ruleId: currentRuleId,
        message: currentMessage,
        isShowMePattern,
      });
    }

    // Emit dismiss event for regular messages
    if (currentRuleId) {
      judyEventBus.emit('judy:dismiss', { ruleId: currentRuleId });
    }
    closeDrawer();
    // TODO: Track analytics
  }, [closeDrawer, currentRuleId, currentMessage, isShowMePattern, isTour]);

  /**
   * Restore the last dismissed tip into the drawer. Called from help-menu's
   * "Tipp für diese Seite" entry.
   */
  const showLastDismissedTip = useCallback(() => {
    if (!lastDismissedTip) return;
    judyEventBus.emit('judy:show', {
      rule: lastDismissedTip.ruleId,
      message: lastDismissedTip.message,
      context: { restoredFromHelpMenu: true },
      isShowMePattern: lastDismissedTip.isShowMePattern,
    });
    // Consume the snapshot — once shown, it does not stay in the menu
    setLastDismissedTip(null);
  }, [lastDismissedTip]);

  /**
   * Disable tips permanently (called when user clicks "Don't show tips")
   */
  const disableTips = useCallback(async () => {
    try {
      await updateJudyPreference('tipsEnabled', false);
      setTipsEnabled(false);
      logger.info('Tips disabled by user', { context: 'JudyContext' });
    } catch (error) {
      logger.error('Failed to disable tips', { context: 'JudyContext', error: String(error) });
    }
    closeDrawer();
  }, [closeDrawer]);

  const checkRules = useCallback(
    async (partialState: Partial<JudyUserState>) => {
      if (!user) return;

      const state: JudyUserState = {
        userId: user.id,
        feature: currentFeature || 'whiteboard',
        messageCount: 0,
        isFirstLogin: false,
        isFirstVisit: false,
        currentInput: '',
        ...partialState,
      };

      const rule = await judyEngine.shouldShowJudy(state);
      if (rule) {
        await judyEngine.triggerRule(user.id, rule, {
          feature: state.feature,
          page: pathname,
        });
      }
    },
    [user, currentFeature, pathname]
  );

  /**
   * Restart the tour for the current feature
   */
  const restartTour = useCallback(() => {
    const tourId = getTourIdForFeature(currentFeature);
    if (tourId) {
      logger.debug('Restarting tour', { context: 'JudyContext', metadata: { tourId } });
      tourController.startTour(tourId);
    }
  }, [currentFeature]);

  // Check if current feature has a tour
  const hasTourForFeature = !!getTourIdForFeature(currentFeature);

  // ============================================================================
  // Context Value
  // ============================================================================

  // Memoized context value to prevent unnecessary re-renders
  const value = useMemo<JudyContextValue>(() => ({
    isDrawerOpen,
    hasTip,
    currentMessage,
    isManualMode,
    isShowMePattern,
    lastDismissedTip,
    currentFeature,
    openDrawer,
    closeDrawer,
    handleCTA,
    handleDismiss,
    showLastDismissedTip,
    checkRules,
  }), [
    isDrawerOpen,
    hasTip,
    currentMessage,
    isManualMode,
    isShowMePattern,
    lastDismissedTip,
    currentFeature,
    openDrawer,
    closeDrawer,
    handleCTA,
    handleDismiss,
    showLastDismissedTip,
    checkRules,
  ]);

  return (
    <JudyContext.Provider value={value}>
      {children}
      {/* Render Judy UI components — hidden offline (avatar, drawer, auto-tips).
          The OfflineBanner already communicates the state at top of viewport. */}
      {tipsEnabled && user && isOnline && (
        <>
          <JudyIcon
            ref={judyIconRef}
            hasTip={hasTip}
            showHelpDot={showHelpDot}
            onClick={openDrawer}
            dragTop={dragTop}
            isDragging={isDragging}
            wasDraggedRef={wasDraggedRef}
          />
          <JudyDrawer
            isOpen={isDrawerOpen}
            message={currentMessage}
            ruleId={currentRuleId}
            isManualMode={isManualMode}
            isShowMePattern={isShowMePattern}
            feature={currentFeature}
            onClose={closeDrawer}
            onCTA={handleCTA}
            onDismiss={handleDismiss}
            onDisableTips={disableTips}
            isTour={isTour}
            tourProgress={tourProgress}
            onRestartTour={restartTour}
            hasTour={hasTourForFeature}
            anchorTop={dragTop}
            hasDismissedTip={!!lastDismissedTip}
            onShowDismissedTip={showLastDismissedTip}
            faqState={faqState}
            faqItems={miraFaqItems}
            onSelectFaqQuestion={selectFaqQuestion}
            onBackToFaqList={backToFaqList}
            onShowFaqBeacon={showFaqBeacon}
          />
        </>
      )}
    </JudyContext.Provider>
  );
}

// ============================================================================
// Hook
// ============================================================================

export function useJudy(): JudyContextValue {
  const context = useContext(JudyContext);
  if (!context) {
    throw new Error('useJudy must be used within a JudyProvider');
  }
  return context;
}

// ============================================================================
// Optional Hook (doesn't throw if outside provider)
// ============================================================================

export function useJudyOptional(): JudyContextValue | null {
  return useContext(JudyContext);
}
