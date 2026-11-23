/**
 * A small chainable stand-in for the Supabase client.
 *
 * Service tests use this instead of hitting a real backend. It records
 * every call so a test can assert the *shape* of the query that was
 * built - which table, which filters, which RPC - rather than only the
 * value that came back.
 */

export type RecordedCall = { method: string; args: unknown[] };

export type MockResult = { data: unknown; error: unknown };

export type MockSupabaseOptions = {
  /** Result returned by any terminal query call, keyed by table. */
  tableResults?: Record<string, MockResult>;
  /** Result returned by `.rpc(name, …)`, keyed by function name. */
  rpcResults?: Record<string, MockResult>;
  /** Fallback when no specific result is configured. */
  defaultResult?: MockResult;
};

export type MockSupabase = {
  client: {
    from: (table: string) => QueryBuilder;
    rpc: (name: string, args?: unknown) => Promise<MockResult>;
    storage: {
      from: (bucket: string) => {
        upload: (path: string, body: unknown, options?: unknown) => Promise<MockResult>;
        remove: (paths: string[]) => Promise<MockResult>;
        getPublicUrl: (path: string) => { data: { publicUrl: string } };
      };
    };
  };
  /** Every chained call, in order, per table. */
  calls: RecordedCall[];
  /** Tables touched, in order. */
  tables: string[];
  /** RPC invocations: [name, args]. */
  rpcCalls: { name: string; args: unknown }[];
  /** Convenience: find the arguments a given chain method was called with. */
  callsTo: (method: string) => RecordedCall[];
};

type QueryBuilder = PromiseLike<MockResult> & {
  [key: string]: unknown;
};

const CHAINABLE = [
  'select',
  'insert',
  'update',
  'upsert',
  'delete',
  'eq',
  'neq',
  'gt',
  'gte',
  'lt',
  'lte',
  'in',
  'is',
  'not',
  'or',
  'ilike',
  'like',
  'contains',
  'order',
  'limit',
  'range',
  'filter',
  'match',
] as const;

const TERMINAL = ['single', 'maybeSingle'] as const;

export function createMockSupabase(options: MockSupabaseOptions = {}): MockSupabase {
  const calls: RecordedCall[] = [];
  const tables: string[] = [];
  const rpcCalls: { name: string; args: unknown }[] = [];

  const defaultResult: MockResult = options.defaultResult ?? { data: [], error: null };

  const from = (table: string): QueryBuilder => {
    tables.push(table);
    const result = options.tableResults?.[table] ?? defaultResult;

    const builder = {} as QueryBuilder;

    for (const method of CHAINABLE) {
      (builder as Record<string, unknown>)[method] = (...args: unknown[]) => {
        calls.push({ method, args });
        return builder;
      };
    }

    for (const method of TERMINAL) {
      (builder as Record<string, unknown>)[method] = (...args: unknown[]) => {
        calls.push({ method, args });
        // `single()` unwraps an array result the way PostgREST does.
        const data = Array.isArray(result.data) ? (result.data[0] ?? null) : result.data;
        return Promise.resolve({ data, error: result.error });
      };
    }

    // Awaiting the builder resolves to the configured result.
    (builder as Record<string, unknown>).then = (
      resolve: (value: MockResult) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject);

    return builder;
  };

  const rpc = (name: string, args?: unknown) => {
    rpcCalls.push({ name, args });
    return Promise.resolve(options.rpcResults?.[name] ?? defaultResult);
  };

  return {
    client: {
      from,
      rpc,
      storage: {
        from: () => ({
          upload: (path: string, body: unknown, uploadOptions?: unknown) => {
            calls.push({ method: 'storage.upload', args: [path, body, uploadOptions] });
            return Promise.resolve({ data: { path }, error: null });
          },
          remove: (paths: string[]) => {
            calls.push({ method: 'storage.remove', args: [paths] });
            return Promise.resolve({ data: paths.map((path) => ({ name: path })), error: null });
          },
          getPublicUrl: (path: string) => ({
            data: { publicUrl: `https://test.supabase.co/storage/v1/object/public/${path}` },
          }),
          createSignedUrl: (path: string, expiresIn?: number) => {
            calls.push({ method: 'storage.createSignedUrl', args: [path, expiresIn] });
            return Promise.resolve({
              data: {
                signedUrl: `https://test.supabase.co/storage/v1/object/sign/${path}?token=mock-signed-token`,
              },
              error: null,
            });
          },
        }),
      },
    },
    calls,
    tables,
    rpcCalls,
    callsTo: (method: string) => calls.filter((call) => call.method === method),
  };
}
