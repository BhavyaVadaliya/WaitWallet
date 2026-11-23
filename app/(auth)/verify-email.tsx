import React, { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { Banner, Button, Screen, ScreenHeader, Text } from '@/components/ui';
import { resendConfirmationEmail } from '@/services/auth';
import { useTheme } from '@/theme';
import { describeError } from '@/utils/errors';

export default function VerifyEmailScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ email?: string }>();
  const email = typeof params.email === 'string' ? params.email : '';

  const [status, setStatus] = useState<'idle' | 'sent' | 'error'>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const resend = async () => {
    if (!email) return;
    setSending(true);
    setMessage(null);

    try {
      await resendConfirmationEmail(email);
      setStatus('sent');
    } catch (error) {
      setStatus('error');
      setMessage(describeError(error, 'We could not resend that email.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <Screen scroll padded={false}>
      <ScreenHeader title="Confirm your email" emoji="✉️" showBack={false} />

      <View style={{ paddingHorizontal: theme.spacing.md, gap: theme.spacing.md }}>
        <View
          style={{ alignItems: 'center', gap: theme.spacing.sm, paddingVertical: theme.spacing.lg }}
        >
          <Text style={{ fontSize: 56, lineHeight: 68 }}>📬</Text>
          <Text variant="title2" align="center">
            Almost there
          </Text>
          <Text variant="body" tone="secondary" align="center">
            We sent a confirmation link to
          </Text>
          <Text variant="bodyStrong" align="center">
            {email || 'your email address'}
          </Text>
        </View>

        <Banner
          tone="info"
          emoji="💡"
          title="Open the link on this device"
          message="That way it can hand you straight back into WaitWallet."
        />

        {status === 'sent' ? (
          <Banner tone="success" emoji="✅" title="Sent again — give it a minute to arrive." />
        ) : null}
        {status === 'error' && message ? <Banner tone="danger" emoji="⚠️" title={message} /> : null}

        <Button
          label="I've confirmed — sign in"
          variant="primary"
          size="lg"
          fullWidth
          onPress={() => router.replace('/(auth)/sign-in')}
        />

        <Button
          label="Resend the email"
          variant="secondary"
          size="lg"
          fullWidth
          loading={sending}
          disabled={!email}
          onPress={resend}
        />

        <Button
          label="Back to sign in"
          variant="ghost"
          fullWidth
          onPress={() => router.replace('/(auth)/sign-in')}
        />

        <Text variant="caption" tone="tertiary" align="center">
          Nothing arrived? Check your spam folder, and make sure the address above is right.
        </Text>
      </View>
    </Screen>
  );
}
