/**
 * Realtime helper — wraps `supabase.channel().on('postgres_changes', ...)`
 * (R76 / R42 follow-up).
 *
 * Supabase's TS types require a literal-string event name in `.on()`, but the
 * Realtime payload type for `'postgres_changes'` is incompatible with our
 * dynamic `table` parameter. The single cast lives here so call sites
 * (`useJob`, `usePipelineJob`, future hooks) stay readable and the
 * `eslint-disable` comment doesn't have to be sprinkled through hooks.
 */

import type { RealtimeChannel } from '@supabase/supabase-js';

export type PostgresChangesEvent = '*' | 'INSERT' | 'UPDATE' | 'DELETE';

export interface PostgresChangesFilter {
  event: PostgresChangesEvent;
  schema: string;
  table: string;
  /** Realtime row-filter, e.g. `id=eq.<uuid>` or `pipeline_id=eq.<uuid>`. */
  filter?: string;
}

export interface PostgresChangesPayload<T = unknown> {
  new: T;
  old?: T;
}

/**
 * Subscribe `channel` to postgres_changes for the given table/event/filter.
 *
 * Returns the channel for chaining (`subscribe()` etc.) so the call site
 * keeps its existing shape.
 */
export function onPostgresChanges<T = unknown>(
  channel: RealtimeChannel,
  filter: PostgresChangesFilter,
  callback: (payload: PostgresChangesPayload<T>) => void,
): RealtimeChannel {
  return channel.on(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    'postgres_changes' as any,
    filter,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    callback as any,
  );
}
