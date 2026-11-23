import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Clock, ThumbsUp } from 'lucide-react-native';

import { Banner, Button, Card, Input, Text, VoteBar } from '@/components/ui';
import { useTheme } from '@/theme';
import type { VoteChoice } from '@/types/database';
import { describeError } from '@/utils/errors';
import { haptics } from '@/utils/haptics';
import { useCastVote, useRetractVote } from './hooks';

export type VotePanelProps = {
  requestId: string;
  buyVotes: number;
  waitVotes: number;
  myVote: VoteChoice | null;
  isAuthor: boolean;
  isClosed: boolean;
  blindVoting: boolean;
  /** Author's own view gets a decision prompt instead of vote buttons. */
  onDecide?: () => void;
};

/**
 * The voting control.
 *
 * Every rule shown here is also enforced by the database: the author
 * cannot vote on their own request, voting stops when the window
 * closes, and a second vote replaces the first rather than adding one.
 * The UI simply reflects those rules early so the user is not told
 * "no" after tapping.
 */
export function VotePanel({
  requestId,
  buyVotes,
  waitVotes,
  myVote,
  isAuthor,
  isClosed,
  blindVoting,
  onDecide,
}: VotePanelProps) {
  const theme = useTheme();
  const [reason, setReason] = useState('');
  const [showReason, setShowReason] = useState(false);
  const [pending, setPending] = useState<VoteChoice | null>(null);
  const [error, setError] = useState<string | null>(null);

  const castVote = useCastVote(requestId);
  const retract = useRetractVote(requestId);

  const hasVoted = myVote !== null;
  const resultsHidden = blindVoting && !isAuthor && !hasVoted && !isClosed;

  const submit = async (choice: VoteChoice) => {
    setError(null);
    setPending(choice);
    try {
      await castVote.mutateAsync({ choice, reason: reason.trim() || null });
      haptics.success();
      setShowReason(false);
      setReason('');
    } catch (caught) {
      haptics.error();
      setError(describeError(caught, 'Your vote did not go through.'));
    } finally {
      setPending(null);
    }
  };

  // ---- The author's own request -------------------------------------
  if (isAuthor) {
    return (
      <Card style={{ gap: theme.spacing.ms }}>
        <Text variant="headline">🗳️ Your results</Text>
        <VoteBar buy={buyVotes} wait={waitVotes} />
        <Banner
          tone="info"
          emoji="💚"
          title="You decide, not the crowd"
          message="The vote is advice. The final call is always yours."
        />
        {onDecide ? (
          <Button
            label="Record what you decided"
            variant="secondary"
            fullWidth
            onPress={onDecide}
          />
        ) : null}
      </Card>
    );
  }

  // ---- Voting has closed --------------------------------------------
  if (isClosed) {
    return (
      <Card style={{ gap: theme.spacing.ms }}>
        <Text variant="headline">🔒 Voting has closed</Text>
        <VoteBar buy={buyVotes} wait={waitVotes} />
        {hasVoted ? (
          <Text variant="subhead" tone="secondary">
            You voted {myVote === 'buy' ? '👍 BUY' : '⏳ WAIT'}.
          </Text>
        ) : (
          <Text variant="subhead" tone="secondary">
            You did not vote on this one.
          </Text>
        )}
      </Card>
    );
  }

  // ---- Open for voting ----------------------------------------------
  return (
    <Card style={{ gap: theme.spacing.ms }}>
      <View style={styles.headerRow}>
        <Text variant="headline">{hasVoted ? '✅ You voted' : '🗳️ What should they do?'}</Text>
        {hasVoted ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Remove my vote"
            hitSlop={theme.hitSlop}
            onPress={() => {
              haptics.tap();
              retract.mutate();
            }}
          >
            <Text variant="subhead" color={theme.colors.textTertiary}>
              Remove
            </Text>
          </Pressable>
        ) : null}
      </View>

      {error ? <Banner tone="danger" emoji="⚠️" title={error} /> : null}

      <View style={styles.buttonRow}>
        <VoteButton
          label="BUY"
          emoji="👍"
          icon={ThumbsUp}
          color={theme.colors.buy}
          softColor={theme.colors.buySoft}
          selected={myVote === 'buy'}
          loading={pending === 'buy'}
          disabled={castVote.isPending || retract.isPending}
          onPress={() => void submit('buy')}
        />
        <VoteButton
          label="WAIT"
          emoji="⏳"
          icon={Clock}
          color={theme.colors.wait}
          softColor={theme.colors.waitSoft}
          selected={myVote === 'wait'}
          loading={pending === 'wait'}
          disabled={castVote.isPending || retract.isPending}
          onPress={() => void submit('wait')}
        />
      </View>

      {hasVoted ? (
        <Text variant="caption" tone="tertiary" align="center">
          You can change your mind until voting closes.
        </Text>
      ) : null}

      {!showReason ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add a reason to your vote"
          onPress={() => setShowReason(true)}
          style={{ paddingVertical: 4 }}
        >
          <Text variant="subhead" color={theme.colors.primary} align="center">
            💬 Add a reason (optional)
          </Text>
        </Pressable>
      ) : (
        <Input
          placeholder="Why do you think so? This helps more than the vote itself."
          multiline
          value={reason}
          onChangeText={setReason}
          maxLength={500}
          showCounter
          hint="Added to your vote when you tap BUY or WAIT."
        />
      )}

      <VoteBar
        buy={buyVotes}
        wait={waitVotes}
        hidden={resultsHidden}
        hiddenLabel="Blind voting — cast yours to see the split"
      />
    </Card>
  );
}

function VoteButton({
  label,
  emoji,
  icon: Icon,
  color,
  softColor,
  selected,
  loading,
  disabled,
  onPress,
}: {
  label: string;
  emoji: string;
  icon: typeof ThumbsUp;
  color: string;
  softColor: string;
  selected: boolean;
  loading: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();

  const isBuy = label === 'BUY';
  const bgColor = selected ? color : isBuy ? theme.colors.buySoft : theme.colors.waitSoft;
  const borderColor = selected ? color : theme.colors.border;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled, busy: loading }}
      accessibilityLabel={selected ? `${label}, your current vote` : `Vote ${label}`}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.voteButton,
        {
          borderRadius: 16,
          backgroundColor: bgColor,
          borderColor,
          opacity: disabled && !loading ? 0.6 : pressed ? 0.85 : 1,
        },
      ]}
    >
      <Text style={{ fontSize: 26 }}>{emoji}</Text>
      <Text
        variant="button"
        color={selected ? '#FFFFFF' : color}
        style={{ fontWeight: '700', fontSize: 16 }}
      >
        {loading ? '…' : label}
      </Text>
      <Icon size={16} color={selected ? '#FFFFFF' : color} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  buttonRow: { flexDirection: 'row', gap: 12 },
  voteButton: {
    flex: 1,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderWidth: 2,
  },
});
