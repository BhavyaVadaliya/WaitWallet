import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Lock } from 'lucide-react-native';

import { Banner, Button, EmptyState, Input, Screen, ScreenHeader, Text } from '@/components/ui';
import { newPasswordSchema } from '@/lib/validation';
import { signOut, updatePassword } from '@/services/auth';
import { useAuthStore } from '@/store/auth';
import { useTheme } from '@/theme';
import { describeError } from '@/utils/errors';
import { haptics } from '@/utils/haptics';

type NewPasswordValues = z.infer<typeof newPasswordSchema>;

/**
 * Set a new password after following a reset link.
 *
 * Supabase delivers the link by signing the user in and emitting
 * PASSWORD_RECOVERY, so by the time this screen renders there IS a
 * session — it just only exists to authorise this one change.
 * AuthGate pins the user here (recoveryMode) until they either set a
 * password or back out, otherwise they would be dropped on the feed
 * with their old password still in force.
 */
export default function ResetPasswordScreen() {
  const theme = useTheme();

  const session = useAuthStore((s) => s.session);
  const recoveryMode = useAuthStore((s) => s.recoveryMode);
  const setRecoveryMode = useAuthStore((s) => s.setRecoveryMode);

  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<NewPasswordValues>({
    resolver: zodResolver(newPasswordSchema),
    defaultValues: { password: '', confirmPassword: '' },
    mode: 'onBlur',
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await updatePassword(values.password);
      haptics.success();
      // Leaving recovery mode releases the router.
      setRecoveryMode(false);
      setDone(true);
    } catch (error) {
      haptics.error();
      setFormError(describeError(error, 'We could not change your password.'));
    }
  });

  const abandon = async () => {
    setRecoveryMode(false);
    await signOut().catch(() => {});
    router.replace('/(auth)/sign-in');
  };

  if (done) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Password changed" emoji="✅" showBack={false} />
        <EmptyState
          emoji="🎉"
          title="That is sorted"
          message="Your password has been changed and you are signed in on this device."
          actionLabel="Continue"
          onAction={() => router.replace('/(tabs)')}
        />
      </Screen>
    );
  }

  /**
   * Reached without a recovery session — typically an expired link, or
   * someone opening the route directly. Say so plainly rather than
   * showing a form that cannot work.
   */
  if (!session && !recoveryMode) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Reset password" emoji="🔑" showBack={false} />
        <EmptyState
          emoji="⏳"
          title="This link is no longer valid"
          message="Password reset links expire after an hour and can only be used once. Request a fresh one and open it on this device."
          actionLabel="Send a new link"
          onAction={() => router.replace('/(auth)/forgot-password')}
          secondaryActionLabel="Back to sign in"
          onSecondaryAction={() => router.replace('/(auth)/sign-in')}
        />
      </Screen>
    );
  }

  return (
    <Screen scroll keyboardAvoiding padded={false}>
      <ScreenHeader title="Choose a new password" emoji="🔑" showBack={false} />

      <View style={{ paddingHorizontal: theme.spacing.md, gap: theme.spacing.md }}>
        <Text variant="callout" tone="secondary">
          Pick something you have not used here before. Length matters more than symbols.
        </Text>

        {formError ? <Banner tone="danger" emoji="⚠️" title={formError} /> : null}

        <Controller
          control={control}
          name="password"
          render={({ field: { onChange, onBlur, value } }) => (
            <Input
              label="New password"
              placeholder="At least 10 characters"
              icon={Lock}
              secureTextEntry
              autoCapitalize="none"
              autoComplete="new-password"
              textContentType="newPassword"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              error={errors.password?.message}
              required
            />
          )}
        />

        <Controller
          control={control}
          name="confirmPassword"
          render={({ field: { onChange, onBlur, value } }) => (
            <Input
              label="Confirm new password"
              placeholder="Type it again"
              icon={Lock}
              secureTextEntry
              autoCapitalize="none"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              error={errors.confirmPassword?.message}
              onSubmitEditing={() => void onSubmit()}
              returnKeyType="go"
              required
            />
          )}
        />

        <Button
          label="Change my password"
          size="lg"
          fullWidth
          loading={isSubmitting}
          onPress={() => void onSubmit()}
        />

        <Button
          label="Cancel and sign out"
          variant="ghost"
          fullWidth
          onPress={() => void abandon()}
        />

        <Text variant="caption" tone="tertiary" align="center">
          Changing your password does not sign out your other devices.
        </Text>
      </View>
    </Screen>
  );
}
