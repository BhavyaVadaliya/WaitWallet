import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Mail } from 'lucide-react-native';

import { Banner, Button, EmptyState, Input, Screen, ScreenHeader, Text } from '@/components/ui';
import { resetPasswordSchema, type ResetPasswordValues } from '@/lib/validation';
import { requestPasswordReset } from '@/services/auth';
import { useTheme } from '@/theme';
import { describeError } from '@/utils/errors';

export default function ForgotPasswordScreen() {
  const theme = useTheme();
  const [sent, setSent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await requestPasswordReset(values.email);
      setSent(true);
    } catch (error) {
      setFormError(describeError(error, 'We could not send that email.'));
    }
  });

  if (sent) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Check your inbox" emoji="📬" />
        <EmptyState
          emoji="📬"
          title="If that address has an account, a reset link is on its way"
          message={
            'Open the link on this device to set a new password. ' + 'It expires after an hour.'
          }
          actionLabel="Back to sign in"
          onAction={() => router.replace('/(auth)/sign-in')}
        />
      </Screen>
    );
  }

  return (
    <Screen scroll keyboardAvoiding padded={false}>
      <ScreenHeader title="Reset your password" emoji="🔑" />

      <View style={{ paddingHorizontal: theme.spacing.md, gap: theme.spacing.md }}>
        <Text variant="callout" tone="secondary">
          Enter the email you signed up with and we will send you a link to set a new password.
        </Text>

        {formError ? <Banner tone="danger" emoji="⚠️" title={formError} /> : null}

        <Controller
          control={control}
          name="email"
          render={({ field: { onChange, onBlur, value } }) => (
            <Input
              label="Email"
              placeholder="you@example.com"
              icon={Mail}
              autoCapitalize="none"
              keyboardType="email-address"
              autoComplete="email"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              error={errors.email?.message}
              onSubmitEditing={() => void onSubmit()}
              returnKeyType="send"
            />
          )}
        />

        <Button
          label="Send reset link"
          size="lg"
          fullWidth
          loading={isSubmitting}
          onPress={() => void onSubmit()}
        />
      </View>
    </Screen>
  );
}
