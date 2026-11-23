import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Bookmark, MessageCircle } from 'lucide-react-native';

import { Avatar, Badge, Card, Text, VoteBar } from '@/components/ui';
import { DEFAULT_CATEGORY_EMOJI } from '@/constants';
import { useRequestImageUrl } from './hooks';
import { storageUrl } from '@/lib/supabase';
import { useTheme } from '@/theme';
import type { RequestWithRelations } from '@/types/models';
import { formatCount, formatMoney, timeAgo, timeRemaining, truncate } from '@/utils/format';
import { haptics } from '@/utils/haptics';

export type RequestCardProps = {
  request: RequestWithRelations;
  /** Viewer's id, used to decide whether results are visible. */
  viewerId: string | null;
  onToggleSave?: (request: RequestWithRelations) => void;
  /** Hides the author row on screens that are already about one person. */
  hideAuthor?: boolean;
};

function RequestCardBase({ request, viewerId, onToggleSave, hideAuthor }: RequestCardProps) {
  const theme = useTheme();

  const isAuthor = viewerId !== null && request.author_id === viewerId;
  const hasVoted = Boolean(request.myVote);
  const closing = timeRemaining(request.closes_at);
  const isClosed = request.status !== 'open' || closing.expired;

  // Blind voting withholds the split until the viewer has voted. The
  // author and a closed vote are always revealed.
  const resultsHidden = request.blind_voting && !isAuthor && !hasVoted && !isClosed;

  const cover = useRequestImageUrl(request.images[0]?.storage_path);

  const authorName = request.author?.display_name || request.author?.username || 'Someone';

  /**
   * The card is NOT one big pressable.
   *
   * It used to be, with the author row and the bookmark nested inside
   * it. That is invalid on web (a button cannot contain a button), it
   * gives screen readers a button inside a button, and on native the
   * outer and inner Pressables compete for the same touch.
   *
   * So the tappable regions are siblings: author, bookmark, and the
   * body that opens the request.
   */
  return (
    <Card style={{ gap: theme.spacing.ms }}>
      {!hideAuthor ? (
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`View ${authorName}'s profile`}
            onPress={() => request.author && router.push(`/users/${request.author.id}`)}
            style={styles.authorRow}
          >
            <Avatar
              uri={storageUrl('avatars', request.author?.avatar_url)}
              name={authorName}
              size={38}
            />
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong" numberOfLines={1}>
                {authorName}
              </Text>
              <Text variant="caption" tone="tertiary">
                {timeAgo(request.created_at)}
                {request.category ? ` · ${request.category.emoji} ${request.category.name}` : ''}
              </Text>
            </View>
          </Pressable>

          {onToggleSave ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={request.isSaved ? 'Remove from wishlist' : 'Save to wishlist'}
              hitSlop={theme.hitSlop}
              onPress={() => {
                haptics.tap();
                onToggleSave(request);
              }}
            >
              <Bookmark
                size={20}
                color={request.isSaved ? theme.colors.primary : theme.colors.textTertiary}
                fill={request.isSaved ? theme.colors.primary : 'transparent'}
              />
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${request.title}, ${formatMoney(request.price, request.currency)}. Open to vote.`}
        onPress={() => {
          haptics.tap();
          router.push(`/requests/${request.id}`);
        }}
        style={({ pressed }) => [{ gap: theme.spacing.ms }, pressed ? { opacity: 0.75 } : null]}
      >
        {cover ? (
          <Image
            source={{ uri: cover }}
            style={[styles.cover, { borderRadius: theme.radius.lg }]}
            contentFit="cover"
            transition={200}
            accessibilityIgnoresInvertColors
          />
        ) : (
          <View
            style={[
              styles.coverFallback,
              { borderRadius: theme.radius.lg, backgroundColor: theme.colors.surfaceMuted },
            ]}
          >
            <Text style={{ fontSize: 44 }}>
              {request.category?.emoji ?? DEFAULT_CATEGORY_EMOJI}
            </Text>
          </View>
        )}

        <View style={{ gap: 6 }}>
          <View style={styles.titleRow}>
            <Text variant="headline" style={{ flex: 1 }} numberOfLines={2}>
              {request.title}
            </Text>
            <Text variant="title3" color={theme.colors.primary}>
              {formatMoney(request.price, request.currency, { compact: true })}
            </Text>
          </View>

          <Text variant="callout" tone="secondary" numberOfLines={2}>
            {truncate(request.reason, 160)}
          </Text>
        </View>

        <View style={styles.badgeRow}>
          {request.blind_voting ? (
            <Badge label="Blind vote" emoji="🙈" tone="info" size="sm" />
          ) : null}
          {request.visibility === 'group' ? (
            <Badge label="Group only" emoji="🔒" tone="neutral" size="sm" />
          ) : null}
          {request.visibility === 'followers' ? (
            <Badge label="Followers" emoji="👥" tone="neutral" size="sm" />
          ) : null}
          {request.urgency === 'high' ? (
            <Badge label="Urgent" emoji="⚡" tone="warning" size="sm" />
          ) : null}
          {request.decision === 'purchased' ? (
            <Badge label="Bought it" emoji="🛍️" tone="buy" size="sm" />
          ) : null}
          {request.decision === 'not_purchased' ? (
            <Badge label="Skipped it" emoji="⏳" tone="wait" size="sm" />
          ) : null}
          <View style={{ flex: 1 }} />
          <Text variant="caption" tone={closing.urgent && !isClosed ? 'danger' : 'tertiary'}>
            {isClosed ? '🔒 Voting closed' : `⏰ ${closing.label}`}
          </Text>
        </View>

        <VoteBar
          buy={request.buy_votes}
          wait={request.wait_votes}
          hidden={resultsHidden}
          compact
          showLegend={false}
        />

        <View style={styles.footer}>
          <Text variant="caption" tone="secondary">
            {resultsHidden
              ? '🙈 Vote to reveal the split'
              : `👍 ${request.buy_votes}  ·  ⏳ ${request.wait_votes}`}
          </Text>
          <View style={styles.footerRight}>
            <MessageCircle size={14} color={theme.colors.textTertiary} />
            <Text variant="caption" tone="tertiary">
              {formatCount(request.comments_count)}
            </Text>
          </View>
        </View>
      </Pressable>
    </Card>
  );
}

/**
 * Memoised: the feed re-renders on every vote, and a 10-card list that
 * re-renders every card on each tally change is visibly janky.
 */
export const RequestCard = memo(RequestCardBase, (prev, next) => {
  const a = prev.request;
  const b = next.request;
  return (
    a.id === b.id &&
    a.buy_votes === b.buy_votes &&
    a.wait_votes === b.wait_votes &&
    a.comments_count === b.comments_count &&
    a.myVote === b.myVote &&
    a.isSaved === b.isSaved &&
    a.status === b.status &&
    a.decision === b.decision &&
    prev.viewerId === next.viewerId
  );
});

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  cover: { width: '100%', height: 180 },
  coverFallback: { width: '100%', height: 140, alignItems: 'center', justifyContent: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  footerRight: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
