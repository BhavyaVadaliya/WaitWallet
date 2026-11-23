import React, { useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AtSign, Camera } from 'lucide-react-native';

import {
  Avatar,
  Banner,
  Button,
  Card,
  Input,
  Screen,
  ScreenHeader,
  SelectField,
  Sheet,
  SheetOption,
  Text,
} from '@/components/ui';
import { CURRENCIES } from '@/constants';
import { qk } from '@/lib/query-keys';
import { editProfileSchema, type EditProfileValues } from '@/lib/validation';
import { storageUrl } from '@/lib/supabase';
import { updateProfile, uploadAvatar } from '@/services/social';
import { useAuthStore, useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import { describeError } from '@/utils/errors';
import { haptics } from '@/utils/haptics';

const VISIBILITY = [
  { value: 'public' as const, label: 'Public', emoji: '🌍', hint: 'Anyone can see your profile' },
  {
    value: 'followers' as const,
    label: 'Followers only',
    emoji: '👥',
    hint: 'Only people who follow you',
  },
  {
    value: 'private' as const,
    label: 'Private',
    emoji: '🔒',
    hint: 'Nobody can browse your profile',
  },
];

export default function EditProfileScreen() {
  const theme = useTheme();
  const userId = useUserId();
  const profile = useAuthStore((s) => s.profile);
  const setProfile = useAuthStore((s) => s.setProfile);
  const queryClient = useQueryClient();

  const [sheet, setSheet] = useState<'currency' | 'visibility' | null>(null);
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<EditProfileValues>({
    resolver: zodResolver(editProfileSchema),
    defaultValues: {
      username: '',
      displayName: '',
      bio: '',
      countryCode: '',
      defaultCurrency: 'USD',
      visibility: 'public',
    },
  });

  useEffect(() => {
    if (!profile) return;
    reset({
      username: profile.username,
      displayName: profile.display_name ?? '',
      bio: profile.bio ?? '',
      countryCode: profile.country_code ?? '',
      defaultCurrency: profile.default_currency,
      visibility: profile.visibility,
    });
  }, [profile, reset]);

  const values = watch();

  const pickAvatar = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission needed', 'WaitWallet needs photo access to change your avatar.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      quality: 0.7,
      allowsEditing: true,
      aspect: [1, 1],
    });

    if (!result.canceled && result.assets?.[0]?.uri) {
      setAvatarUri(result.assets[0].uri);
    }
  };

  const mutation = useMutation({
    mutationFn: async (data: EditProfileValues) => {
      if (!userId) throw new Error('You need to be signed in.');

      let avatarPath: string | undefined;
      if (avatarUri) {
        avatarPath = await uploadAvatar(avatarUri, userId);
      }

      return updateProfile(userId, {
        username: data.username,
        display_name: data.displayName || null,
        bio: data.bio || null,
        country_code: data.countryCode ? data.countryCode.toUpperCase() : null,
        default_currency: data.defaultCurrency,
        visibility: data.visibility,
        ...(avatarPath ? { avatar_url: avatarPath } : {}),
      });
    },
    onSuccess: (updated) => {
      haptics.success();
      setProfile(updated);
      void queryClient.invalidateQueries({ queryKey: qk.profile.detail(updated.id) });
      router.back();
    },
    onError: (error) => {
      haptics.error();
      setFormError(describeError(error, 'We could not save your profile.'));
    },
  });

  const onSubmit = handleSubmit((data) => {
    setFormError(null);
    mutation.mutate(data);
  });

  const currentAvatar = avatarUri ?? storageUrl('avatars', profile?.avatar_url);

  return (
    <Screen scroll keyboardAvoiding padded={false}>
      <ScreenHeader title="Edit profile" emoji="✏️" />

      <View style={{ paddingHorizontal: theme.spacing.md, gap: theme.spacing.md }}>
        {formError ? <Banner tone="danger" emoji="⚠️" title={formError} /> : null}

        <Card style={{ alignItems: 'center', gap: theme.spacing.sm }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Change your profile picture"
            onPress={() => void pickAvatar()}
          >
            <Avatar uri={currentAvatar} name={values.displayName || values.username} size={96} />
            <View
              style={{
                position: 'absolute',
                right: -2,
                bottom: -2,
                width: 34,
                height: 34,
                borderRadius: 17,
                backgroundColor: theme.colors.primary,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: 3,
                borderColor: theme.colors.surface,
              }}
            >
              <Camera size={16} color={theme.colors.textOnPrimary} />
            </View>
          </Pressable>
          <Text variant="caption" tone="tertiary">
            Tap to change your picture
          </Text>
        </Card>

        <Controller
          control={control}
          name="username"
          render={({ field: { onChange, onBlur, value } }) => (
            <Input
              label="Username"
              icon={AtSign}
              autoCapitalize="none"
              autoCorrect={false}
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              error={errors.username?.message}
              hint="Must be unique. People find you by this."
            />
          )}
        />

        <Controller
          control={control}
          name="displayName"
          render={({ field: { onChange, onBlur, value } }) => (
            <Input
              label="Display name"
              placeholder="What people should call you"
              value={value ?? ''}
              onChangeText={onChange}
              onBlur={onBlur}
              error={errors.displayName?.message}
              maxLength={60}
            />
          )}
        />

        <Controller
          control={control}
          name="bio"
          render={({ field: { onChange, onBlur, value } }) => (
            <Input
              label="Bio"
              placeholder="A line about how you think about spending"
              multiline
              value={value ?? ''}
              onChangeText={onChange}
              onBlur={onBlur}
              error={errors.bio?.message}
              maxLength={280}
              showCounter
            />
          )}
        />

        <Controller
          control={control}
          name="countryCode"
          render={({ field: { onChange, onBlur, value } }) => (
            <Input
              label="Country code"
              placeholder="GB"
              autoCapitalize="characters"
              maxLength={2}
              value={value ?? ''}
              onChangeText={onChange}
              onBlur={onBlur}
              error={errors.countryCode?.message}
              hint="Two letters, e.g. US, GB, IN. Optional."
            />
          )}
        />

        <SelectField
          label="Default currency"
          placeholder="USD"
          value={values.defaultCurrency}
          hint="Used when you post a new request."
          onPress={() => setSheet('currency')}
        />

        <SelectField
          label="Who can see your profile?"
          placeholder="Public"
          emoji={VISIBILITY.find((v) => v.value === values.visibility)?.emoji}
          value={VISIBILITY.find((v) => v.value === values.visibility)?.label ?? null}
          hint={VISIBILITY.find((v) => v.value === values.visibility)?.hint}
          onPress={() => setSheet('visibility')}
        />

        <Button
          label="Save changes"
          size="lg"
          fullWidth
          loading={isSubmitting || mutation.isPending}
          onPress={() => void onSubmit()}
        />
        <Button label="Cancel" variant="ghost" fullWidth onPress={() => router.back()} />
      </View>

      <Sheet
        visible={sheet === 'currency'}
        onClose={() => setSheet(null)}
        title="Currency"
        emoji="💱"
      >
        {CURRENCIES.map((currency) => (
          <SheetOption
            key={currency.code}
            label={`${currency.code} — ${currency.name}`}
            selected={values.defaultCurrency === currency.code}
            onPress={() => {
              setValue('defaultCurrency', currency.code);
              setSheet(null);
            }}
          />
        ))}
      </Sheet>

      <Sheet
        visible={sheet === 'visibility'}
        onClose={() => setSheet(null)}
        title="Profile visibility"
        emoji="👀"
      >
        {VISIBILITY.map((option) => (
          <SheetOption
            key={option.value}
            label={option.label}
            emoji={option.emoji}
            description={option.hint}
            selected={values.visibility === option.value}
            onPress={() => {
              setValue('visibility', option.value);
              setSheet(null);
            }}
          />
        ))}
      </Sheet>
    </Screen>
  );
}
