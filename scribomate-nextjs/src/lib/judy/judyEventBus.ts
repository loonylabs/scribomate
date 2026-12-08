/**
 * Judy Event Bus
 *
 * A simple event emitter for Judy events.
 * Allows loose coupling between JudyEngine and UI components.
 */

import type { JudyEventType, JudyEventPayload } from './judyTypes';
import { logger } from '@/lib/logging';

type Listener<T> = (payload: T) => void;

/**
 * Tour action events emitted by UI components
 * These are listened to by TourController to advance tour steps
 */
export type TourActionEvent =
  | 'tour:input:change'
  | 'tour:message:sent'
  | 'tour:tag:selected'
  | 'tour:story:generated'
  | 'tour:generate:clicked';

class JudyEventBus {
  private listeners: Map<JudyEventType, Set<Listener<unknown>>> = new Map();
  private tourActionListeners: Map<string, Set<Listener<unknown>>> = new Map();

  /**
   * Subscribe to an event
   * @returns Unsubscribe function
   */
  on<T extends JudyEventType>(
    event: T,
    listener: Listener<JudyEventPayload[T]>
  ): () => void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(listener as Listener<unknown>);

    // Return unsubscribe function
    return () => {
      this.listeners.get(event)?.delete(listener as Listener<unknown>);
    };
  }

  /**
   * Emit an event to all listeners
   * Note: We copy the listeners to an array to avoid issues with listeners
   * being added/removed during iteration
   */
  emit<T extends JudyEventType>(event: T, payload: JudyEventPayload[T]): void {
    const eventListeners = this.listeners.get(event);
    if (eventListeners) {
      // Copy to array to avoid modification during iteration
      const listenersCopy = Array.from(eventListeners);
      listenersCopy.forEach((listener) => {
        try {
          listener(payload);
        } catch (error) {
          logger.error('Error in listener', { context: 'JudyEventBus', error: String(error), metadata: { event } });
        }
      });
    }
  }

  /**
   * Remove all listeners for an event (useful for cleanup)
   */
  off(event: JudyEventType): void {
    this.listeners.delete(event);
  }

  /**
   * Subscribe to a tour action event (e.g., 'tour:input:change')
   * Used by TourController to listen for user actions
   * @returns Unsubscribe function
   */
  onTourAction(event: string, listener: Listener<unknown>): () => void {
    if (!this.tourActionListeners.has(event)) {
      this.tourActionListeners.set(event, new Set());
    }
    this.tourActionListeners.get(event)!.add(listener);

    return () => {
      this.tourActionListeners.get(event)?.delete(listener);
    };
  }

  /**
   * Emit a tour action event (called by UI components)
   */
  emitTourAction(event: string, payload?: unknown): void {
    const eventListeners = this.tourActionListeners.get(event);
    if (eventListeners) {
      eventListeners.forEach((listener) => {
        try {
          listener(payload);
        } catch (error) {
          logger.error('Error in tour action listener', { context: 'JudyEventBus', error: String(error), metadata: { event } });
        }
      });
    }
  }

  /**
   * Clear all listeners (useful for testing)
   */
  clear(): void {
    this.listeners.clear();
    this.tourActionListeners.clear();
  }
}

// Singleton instance
export const judyEventBus = new JudyEventBus();
