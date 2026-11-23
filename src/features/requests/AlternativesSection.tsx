import React, { useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowBigUp, ExternalLink, Lightbulb } from 'lucide-react-native';

import { Badge, Button, Card, Input, Section, Sheet, Skeleton, Text } from '@/components/ui';
import { CURRENCIES } from '@/constants';
import { qk } from '@/lib/query-keys';
import {
  deleteAlternative,
  fetchAlternatives,
  suggestAlternative,
  toggleAlternativeUpvote,
  type AlternativeWithMeta,
} from '@/services/alternatives';
import { useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import { describeError } from '@/utils/errors';
import { formatMoney, timeAgo } from '@/utils/format';
import { haptics } from '@/utils/haptics';

/**
 * Community-suggested alternatives.
 *
 * Often the most valuable thing a request gets: not "buy" or "wait",
 * but "here is the same thing for less". Sorted by upvotes so the best
 * suggestion rises, which is why upvoting needs to be trustworthy —
 * see migration 0021.
 */
export function AlternativesSection({
  requestId,
  requestCurrency,
  isAuthor,
}: {
  requestId: string;
  requestCurrency: string;
  isAuthor: boolean;
}) {
  const theme = useTheme();
  const viewerId = useUserId();
  const queryClient = useQueryClient();

  const [composing, setComposing] = useState(false);
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [url, setUrl] = useState('');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const alternatives = useQuery({
    queryKey: qk.requests.alternatives(requestId),
    queryFn: () => fetchAlternatives(requestId, viewerId),
  });

  const reset = () => {
    setTitle('');
    setPrice('');
    setUrl('');
    setNote('');
    setFormError(null);
  };

  const suggest = useMutation({
    mutationFn: () => {
      const parsed = Number(price.replace(',', '.'));
      return suggestAlternative({
        requestId,
        suggestedBy: viewerId!,
        title,
        url: url || null,
        price: Number.isFinite(parsed) && price.trim() !== '' ? parsed : null,
        currency: requestCurrency,
        note: note || null,
      });
    },
    onSuccess: () => {
      haptics.success();
      setComposing(false);
      reset();
      void queryClient.invalidateQueries({ queryKey: qk.requests.alternatives(requestId) });
    },
    onError: (error) => {
      haptics.error();
      setFormError(describeError(error, 'We could not add that suggestion.'));
    },
  });

  const upvote = useMutation({
    mutationFn: (item: AlternativeWithMeta) =>
      toggleAlternativeUpvote(item.id, viewerId!, item.upvotedByMe),
    onSuccess: () => {
      haptics.tap();
      void queryClient.invalidateQueries({ queryKey: qk.requests.alternatives(requestId) });
    },
    onError: (error) => Alert.alert('That did not work', describeError(error)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteAlternative(id),
    onSuccess: () =>
      void queryClient.invalidateQueries({ queryKey: qk.requests.alternatives(requestId) }),
    onError: (error) => Alert.alert('That did not work', describeError(error)),
  });

  const items = alternatives.data ?? [];
  const symbol = CURRENCIES.find((c) => c.code === requestCurrency)?.symbol ?? '';

  return (
    <Section
      title="Cheaper options"
      emoji="💡"
      subtitle={items.length > 0 ? 'Suggested by the community, best first' : undefined}
    >
      <View style={{ gap: theme.spacing.sm }}>
        {alternatives.isLoading ? (
          <Skeleton height={76} radius={theme.radius.xl} />
        ) : items.length === 0 ? (
          <Card elevation={0} style={{ backgroundColor: theme.colors.surfaceMuted, gap: 6 }}>
            <Text variant="bodyStrong">💡 No suggestions yet</Text>
            <Text variant="subhead" tone="secondary">
              {isAuthor
                ? 'If someone knows a cheaper way to get this, it will show up here.'
                : 'Know somewhere cheaper, or something that does the same job? Say so.'}
            </Text>
          </Card>
        ) : (
          items.map((item) => {
            const mine = item.suggested_by === viewerId;
            const name = item.suggester?.display_name || item.suggester?.username || 'Someone';

            return (
              <Card key={item.id} style={{ gap: theme.spacing.sm }}>
                <View style={styles.row}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: item.upvotedByMe }}
                    accessibilityLabel={
                      item.upvotedByMe
                        ? `Remove your upvote from ${item.title}`
                        : `Upvote ${item.title}`
                    }
                    disabled={!viewerId || upvote.isPending}
                    onPress={() => upvote.mutate(item)}
                    style={[
                      styles.upvote,
                      {
                        borderRadius: theme.radius.md,
                        backgroundColor: item.upvotedByMe
                          ? theme.colors.primarySoft
                          : theme.colors.surfaceMuted,
                        borderColor: item.upvotedByMe ? theme.colors.primaryBorder : 'transparent',
                      },
                    ]}
                  >
                    <ArrowBigUp
                      size={18}
                      color={item.upvotedByMe ? theme.colors.primary : theme.colors.textTertiary}
                      fill={item.upvotedByMe ? theme.colors.primary : 'transparent'}
                    />
                    <Text
                      variant="caption"
                      color={item.upvotedByMe ? theme.colors.primary : theme.colors.textSecondary}
                    >
                      {item.upvotes}
                    </Text>
                  </Pressable>

                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="bodyStrong">{item.title}</Text>
                    {item.note ? (
                      <Text variant="subhead" tone="secondary">
                        {item.note}
                      </Text>
                    ) : null}
                    <Text variant="caption" tone="tertiary">
                      {name} · {timeAgo(item.created_at)}
                    </Text>
                  </View>

                  {item.price !== null ? (
                    <Badge
                      label={formatMoney(item.price, item.currency ?? requestCurrency, {
                        compact: true,
                      })}
                      tone="buy"
                      size="sm"
                    />
                  ) : null}
                </View>

                {item.url || mine ? (
                  <View style={styles.actions}>
                    {item.url ? (
                      <Button
                        label="Open link"
                        variant="outline"
                        size="sm"
                        icon={ExternalLink}
                        onPress={() => void Linking.openURL(item.url!).catch(() => {})}
                      />
                    ) : null}
                    {mine ? (
                      <Button
                        label="Remove"
                        variant="ghost"
                        size="sm"
                        onPress={() => remove.mutate(item.id)}
                      />
                    ) : null}
                  </View>
                ) : null}
              </Card>
            );
          })
        )}

        {viewerId && !isAuthor ? (
          <Button
            label="Suggest a cheaper option"
            variant="secondary"
            icon={Lightbulb}
            fullWidth
            onPress={() => setComposing(true)}
          />
        ) : null}
      </View>

      <Sheet
        visible={composing}
        onClose={() => {
          setComposing(false);
          reset();
        }}
        title="Suggest an alternative"
        emoji="💡"
        subtitle="Something cheaper, second-hand, or that does the same job."
      >
        <View style={{ gap: theme.spacing.md }}>
          {formError ? (
            <Text variant="subhead" color={theme.colors.danger}>
              {formError}
            </Text>
          ) : null}

          <Input
            label="What is it?"
            placeholder="Last year's model, refurbished"
            value={title}
            onChangeText={setTitle}
            maxLength={120}
            required
          />

          <Input
            label="Roughly what does it cost? (optional)"
            placeholder="0.00"
            prefix={symbol}
            keyboardType="decimal-pad"
            value={price}
            onChangeText={setPrice}
            hint={`In ${requestCurrency}, so it compares with the asking price.`}
          />

          <Input
            label="Link (optional)"
            placeholder="https://…"
            autoCapitalize="none"
            keyboardType="url"
            value={url}
            onChangeText={setUrl}
            hint="Must start with http:// or https://"
          />

          <Input
            label="Why is it worth a look? (optional)"
            placeholder="Same chip, half the price, two years old."
            multiline
            value={note}
            onChangeText={setNote}
            maxLength={500}
            showCounter
          />

          <Button
            label="Add suggestion"
            size="lg"
            fullWidth
            disabled={title.trim().length < 2}
            loading={suggest.isPending}
            onPress={() => suggest.mutate()}
          />
        </View>
      </Sheet>
    </Section>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  upvote: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 44,
    paddingVertical: 6,
    gap: 1,
    borderWidth: 1,
  },
  actions: { flexDirection: 'row', gap: 8, justifyContent: 'flex-end' },
});
