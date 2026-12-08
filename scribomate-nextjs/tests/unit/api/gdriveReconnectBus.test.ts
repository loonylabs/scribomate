/**
 * gdriveReconnectBus — unit tests
 *
 * Resettable event bus between `apiFetch` and the `GDriveReconnectModal`.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { gdriveReconnectBus } from '@/lib/api/gdriveReconnectBus';

describe('gdriveReconnectBus', () => {
  beforeEach(() => {
    gdriveReconnectBus.reset();
  });

  it('notifies subscribers with true on trigger', () => {
    const listener = vi.fn();
    const unsub = gdriveReconnectBus.subscribe(listener);

    gdriveReconnectBus.trigger();

    expect(listener).toHaveBeenCalledWith(true);
    expect(gdriveReconnectBus.isActive()).toBe(true);
    unsub();
  });

  it('is idempotent while active (no double-fire)', () => {
    const listener = vi.fn();
    const unsub = gdriveReconnectBus.subscribe(listener);

    gdriveReconnectBus.trigger();
    gdriveReconnectBus.trigger();

    expect(listener).toHaveBeenCalledTimes(1);
    unsub();
  });

  it('reset clears active state and notifies false', () => {
    const listener = vi.fn();
    const unsub = gdriveReconnectBus.subscribe(listener);

    gdriveReconnectBus.trigger();
    listener.mockClear();
    gdriveReconnectBus.reset();

    expect(listener).toHaveBeenCalledWith(false);
    expect(gdriveReconnectBus.isActive()).toBe(false);
    unsub();
  });

  it('notifies late subscribers immediately when already active', () => {
    gdriveReconnectBus.trigger();

    const late = vi.fn();
    const unsub = gdriveReconnectBus.subscribe(late);

    expect(late).toHaveBeenCalledWith(true);
    unsub();
  });

  it('unsubscribe stops further notifications', () => {
    const listener = vi.fn();
    const unsub = gdriveReconnectBus.subscribe(listener);
    unsub();

    gdriveReconnectBus.trigger();

    expect(listener).not.toHaveBeenCalled();
  });
});
