import React, { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useMutation } from '@tanstack/react-query';

import {
  Banner,
  Button,
  Card,
  EmptyState,
  Input,
  Screen,
  ScreenHeader,
  SheetOption,
  Text,
} from '@/components/ui';
import { REPORT_REASONS } from '@/constants';
import { reportContent } from '@/services/social';
import { useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import type { ReportTarget } from '@/types/database';
import { describeError } from '@/utils/errors';
import { haptics } from '@/utils/haptics';

const VALID_TARGETS: ReportTarget[] = ['request', 'comment', 'profile', 'group'];

export default function ReportScreen() {
  const theme = useTheme();
  const userId = useUserId();
  const params = useLocalSearchParams<{ targetType?: string; targetId?: string }>();

  const targetType = VALID_TARGETS.includes(params.targetType as ReportTarget)
    ? (params.targetType as ReportTarget)
    : null;
  const targetId = typeof params.targetId === 'string' ? params.targetId : null;

  const [reasonCode, setReasonCode] = useState<string | null>(null);
  const [details, setDetails] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = useMutation({
    mutationFn: () =>
      reportContent({
        reporterId: userId!,
        targetType: targetType!,
        targetId: targetId!,
        reasonCode: reasonCode!,
        details,
      }),
    onSuccess: () => {
      haptics.success();
      setSent(true);
    },
    onError: (err) => {
      haptics.error();
      setError(describeError(err, 'We could not send that report.'));
    },
  });

  if (!targetType || !targetId) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Report" emoji="🚩" />
        <EmptyState
          emoji="🤔"
          title="Nothing to report"
          message="This screen needs to know what you are reporting."
          actionLabel="Go back"
          onAction={() => router.back()}
        />
      </Screen>
    );
  }

  if (sent) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Report sent" emoji="✅" showBack={false} />
        <EmptyState
          emoji="🙏"
          title="Thank you"
          message={
            'A moderator will look at this. We do not tell the other person who reported them.'
          }
          actionLabel="Done"
          onAction={() => router.back()}
        />
      </Screen>
    );
  }

  const label = {
    request: 'this purchase request',
    comment: 'this comment',
    profile: 'this person',
    group: 'this group',
  }[targetType];

  return (
    <Screen scroll keyboardAvoiding padded={false}>
      <ScreenHeader title="Report" emoji="🚩" />

      <View style={{ paddingHorizontal: theme.spacing.md, gap: theme.spacing.md }}>
        <Text variant="callout" tone="secondary">
          Tell us what is wrong with {label}. Reports are private.
        </Text>

        {error ? <Banner tone="danger" emoji="⚠️" title={error} /> : null}

        <Card padded={false}>
          {REPORT_REASONS.map((reason) => (
            <SheetOption
              key={reason.value}
              label={reason.label}
              selected={reasonCode === reason.value}
              onPress={() => setReasonCode(reason.value)}
            />
          ))}
        </Card>

        <Input
          label="Anything else? (optional)"
          placeholder="Add any detail that would help a moderator."
          multiline
          value={details}
          onChangeText={setDetails}
          maxLength={1000}
          showCounter
        />

        <Button
          label="Send report"
          variant="danger"
          size="lg"
          fullWidth
          disabled={!reasonCode}
          loading={submit.isPending}
          hapticFeedback={false}
          onPress={() => submit.mutate()}
        />
        <Button label="Cancel" variant="ghost" fullWidth onPress={() => router.back()} />

        <Text variant="caption" tone="tertiary" align="center">
          If someone is in immediate danger, contact your local emergency services.
        </Text>
      </View>
    </Screen>
  );
}
