import React from 'react';
import { AppState, Text } from 'react-native';
import { render, act } from '@testing-library/react-native';

type Binding = { event: string; schema: string; table: string; filter?: string };

const mockChannels: {
  name: string;
  bindings: Binding[];
  subscribed: boolean;
  removed: boolean;
  fire: (payload: unknown) => void;
}[] = [];

const mockRemoveChannel = jest.fn();

jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    channel: (name: string) => {
      const handlers: ((payload: unknown) => void)[] = [];
      const entry = {
        name,
        bindings: [] as Binding[],
        subscribed: false,
        removed: false,
        fire: (payload: unknown) => handlers.forEach((h) => h(payload)),
      };
      const api = {
        on: (_event: string, binding: Binding, handler: (payload: unknown) => void) => {
          entry.bindings.push(binding);
          handlers.push(handler);
          return api;
        },
        subscribe: () => {
          entry.subscribed = true;
          return api;
        },
      };
      mockChannels.push(entry);
      return api;
    },
    removeChannel: (channel: unknown) => {
      mockRemoveChannel(channel);
      const entry = mockChannels.find((c) => !c.removed);
      if (entry) entry.removed = true;
      return Promise.resolve('ok');
    },
  }),
}));

import { eqFilter, useRealtime } from '../realtime';

function Probe({
  enabled = true,
  onChange = jest.fn(),
  name = 'request:abc',
  table = 'purchase_requests',
}: {
  enabled?: boolean;
  onChange?: () => void;
  name?: string;
  table?: string;
}) {
  useRealtime(name, [{ table, event: 'UPDATE', filter: 'id=eq.abc' }], onChange, enabled);
  return <Text>probe</Text>;
}

beforeEach(() => {
  mockChannels.length = 0;
  mockRemoveChannel.mockClear();
});

describe('useRealtime', () => {
  it('opens one channel with the bindings it was given', async () => {
    await render(<Probe />);

    expect(mockChannels).toHaveLength(1);
    expect(mockChannels[0]!.name).toBe('request:abc');
    expect(mockChannels[0]!.subscribed).toBe(true);
    expect(mockChannels[0]!.bindings[0]).toMatchObject({
      event: 'UPDATE',
      schema: 'public',
      table: 'purchase_requests',
      filter: 'id=eq.abc',
    });
  });

  it('opens nothing when disabled', async () => {
    await render(<Probe enabled={false} />);
    expect(mockChannels).toHaveLength(0);
  });

  it('removes the channel on unmount', async () => {
    const view = await render(<Probe />);
    expect(mockRemoveChannel).not.toHaveBeenCalled();

    await act(async () => view.unmount());
    expect(mockRemoveChannel).toHaveBeenCalledTimes(1);
  });

  /**
   * Regression guard. The handler is almost always an inline arrow,
   * so a new function identity arrives on every render. If the effect
   * depended on it, the socket would be torn down and rebuilt
   * constantly - which looks like it works, and quietly drops events
   * in the gap.
   */
  it('does not rebuild the channel when only the handler identity changes', async () => {
    const view = await render(<Probe onChange={() => {}} />);
    expect(mockChannels).toHaveLength(1);

    for (let i = 0; i < 3; i += 1) {
      await act(async () => view.rerender(<Probe onChange={() => {}} />));
    }

    expect(mockChannels).toHaveLength(1);
    expect(mockRemoveChannel).not.toHaveBeenCalled();
  });

  it('rebuilds when the subscription itself changes', async () => {
    const view = await render(<Probe name="request:abc" />);
    await act(async () => view.rerender(<Probe name="request:xyz" />));

    expect(mockChannels).toHaveLength(2);
    expect(mockChannels[1]!.name).toBe('request:xyz');
    expect(mockRemoveChannel).toHaveBeenCalledTimes(1);
  });

  it('passes database changes to the handler', async () => {
    const onChange = jest.fn();
    await render(<Probe onChange={onChange} />);

    await act(async () => {
      mockChannels[0]!.fire({ eventType: 'UPDATE', new: { id: 'abc' } });
    });

    expect(onChange).toHaveBeenCalledTimes(1);
  });

  /**
   * A backgrounded socket is paid for and unreliable, so it is dropped.
   * Coming back has to trigger a refresh as well: anything that changed
   * while away produced no event, and without this the screen would sit
   * there stale until something else happened to invalidate it.
   */
  it('drops the channel in the background and refreshes on return', async () => {
    const onChange = jest.fn();
    const spy = jest.spyOn(AppState, 'addEventListener');
    await render(<Probe onChange={onChange} />);

    const listener = spy.mock.calls.at(-1)?.[1] as (s: string) => void;
    expect(listener).toBeDefined();

    await act(async () => listener('background'));
    expect(mockRemoveChannel).toHaveBeenCalledTimes(1);

    await act(async () => listener('active'));
    expect(mockChannels).toHaveLength(2);
    expect(onChange).toHaveBeenCalled();

    spy.mockRestore();
  });
});

describe('eqFilter', () => {
  it('builds the PostgREST-style filter Realtime expects', () => {
    expect(eqFilter('request_id', 'abc-123')).toBe('request_id=eq.abc-123');
  });
});
