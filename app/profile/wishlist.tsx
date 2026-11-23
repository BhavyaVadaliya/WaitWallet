import React from 'react';
import { FlatList, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';

import { EmptyState, ErrorState, RequestCardSkeleton, Screen, ScreenHeader } from '@/components/ui';
import { RequestCard } from '@/features/requests/RequestCard';
import { useToggleSave } from '@/features/requests/hooks';
import { qk } from '@/lib/query-keys';
import { fetchSavedRequests } from '@/services/social';
import { useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import { describeError } from '@/utils/errors';

export default function WishlistScreen() {
  const theme = useTheme();
  const userId = useUserId();
  const toggleSave = useToggleSave();

  const saved = useQuery({
    queryKey: qk.saved.list(userId ?? 'none'),
    queryFn: () => fetchSavedRequests(userId!),
    enabled: Boolean(userId),
  });

  return (
    <Screen padded={false}>
      <ScreenHeader title="Wishlist" emoji="❤️" subtitle="Requests you saved for later" />

      <FlatList
        data={saved.data ?? []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.md,
          paddingBottom: theme.spacing.xxl,
          gap: theme.spacing.md,
        }}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          saved.isLoading ? (
            <View style={{ gap: theme.spacing.md }}>
              <RequestCardSkeleton />
              <RequestCardSkeleton />
            </View>
          ) : saved.isError ? (
            <ErrorState
              message={describeError(saved.error, 'We could not load your wishlist.')}
              onRetry={() => void saved.refetch()}
            />
          ) : (
            <EmptyState
              emoji="❤️"
              title="Nothing saved yet"
              message="Tap the bookmark on any request to keep an eye on it. Only you can see this list."
              actionLabel="Find something"
              onAction={() => router.push('/(tabs)/explore')}
            />
          )
        }
        renderItem={({ item }) => (
          <RequestCard
            request={item}
            viewerId={userId}
            onToggleSave={(request) => {
              toggleSave.mutate(request, {
                onSuccess: () => void saved.refetch(),
              });
            }}
          />
        )}
      />
    </Screen>
  );
}
