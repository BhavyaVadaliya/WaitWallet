import React from 'react';
import { Alert, FlatList, StyleSheet, View } from 'react-native';
import { useMutation, useQuery } from '@tanstack/react-query';

import {
  Avatar,
  Banner,
  Button,
  EmptyState,
  ErrorState,
  Screen,
  ScreenHeader,
  Skeleton,
  Text,
} from '@/components/ui';
import { qk } from '@/lib/query-keys';
import { storageUrl } from '@/lib/supabase';
import { fetchBlockedUsers, unblockUser } from '@/services/social';
import { useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import { describeError } from '@/utils/errors';
import { formatDate } from '@/utils/format';

export default function BlockedUsersScreen() {
  const theme = useTheme();
  const userId = useUserId();

  const blocked = useQuery({
    queryKey: qk.profile.blocked(userId ?? 'none'),
    queryFn: () => fetchBlockedUsers(userId!),
    enabled: Boolean(userId),
  });

  const unblock = useMutation({
    mutationFn: (blockedId: string) => unblockUser(userId!, blockedId),
    onSuccess: () => void blocked.refetch(),
    onError: (error) => Alert.alert('That did not work', describeError(error)),
  });

  const confirmUnblock = (id: string, name: string) => {
    Alert.alert(
      `Unblock ${name}?`,
      'You will be able to see each other’s requests and comments again. Following is not restored.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Unblock', onPress: () => unblock.mutate(id) },
      ],
    );
  };

  return (
    <Screen padded={false}>
      <ScreenHeader title="Blocked users" emoji="🚫" />

      <FlatList
        data={blocked.data ?? []}
        keyExtractor={(item) => item.profile?.id ?? item.created_at}
        ListHeaderComponent={
          (blocked.data?.length ?? 0) > 0 ? (
            <View style={{ paddingBottom: theme.spacing.sm }}>
              <Banner
                tone="info"
                emoji="ℹ️"
                title="Blocking works both ways"
                message="Neither of you sees the other’s requests, comments or profile, and any follow between you was removed."
              />
            </View>
          ) : undefined
        }
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.md,
          paddingBottom: theme.spacing.xxl,
          gap: theme.spacing.sm,
        }}
        ListEmptyComponent={
          blocked.isLoading ? (
            <View style={{ gap: theme.spacing.sm }}>
              {[0, 1].map((key) => (
                <Skeleton key={key} height={64} radius={theme.radius.lg} />
              ))}
            </View>
          ) : blocked.isError ? (
            <ErrorState
              message={describeError(blocked.error, 'We could not load your block list.')}
              onRetry={() => void blocked.refetch()}
            />
          ) : (
            <EmptyState
              emoji="🤝"
              title="You have not blocked anyone"
              message="If someone is bothering you, you can block them from their profile."
              compact
            />
          )
        }
        renderItem={({ item }) => {
          const name = item.profile?.display_name || item.profile?.username || 'Unknown';

          return (
            <View
              style={[
                styles.row,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radius.lg,
                },
              ]}
            >
              <Avatar uri={storageUrl('avatars', item.profile?.avatar_url)} name={name} size={42} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {name}
                </Text>
                <Text variant="caption" tone="tertiary">
                  Blocked {formatDate(item.created_at)}
                </Text>
              </View>
              <Button
                label="Unblock"
                variant="outline"
                size="sm"
                loading={unblock.isPending && unblock.variables === item.profile?.id}
                onPress={() => item.profile && confirmUnblock(item.profile.id, name)}
              />
            </View>
          );
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderWidth: 1,
  },
});
