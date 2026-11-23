import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Search as SearchIcon } from 'lucide-react-native';

import {
  Avatar,
  EmptyState,
  Input,
  RequestCardSkeleton,
  Screen,
  ScreenHeader,
  SegmentedControl,
  Text,
} from '@/components/ui';
import { RequestCard } from '@/features/requests/RequestCard';
import { useRequestFeed, useToggleSave } from '@/features/requests/hooks';
import { storageUrl } from '@/lib/supabase';
import { searchProfiles } from '@/services/social';
import { useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import type { RequestWithRelations } from '@/types/models';

type Tab = 'requests' | 'people';

/** Debounce so a fast typist does not fire a query per keystroke. */
function useDebounced<T>(value: T, delay = 350): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debounced;
}

export default function SearchScreen() {
  const theme = useTheme();
  const viewerId = useUserId();

  const [tab, setTab] = useState<Tab>('requests');
  const [term, setTerm] = useState('');
  const debounced = useDebounced(term);
  const active = debounced.trim().length >= 2;

  const toggleSave = useToggleSave();

  const feed = useRequestFeed(
    useMemo(
      () => ({
        sort: 'recent' as const,
        search: active ? debounced : null,
        scope: 'everyone' as const,
      }),
      [debounced, active],
    ),
  );

  const people = useQuery({
    queryKey: ['search', 'people', debounced],
    queryFn: () => searchProfiles(debounced),
    enabled: active && tab === 'people',
  });

  const requests = useMemo(
    () => (active ? (feed.data?.pages.flatMap((p) => p.items) ?? []) : []),
    [feed.data, active],
  );

  const header = (
    <View style={{ gap: theme.spacing.md, paddingBottom: theme.spacing.sm }}>
      <Input
        placeholder="Search products, reasons, people…"
        icon={SearchIcon}
        value={term}
        onChangeText={setTerm}
        autoFocus
        autoCorrect={false}
        returnKeyType="search"
        accessibilityLabel="Search"
      />
      <SegmentedControl
        options={[
          { value: 'requests', label: 'Requests', emoji: '🛍️' },
          { value: 'people', label: 'People', emoji: '👥' },
        ]}
        value={tab}
        onChange={setTab}
      />
    </View>
  );

  const idle = (
    <EmptyState
      emoji="🔍"
      title="What are you looking for?"
      message="Type at least two characters to search purchase requests and people."
      compact
    />
  );

  if (tab === 'people') {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Search" emoji="🔍" />
        <FlatList
          data={active ? (people.data ?? []) : []}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={header}
          contentContainerStyle={{
            paddingHorizontal: theme.spacing.md,
            paddingBottom: theme.spacing.xxl,
            gap: theme.spacing.sm,
          }}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            !active ? (
              idle
            ) : people.isLoading ? (
              <Text variant="subhead" tone="secondary" align="center">
                Searching…
              </Text>
            ) : (
              <EmptyState
                emoji="🤷"
                title="Nobody by that name"
                message="Try a different spelling, or search their exact username."
                compact
              />
            )
          }
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`View ${item.display_name ?? item.username}'s profile`}
              onPress={() => router.push(`/users/${item.id}`)}
              style={({ pressed }) => [
                styles.personRow,
                {
                  backgroundColor: pressed ? theme.colors.surfaceMuted : theme.colors.surface,
                  borderRadius: theme.radius.lg,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <Avatar
                uri={storageUrl('avatars', item.avatar_url)}
                name={item.display_name ?? item.username}
                size={42}
              />
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {item.display_name || item.username}
                </Text>
                <Text variant="caption" tone="tertiary">
                  @{item.username}
                </Text>
              </View>
              <Text variant="headline" tone="tertiary">
                ›
              </Text>
            </Pressable>
          )}
        />
      </Screen>
    );
  }

  return (
    <Screen padded={false}>
      <ScreenHeader title="Search" emoji="🔍" />
      <FlatList
        data={requests}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={header}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.md,
          paddingBottom: theme.spacing.xxl,
          gap: theme.spacing.md,
        }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        onEndReachedThreshold={0.6}
        onEndReached={() => {
          if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
        }}
        ListEmptyComponent={
          !active ? (
            idle
          ) : feed.isLoading ? (
            <View style={{ gap: theme.spacing.md }}>
              <RequestCardSkeleton />
              <RequestCardSkeleton />
            </View>
          ) : (
            <EmptyState
              emoji="🤷"
              title={`Nothing matches "${debounced.trim()}"`}
              message="Try fewer words, or browse by category instead."
              actionLabel="Browse categories"
              onAction={() => router.push('/categories')}
              compact
            />
          )
        }
        renderItem={({ item }: { item: RequestWithRelations }) => (
          <RequestCard
            request={item}
            viewerId={viewerId}
            onToggleSave={(request) => toggleSave.mutate(request)}
          />
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderWidth: 1,
  },
});
