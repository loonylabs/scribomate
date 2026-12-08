import { describe, test, expect, vi, beforeEach } from 'vitest';
import { apiEvents, BookListChangedPayload } from '@/lib/services/api.events';

describe('apiEvents', () => {
  describe('bookListChanged event', () => {
    test('should call listener when event is emitted', () => {
      const listener = vi.fn();
      const unsubscribe = apiEvents.on('bookListChanged', listener);

      const payload: BookListChangedPayload = { action: 'deleted', bookId: 'test-123' };
      apiEvents.emit('bookListChanged', payload);

      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener).toHaveBeenCalledWith(payload);

      unsubscribe();
    });

    test('should support multiple listeners', () => {
      const listener1 = vi.fn();
      const listener2 = vi.fn();

      const unsubscribe1 = apiEvents.on('bookListChanged', listener1);
      const unsubscribe2 = apiEvents.on('bookListChanged', listener2);

      const payload: BookListChangedPayload = { action: 'updated', bookId: 'book-456' };
      apiEvents.emit('bookListChanged', payload);

      expect(listener1).toHaveBeenCalledWith(payload);
      expect(listener2).toHaveBeenCalledWith(payload);

      unsubscribe1();
      unsubscribe2();
    });

    test('should not call listener after unsubscribe', () => {
      const listener = vi.fn();
      const unsubscribe = apiEvents.on('bookListChanged', listener);

      unsubscribe();

      apiEvents.emit('bookListChanged', { action: 'created', bookId: 'new-book' });

      expect(listener).not.toHaveBeenCalled();
    });

    test('should only unsubscribe the specific listener', () => {
      const listener1 = vi.fn();
      const listener2 = vi.fn();

      const unsubscribe1 = apiEvents.on('bookListChanged', listener1);
      const unsubscribe2 = apiEvents.on('bookListChanged', listener2);

      unsubscribe1();

      apiEvents.emit('bookListChanged', { action: 'deleted', bookId: 'test' });

      expect(listener1).not.toHaveBeenCalled();
      expect(listener2).toHaveBeenCalled();

      unsubscribe2();
    });

    test('should handle all action types', () => {
      const listener = vi.fn();
      const unsubscribe = apiEvents.on('bookListChanged', listener);

      apiEvents.emit('bookListChanged', { action: 'created', bookId: '1' });
      apiEvents.emit('bookListChanged', { action: 'updated', bookId: '2' });
      apiEvents.emit('bookListChanged', { action: 'deleted', bookId: '3' });

      expect(listener).toHaveBeenCalledTimes(3);
      expect(listener).toHaveBeenNthCalledWith(1, { action: 'created', bookId: '1' });
      expect(listener).toHaveBeenNthCalledWith(2, { action: 'updated', bookId: '2' });
      expect(listener).toHaveBeenNthCalledWith(3, { action: 'deleted', bookId: '3' });

      unsubscribe();
    });
  });
});
