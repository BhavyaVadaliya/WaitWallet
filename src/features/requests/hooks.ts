import { useCallback } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { qk } from '@/lib/query-keys';
import { createSignedStorageUrl, storageUrl } from '@/lib/supabase';
import {
  fetchCategories,
  fetchRequestById,
  fetchRequestPage,
  fetchTrendingRequests,
} from '@/services/requests';
import { toggleSaved } from '@/services/social';
import { useUserId } from '@/store/auth';
import type { FeedFilters, Page, RequestWithRelations } from '@/types/models';

/** Infinite feed. One hook powers home, explore, search and group feeds. */
export function useRequestFeed(filters: FeedFilters) {
  const viewerId = useUserId();

  return useInfiniteQuery({
    queryKey: qk.requests.feed({
      sort: filters.sort,
      categoryId: filters.categoryId ?? null,
      scope: `${filters.scope ?? 'everyone'}:${filters.groupId ?? ''}:${filters.authorId ?? ''}:${filters.search ?? ''}`,
    }),
    initialPageParam: 0,
    queryFn: ({ pageParam }) => fetchRequestPage(filters, pageParam as number, viewerId),
    getNextPageParam: (lastPage: Page<RequestWithRelations>) => lastPage.nextPage,
  });
}

export function useRequest(id: string | undefined) {
  const viewerId = useUserId();

  return useQuery({
    queryKey: qk.requests.detail(id ?? 'none'),
    queryFn: () => fetchRequestById(id!, viewerId),
    enabled: Boolean(id),
  });
}

export function useTrendingRequests(limit = 6) {
  const viewerId = useUserId();

  return useQuery({
    queryKey: qk.requests.trending,
    queryFn: () => fetchTrendingRequests(viewerId, limit),
  });
}

export function useCategories() {
  return useQuery({
    queryKey: qk.categories,
    queryFn: fetchCategories,
    // The taxonomy barely changes; don't refetch it on every mount.
    staleTime: 30 * 60_000,
  });
}

/**
 * Save / unsave, applied optimistically.
 *
 * The bookmark must respond instantly, so we flip it in every cached
 * feed page immediately and roll the whole snapshot back if the write
 * fails.
 */
export function useToggleSave() {
  const queryClient = useQueryClient();
  const viewerId = useUserId();

  return useMutation({
    mutationFn: async (request: RequestWithRelations) => {
      if (!viewerId) throw new Error('You need to be signed in to save requests.');
      return toggleSaved(viewerId, request.id, Boolean(request.isSaved));
    },

    onMutate: async (request) => {
      await queryClient.cancelQueries({ queryKey: qk.requests.all });
      const previous = queryClient.getQueriesData({ queryKey: qk.requests.all });

      const nextSaved = !request.isSaved;

      queryClient.setQueriesData<{ pages: Page<RequestWithRelations>[]; pageParams: unknown[] }>(
        { queryKey: qk.requests.all },
        (old) => {
          if (!old?.pages) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              items: page.items.map((item) =>
                item.id === request.id ? { ...item, isSaved: nextSaved } : item,
              ),
            })),
          };
        },
      );

      queryClient.setQueryData<RequestWithRelations | null>(
        qk.requests.detail(request.id),
        (old) => (old ? { ...old, isSaved: nextSaved } : old),
      );

      return { previous };
    },

    onError: (_error, _request, context) => {
      context?.previous?.forEach(([key, value]) => queryClient.setQueryData(key, value));
    },

    onSettled: () => {
      if (viewerId) {
        void queryClient.invalidateQueries({ queryKey: qk.saved.list(viewerId) });
      }
    },
  });
}

/** Pull-to-refresh helper shared by the feed screens. */
export function useFeedRefresh(refetch: () => Promise<unknown>) {
  return useCallback(() => {
    void refetch();
  }, [refetch]);
}

/**
 * Resolves an authenticated signed URL for a request image stored in
 * the private 'request-images' bucket. Caches valid signed URLs via
 * TanStack Query so scrolling feeds don't re-sign on every render.
 */
export function useRequestImageUrl(storagePath: string | null | undefined): string | null {
  const isHttp = Boolean(storagePath && /^https?:\/\//.test(storagePath));

  const { data } = useQuery({
    queryKey: ['request-image-url', storagePath],
    queryFn: async () => {
      if (!storagePath) return null;
      if (/^https?:\/\//.test(storagePath)) return storagePath;
      const signed = await createSignedStorageUrl('request-images', storagePath, 3600);
      return signed ?? storageUrl('request-images', storagePath);
    },
    enabled: Boolean(storagePath && !isHttp),
    staleTime: 50 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
  });

  if (!storagePath) return null;
  if (isHttp) return storagePath;
  return data ?? null;
}
