import React, { useState } from 'react';
import { Switch, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  Banner,
  Button,
  Card,
  Divider,
  ErrorState,
  Screen,
  ScreenHeader,
  Section,
  Skeleton,
  Text,
} from '@/components/ui';
import { isPushAvailable } from '@/constants/config';
import { registerForPush } from '@/features/notifications/push';
import { qk } from '@/lib/query-keys';
import {
  fetchNotificationPreferences,
  updateNotificationPreferences,
} from '@/services/notifications';
import { useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import type { NotificationPreferencesRow } from '@/types/database';
import { describeError } from '@/utils/errors';
import { haptics } from '@/utils/haptics';

type ToggleKey = keyof Pick<
  NotificationPreferencesRow,
  | 'on_vote'
  | 'on_comment'
  | 'on_reply'
  | 'on_comment_like'
  | 'on_follow'
  | 'on_group_invite'
  | 'on_group_update'
  | 'on_voting_closed'
  | 'on_achievement'
>;

const TOGGLES: { key: ToggleKey; emoji: string; label: string; hint: string }[] = [
  { key: 'on_vote', emoji: '🗳️', label: 'Votes', hint: 'When someone votes on your request' },
  { key: 'on_comment', emoji: '💬', label: 'Comments', hint: 'New comments on your requests' },
  { key: 'on_reply', emoji: '↩️', label: 'Replies', hint: 'Replies to your comments' },
  { key: 'on_comment_like', emoji: '❤️', label: 'Likes', hint: 'When your comment is liked' },
  { key: 'on_follow', emoji: '👥', label: 'New followers', hint: 'When someone follows you' },
  {
    key: 'on_group_invite',
    emoji: '✉️',
    label: 'Group invitations',
    hint: 'When you are invited to a group',
  },
  { key: 'on_group_update', emoji: '🔔', label: 'Group activity', hint: 'Changes in your groups' },
  {
    key: 'on_voting_closed',
    emoji: '⏰',
    label: 'Voting finished',
    hint: 'When your request closes',
  },
  { key: 'on_achievement', emoji: '🏆', label: 'Achievements', hint: 'When you unlock a badge' },
];

export default function NotificationSettingsScreen() {
  const theme = useTheme();
  const userId = useUserId();
  const queryClient = useQueryClient();

  const [pushMessage, setPushMessage] = useState<string | null>(null);
  const [pushBusy, setPushBusy] = useState(false);

  const prefs = useQuery({
    queryKey: qk.notifications.preferences(userId ?? 'none'),
    queryFn: () => fetchNotificationPreferences(userId!),
    enabled: Boolean(userId),
  });

  const update = useMutation({
    mutationFn: (patch: Partial<NotificationPreferencesRow>) =>
      updateNotificationPreferences(userId!, patch),
    onSuccess: (updated) => {
      queryClient.setQueryData(qk.notifications.preferences(userId!), updated);
    },
  });

  const enablePush = async () => {
    if (!userId) return;
    setPushBusy(true);
    setPushMessage(null);

    const result = await registerForPush(userId);

    if (result.status === 'registered') {
      update.mutate({ push_enabled: true });
      setPushMessage('Push notifications are on for this device. 🎉');
      haptics.success();
    } else {
      setPushMessage(result.reason);
      haptics.warning();
    }

    setPushBusy(false);
  };

  if (prefs.isLoading) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Notifications" emoji="🔔" />
        <View style={{ paddingHorizontal: theme.spacing.md, gap: theme.spacing.sm }}>
          {[0, 1, 2].map((key) => (
            <Skeleton key={key} height={70} radius={theme.radius.xl} />
          ))}
        </View>
      </Screen>
    );
  }

  if (prefs.isError) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Notifications" emoji="🔔" />
        <ErrorState
          message={describeError(prefs.error, 'We could not load your preferences.')}
          onRetry={() => void prefs.refetch()}
        />
      </Screen>
    );
  }

  const data = prefs.data;

  return (
    <Screen scroll padded={false}>
      <ScreenHeader title="Notifications" emoji="🔔" subtitle="Choose what reaches you" />

      <View style={{ paddingHorizontal: theme.spacing.md, gap: theme.spacing.lg }}>
        <Section title="Push notifications" emoji="📲">
          <Card style={{ gap: theme.spacing.ms }}>
            {isPushAvailable ? (
              <>
                <Text variant="callout" tone="secondary">
                  Get alerts on this device even when WaitWallet is closed.
                </Text>
                {data?.push_enabled ? (
                  <Banner tone="success" emoji="✅" title="Push is on for this device" />
                ) : (
                  <Button
                    label="Turn on push notifications"
                    variant="secondary"
                    fullWidth
                    loading={pushBusy}
                    onPress={() => void enablePush()}
                  />
                )}
              </>
            ) : (
              <Banner
                tone="info"
                emoji="ℹ️"
                title="Push is not configured for this build"
                message="Set EXPO_PUBLIC_EAS_PROJECT_ID and use a development build to enable it. Everything below still controls your in-app inbox."
              />
            )}

            {pushMessage ? (
              <Text variant="caption" tone="secondary">
                {pushMessage}
              </Text>
            ) : null}
          </Card>
        </Section>

        <Section
          title="What to tell me about"
          emoji="🎛️"
          subtitle="Applies to your in-app inbox, and to push if it is on."
        >
          <Card style={{ gap: 2 }}>
            {TOGGLES.map((toggle, index) => (
              <View key={toggle.key}>
                {index > 0 ? <Divider spacing={8} /> : null}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="bodyStrong">
                      {toggle.emoji} {toggle.label}
                    </Text>
                    <Text variant="caption" tone="tertiary">
                      {toggle.hint}
                    </Text>
                  </View>
                  <Switch
                    value={data?.[toggle.key] ?? true}
                    onValueChange={(next) => {
                      haptics.select();
                      update.mutate({ [toggle.key]: next });
                    }}
                    trackColor={{ false: theme.colors.borderStrong, true: theme.colors.primary }}
                    thumbColor="#FFFFFF"
                    accessibilityLabel={toggle.label}
                  />
                </View>
              </View>
            ))}
          </Card>
        </Section>

        <Text variant="caption" tone="tertiary" align="center">
          Turning something off here stops the notification being created at all — the database
          checks these preferences before writing one.
        </Text>
      </View>
    </Screen>
  );
}
