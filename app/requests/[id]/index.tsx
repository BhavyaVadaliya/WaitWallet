import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bookmark, Bot, MessageCircle, MoreVertical } from 'lucide-react-native';

import {
  Avatar,
  Badge,
  Button,
  Card,
  Divider,
  DonutVoteChart,
  EmptyState,
  ErrorState,
  IconButton,
  LoadingState,
  Screen,
  ScreenHeader,
  Section,
  Sheet,
  SheetOption,
  Text,
} from '@/components/ui';
import { DECISION_OPTIONS, DEFAULT_CATEGORY_EMOJI } from '@/constants';
import { useRequest, useRequestImageUrl, useToggleSave } from '@/features/requests/hooks';
import { useRequestRealtime } from '@/features/requests/useRequestRealtime';
import { useVoteReasons } from '@/features/voting/hooks';
import { AlternativesSection } from '@/features/requests/AlternativesSection';
import { VotePanel } from '@/features/voting/VotePanel';
import { qk } from '@/lib/query-keys';
import { storageUrl } from '@/lib/supabase';
import { closeRequestEarly, deleteRequest, recordDecision } from '@/services/requests';
import { canSeeResults } from '@/services/votes';
import { useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import type { DecisionOutcome } from '@/types/database';
import { formatMoney, timeAgo, timeRemaining } from '@/utils/format';
import { describeError } from '@/utils/errors';
import { haptics } from '@/utils/haptics';

function RequestDetailImage({ storagePath }: { storagePath: string }) {
  const uri = useRequestImageUrl(storagePath);
  const theme = useTheme();
  if (!uri) return null;
  return (
    <Image
      source={{ uri }}
      style={[styles.heroImage, { borderRadius: theme.radius.xl }]}
      contentFit="cover"
      transition={200}
      accessibilityIgnoresInvertColors
    />
  );
}

export default function RequestDetailScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ id?: string }>();
  const id = typeof params.id === 'string' ? params.id : undefined;

  // Votes and comments arriving from other people while this screen is
  // open. Nudges a refetch; never writes the payload into the cache.
  useRequestRealtime(id);

  const viewerId = useUserId();
  const queryClient = useQueryClient();

  const [menuOpen, setMenuOpen] = useState(false);
  const [decisionOpen, setDecisionOpen] = useState(false);

  const { data: request, isLoading, isError, error, refetch } = useRequest(id);
  const toggleSave = useToggleSave();

  const isAuthor = Boolean(request && viewerId && request.author_id === viewerId);
  const closing = request ? timeRemaining(request.closes_at) : null;
  const isClosed = Boolean(request && (request.status !== 'open' || closing?.expired));

  const showResults = request
    ? canSeeResults({
        blindVoting: request.blind_voting,
        isAuthor,
        hasVoted: Boolean(request.myVote),
        isClosed,
      })
    : false;

  const reasons = useVoteReasons(showResults ? id : undefined);

  const decide = useMutation({
    mutationFn: (decision: DecisionOutcome) => recordDecision(id!, decision),
    onSuccess: () => {
      haptics.success();
      setDecisionOpen(false);
      void queryClient.invalidateQueries({ queryKey: qk.requests.detail(id!) });
      void queryClient.invalidateQueries({ queryKey: qk.requests.all });
      if (viewerId) void queryClient.invalidateQueries({ queryKey: qk.insights.summary(viewerId) });
    },
    onError: (err) => {
      Alert.alert('That did not work', describeError(err));
    },
  });

  const closeEarly = useMutation({
    mutationFn: () => closeRequestEarly(id!),
    onSuccess: () => {
      haptics.success();
      void queryClient.invalidateQueries({ queryKey: qk.requests.detail(id!) });
      void queryClient.invalidateQueries({ queryKey: qk.requests.all });
    },
    onError: (err) => Alert.alert('That did not work', describeError(err)),
  });

  const remove = useMutation({
    mutationFn: () => deleteRequest(id!),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: qk.requests.all });
      router.back();
    },
    onError: (err) => Alert.alert('That did not work', describeError(err)),
  });

  const confirmDelete = () => {
    setMenuOpen(false);
    Alert.alert(
      'Delete this request?',
      'The request, its votes and all its comments will be permanently removed. This cannot be undone.',
      [
        { text: 'Keep it', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => remove.mutate() },
      ],
    );
  };

  if (isLoading) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Loading…" />
        <LoadingState label="Fetching this request…" />
      </Screen>
    );
  }

  if (isError) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Request" />
        <ErrorState
          message={describeError(error, 'We could not load this request.')}
          onRetry={() => void refetch()}
        />
      </Screen>
    );
  }

  if (!request) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Not found" />
        <EmptyState
          emoji="🔍"
          title="This request is not available"
          message="It may have been deleted, or it is private and you do not have access."
          actionLabel="Back to the feed"
          onAction={() => router.replace('/(tabs)')}
        />
      </Screen>
    );
  }

  const authorName = request.author?.display_name || request.author?.username || 'Someone';
  const decisionMeta = DECISION_OPTIONS.find((d) => d.value === request.decision);

  return (
    <Screen scroll padded={false}>
      <ScreenHeader
        title={isAuthor ? 'Your request' : 'Purchase request'}
        right={
          <IconButton
            icon={MoreVertical}
            accessibilityLabel="More options"
            onPress={() => setMenuOpen(true)}
          />
        }
      />

      <View style={{ paddingHorizontal: theme.spacing.md, gap: theme.spacing.md }}>
        {/* ---- Author ----
             The profile link and the bookmark are SIBLINGS, not nested.
             A button inside a button is invalid on web, ambiguous for
             screen readers, and makes the two press targets compete on
             native. */}
        <View style={styles.authorRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`View ${authorName}'s profile`}
            onPress={() => request.author && router.push(`/users/${request.author.id}`)}
            style={styles.authorLink}
          >
            <Avatar
              uri={storageUrl('avatars', request.author?.avatar_url)}
              name={authorName}
              size={44}
            />
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">{authorName}</Text>
              <Text variant="caption" tone="tertiary">
                @{request.author?.username ?? 'unknown'} · {timeAgo(request.created_at)}
              </Text>
            </View>
          </Pressable>

          <IconButton
            icon={Bookmark}
            accessibilityLabel={request.isSaved ? 'Remove from wishlist' : 'Save to wishlist'}
            color={request.isSaved ? theme.colors.primary : theme.colors.textTertiary}
            onPress={() => toggleSave.mutate(request)}
          />
        </View>

        {/* ---- Images ---- */}
        {request.images.length > 0 ? (
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            style={{ marginHorizontal: -theme.spacing.md }}
            contentContainerStyle={{ paddingHorizontal: theme.spacing.md, gap: 10 }}
          >
            {request.images.map((image) => (
              <RequestDetailImage key={image.id} storagePath={image.storage_path} />
            ))}
          </ScrollView>
        ) : (
          <View
            style={[
              styles.heroFallback,
              { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.xl },
            ]}
          >
            <Text style={{ fontSize: 56 }}>
              {request.category?.emoji ?? DEFAULT_CATEGORY_EMOJI}
            </Text>
          </View>
        )}

        {/* ---- Headline ---- */}
        <View style={{ gap: 8 }}>
          <Text variant="title2">{request.title}</Text>

          <View style={styles.priceRow}>
            <Text variant="title1" color={theme.colors.primary}>
              {formatMoney(request.price, request.currency)}
            </Text>
            {request.budget !== null ? (
              <Badge
                label={`Budget ${formatMoney(request.budget, request.currency, { compact: true })}`}
                emoji="💰"
                tone={request.price > request.budget ? 'warning' : 'buy'}
              />
            ) : null}
          </View>

          <View style={styles.badgeRow}>
            {request.category ? (
              <Badge label={request.category.name} emoji={request.category.emoji} tone="neutral" />
            ) : null}
            {request.blind_voting ? <Badge label="Blind voting" emoji="🙈" tone="info" /> : null}
            {request.visibility === 'group' ? (
              <Badge label="Group only" emoji="🔒" tone="neutral" />
            ) : null}
            {request.visibility === 'followers' ? (
              <Badge label="Followers only" emoji="👥" tone="neutral" />
            ) : null}
            <Badge
              label={isClosed ? 'Voting closed' : (closing?.label ?? '')}
              emoji={isClosed ? '🔒' : '⏰'}
              tone={closing?.urgent && !isClosed ? 'danger' : 'neutral'}
            />
          </View>
        </View>

        {/* ---- The decision, when made ---- */}
        {request.decision && decisionMeta ? (
          <Card
            elevation={0}
            style={{
              backgroundColor:
                request.decision === 'purchased' ? theme.colors.buySoft : theme.colors.waitSoft,
            }}
          >
            <Text variant="bodyStrong">
              {decisionMeta.emoji} {authorName} {isAuthor ? '(you)' : ''} — {decisionMeta.label}
            </Text>
            {request.decision_note ? (
              <Text variant="subhead" tone="secondary" style={{ marginTop: 4 }}>
                {request.decision_note}
              </Text>
            ) : null}
          </Card>
        ) : null}

        {/* ---- Reasoning ---- */}
        <Section title="Why they want it" emoji="🤔">
          <Card>
            <Text variant="body">{request.reason}</Text>
            {request.current_alternative ? (
              <>
                <Divider spacing={12} />
                <Text variant="caption" tone="tertiary">
                  CURRENTLY USING
                </Text>
                <Text variant="callout" tone="secondary">
                  {request.current_alternative}
                </Text>
              </>
            ) : null}
          </Card>
        </Section>

        {request.description ? (
          <Section title="Details" emoji="📋">
            <Card>
              <Text variant="body" tone="secondary">
                {request.description}
              </Text>
            </Card>
          </Section>
        ) : null}

        {/* ---- Voting ---- */}
        <VotePanel
          requestId={request.id}
          buyVotes={request.buy_votes}
          waitVotes={request.wait_votes}
          myVote={request.myVote ?? null}
          isAuthor={isAuthor}
          isClosed={isClosed}
          blindVoting={request.blind_voting}
          onDecide={() => setDecisionOpen(true)}
        />

        {/* ---- The Verdict (Donut Vote Chart) ---- */}
        {showResults ? (
          <Section title="The Verdict" emoji="⚖️">
            <Card elevation={1} style={{ alignItems: 'center', paddingVertical: theme.spacing.md }}>
              <DonutVoteChart buy={request.buy_votes} wait={request.wait_votes} />
            </Card>
          </Section>
        ) : null}

        {/* ---- Vote explanations ---- */}
        {showResults && (reasons.data?.length ?? 0) > 0 ? (
          <Section title="What people said" emoji="💬">
            <View style={{ gap: theme.spacing.sm }}>
              {reasons.data!.slice(0, 6).map((vote) => (
                <Card key={`${vote.request_id}-${vote.voter_id}`} elevation={0}>
                  <View style={styles.reasonHeader}>
                    <Avatar
                      uri={storageUrl('avatars', vote.voter?.avatar_url)}
                      name={vote.voter?.display_name ?? vote.voter?.username}
                      size={28}
                    />
                    <Text variant="subhead" style={{ flex: 1 }} numberOfLines={1}>
                      {vote.voter?.display_name || vote.voter?.username || 'Someone'}
                    </Text>
                    <Badge
                      label={vote.choice === 'buy' ? 'BUY' : 'WAIT'}
                      emoji={vote.choice === 'buy' ? '👍' : '⏳'}
                      tone={vote.choice === 'buy' ? 'buy' : 'wait'}
                      size="sm"
                    />
                  </View>
                  <Text variant="callout" tone="secondary" style={{ marginTop: 8 }}>
                    {vote.reason}
                  </Text>
                </Card>
              ))}
            </View>
          </Section>
        ) : null}

        {/* ---- Cheaper options ---- */}
        <AlternativesSection
          requestId={request.id}
          requestCurrency={request.currency}
          isAuthor={isAuthor}
        />

        {/* ---- Purchase Advisor Consultation ---- */}
        <Card
          elevation={0}
          style={{
            backgroundColor: theme.colors.primarySoft,
            borderColor: theme.colors.primaryBorder,
            gap: 10,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View
              style={{
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: theme.colors.surface,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Bot size={20} color={theme.colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="headline">Local Advisor 🤖</Text>
              <Text variant="caption" tone="secondary">
                Rule-based guidance, runs completely offline
              </Text>
            </View>
            <Badge
              label={
                request.wait_votes > request.buy_votes ||
                (request.budget !== null && request.price > request.budget)
                  ? 'WAIT'
                  : 'BUY'
              }
              tone={
                request.wait_votes > request.buy_votes ||
                (request.budget !== null && request.price > request.budget)
                  ? 'wait'
                  : 'buy'
              }
              size="sm"
            />
          </View>

          <Text variant="callout" tone="secondary">
            Get an instant recommendation tailored to your budget, urgency, and community feedback.
          </Text>

          <Button
            label="Consult Purchase Advisor"
            variant="primary"
            size="md"
            fullWidth
            onPress={() =>
              router.push({
                pathname: '/advisor',
                params: {
                  price: String(request.price),
                  currency: request.currency,
                  budget: request.budget !== null ? String(request.budget) : '',
                  urgency: request.urgency ?? '',
                  buyVotes: String(request.buy_votes),
                  waitVotes: String(request.wait_votes),
                },
              })
            }
          />
        </Card>

        {/* ---- Comments entry ---- */}
        <Button
          label={`Comments (${request.comments_count})`}
          variant="outline"
          size="lg"
          fullWidth
          icon={MessageCircle}
          onPress={() => router.push(`/requests/${request.id}/comments`)}
        />
      </View>

      {/* ---- Overflow menu ---- */}
      <Sheet visible={menuOpen} onClose={() => setMenuOpen(false)} title="Options" emoji="⚙️">
        {isAuthor ? (
          <>
            <SheetOption
              label="Edit this request"
              emoji="✏️"
              onPress={() => {
                setMenuOpen(false);
                router.push(`/requests/${request.id}/edit`);
              }}
            />
            <SheetOption
              label="Record my decision"
              emoji="✅"
              description="Tell the community what you did"
              onPress={() => {
                setMenuOpen(false);
                setDecisionOpen(true);
              }}
            />
            {!isClosed ? (
              <SheetOption
                label="Close voting now"
                emoji="🔒"
                description="Keeps everything, just stops new votes"
                onPress={() => {
                  setMenuOpen(false);
                  Alert.alert(
                    'Close voting now?',
                    'No new votes or changes after this. Every vote and comment so far is kept, and you can still record what you decided.',
                    [
                      { text: 'Keep it open', style: 'cancel' },
                      { text: 'Close voting', onPress: () => closeEarly.mutate() },
                    ],
                  );
                }}
              />
            ) : null}

            <SheetOption label="Delete this request" emoji="🗑️" onPress={confirmDelete} />
          </>
        ) : (
          <SheetOption
            label="Report this request"
            emoji="🚩"
            description="Tell us if something is wrong with it"
            onPress={() => {
              setMenuOpen(false);
              router.push({
                pathname: '/report',
                params: { targetType: 'request', targetId: request.id },
              });
            }}
          />
        )}
      </Sheet>

      {/* ---- Decision picker ---- */}
      <Sheet
        visible={decisionOpen}
        onClose={() => setDecisionOpen(false)}
        title="What did you decide?"
        emoji="💚"
        subtitle="Only you can answer this. It feeds your insights."
      >
        {DECISION_OPTIONS.map((option) => (
          <SheetOption
            key={option.value}
            label={option.label}
            emoji={option.emoji}
            selected={request.decision === option.value}
            onPress={() => decide.mutate(option.value)}
          />
        ))}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  authorLink: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  heroImage: { width: 300, height: 220 },
  heroFallback: { width: '100%', height: 160, alignItems: 'center', justifyContent: 'center' },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  badgeRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  reasonHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
