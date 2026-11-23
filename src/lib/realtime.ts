import { useEffect, useLayoutEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import type { RealtimeChannel, RealtimePostgresChangesPayload } from '@supabase/supabase-js';

import { getSupabase } from '@/lib/supabase';

/**
 * Realtime, used as a doorbell rather than a delivery.
 * =====================================================================
 *
 * Supabase can push row changes straight to the client, and it is
 * tempting to take the payload and write it into the query cache. This
 * app deliberately does not. Every subscription here does one thing:
 * it tells TanStack Query that something it holds is stale. The refetch
 * that follows goes through PostgREST like any other read.
 *
 * Three reasons, in order of how much they matter:
 *
 *   1. A payload is a row, not a view of a row. The feed needs the
 *      author, the category and the images joined on; a raw
 *      `purchase_requests` row has none of them. Merging one into the
 *      cache means half-populated objects and a flicker when the real
 *      shape arrives.
 *
 *   2. It keeps one source of truth for what a user may see. Realtime
 *      filters rows by RLS, but a refetch is the same query the screen
 *      already trusts. Blind voting is the case that makes this
 *      concrete: the tally a viewer is allowed to see depends on
 *      whether they have voted, which is a question the SELECT answers
 *      and a change event does not.
 *
 *   3. Events arrive out of order and can be missed - a dropped socket,
 *      a backgrounded app, a phone on a train. State rebuilt from a
 *      stream of deltas drifts. State refetched on a nudge cannot.
 *
 * The cost is one extra round trip per change. For a vote tally on a
 * screen somebody is looking at, that is nothing.
 */

type ChangeHandler = (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => void;

export type RealtimeBinding = {
  /** Postgres table, unqualified. Must be in the supabase_realtime publication. */
  table: string;
  /** Defaults to every event. */
  event?: 'INSERT' | 'UPDATE' | 'DELETE' | '*';
  /** PostgREST-style filter, e.g. `id=eq.<uuid>`. */
  filter?: string;
};

/**
 * Subscribe to Postgres changes for as long as the component is mounted
 * and the app is in the foreground.
 *
 * `enabled` exists because hooks cannot be called conditionally but
 * subscriptions very much should be: there is no point holding a socket
 * open for a signed-out user or a screen that has no id yet.
 *
 * The handler is held in a ref so that an inline arrow function - which
 * is what every call site will pass - does not tear the channel down
 * and rebuild it on every render.
 */
export function useRealtime(
  channelName: string,
  bindings: RealtimeBinding[],
  onChange: ChangeHandler,
  enabled = true,
): void {
  const handlerRef = useRef(onChange);

  // Writing a ref during render is a lint error (and, under a
  // concurrent renderer, genuinely unsafe - a render may be thrown
  // away). A layout effect runs before the subscription effect below,
  // so the handler is always current by the time an event can arrive,
  // and useRef's initial value covers the very first mount.
  useLayoutEffect(() => {
    handlerRef.current = onChange;
  }, [onChange]);

  // Same reasoning for the bindings: compare by value, not identity,
  // so a fresh array literal each render is harmless.
  const signature = JSON.stringify(bindings);

  useEffect(() => {
    if (!enabled || bindings.length === 0) return;

    const supabase = getSupabase();
    let channel: RealtimeChannel | null = null;

    const open = () => {
      if (channel) return;

      // The name must be unique per subscription: two channels sharing
      // a name are the same channel, and the second set of bindings is
      // silently dropped.
      const next = supabase.channel(channelName);

      for (const binding of JSON.parse(signature) as RealtimeBinding[]) {
        next.on(
          // The typings for this overload are looser than the runtime
          // contract; the string is what the server expects.
          'postgres_changes' as never,
          {
            event: binding.event ?? '*',
            schema: 'public',
            table: binding.table,
            ...(binding.filter ? { filter: binding.filter } : {}),
          } as never,
          ((payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
            handlerRef.current(payload);
          }) as never,
        );
      }

      next.subscribe();
      channel = next;
    };

    const close = () => {
      if (!channel) return;
      void supabase.removeChannel(channel);
      channel = null;
    };

    open();

    /**
     * A backgrounded app keeps the socket open and keeps being charged
     * for it, and on iOS the OS may freeze it anyway, leaving a channel
     * that looks subscribed and delivers nothing. Dropping it on the
     * way out and rebuilding on the way back is both cheaper and more
     * reliable - and the refetch-on-nudge design means nothing is lost
     * by missing events while away.
     */
    const onAppStateChange = (state: AppStateStatus) => {
      if (state === 'active') {
        open();
        // Events during the gap were missed by definition, so treat the
        // return to foreground as a change in its own right.
        handlerRef.current({
          eventType: 'UPDATE',
          schema: 'public',
          table: 'app_state',
          new: {},
          old: {},
          errors: null,
          commit_timestamp: new Date().toISOString(),
        } as unknown as RealtimePostgresChangesPayload<Record<string, unknown>>);
      } else {
        close();
      }
    };

    const subscription = AppState.addEventListener('change', onAppStateChange);

    return () => {
      subscription.remove();
      close();
    };
    // `bindings` is covered by `signature`; including it would defeat
    // the point of serialising it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelName, signature, enabled]);
}

/** `id=eq.<uuid>` — the filter syntax Realtime borrows from PostgREST. */
export function eqFilter(column: string, value: string): string {
  return `${column}=eq.${value}`;
}
