import React, { useMemo, useState } from 'react';
import { Alert, FlatList, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MoreVertical, UserPlus } from 'lucide-react-native';

import {
  AvatarStack,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  LoadingState,
  RequestCardSkeleton,
  Screen,
  ScreenHeader,
  Sheet,
  SheetOption,
  Text,
} from '@/components/ui';
import { RequestCard } from '@/features/requests/RequestCard';
import { useRequestFeed, useToggleSave } from '@/features/requests/hooks';
import { qk } from '@/lib/query-keys';
import { storageUrl } from '@/lib/supabase';
import { deleteGroup, fetchGroup, fetchGroupMembers, removeMember } from '@/services/groups';
import { useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import { describeError } from '@/utils/errors';
import { plural } from '@/utils/format';

export default function GroupDetailScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ id?: string }>();
  const groupId = typeof params.id === 'string' ? params.id : undefined;

  const userId = useUserId();
  const queryClient = useQueryClient();
  const [menuOpen, setMenuOpen] = useState(false);

  const group = useQuery({
    queryKey: qk.groups.detail(groupId ?? 'none'),
    queryFn: () => fetchGroup(groupId!, userId),
    enabled: Boolean(groupId),
  });

  const members = useQuery({
    queryKey: qk.groups.members(groupId ?? 'none'),
    queryFn: () => fetchGroupMembers(groupId!),
    enabled: Boolean(groupId),
  });

  const feed = useRequestFeed(
    useMemo(
      () => ({ sort: 'recent' as const, groupId: groupId ?? null, scope: 'everyone' as const }),
      [groupId],
    ),
  );
  const toggleSave = useToggleSave();

  const requests = useMemo(() => feed.data?.pages.flatMap((p) => p.items) ?? [], [feed.data]);

  const isManager = group.data?.myRole === 'owner' || group.data?.myRole === 'admin';
  const isOwner = group.data?.myRole === 'owner';
  const canInvite = isManager || (group.data?.members_can_invite && Boolean(group.data?.myRole));

  const leave = useMutation({
    mutationFn: () => removeMember(groupId!, userId!),
    onSuccess: () => {
      if (userId) void queryClient.invalidateQueries({ queryKey: qk.groups.mine(userId) });
      router.replace('/(tabs)/groups');
    },
    onError: (error) => Alert.alert('That did not work', describeError(error)),
  });

  const destroy = useMutation({
    mutationFn: () => deleteGroup(groupId!),
    onSuccess: () => {
      if (userId) void queryClient.invalidateQueries({ queryKey: qk.groups.mine(userId) });
      router.replace('/(tabs)/groups');
    },
    onError: (error) => Alert.alert('That did not work', describeError(error)),
  });

  const confirmLeave = () => {
    setMenuOpen(false);
    Alert.alert(
      'Leave this group?',
      isOwner
        ? 'You are the owner. Hand ownership to another member before you leave.'
        : 'You will lose access to its private requests. You can be invited back.',
      isOwner
        ? [
            { text: 'OK', style: 'cancel' },
            {
              text: 'Manage members',
              onPress: () => router.push(`/groups/${groupId}/members`),
            },
          ]
        : [
            { text: 'Stay', style: 'cancel' },
            { text: 'Leave', style: 'destructive', onPress: () => leave.mutate() },
          ],
    );
  };

  const confirmDelete = () => {
    setMenuOpen(false);
    Alert.alert(
      'Delete this group?',
      'The group, its membership and every request posted to it will be permanently removed. This cannot be undone.',
      [
        { text: 'Keep it', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => destroy.mutate() },
      ],
    );
  };

  if (group.isLoading) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Group" />
        <LoadingState />
      </Screen>
    );
  }

  if (group.isError) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Group" />
        <ErrorState
          message={describeError(group.error, 'We could not load this group.')}
          onRetry={() => void group.refetch()}
        />
      </Screen>
    );
  }

  if (!group.data) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Group" />
        <EmptyState
          emoji="🔒"
          title="This group is not available"
          message="It may have been deleted, or it is private and you are not a member."
          actionLabel="Back to groups"
          onAction={() => router.replace('/(tabs)/groups')}
        />
      </Screen>
    );
  }

  const data = group.data;

  const header = (
    <View style={{ gap: theme.spacing.md, paddingBottom: theme.spacing.sm }}>
      <Card style={{ gap: theme.spacing.ms }}>
        <View style={styles.headerRow}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text variant="title3">{data.name}</Text>
            <Text variant="caption" tone="tertiary">
              {data.members_count} {plural(data.members_count, 'member')}
              {data.is_private ? ' · 🔒 Private' : ' · 🌍 Open'}
            </Text>
          </View>
          {data.myRole ? (
            <Badge
              label={
                data.myRole === 'owner' ? 'Owner' : data.myRole === 'admin' ? 'Admin' : 'Member'
              }
              tone={
                data.myRole === 'admin'
                  ? 'success'
                  : data.myRole === 'owner'
                    ? 'primary'
                    : 'neutral'
              }
              size="sm"
            />
          ) : null}
        </View>

        {data.description ? (
          <Text variant="callout" tone="secondary">
            {data.description}
          </Text>
        ) : null}

        <AvatarStack
          people={(members.data ?? []).map((member) => ({
            id: member.user_id,
            avatarUrl: storageUrl('avatars', member.profile?.avatar_url),
            name: member.profile?.display_name ?? member.profile?.username,
          }))}
        />

        <View style={styles.actionRow}>
          {canInvite ? (
            <Button
              label="Invite"
              variant="secondary"
              size="sm"
              icon={UserPlus}
              style={{ flex: 1 }}
              onPress={() => router.push(`/groups/${groupId}/invite`)}
            />
          ) : null}
          <Button
            label="Members"
            variant="outline"
            size="sm"
            style={{ flex: 1 }}
            onPress={() => router.push(`/groups/${groupId}/members`)}
          />
        </View>
      </Card>

      {data.myRole ? (
        <Button
          label="Ask this squad 🔒"
          size="lg"
          fullWidth
          onPress={() => router.push('/(tabs)/create')}
        />
      ) : null}

      <Text variant="headline">🔒 Private Feed</Text>
    </View>
  );

  return (
    <Screen padded={false}>
      <ScreenHeader
        title={data.name}
        emoji="👥"
        right={
          <IconButton
            icon={MoreVertical}
            accessibilityLabel="Group options"
            onPress={() => setMenuOpen(true)}
          />
        }
      />

      <FlatList
        data={requests}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={header}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.md,
          paddingBottom: theme.spacing.xxl,
          gap: theme.spacing.md,
        }}
        showsVerticalScrollIndicator={false}
        onEndReachedThreshold={0.6}
        onEndReached={() => {
          if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
        }}
        ListEmptyComponent={
          feed.isLoading ? (
            <RequestCardSkeleton />
          ) : (
            <EmptyState
              emoji="🌱"
              title="No requests in this group yet"
              message="Post something only this group can see."
              actionLabel={data.myRole ? 'Ask this group' : undefined}
              onAction={data.myRole ? () => router.push('/(tabs)/create') : undefined}
              compact
            />
          )
        }
        renderItem={({ item }) => (
          <RequestCard
            request={item}
            viewerId={userId}
            onToggleSave={(request) => toggleSave.mutate(request)}
          />
        )}
      />

      <Sheet visible={menuOpen} onClose={() => setMenuOpen(false)} title="Group options" emoji="⚙️">
        {isManager ? (
          <SheetOption
            label="Manage members"
            emoji="👥"
            description="Change roles or remove people"
            onPress={() => {
              setMenuOpen(false);
              router.push(`/groups/${groupId}/members`);
            }}
          />
        ) : null}

        {canInvite ? (
          <SheetOption
            label="Invite someone"
            emoji="✉️"
            onPress={() => {
              setMenuOpen(false);
              router.push(`/groups/${groupId}/invite`);
            }}
          />
        ) : null}

        {data.myRole ? (
          <SheetOption label="Leave this group" emoji="🚪" onPress={confirmLeave} />
        ) : null}

        {isOwner ? (
          <SheetOption
            label="Delete this group"
            emoji="🗑️"
            description="Permanent, and removes every request in it"
            onPress={confirmDelete}
          />
        ) : null}

        <SheetOption
          label="Report this group"
          emoji="🚩"
          onPress={() => {
            setMenuOpen(false);
            router.push({
              pathname: '/report',
              params: { targetType: 'group', targetId: groupId! },
            });
          }}
        />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  actionRow: { flexDirection: 'row', gap: 10 },
});
