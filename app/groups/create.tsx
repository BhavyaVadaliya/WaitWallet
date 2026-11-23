import React, { useState } from 'react';
import { Switch, View } from 'react-native';
import { router } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Users } from 'lucide-react-native';

import { Banner, Button, Card, Input, Screen, ScreenHeader, Text } from '@/components/ui';
import { qk } from '@/lib/query-keys';
import { createGroupSchema, type CreateGroupValues } from '@/lib/validation';
import { createGroup } from '@/services/groups';
import { useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import { describeError } from '@/utils/errors';
import { haptics } from '@/utils/haptics';

export default function CreateGroupScreen() {
  const theme = useTheme();
  const userId = useUserId();
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<CreateGroupValues>({
    resolver: zodResolver(createGroupSchema),
    defaultValues: { name: '', description: '', isPrivate: true },
  });

  const isPrivate = watch('isPrivate');

  const mutation = useMutation({
    mutationFn: (values: CreateGroupValues) =>
      createGroup({
        name: values.name,
        description: values.description || undefined,
        isPrivate: values.isPrivate,
      }),
    onSuccess: (group) => {
      haptics.success();
      if (userId) void queryClient.invalidateQueries({ queryKey: qk.groups.mine(userId) });
      router.replace(`/groups/${group.id}`);
    },
    onError: (error) => {
      haptics.error();
      setFormError(describeError(error, 'We could not create that group.'));
    },
  });

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    mutation.mutate(values);
  });

  return (
    <Screen scroll keyboardAvoiding padded={false}>
      <ScreenHeader title="New group" emoji="👥" />

      <View style={{ paddingHorizontal: theme.spacing.md, gap: theme.spacing.md }}>
        <Text variant="callout" tone="secondary">
          Groups are for the decisions you would rather keep off the public feed.
        </Text>

        {formError ? <Banner tone="danger" emoji="⚠️" title={formError} /> : null}

        <Controller
          control={control}
          name="name"
          render={({ field: { onChange, onBlur, value } }) => (
            <Input
              label="Group name"
              placeholder="Flatmates, Family, Camera nerds…"
              icon={Users}
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              error={errors.name?.message}
              maxLength={60}
              required
            />
          )}
        />

        <Controller
          control={control}
          name="description"
          render={({ field: { onChange, onBlur, value } }) => (
            <Input
              label="What is it for? (optional)"
              placeholder="Shared purchases for the flat"
              multiline
              value={value ?? ''}
              onChangeText={onChange}
              onBlur={onBlur}
              error={errors.description?.message}
              maxLength={500}
              showCounter
            />
          )}
        />

        <Card elevation={0} style={{ backgroundColor: theme.colors.surfaceMuted }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="bodyStrong">🔒 Private group</Text>
              <Text variant="subhead" tone="secondary">
                {isPrivate
                  ? 'Only people you invite can find it or see its requests.'
                  : 'Anyone can find this group, though only members can post in it.'}
              </Text>
            </View>
            <Switch
              value={isPrivate}
              onValueChange={(next) => {
                haptics.select();
                setValue('isPrivate', next);
              }}
              trackColor={{ false: theme.colors.borderStrong, true: theme.colors.primary }}
              thumbColor="#FFFFFF"
              accessibilityLabel="Private group"
            />
          </View>
        </Card>

        <Banner
          tone="info"
          emoji="💡"
          title="You will be the owner"
          message="You can invite people, promote admins, and hand ownership over later."
        />

        <Button
          label="Create group 🎉"
          size="lg"
          fullWidth
          loading={isSubmitting || mutation.isPending}
          onPress={() => void onSubmit()}
        />
        <Button label="Cancel" variant="ghost" fullWidth onPress={() => router.back()} />
      </View>
    </Screen>
  );
}
