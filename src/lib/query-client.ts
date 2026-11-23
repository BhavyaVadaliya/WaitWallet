import { QueryClient } from '@tanstack/react-query';

/**
 * One shared QueryClient.
 *
 * Defaults are tuned for a mobile social feed: data is fresh enough for
 * a minute (so tab switches are instant), retries are limited because a
 * phone on a bad connection should surface an error quickly rather than
 * hang, and we never retry a permission error - that will never succeed.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
      retry: (failureCount, error) => {
        const code = (error as { code?: string } | null)?.code;
        if (code === '42501' || code === 'PGRST301' || code === 'PGRST116') return false;
        return failureCount < 2;
      },
    },
    mutations: {
      retry: 0,
    },
  },
});
