// @vitest-environment jsdom
/**
 * apiFetch — central GDrive-reconnect interceptor
 *
 * Verifies that a `X-GDrive-Reconnect: required` response header (emitted by
 * `errors.gdriveReconnectRequired()`) triggers the global `gdriveReconnectBus`
 * — the mechanism that surfaces the reconnect modal without any per-caller wiring.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { gdriveReconnectBus } from '@/lib/api/gdriveReconnectBus';
import { apiFetch } from '@/lib/api/apiFetch';

const originalFetch = global.fetch;

describe('apiFetch GDrive reconnect interceptor', () => {
  beforeEach(() => {
    gdriveReconnectBus.reset();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('triggers the bus when X-GDrive-Reconnect=required is present', async () => {
    const triggerSpy = vi.spyOn(gdriveReconnectBus, 'trigger');
    global.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: false }), {
        status: 403,
        headers: { 'X-GDrive-Reconnect': 'required' },
      }),
    );

    await apiFetch('/api/exports/pdf/initiate', { method: 'POST' });

    expect(triggerSpy).toHaveBeenCalledTimes(1);
    expect(gdriveReconnectBus.isActive()).toBe(true);
  });

  it('does not trigger when the header is absent', async () => {
    const triggerSpy = vi.spyOn(gdriveReconnectBus, 'trigger');
    global.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true }), { status: 200 }),
    );

    await apiFetch('/api/foo');

    expect(triggerSpy).not.toHaveBeenCalled();
    expect(gdriveReconnectBus.isActive()).toBe(false);
  });
});
