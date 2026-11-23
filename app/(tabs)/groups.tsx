import React from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Mail, Plus, Users } from 'lucide-react-native';

import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  Skeleton,
  Text,
} from '@/components/ui';
import { qk } from '@/lib/query-keys';
import { fetchMyGroups, fetchMyInvitations } from '@/services/groups';
import { useUserId } from '@/store/auth';
import { useResponsiveLayout, useTheme } from '@/theme';
import { describeError } from '@/utils/errors';
import { plural } from '@/utils/format';

export default function GroupsScreen() {
  const theme = useTheme();
  const layout = useResponsiveLayout();
  const insets = useSafeAreaInsets();
  const userId = useUserId();

  const groups = useQuery({
    queryKey: qk.groups.mine(userId ?? 'none'),
    queryFn: () => fetchMyGroups(userId!),
    enabled: Boolean(userId),
  });

  const invitations = useQuery({
    queryKey: qk.groups.myInvitations(userId ?? 'none'),
    queryFn: () => fetchMyInvitations(userId!),
    enabled: Boolean(userId),
  });

  const pendingCount = invitations.data?.length ?? 0;

  const header = (
    <View style={{ gap: theme.spacing.md, paddingBottom: theme.spacing.sm }}>
      <View style={styles.titleRow}>
        <View style={{ flex: 1 }}>
          <Text variant="title1">My Squads 👥</Text>
          <Text variant="subhead" tone="secondary">
            Private circles for decisions you would rather not post publicly
          </Text>
        </View>
        <IconButton
          icon={Plus}
          accessibilityLabel="Create a group"
          variant="filled"
          onPress={() => router.push('/groups/create')}
        />
      </View>

      {pendingCount > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${pendingCount} pending group invitations`}
          onPress={() => router.push('/groups/invitations')}
        >
          <Card
            elevation={0}
            style={{
              backgroundColor: theme.colors.primarySoft,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <Mail size={20} color={theme.colors.primary} />
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">
                ✉️ {pendingCount} {plural(pendingCount, 'invitation')} waiting
              </Text>
              <Text variant="subhead" tone="secondary">
                Tap to accept or decline
              </Text>
            </View>
            <Text variant="headline" tone="tertiary">
              ›
            </Text>
          </Card>
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <FlatList
        data={groups.data ?? []}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={header}
        contentContainerStyle={{
          ...layout.contentStyle,
          paddingHorizontal: layout.gutter,
          paddingTop: insets.top + theme.spacing.sm,
          paddingBottom: 96 + insets.bottom,
          gap: theme.spacing.sm,
        }}
        refreshControl={
          <RefreshControl
            refreshing={groups.isRefetching}
            onRefresh={() => {
              void groups.refetch();
              void invitations.refetch();
            }}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
          />
        }
        ListEmptyComponent={
          groups.isLoading ? (
            <View style={{ gap: theme.spacing.sm }}>
              {[0, 1, 2].map((key) => (
                <Skeleton key={key} height={88} radius={theme.radius.xl} />
              ))}
            </View>
          ) : groups.isError ? (
            <ErrorState
              message={describeError(groups.error, 'We could not load your groups.')}
              onRetry={() => void groups.refetch()}
            />
          ) : (
            <EmptyState
              emoji="👥"
              title="No groups yet"
              message="Create a private group for friends, family or housemates, and ask them things you would not post publicly."
              actionLabel="Create a group"
              onAction={() => router.push('/groups/create')}
            />
          )
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open ${item.name}`}
            onPress={() => router.push(`/groups/${item.id}`)}
          >
            <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <View
                style={[
                  styles.groupIcon,
                  { backgroundColor: theme.colors.primarySoft, borderRadius: theme.radius.md },
                ]}
              >
                <Users size={22} color={theme.colors.primary} />
              </View>

              <View style={{ flex: 1, gap: 3 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {item.name}
                </Text>
                <Text variant="caption" tone="tertiary">
                  {item.members_count} {plural(item.members_count, 'member')}
                  {item.is_private ? ' · 🔒 Private' : ' · 🌍 Open'}
                </Text>
              </View>

              {item.myRole && item.myRole !== 'member' ? (
                <Badge
                  label={item.myRole === 'owner' ? 'Owner' : 'Admin'}
                  tone={item.myRole === 'admin' ? 'success' : 'primary'}
                  size="sm"
                />
              ) : null}
            </Card>
          </Pressable>
        )}
        ListFooterComponent={
          (groups.data?.length ?? 0) > 0 ? (
            <Button
              label="Create Group +"
              variant="primary"
              fullWidth
              icon={Plus}
              style={{ marginTop: theme.spacing.md }}
              onPress={() => router.push('/groups/create')}
            />
          ) : undefined
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  groupIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
});
