/**
 * Mock Realtime Channel for useJob Tests (R42 / lj03)
 *
 * Simulates the subset of Supabase Realtime API that `useJob` consumes:
 *   - .on('postgres_changes', filter, callback)
 *   - .subscribe(statusCallback)
 *   - .unsubscribe()
 *
 * Plus controllable simulators for tests:
 *   - simulateUpdate(payload): fires an UPDATE event
 *   - simulateSubscribed(): fires the SUBSCRIBED status (auto-fired on subscribe)
 *   - simulateDisconnect(): fires CLOSED status
 *   - simulateReconnect(): fires SUBSCRIBED again
 */

import { vi } from 'vitest';

type PostgresChangeCallback = (payload: { new: unknown; old?: unknown; eventType?: string }) => void;
type SubscribeCallback = (status: string) => void;

export interface MockRealtimeChannel {
  on: (event: string, filter: unknown, callback: PostgresChangeCallback) => MockRealtimeChannel;
  subscribe: (callback?: SubscribeCallback) => MockRealtimeChannel;
  unsubscribe: ReturnType<typeof vi.fn>;
  simulateUpdate: (payload: { new: unknown; old?: unknown }) => void;
  simulateSubscribed: () => void;
  simulateDisconnect: () => void;
  simulateReconnect: () => void;
}

export function createMockRealtimeChannel(options: {
  /** If true, do NOT auto-fire SUBSCRIBED on .subscribe() — caller must call simulateSubscribed() manually. */
  manualSubscribe?: boolean;
} = {}): MockRealtimeChannel {
  const callbacks: PostgresChangeCallback[] = [];
  let subscribeCallback: SubscribeCallback | null = null;

  const channel: MockRealtimeChannel = {
    on(_event, _filter, callback) {
      callbacks.push(callback);
      return channel;
    },
    subscribe(callback) {
      subscribeCallback = callback ?? null;
      if (!options.manualSubscribe) {
        // Default: fire SUBSCRIBED synchronously so renderHook + waitFor
        // can pick up the resulting state changes deterministically.
        subscribeCallback?.('SUBSCRIBED');
      }
      return channel;
    },
    unsubscribe: vi.fn(),
    simulateUpdate(payload) {
      callbacks.forEach((cb) => cb({ eventType: 'UPDATE', ...payload }));
    },
    simulateSubscribed() {
      subscribeCallback?.('SUBSCRIBED');
    },
    simulateDisconnect() {
      subscribeCallback?.('CLOSED');
    },
    simulateReconnect() {
      subscribeCallback?.('SUBSCRIBED');
    },
  };

  return channel;
}
