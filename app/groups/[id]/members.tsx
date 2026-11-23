import React, { useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, MoreVertical, UserPlus } from 'lucide-react-native';

import {
  Avatar,
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Screen,
  ScreenHeader,
  SegmentedControl,
  Sheet,
  SheetOption,
  Skeleton,
  Text,
} from '@/components/ui';
import { qk } from '@/lib/query-keys';
import { storageUrl } from '@/lib/supabase';
import {
  changeMemberRole,
  fetchGroup,
  fetchGroupMembers,
  removeMember,
  transferOwnership,
} from '@/services/groups';
import { useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import type { GroupRole } from '@/types/database';
import { describeError } from '@/utils/errors';
import { formatDate } from '@/utils/format';

type MemberRow = Awaited<ReturnType<typeof fetchGroupMembers>>[number];

export default function GroupMembersScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ id?: string }>();
  const groupId = typeof params.id === 'string' ? params.id : undefined;

  const userId = useUserId();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<MemberRow | null>(null);
  const [tab, setTab] = useState<'group' | 'roles' | 'invites'>('group');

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

  const isOwner = group.data?.myRole === 'owner';
  const isManager = isOwner || group.data?.myRole === 'admin';

  const copyInviteLink = async () => {
    await Clipboard.setStringAsync(`waitwallet://groups/${groupId}/join`);
    Alert.alert('Link copied! 📋', 'Share this link with friends to invite them to this squad.');
  };

  const refresh = () => {
    void members.refetch();
    void queryClient.invalidateQueries({ queryKey: qk.groups.detail(groupId!) });
  };

  const setRole = useMutation({
    mutationFn: ({ memberId, role }: { memberId: string; role: GroupRole }) =>
      changeMemberRole(groupId!, memberId, role),
    onSuccess: () => {
      setSelected(null);
      refresh();
    },
    onError: (error) => Alert.alert('That did not work', describeError(error)),
  });

  const kick = useMutation({
    mutationFn: (memberId: string) => removeMember(groupId!, memberId),
    onSuccess: () => {
      setSelected(null);
      refresh();
    },
    onError: (error) => Alert.alert('That did not work', describeError(error)),
  });

  const handOver = useMutation({
    mutationFn: (memberId: string) => transferOwnership(groupId!, memberId),
    onSuccess: () => {
      setSelected(null);
      refresh();
    },
    onError: (error) => Alert.alert('That did not work', describeError(error)),
  });

  const confirmRemove = (member: MemberRow) => {
    const name = member.profile?.display_name || member.profile?.username || 'this person';
    Alert.alert(
      `Remove ${name}?`,
      'They will lose access to this group and its private requests.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => kick.mutate(member.user_id),
        },
      ],
    );
  };

  const confirmTransfer = (member: MemberRow) => {
    const name = member.profile?.display_name || member.profile?.username || 'this person';
    Alert.alert(
      `Make ${name} the owner?`,
      'You will become an admin. Only the new owner can undo this.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Hand over', onPress: () => handOver.mutate(member.user_id) },
      ],
    );
  };

  return (
    <Screen padded={false}>
      <ScreenHeader title="Manage" emoji="👥" subtitle={group.data ? group.data.name : undefined} />

      <FlatList
        data={members.data ?? []}
        keyExtractor={(item) => item.user_id}
        ListHeaderComponent={
          <View style={{ gap: theme.spacing.sm, paddingBottom: theme.spacing.sm }}>
            <SegmentedControl
              options={[
                { value: 'group', label: 'Group' },
                { value: 'roles', label: 'Roles' },
                { value: 'invites', label: 'Invites' },
              ]}
              value={tab}
              onChange={setTab}
            />

            <Button
              label="Copy invite link"
              variant="outline"
              icon={Copy}
              fullWidth
              onPress={() => void copyInviteLink()}
            />

            {tab === 'invites' ? (
              <Button
                label="Send invitation"
                variant="primary"
                icon={UserPlus}
                fullWidth
                onPress={() => router.push(`/groups/${groupId}/invite`)}
              />
            ) : null}
          </View>
        }
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.md,
          paddingBottom: theme.spacing.xxl,
          gap: theme.spacing.sm,
        }}
        ListEmptyComponent={
          members.isLoading ? (
            <View style={{ gap: theme.spacing.sm }}>
              {[0, 1, 2].map((key) => (
                <Skeleton key={key} height={64} radius={theme.radius.lg} />
              ))}
            </View>
          ) : members.isError ? (
            <ErrorState
              message={describeError(members.error, 'We could not load the members.')}
              onRetry={() => void members.refetch()}
            />
          ) : (
            <EmptyState emoji="👥" title="No members" compact />
          )
        }
        renderItem={({ item }) => {
          const name = item.profile?.display_name || item.profile?.username || 'Unknown';
          const isMe = item.user_id === userId;
          const canManage = isManager && !isMe && item.role !== 'owner';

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
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`View ${name}'s profile`}
                onPress={() => router.push(`/users/${item.user_id}`)}
                style={styles.personSide}
              >
                <Avatar
                  uri={storageUrl('avatars', item.profile?.avatar_url)}
                  name={name}
                  size={42}
                />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="bodyStrong" numberOfLines={1}>
                    {name}
                    {isMe ? ' (you)' : ''}
                  </Text>
                  <Text variant="caption" tone="tertiary">
                    Joined {formatDate(item.joined_at)}
                  </Text>
                </View>
              </Pressable>

              <Badge
                label={item.role === 'owner' ? 'Owner' : item.role === 'admin' ? 'Admin' : 'Member'}
                tone={
                  item.role === 'admin' ? 'success' : item.role === 'owner' ? 'primary' : 'neutral'
                }
                size="sm"
              />

              {canManage ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Manage ${name}`}
                  hitSlop={theme.hitSlop}
                  onPress={() => setSelected(item)}
                >
                  <MoreVertical size={18} color={theme.colors.textTertiary} />
                </Pressable>
              ) : null}
            </View>
          );
        }}
      />

      <Sheet
        visible={selected !== null}
        onClose={() => setSelected(null)}
        title={selected?.profile?.display_name || selected?.profile?.username || 'Member'}
        emoji="⚙️"
      >
        {selected ? (
          <>
            {selected.role === 'member' ? (
              <SheetOption
                label="Make admin"
                emoji="⭐"
                description="Admins can invite and remove members"
                onPress={() => setRole.mutate({ memberId: selected.user_id, role: 'admin' })}
              />
            ) : (
              <SheetOption
                label="Make member"
                emoji="👤"
                description="Removes their admin rights"
                onPress={() => setRole.mutate({ memberId: selected.user_id, role: 'member' })}
              />
            )}

            {isOwner ? (
              <SheetOption
                label="Hand over ownership"
                emoji="👑"
                description="You become an admin"
                onPress={() => confirmTransfer(selected)}
              />
            ) : null}

            <SheetOption
              label="Remove from group"
              emoji="🚪"
              onPress={() => confirmRemove(selected)}
            />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderWidth: 1,
  },
  personSide: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
});
