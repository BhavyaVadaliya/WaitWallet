import React, { useMemo, useState } from 'react';
import { Alert, FlatList, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MoreVertical, UserMinus, UserPlus } from 'lucide-react-native';

import {
  Avatar,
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
import { blockUser, fetchProfile, isFollowing, toggleFollow } from '@/services/social';
import { useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import { describeError } from '@/utils/errors';
import { formatCount, formatDate } from '@/utils/format';
import { haptics } from '@/utils/haptics';

export default function PublicProfileScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ id?: string }>();
  const profileId = typeof params.id === 'string' ? params.id : undefined;

  const viewerId = useUserId();
  const queryClient = useQueryClient();
  const [menuOpen, setMenuOpen] = useState(false);

  const isMe = viewerId !== null && viewerId === profileId;

  const profile = useQuery({
    queryKey: qk.profile.detail(profileId ?? 'none'),
    queryFn: () => fetchProfile(profileId!),
    enabled: Boolean(profileId),
  });

  const following = useQuery({
    queryKey: qk.profile.isFollowing(viewerId ?? 'none', profileId ?? 'none'),
    queryFn: () => isFollowing(viewerId!, profileId!),
    enabled: Boolean(viewerId && profileId && !isMe),
  });

  const feed = useRequestFeed(
    useMemo(
      () => ({ sort: 'recent' as const, authorId: profileId ?? null, scope: 'everyone' as const }),
      [profileId],
    ),
  );
  const toggleSave = useToggleSave();

  const requests = useMemo(() => feed.data?.pages.flatMap((p) => p.items) ?? [], [feed.data]);

  const follow = useMutation({
    mutationFn: () => toggleFollow(viewerId!, profileId!, Boolean(following.data)),
    onSuccess: () => {
      haptics.success();
      void queryClient.invalidateQueries({
        queryKey: qk.profile.isFollowing(viewerId!, profileId!),
      });
      void queryClient.invalidateQueries({ queryKey: qk.profile.detail(profileId!) });
      void queryClient.invalidateQueries({ queryKey: qk.requests.all });
    },
    onError: (error) => Alert.alert('That did not work', describeError(error)),
  });

  const block = useMutation({
    mutationFn: () => blockUser(viewerId!, profileId!),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: qk.requests.all });
      router.back();
    },
    onError: (error) => Alert.alert('That did not work', describeError(error)),
  });

  const confirmBlock = () => {
    setMenuOpen(false);
    const name = profile.data?.display_name || profile.data?.username || 'this person';
    Alert.alert(
      `Block ${name}?`,
      'You will not see each other’s requests or comments, and any follow between you is removed. You can undo this in Settings.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Block', style: 'destructive', onPress: () => block.mutate() },
      ],
    );
  };

  if (profile.isLoading) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Profile" />
        <LoadingState />
      </Screen>
    );
  }

  if (profile.isError) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Profile" />
        <ErrorState
          message={describeError(profile.error, 'We could not load this profile.')}
          onRetry={() => void profile.refetch()}
        />
      </Screen>
    );
  }

  if (!profile.data) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Profile" />
        <EmptyState
          emoji="🔒"
          title="This profile is not available"
          message="It may be private, deleted, or one of you has blocked the other."
          actionLabel="Go back"
          onAction={() => router.back()}
        />
      </Screen>
    );
  }

  const person = profile.data;
  const displayName = person.display_name || person.username;

  const header = (
    <View style={{ gap: theme.spacing.md, paddingBottom: theme.spacing.sm }}>
      <Card style={{ gap: theme.spacing.ms }}>
        <View style={styles.identityRow}>
          <Avatar uri={storageUrl('avatars', person.avatar_url)} name={displayName} size={68} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text variant="title3" numberOfLines={1}>
              {displayName}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text variant="subhead" tone="secondary">
                @{person.username}
              </Text>
              <Badge label="Smart Saver 🏆" tone="buy" size="sm" />
            </View>
            <Text variant="caption" tone="tertiary">
              {person.country_code ? `${person.country_code} · ` : ''}
              Joined {formatDate(person.created_at)}
            </Text>
          </View>
        </View>

        {person.bio ? (
          <Text variant="callout" tone="secondary">
            {person.bio}
          </Text>
        ) : null}

        <View style={styles.statsRow}>
          <Stat label="Requests" value={formatCount(person.requests_count)} />
          <Stat label="Votes" value={formatCount(person.votes_count)} />
          <Stat label="Followers" value={formatCount(person.followers_count)} />
          <Stat label="Following" value={formatCount(person.following_count)} />
        </View>

        {isMe ? (
          <Button
            label="Edit your profile"
            variant="outline"
            fullWidth
            onPress={() => router.push('/profile/edit')}
          />
        ) : (
          <Button
            label={following.data ? 'Following' : 'Follow'}
            variant={following.data ? 'outline' : 'primary'}
            icon={following.data ? UserMinus : UserPlus}
            fullWidth
            loading={follow.isPending}
            onPress={() => follow.mutate()}
          />
        )}
      </Card>

      <Text variant="headline">🗳️ Their requests</Text>
    </View>
  );

  return (
    <Screen padded={false}>
      <ScreenHeader
        title={displayName}
        right={
          isMe ? undefined : (
            <IconButton
              icon={MoreVertical}
              accessibilityLabel="More options"
              onPress={() => setMenuOpen(true)}
            />
          )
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
              title="Nothing public yet"
              message={`${displayName} has not posted any requests you can see.`}
              compact
            />
          )
        }
        renderItem={({ item }) => (
          <RequestCard
            request={item}
            viewerId={viewerId}
            hideAuthor
            onToggleSave={(request) => toggleSave.mutate(request)}
          />
        )}
      />

      <Sheet visible={menuOpen} onClose={() => setMenuOpen(false)} title="Options" emoji="⚙️">
        <SheetOption
          label="Report this person"
          emoji="🚩"
          onPress={() => {
            setMenuOpen(false);
            router.push({
              pathname: '/report',
              params: { targetType: 'profile', targetId: person.id },
            });
          }}
        />
        <SheetOption
          label={`Block ${displayName}`}
          emoji="🚫"
          description="You will not see each other at all"
          onPress={confirmBlock}
        />
      </Sheet>
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ alignItems: 'center', flex: 1, gap: 2 }}>
      <Text variant="headline">{value}</Text>
      <Text variant="caption" tone="tertiary">
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  statsRow: { flexDirection: 'row', alignItems: 'center' },
});
