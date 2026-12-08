// src/services/api.events.ts

/**
 * API Event Types
 * Used for cross-component communication when data changes
 */
export type ApiEventType =
  | 'apiError'
  | 'bookListChanged';  // Emitted when books are created, updated, or deleted

export interface BookListChangedPayload {
  action: 'created' | 'updated' | 'deleted';
  bookId: string;
}

type EventPayloadMap = {
  apiError: unknown;
  bookListChanged: BookListChangedPayload;
};

type Listener<T = unknown> = (payload: T) => void;

class EventEmitter {
  private events: { [key: string]: Listener<unknown>[] } = {};

  on<K extends ApiEventType>(event: K, listener: Listener<EventPayloadMap[K]>): () => void {
    if (!this.events[event]) {
      this.events[event] = [];
    }
    this.events[event].push(listener as Listener<unknown>);
    // Return an unsubscribe function
    return () => {
      this.events[event] = this.events[event].filter(l => l !== listener);
    };
  }

  emit<K extends ApiEventType>(event: K, payload: EventPayloadMap[K]) {
    if (this.events[event]) {
      this.events[event].forEach(listener => listener(payload));
    }
  }
}

export const apiEvents = new EventEmitter();
