import React, { useMemo, useState } from 'react';
import { Alert, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, Tag } from 'lucide-react-native';

import {
  Banner,
  Button,
  Card,
  Chip,
  Input,
  Screen,
  Section,
  SelectField,
  Sheet,
  SheetOption,
  Text,
} from '@/components/ui';
import { CURRENCIES, URGENCY_OPTIONS, VISIBILITY_OPTIONS, appConfig } from '@/constants';
import { ImagePickerRow } from '@/features/requests/ImagePickerRow';
import { useCategories } from '@/features/requests/hooks';
import { qk } from '@/lib/query-keys';
import {
  createRequestSchema,
  type CreateRequestParsed,
  type CreateRequestValues,
} from '@/lib/validation';
import { fetchMyGroups } from '@/services/groups';
import { createRequest } from '@/services/requests';
import { useAuthStore, useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import { describeError } from '@/utils/errors';
import { haptics } from '@/utils/haptics';

type SheetName = 'currency' | 'category' | 'urgency' | 'visibility' | 'group' | 'duration' | null;

export default function CreateRequestScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const userId = useUserId();
  const profile = useAuthStore((s) => s.profile);

  const [sheet, setSheet] = useState<SheetName>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);

  const categories = useCategories();

  const groups = useQuery({
    queryKey: qk.groups.mine(userId ?? 'none'),
    queryFn: () => fetchMyGroups(userId!),
    enabled: Boolean(userId),
  });

  const {
    control,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting },
    // Three generics: the raw field values, the context, and the
    // TRANSFORMED output. The schema coerces price from a string to a
    // number, so input and output genuinely differ and handleSubmit
    // must hand us the parsed shape.
  } = useForm<CreateRequestValues, unknown, CreateRequestParsed>({
    resolver: zodResolver(createRequestSchema),
    defaultValues: {
      title: '',
      description: '',
      price: '',
      currency: profile?.default_currency ?? 'USD',
      budget: '',
      categoryId: null,
      reason: '',
      currentAlternative: '',
      urgency: 'medium',
      visibility: 'public',
      groupId: null,
      blindVoting: false,
      votingHours: appConfig.voting.defaultDurationHours,
      imageUris: [],
    },
    mode: 'onBlur',
  });

  const values = watch();

  const selectedCategory = useMemo(
    () => categories.data?.find((c) => c.id === values.categoryId) ?? null,
    [categories.data, values.categoryId],
  );
  const selectedGroup = useMemo(
    () => groups.data?.find((g) => g.id === values.groupId) ?? null,
    [groups.data, values.groupId],
  );
  const selectedCurrency = CURRENCIES.find((c) => c.code === values.currency);

  const mutation = useMutation({
    mutationFn: async (data: CreateRequestParsed) => {
      if (!userId) throw new Error('You need to be signed in to post.');

      return createRequest(
        {
          title: data.title,
          description: data.description || null,
          price: data.price,
          currency: data.currency,
          budget: data.budget,
          categoryId: data.categoryId ?? null,
          reason: data.reason,
          currentAlternative: data.currentAlternative || null,
          urgency: data.urgency,
          visibility: data.visibility,
          groupId: data.groupId ?? null,
          blindVoting: data.blindVoting,
          votingHours: data.votingHours,
          imageUris: data.imageUris,
        },
        userId,
      );
    },

    onSuccess: ({ request, failedImages }) => {
      haptics.success();
      void queryClient.invalidateQueries({ queryKey: qk.requests.all });
      if (userId) void queryClient.invalidateQueries({ queryKey: qk.profile.detail(userId) });

      reset();
      setShowPreview(false);

      if (failedImages > 0) {
        Alert.alert(
          'Posted, but some images failed',
          `Your request is live. ${failedImages} image${failedImages > 1 ? 's' : ''} could not be uploaded — you can add them by editing the post.`,
        );
      }

      router.replace(`/requests/${request.id}`);
    },

    onError: (error) => {
      haptics.error();
      setFormError(describeError(error, 'We could not post your request.'));
    },
  });

  const onSubmit = handleSubmit((data) => {
    setFormError(null);
    mutation.mutate(data);
  });

  const durationLabel = (hours: number) => {
    if (hours < 24) return `${hours} hours`;
    if (hours === 24) return '1 day';
    if (hours === 168) return '1 week';
    return `${Math.round(hours / 24)} days`;
  };

  return (
    <Screen
      scroll
      keyboardAvoiding
      tabBarAware
      contentContainerStyle={{ paddingTop: insets.top + theme.spacing.md }}
    >
      <View style={{ gap: theme.spacing.lg }}>
        <View>
          <Text variant="title1">Ask the community 🤔</Text>
          <Text variant="subhead" tone="secondary">
            Tell people what you are eyeing and why. Honest reasons get honest answers.
          </Text>
        </View>

        {formError ? <Banner tone="danger" emoji="⚠️" title={formError} /> : null}

        {/* ---------------- The product ---------------- */}
        <Section title="The product" emoji="🛍️">
          <View style={{ gap: theme.spacing.ms }}>
            <Controller
              control={control}
              name="title"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  label="What is it?"
                  placeholder="Noise-cancelling headphones"
                  icon={Tag}
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.title?.message}
                  maxLength={120}
                  required
                />
              )}
            />

            <Controller
              control={control}
              name="imageUris"
              render={({ field: { onChange, value } }) => (
                <View style={{ gap: 6 }}>
                  <Text variant="subhead" tone="secondary">
                    Photos
                  </Text>
                  <ImagePickerRow value={value} onChange={onChange} />
                  {errors.imageUris ? (
                    <Text variant="caption" color={theme.colors.danger}>
                      {errors.imageUris.message}
                    </Text>
                  ) : null}
                </View>
              )}
            />

            <Controller
              control={control}
              name="description"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  label="Description"
                  placeholder="Model, specs, where you saw it…"
                  multiline
                  value={value ?? ''}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.description?.message}
                  maxLength={4000}
                  showCounter
                />
              )}
            />

            <SelectField
              label="Category"
              placeholder="Pick a category"
              emoji={selectedCategory?.emoji}
              value={selectedCategory?.name ?? null}
              onPress={() => setSheet('category')}
            />
          </View>
        </Section>

        {/* ---------------- The money ---------------- */}
        <Section title="The money" emoji="💰">
          <View style={{ gap: theme.spacing.ms }}>
            <View style={styles.row}>
              <View style={{ flex: 2 }}>
                <Controller
                  control={control}
                  name="price"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <Input
                      label="Price"
                      placeholder="0.00"
                      prefix={selectedCurrency?.symbol}
                      keyboardType="decimal-pad"
                      value={String(value ?? '')}
                      onChangeText={onChange}
                      onBlur={onBlur}
                      error={errors.price?.message}
                      required
                    />
                  )}
                />
              </View>
              <View style={{ flex: 1 }}>
                <SelectField
                  label="Currency"
                  placeholder="USD"
                  value={values.currency}
                  onPress={() => setSheet('currency')}
                />
              </View>
            </View>

            <Controller
              control={control}
              name="budget"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  label="Your budget (optional)"
                  placeholder="What you had planned to spend"
                  prefix={selectedCurrency?.symbol}
                  keyboardType="decimal-pad"
                  value={value === null || value === undefined ? '' : String(value)}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.budget?.message}
                  hint="Only you and the people voting see this. It helps them judge."
                />
              )}
            />
          </View>
        </Section>

        {/* ---------------- The reasoning ---------------- */}
        <Section title="Your reasoning" emoji="🤔">
          <View style={{ gap: theme.spacing.ms }}>
            <Controller
              control={control}
              name="reason"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  label="Why do you want it?"
                  placeholder="Be honest — it gets you better answers."
                  multiline
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.reason?.message}
                  maxLength={1000}
                  showCounter
                  required
                />
              )}
            />

            <Controller
              control={control}
              name="currentAlternative"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  label="What are you using now?"
                  placeholder="The old one, a borrowed one, nothing…"
                  value={value ?? ''}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.currentAlternative?.message}
                />
              )}
            />

            <View style={{ gap: 6 }}>
              <Text variant="subhead" tone="secondary">
                How urgent is it?
              </Text>
              <View style={styles.chipRow}>
                {URGENCY_OPTIONS.map((option) => (
                  <Chip
                    key={option.value}
                    label={option.label}
                    emoji={option.emoji}
                    selected={values.urgency === option.value}
                    onPress={() => setValue('urgency', option.value)}
                  />
                ))}
              </View>
              <Text variant="caption" tone="tertiary">
                {URGENCY_OPTIONS.find((o) => o.value === values.urgency)?.hint}
              </Text>
            </View>
          </View>
        </Section>

        {/* ---------------- The vote ---------------- */}
        <Section title="The vote" emoji="🗳️">
          <View style={{ gap: theme.spacing.ms }}>
            <SelectField
              label="Who can vote?"
              placeholder="Choose who sees this"
              emoji={VISIBILITY_OPTIONS.find((o) => o.value === values.visibility)?.emoji}
              value={VISIBILITY_OPTIONS.find((o) => o.value === values.visibility)?.label ?? null}
              hint={VISIBILITY_OPTIONS.find((o) => o.value === values.visibility)?.hint}
              onPress={() => setSheet('visibility')}
            />

            {values.visibility === 'group' ? (
              <SelectField
                label="Which group?"
                placeholder={
                  (groups.data?.length ?? 0) === 0
                    ? 'You are not in any groups yet'
                    : 'Pick a group'
                }
                emoji="🔒"
                value={selectedGroup?.name ?? null}
                error={errors.groupId?.message}
                onPress={() => {
                  if ((groups.data?.length ?? 0) === 0) {
                    router.push('/groups/create');
                    return;
                  }
                  setSheet('group');
                }}
                required
              />
            ) : null}

            <SelectField
              label="How long should voting run?"
              placeholder="72 hours"
              emoji="⏰"
              value={durationLabel(values.votingHours)}
              onPress={() => setSheet('duration')}
            />

            <Card elevation={0} style={{ backgroundColor: theme.colors.surfaceMuted }}>
              <View style={styles.switchRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="bodyStrong">🙈 Blind voting</Text>
                  <Text variant="subhead" tone="secondary">
                    People must vote before they see the split. Stops the crowd following itself.
                  </Text>
                </View>
                <Switch
                  value={values.blindVoting}
                  onValueChange={(next) => {
                    haptics.select();
                    setValue('blindVoting', next);
                  }}
                  trackColor={{ false: theme.colors.borderStrong, true: theme.colors.primary }}
                  thumbColor="#FFFFFF"
                  accessibilityLabel="Blind voting"
                />
              </View>
            </Card>
          </View>
        </Section>

        <View style={{ gap: theme.spacing.sm }}>
          <Button
            label="Preview"
            variant="outline"
            size="lg"
            fullWidth
            icon={Eye}
            onPress={() => setShowPreview(true)}
          />
          <Button
            label="Post it 🎉"
            size="lg"
            fullWidth
            loading={isSubmitting || mutation.isPending}
            onPress={() => void onSubmit()}
          />
          <Text variant="caption" tone="tertiary" align="center">
            You can edit or delete this at any time.
          </Text>
        </View>
      </View>

      {/* ---------------- Pickers ---------------- */}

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
            description={currency.symbol}
            selected={values.currency === currency.code}
            onPress={() => {
              setValue('currency', currency.code);
              setSheet(null);
            }}
          />
        ))}
      </Sheet>

      <Sheet
        visible={sheet === 'category'}
        onClose={() => setSheet(null)}
        title="Category"
        emoji="🗂️"
      >
        {(categories.data ?? []).map((category) => (
          <SheetOption
            key={category.id}
            label={category.name}
            emoji={category.emoji}
            selected={values.categoryId === category.id}
            onPress={() => {
              setValue('categoryId', category.id);
              setSheet(null);
            }}
          />
        ))}
      </Sheet>

      <Sheet
        visible={sheet === 'visibility'}
        onClose={() => setSheet(null)}
        title="Who can vote?"
        emoji="👀"
      >
        {VISIBILITY_OPTIONS.map((option) => (
          <SheetOption
            key={option.value}
            label={option.label}
            emoji={option.emoji}
            description={option.hint}
            selected={values.visibility === option.value}
            onPress={() => {
              setValue('visibility', option.value);
              if (option.value !== 'group') setValue('groupId', null);
              setSheet(null);
            }}
          />
        ))}
      </Sheet>

      <Sheet
        visible={sheet === 'group'}
        onClose={() => setSheet(null)}
        title="Which group?"
        emoji="🔒"
      >
        {(groups.data ?? []).map((group) => (
          <SheetOption
            key={group.id}
            label={group.name}
            emoji="👥"
            description={`${group.members_count} members`}
            selected={values.groupId === group.id}
            onPress={() => {
              setValue('groupId', group.id, { shouldValidate: true });
              setSheet(null);
            }}
          />
        ))}
      </Sheet>

      <Sheet
        visible={sheet === 'duration'}
        onClose={() => setSheet(null)}
        title="Voting window"
        emoji="⏰"
        subtitle="After this, voting closes and you make the call."
      >
        {appConfig.voting.durationOptions.map((hours) => (
          <SheetOption
            key={hours}
            label={durationLabel(hours)}
            selected={values.votingHours === hours}
            onPress={() => {
              setValue('votingHours', hours);
              setSheet(null);
            }}
          />
        ))}
      </Sheet>

      {/* ---------------- Preview ---------------- */}
      <Sheet
        visible={showPreview}
        onClose={() => setShowPreview(false)}
        title="Preview"
        emoji="👀"
        subtitle="This is roughly how it will look in the feed."
      >
        <PreviewCard values={values} categoryEmoji={selectedCategory?.emoji} />
        <View style={{ gap: theme.spacing.sm, marginTop: theme.spacing.md }}>
          <Button
            label="Post it 🎉"
            size="lg"
            fullWidth
            loading={mutation.isPending}
            onPress={() => {
              setShowPreview(false);
              void onSubmit();
            }}
          />
          <Button
            label="Keep editing"
            variant="ghost"
            fullWidth
            onPress={() => setShowPreview(false)}
          />
        </View>
      </Sheet>
    </Screen>
  );
}

/** A lightweight stand-in for the real card, built from form values. */
function PreviewCard({
  values,
  categoryEmoji,
}: {
  values: CreateRequestValues;
  categoryEmoji?: string;
}) {
  const theme = useTheme();
  const currency = CURRENCIES.find((c) => c.code === values.currency);

  return (
    <Card style={{ gap: theme.spacing.sm }}>
      <Text variant="headline">
        {categoryEmoji ? `${categoryEmoji} ` : ''}
        {values.title || 'Your product name'}
      </Text>
      <Text variant="title3" color={theme.colors.primary}>
        {currency?.symbol ?? ''}
        {values.price || '0.00'}
      </Text>
      <Text variant="callout" tone="secondary">
        {values.reason || 'Your reason will appear here.'}
      </Text>
      <View style={styles.chipRow}>
        <Chip label={values.blindVoting ? 'Blind vote 🙈' : 'Open vote 👀'} />
        <Chip
          label={VISIBILITY_OPTIONS.find((o) => o.value === values.visibility)?.label ?? 'Everyone'}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
