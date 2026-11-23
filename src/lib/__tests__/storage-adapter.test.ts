/**
 * Tests for the chunked SecureStore session adapter.
 *
 * The mock below ENFORCES SecureStore's real ~2 KB per-value ceiling.
 * That is the whole point: a permissive mock would let a naive adapter
 * pass while the real keychain rejected the write on a device. These
 * tests only mean something because the limit is real here.
 */

const mockSecureStoreLimit = 2048;

const mockStore = new Map<string, string>();
let mockFailNextGet: string | null = null;

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (key: string) => {
    if (mockFailNextGet === key) {
      mockFailNextGet = null;
      throw new Error('keychain unavailable');
    }
    return mockStore.has(key) ? mockStore.get(key)! : null;
  }),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    if (value.length > mockSecureStoreLimit) {
      throw new Error(
        `Value for key ${key} is larger than ${mockSecureStoreLimit} bytes (got ${value.length}).`,
      );
    }
    mockStore.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockStore.delete(key);
  }),
  isAvailableAsync: jest.fn(async () => true),
}));

// Platform is left alone: the jest-expo preset already reports a
// native OS, which is the branch that uses SecureStore. Mocking it by
// internal path breaks react-native's own re-exports.
import { Platform } from 'react-native';

import { sessionStorageAdapter } from '../storage-adapter';

const KEY = 'sb-test-auth-token';

/** Roughly the size of a real Supabase session with a fat JWT. */
function makeSession(bytes: number): string {
  return JSON.stringify({ access_token: 'x'.repeat(bytes), token_type: 'bearer' });
}

beforeEach(() => {
  mockStore.clear();
  mockFailNextGet = null;
  jest.clearAllMocks();
});

describe('sessionStorageAdapter', () => {
  it('is exercising the SecureStore branch, not the web fallback', () => {
    // If this ever reports "web", every assertion below is testing
    // AsyncStorage instead and proves nothing about chunking.
    expect(Platform.OS).not.toBe('web');
  });

  it('round-trips a small value', async () => {
    await sessionStorageAdapter.setItem(KEY, 'small-value');
    await expect(sessionStorageAdapter.getItem(KEY)).resolves.toBe('small-value');
  });

  it('returns null for a key that was never written', async () => {
    await expect(sessionStorageAdapter.getItem('nothing-here')).resolves.toBeNull();
  });

  /**
   * The reason this adapter exists. A real session exceeds SecureStore's
   * limit, so storing it unsplit throws.
   */
  it('round-trips a value far larger than the SecureStore limit', async () => {
    const session = makeSession(12_000);
    expect(session.length).toBeGreaterThan(mockSecureStoreLimit);

    await sessionStorageAdapter.setItem(KEY, session);
    await expect(sessionStorageAdapter.getItem(KEY)).resolves.toBe(session);
  });

  it('never writes a single entry above the limit', async () => {
    await sessionStorageAdapter.setItem(KEY, makeSession(20_000));

    for (const [key, value] of mockStore.entries()) {
      expect(value.length).toBeLessThanOrEqual(mockSecureStoreLimit);
      expect(typeof key).toBe('string');
    }
  });

  it('splits into chunks and records a manifest under the real key', async () => {
    await sessionStorageAdapter.setItem(KEY, makeSession(10_000));

    const head = mockStore.get(KEY);
    expect(head).toMatch(/^__ww_chunks__:\d+$/);

    const count = Number(head!.split(':')[1]);
    expect(count).toBeGreaterThan(1);
    for (let i = 0; i < count; i += 1) {
      expect(mockStore.has(`${KEY}.${i}`)).toBe(true);
    }
  });

  /**
   * Shrinking is where a naive implementation breaks: leftover tail
   * chunks from the previous write would be silently concatenated onto
   * the next read.
   */
  it('clears stale chunks when a large value is replaced by a small one', async () => {
    await sessionStorageAdapter.setItem(KEY, makeSession(10_000));
    const chunkedKeys = [...mockStore.keys()].filter((k) => k.startsWith(`${KEY}.`));
    expect(chunkedKeys.length).toBeGreaterThan(1);

    await sessionStorageAdapter.setItem(KEY, 'now-tiny');

    expect(await sessionStorageAdapter.getItem(KEY)).toBe('now-tiny');
    expect([...mockStore.keys()].filter((k) => k.startsWith(`${KEY}.`))).toHaveLength(0);
  });

  it('replaces one large value with another without mixing them', async () => {
    const first = JSON.stringify({ token: 'a'.repeat(9000) });
    const second = JSON.stringify({ token: 'b'.repeat(4000) });

    await sessionStorageAdapter.setItem(KEY, first);
    await sessionStorageAdapter.setItem(KEY, second);

    await expect(sessionStorageAdapter.getItem(KEY)).resolves.toBe(second);
  });

  it('removes every chunk on removeItem', async () => {
    await sessionStorageAdapter.setItem(KEY, makeSession(10_000));
    await sessionStorageAdapter.removeItem(KEY);

    expect(mockStore.size).toBe(0);
    await expect(sessionStorageAdapter.getItem(KEY)).resolves.toBeNull();
  });

  /**
   * A half-written value must read as "no session" so the user is asked
   * to sign in again, rather than as a truncated string that would be
   * handed to JSON.parse and blow up somewhere less obvious.
   */
  it('treats a missing chunk as no session rather than returning a partial value', async () => {
    await sessionStorageAdapter.setItem(KEY, makeSession(10_000));

    const head = mockStore.get(KEY)!;
    const count = Number(head.split(':')[1]);
    mockStore.delete(`${KEY}.${count - 1}`);

    await expect(sessionStorageAdapter.getItem(KEY)).resolves.toBeNull();
  });

  it('returns null instead of throwing when the keychain is unavailable', async () => {
    mockFailNextGet = KEY;
    await expect(sessionStorageAdapter.getItem(KEY)).resolves.toBeNull();
  });

  it('survives a corrupt manifest', async () => {
    mockStore.set(KEY, '__ww_chunks__:not-a-number');
    await expect(sessionStorageAdapter.getItem(KEY)).resolves.toBeNull();
  });

  it('handles a value sitting exactly on the chunk boundary', async () => {
    // CHUNK_SIZE is 1800; check either side of it and the boundary.
    for (const size of [1799, 1800, 1801, 3600]) {
      const value = 'y'.repeat(size);
      await sessionStorageAdapter.setItem(KEY, value);
      await expect(sessionStorageAdapter.getItem(KEY)).resolves.toBe(value);
    }
  });
});
