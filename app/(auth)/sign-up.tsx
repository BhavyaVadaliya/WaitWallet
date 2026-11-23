import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AtSign, Lock, Mail } from 'lucide-react-native';

import { Banner, Button, Card, Input, Screen, ScreenHeader, Text } from '@/components/ui';
import { signUpSchema, type SignUpValues } from '@/lib/validation';
import { signUp } from '@/services/auth';
import { useTheme } from '@/theme';
import { describeError } from '@/utils/errors';
import { haptics } from '@/utils/haptics';

export default function SignUpScreen() {
  const theme = useTheme();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
    setValue,
    watch,
  } = useForm<SignUpValues>({
    resolver: zodResolver(signUpSchema),
    defaultValues: {
      email: '',
      username: '',
      password: '',
      confirmPassword: '',
      acceptedTerms: false as unknown as true,
    },
    mode: 'onBlur',
  });

  const acceptedTerms = watch('acceptedTerms');

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const outcome = await signUp({
        email: values.email,
        password: values.password,
        username: values.username,
      });

      haptics.success();

      if (outcome.status === 'needsEmailConfirmation') {
        router.replace({
          pathname: '/(auth)/verify-email',
          params: { email: outcome.email },
        });
      }
      // When confirmation is off, AuthGate routes us into the app as
      // soon as the session lands.
    } catch (error) {
      haptics.error();
      setFormError(describeError(error, 'We could not create your account.'));
    }
  });

  return (
    <Screen scroll keyboardAvoiding padded={false}>
      <ScreenHeader title="Create your account" emoji="🎉" />

      <View style={{ paddingHorizontal: theme.spacing.md, gap: theme.spacing.md, paddingTop: 8 }}>
        <Text variant="callout" tone="secondary">
          You need an account so people can see who is asking, and so your decisions are saved.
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
                required
              />
            )}
          />

          <Controller
            control={control}
            name="username"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                label="Username"
                placeholder="thriftyowl"
                icon={AtSign}
                autoCapitalize="none"
                autoCorrect={false}
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.username?.message}
                hint="This is how the community will see you."
                required
              />
            )}
          />

          <Controller
            control={control}
            name="password"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                label="Password"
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
                label="Confirm password"
                placeholder="Type it again"
                icon={Lock}
                secureTextEntry
                autoCapitalize="none"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.confirmPassword?.message}
                required
              />
            )}
          />

          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: Boolean(acceptedTerms) }}
            accessibilityLabel="Accept the terms and privacy policy"
            onPress={() => {
              haptics.select();
              setValue('acceptedTerms', !acceptedTerms as true, { shouldValidate: true });
            }}
            style={styles.termsRow}
          >
            <View
              style={[
                styles.checkbox,
                {
                  borderColor: acceptedTerms ? theme.colors.primary : theme.colors.borderStrong,
                  backgroundColor: acceptedTerms ? theme.colors.primary : 'transparent',
                },
              ]}
            >
              {acceptedTerms ? (
                <Text color={theme.colors.textOnPrimary} variant="caption">
                  ✓
                </Text>
              ) : null}
            </View>
            <Text variant="subhead" tone="secondary" style={{ flex: 1 }}>
              I agree to the terms of use and the privacy policy.
            </Text>
          </Pressable>

          {errors.acceptedTerms ? (
            <Text variant="caption" color={theme.colors.danger}>
              {errors.acceptedTerms.message}
            </Text>
          ) : null}

          <Button
            label="Create Free Account"
            size="lg"
            fullWidth
            loading={isSubmitting}
            onPress={() => void onSubmit()}
          />
        </Card>

        <Pressable
          accessibilityRole="link"
          onPress={() => router.replace('/(auth)/sign-in')}
          style={{ paddingVertical: 12 }}
        >
          <Text variant="subhead" tone="secondary" align="center">
            Already have an account?{' '}
            <Text variant="subhead" color={theme.colors.primary} style={{ fontWeight: '700' }}>
              Sign in
            </Text>
          </Text>
        </Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  termsRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
