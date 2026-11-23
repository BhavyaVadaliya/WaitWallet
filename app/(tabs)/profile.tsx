import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  Bookmark,
  ChartNoAxesColumn,
  Gamepad2,
  History,
  Pencil,
  Settings,
  ThumbsUp,
  Trophy,
} from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import { Avatar, Button, Card, IconButton, Skeleton, Text } from '@/components/ui';
import { qk } from '@/lib/query-keys';
import { storageUrl } from '@/lib/supabase';
import { fetchInsights } from '@/services/insights';
import { useAuthStore, useUserId } from '@/store/auth';
import { useResponsiveLayout, useTheme } from '@/theme';
import { formatCount, formatDate, formatMoney } from '@/utils/format';

export default function ProfileTabScreen() {
  const theme = useTheme();
  const layout = useResponsiveLayout();
  const insets = useSafeAreaInsets();
  const userId = useUserId();
  const profile = useAuthStore((s) => s.profile);

  const insights = useQuery({
    queryKey: qk.insights.summary(userId ?? 'none'),
    queryFn: () => fetchInsights(userId!, profile?.default_currency ?? 'USD'),
    enabled: Boolean(userId),
  });

  const links: { icon: LucideIcon; emoji: string; label: string; hint: string; href: string }[] = [
    {
      icon: ThumbsUp,
      emoji: '🗳️',
      label: 'My requests',
      hint: 'Everything you have asked',
      href: '/profile/my-requests',
    },
    {
      icon: ThumbsUp,
      emoji: '👍',
      label: 'My votes',
      hint: 'What you told other people',
      href: '/profile/my-votes',
    },
    {
      icon: Bookmark,
      emoji: '❤️',
      label: 'Wishlist',
      hint: 'Requests you saved',
      href: '/profile/wishlist',
    },
    {
      icon: History,
      emoji: '📜',
      label: 'Decision history',
      hint: 'What you bought and skipped',
      href: '/profile/history',
    },
    {
      icon: ChartNoAxesColumn,
      emoji: '📊',
      label: 'Spending insights',
      hint: 'Your patterns over time',
      href: '/profile/insights',
    },
    {
      icon: Trophy,
      emoji: '🏆',
      label: 'Achievements',
      hint: 'Badges you have unlocked',
      href: '/profile/achievements',
    },
    {
      icon: Gamepad2,
      emoji: '🎯',
      label: 'Price game',
      hint: 'Guess the price, beat the leaderboard',
      href: '/games',
    },
  ];

  const displayName = profile?.display_name || profile?.username || 'You';

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.colors.background }}
      contentContainerStyle={{
        ...layout.contentStyle,
        paddingHorizontal: layout.gutter,
        paddingTop: insets.top + theme.spacing.sm,
        paddingBottom: 96 + insets.bottom,
        gap: theme.spacing.md,
      }}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.topRow}>
        <Text variant="title1" style={{ flex: 1 }}>
          Profile
        </Text>
        <IconButton
          icon={Settings}
          accessibilityLabel="Settings"
          onPress={() => router.push('/settings')}
        />
      </View>

      {/* ---- Identity ---- */}
      <Card style={{ gap: theme.spacing.ms }}>
        <View style={styles.identityRow}>
          <Avatar
            uri={storageUrl('avatars', profile?.avatar_url)}
            name={displayName}
            size={68}
            highlighted
          />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="title3" numberOfLines={1}>
              {displayName}
            </Text>
            <Text variant="subhead" tone="secondary">
              @{profile?.username ?? '…'}
            </Text>
            {profile?.created_at ? (
              <Text variant="caption" tone="tertiary">
                Joined {formatDate(profile.created_at)}
              </Text>
            ) : null}
          </View>
        </View>

        {profile?.bio ? (
          <Text variant="callout" tone="secondary">
            {profile.bio}
          </Text>
        ) : null}

        <View style={styles.statsRow}>
          <Stat label="Requests" value={formatCount(profile?.requests_count ?? 0)} />
          <Stat label="Votes cast" value={formatCount(profile?.votes_count ?? 0)} />
          <Stat label="Followers" value={formatCount(profile?.followers_count ?? 0)} />
          <Stat label="Following" value={formatCount(profile?.following_count ?? 0)} />
        </View>

        <Button
          label="Edit profile"
          variant="outline"
          icon={Pencil}
          fullWidth
          onPress={() => router.push('/profile/edit')}
        />
      </Card>

      {/* ---- Headline insight ---- */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Open spending insights"
        onPress={() => router.push('/profile/insights')}
      >
        <Card elevation={0} style={{ backgroundColor: theme.colors.primarySoft, gap: 6 }}>
          {insights.isLoading ? (
            <Skeleton height={44} />
          ) : (
            <>
              <Text variant="subhead" tone="secondary">
                💰 Estimated spending avoided
              </Text>
              <Text variant="title1" color={theme.colors.primary}>
                {formatMoney(
                  insights.data?.estimatedAvoided ?? 0,
                  insights.data?.currency ?? profile?.default_currency ?? 'USD',
                )}
              </Text>
              <Text variant="caption" tone="tertiary">
                Across {insights.data?.notPurchased ?? 0} requests you decided to skip. An estimate,
                not verified savings.
              </Text>
            </>
          )}
        </Card>
      </Pressable>

      {/* ---- Quick Tabs Row (Image 3 Screen 1) ---- */}
      <View style={styles.quickTabsRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="My Requests"
          onPress={() => router.push('/profile/my-requests')}
          style={[
            styles.quickTab,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
          ]}
        >
          <Text variant="subhead">🗳️ My Requests</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="My Votes"
          onPress={() => router.push('/profile/my-votes')}
          style={[
            styles.quickTab,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
          ]}
        >
          <Text variant="subhead">👍 My Votes</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Wishlist"
          onPress={() => router.push('/profile/wishlist')}
          style={[
            styles.quickTab,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
          ]}
        >
          <Text variant="subhead">❤️ Wishlist</Text>
        </Pressable>
      </View>

      {/* ---- Links ---- */}
      <View style={{ gap: theme.spacing.sm }}>
        {links.map((link) => (
          <Pressable
            key={link.href}
            accessibilityRole="button"
            accessibilityLabel={link.label}
            onPress={() => router.push(link.href as never)}
            style={({ pressed }) => [
              styles.linkRow,
              {
                backgroundColor: pressed ? theme.colors.surfaceMuted : theme.colors.surface,
                borderColor: theme.colors.border,
                borderRadius: theme.radius.lg,
              },
            ]}
          >
            <View
              style={[
                styles.linkIcon,
                { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.sm },
              ]}
            >
              <Text style={{ fontSize: 17 }}>{link.emoji}</Text>
            </View>
            <View style={{ flex: 1, gap: 1 }}>
              <Text variant="bodyStrong">{link.label}</Text>
              <Text variant="caption" tone="tertiary">
                {link.hint}
              </Text>
            </View>
            <Text variant="headline" tone="tertiary">
              ›
            </Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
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
  topRow: { flexDirection: 'row', alignItems: 'center' },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  statsRow: { flexDirection: 'row', alignItems: 'center' },
  quickTabsRow: { flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
  quickTab: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderWidth: 1,
  },
  linkIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
});
