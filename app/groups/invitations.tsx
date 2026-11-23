import React from 'react';
import { Alert, FlatList, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  Avatar,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Screen,
  ScreenHeader,
  Skeleton,
  Text,
} from '@/components/ui';
import { qk } from '@/lib/query-keys';
import { storageUrl } from '@/lib/supabase';
import { acceptInvitation, declineInvitation, fetchMyInvitations } from '@/services/groups';
import { useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import type { AuthorSummary } from '@/types/models';
import { describeError } from '@/utils/errors';
import { formatDate, plural } from '@/utils/format';
import { haptics } from '@/utils/haptics';

export default function GroupInvitationsScreen() {
  const theme = useTheme();
  const userId = useUserId();
  const queryClient = useQueryClient();

  const invitations = useQuery({
    queryKey: qk.groups.myInvitations(userId ?? 'none'),
    queryFn: () => fetchMyInvitations(userId!),
    enabled: Boolean(userId),
  });

  const refresh = () => {
    void invitations.refetch();
    if (userId) void queryClient.invalidateQueries({ queryKey: qk.groups.mine(userId) });
  };

  const accept = useMutation({
    mutationFn: (token: string) => acceptInvitation(token),
    onSuccess: (group) => {
      haptics.success();
      refresh();
      router.replace(`/groups/${group.id}`);
    },
    onError: (error) => {
      haptics.error();
      Alert.alert('That did not work', describeError(error));
    },
  });

  const decline = useMutation({
    mutationFn: (invitationId: string) => declineInvitation(invitationId),
    onSuccess: refresh,
    onError: (error) => Alert.alert('That did not work', describeError(error)),
  });

  return (
    <Screen padded={false}>
      <ScreenHeader title="Invitations" emoji="✉️" />

      <FlatList
        data={invitations.data ?? []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.md,
          paddingBottom: theme.spacing.xxl,
          gap: theme.spacing.sm,
        }}
        ListEmptyComponent={
          invitations.isLoading ? (
            <View style={{ gap: theme.spacing.sm }}>
              {[0, 1].map((key) => (
                <Skeleton key={key} height={120} radius={theme.radius.xl} />
              ))}
            </View>
          ) : invitations.isError ? (
            <ErrorState
              message={describeError(invitations.error, 'We could not load your invitations.')}
              onRetry={() => void invitations.refetch()}
            />
          ) : (
            <EmptyState
              emoji="📭"
              title="No invitations"
              message="When someone invites you to a private group, it will appear here."
            />
          )
        }
        renderItem={({ item }) => {
          const group = item.group as unknown as {
            id: string;
            name: string;
            description: string | null;
            members_count: number;
            avatar_path: string | null;
          } | null;
          const inviter = item.inviter as unknown as AuthorSummary | null;

          if (!group) return null;

          return (
            <Card style={{ gap: theme.spacing.ms }}>
              <View style={styles.row}>
                <Avatar
                  uri={storageUrl('group-avatars', group.avatar_path)}
                  name={group.name}
                  size={44}
                />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="bodyStrong">{group.name}</Text>
                  <Text variant="caption" tone="tertiary">
                    {group.members_count} {plural(group.members_count, 'member')} · expires{' '}
                    {formatDate(item.expires_at)}
                  </Text>
                </View>
              </View>

              {group.description ? (
                <Text variant="callout" tone="secondary" numberOfLines={2}>
                  {group.description}
                </Text>
              ) : null}

              <Text variant="caption" tone="tertiary">
                Invited by {inviter?.display_name || inviter?.username || 'someone'}
              </Text>

              <View style={styles.actions}>
                <Button
                  label="Decline"
                  variant="outline"
                  size="sm"
                  style={{ flex: 1 }}
                  loading={decline.isPending && decline.variables === item.id}
                  onPress={() => decline.mutate(item.id)}
                />
                <Button
                  label="Accept 🎉"
                  size="sm"
                  style={{ flex: 1 }}
                  loading={accept.isPending && accept.variables === item.token}
                  onPress={() => accept.mutate(item.token)}
                />
              </View>
            </Card>
          );
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  actions: { flexDirection: 'row', gap: 10 },
});
