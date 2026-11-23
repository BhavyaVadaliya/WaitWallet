import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Lock, Mail } from 'lucide-react-native';

import { Banner, Button, Card, Input, Screen, ScreenHeader, Text } from '@/components/ui';
import { signInSchema, type SignInValues } from '@/lib/validation';
import { signIn } from '@/services/auth';
import { useTheme } from '@/theme';
import { describeError } from '@/utils/errors';
import { haptics } from '@/utils/haptics';

export default function SignInScreen() {
  const theme = useTheme();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: '', password: '' },
    mode: 'onBlur',
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await signIn(values);
      haptics.success();
      // AuthGate takes it from here once the session lands.
    } catch (error) {
      haptics.error();
      setFormError(describeError(error, 'We could not sign you in.'));
    }
  });

  return (
    <Screen scroll keyboardAvoiding padded={false}>
      <ScreenHeader title="Welcome back" emoji="👋" />

      <View style={{ paddingHorizontal: theme.spacing.md, gap: theme.spacing.md, paddingTop: 8 }}>
        <Text variant="callout" tone="secondary">
          Sign in to pick up where you left off.
        </Text>

        {formError ? <Banner tone="danger" emoji="⚠️" title={formError} /> : null}

        <Card elevation={1} style={{ padding: 20, gap: theme.spacing.md, borderRadius: 20 }}>
          <Controller
            control={control}
            name="email"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                label="Email"
                placeholder="you@example.com"
                icon={Mail}
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                textContentType="emailAddress"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.email?.message}
              />
            )}
          />

          <Controller
            control={control}
            name="password"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                label="Password"
                placeholder="Your password"
                icon={Lock}
                secureTextEntry
                autoCapitalize="none"
                autoComplete="current-password"
                textContentType="password"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.password?.message}
                onSubmitEditing={() => void onSubmit()}
                returnKeyType="go"
              />
            )}
          />

          <Pressable
            accessibilityRole="link"
            onPress={() => router.push('/(auth)/forgot-password')}
            style={{ alignSelf: 'flex-end', paddingVertical: 4 }}
          >
            <Text variant="subhead" color={theme.colors.primary} style={{ fontWeight: '600' }}>
              Forgot your password?
            </Text>
          </Pressable>

          <Button
            label="Sign in"
            size="lg"
            fullWidth
            loading={isSubmitting}
            onPress={() => void onSubmit()}
          />
        </Card>

        <Pressable
          accessibilityRole="link"
          onPress={() => router.replace('/(auth)/sign-up')}
          style={{ paddingVertical: 12 }}
        >
          <Text variant="subhead" tone="secondary" align="center">
            New here?{' '}
            <Text variant="subhead" color={theme.colors.primary} style={{ fontWeight: '700' }}>
              Create an account
            </Text>
          </Text>
        </Pressable>
      </View>
    </Screen>
  );
}
