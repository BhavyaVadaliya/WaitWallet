import React, { useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Tag } from 'lucide-react-native';

import {
  Banner,
  Button,
  Card,
  Chip,
  IconButton,
  Input,
  Screen,
  Section,
  SelectField,
  Sheet,
  SheetOption,
  Text,
} from '@/components/ui';
import { CURRENCIES, URGENCY_OPTIONS, VISIBILITY_OPTIONS, appConfig } from '@/constants';
import { ImagePickerGrid } from '@/features/requests/ImagePickerGrid';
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

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [sheet, setSheet] = useState<SheetName>(null);
  const [formError, setFormError] = useState<string | null>(null);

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
    trigger,
    reset,
    formState: { errors, isSubmitting },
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
      setStep(1);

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

  const handleNextFromStep1 = async () => {
    const valid = await trigger(['title', 'price', 'reason']);
    if (valid) {
      haptics.tap();
      setStep(2);
    }
  };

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
      contentContainerStyle={{ paddingTop: insets.top + theme.spacing.sm, paddingBottom: 110 }}
    >
      <View style={{ gap: theme.spacing.lg }}>
        {/* ---- Step Progress Bar (Option 28 Style) ---- */}
        <View style={styles.stepperContainer}>
          <View style={styles.stepperHeader}>
            {step > 1 ? (
              <IconButton
                icon={ArrowLeft}
                accessibilityLabel="Back to previous step"
                size={20}
                variant="plain"
                onPress={() => {
                  haptics.tap();
                  setStep((s) => (s - 1) as 1 | 2 | 3);
                }}
              />
            ) : (
              <View style={{ width: 32 }} />
            )}
            <Text variant="headline" style={{ flex: 1, textAlign: 'center' }}>
              {step === 1
                ? 'Create Request'
                : step === 2
                  ? 'Image Selection & Upload'
                  : 'Review Your Request'}
            </Text>
            <Text variant="caption" tone="tertiary" style={{ width: 44, textAlign: 'right' }}>
              {step}/3
            </Text>
          </View>

          {/* 3 Step Track */}
          <View style={styles.stepTrack}>
            <View style={[styles.stepSegment, { backgroundColor: theme.colors.primary }]} />
            <View
              style={[
                styles.stepSegment,
                {
                  backgroundColor: step >= 2 ? theme.colors.primary : theme.colors.border,
                },
              ]}
            />
            <View
              style={[
                styles.stepSegment,
                {
                  backgroundColor: step >= 3 ? theme.colors.primary : theme.colors.border,
                },
              ]}
            />
          </View>
        </View>

        {formError ? <Banner tone="danger" emoji="⚠️" title={formError} /> : null}

        {/* ================= STEP 1: The Product & Pricing ================= */}
        {step === 1 && (
          <View style={{ gap: theme.spacing.lg }}>
            <View>
              <Text variant="title2">What are you eyeing? 🤔</Text>
              <Text variant="subhead" tone="secondary">
                Tell the community what you want and why. Honest reasons get honest advice.
              </Text>
            </View>

            <Section title="Product Information" emoji="🛍️">
              <View style={{ gap: theme.spacing.ms }}>
                <Controller
                  control={control}
                  name="title"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <Input
                      label="Product Name"
                      placeholder="e.g. Sony WH-1000XM5 or MacBook Air"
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

                <View style={styles.row}>
                  <View style={{ flex: 2 }}>
                    <Controller
                      control={control}
                      name="price"
                      render={({ field: { onChange, onBlur, value } }) => (
                        <Input
                          label="Expected Price"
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

                {/* Category Horizontal Pills */}
                <View style={{ gap: 6 }}>
                  <Text variant="subhead" tone="secondary">
                    Category
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8, paddingVertical: 4 }}
                  >
                    {(categories.data ?? []).map((cat) => (
                      <Chip
                        key={cat.id}
                        label={cat.name}
                        emoji={cat.emoji}
                        selected={values.categoryId === cat.id}
                        onPress={() => {
                          haptics.select();
                          setValue('categoryId', cat.id === values.categoryId ? null : cat.id);
                        }}
                      />
                    ))}
                  </ScrollView>
                </View>

                {/* Urgency Selector */}
                <View style={{ gap: 6 }}>
                  <Text variant="subhead" tone="secondary">
                    Urgency Slider / Level
                  </Text>
                  <View style={styles.chipRow}>
                    {URGENCY_OPTIONS.map((option) => (
                      <Chip
                        key={option.value}
                        label={option.label}
                        emoji={option.emoji}
                        selected={values.urgency === option.value}
                        onPress={() => {
                          haptics.select();
                          setValue('urgency', option.value);
                        }}
                      />
                    ))}
                  </View>
                  <Text variant="caption" tone="tertiary">
                    {URGENCY_OPTIONS.find((o) => o.value === values.urgency)?.hint}
                  </Text>
                </View>
              </View>
            </Section>

            <Section title="Why you want it" emoji="💭">
              <View style={{ gap: theme.spacing.ms }}>
                <Controller
                  control={control}
                  name="reason"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <Input
                      label="Your Reason"
                      placeholder="Be candid — need it for work, FOMO, replacing broken item…"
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
                      label="What are you using now? (optional)"
                      placeholder="The old model, borrowed gear, nothing…"
                      value={value ?? ''}
                      onChangeText={onChange}
                      onBlur={onBlur}
                      error={errors.currentAlternative?.message}
                    />
                  )}
                />
              </View>
            </Section>

            <Button
              label="Next: Add Photos 📸"
              size="lg"
              fullWidth
              onPress={() => void handleNextFromStep1()}
            />
          </View>
        )}

        {/* ================= STEP 2: Image Selection & Upload ================= */}
        {step === 2 && (
          <View style={{ gap: theme.spacing.lg }}>
            <View>
              <Text variant="title2">Add Product Photos 📷</Text>
              <Text variant="subhead" tone="secondary">
                Visuals help friends and the community give accurate advice.
              </Text>
            </View>

            <Controller
              control={control}
              name="imageUris"
              render={({ field: { onChange, value } }) => (
                <ImagePickerGrid value={value} onChange={onChange} max={6} />
              )}
            />

            <View style={{ gap: theme.spacing.sm }}>
              <Button
                label="Continue to Review 🚀"
                size="lg"
                fullWidth
                onPress={() => {
                  haptics.tap();
                  setStep(3);
                }}
              />
              <Button
                label="Back to Details"
                variant="ghost"
                fullWidth
                onPress={() => {
                  haptics.tap();
                  setStep(1);
                }}
              />
            </View>
          </View>
        )}

        {/* ================= STEP 3: Review & Publish ================= */}
        {step === 3 && (
          <View style={{ gap: theme.spacing.lg }}>
            <View>
              <Text variant="title2">Review Your Request ✨</Text>
              <Text variant="subhead" tone="secondary">
                Check everything before opening it up for community votes.
              </Text>
            </View>

            {/* Product Card Preview (Image 2 Screen 3 Style) */}
            <Card style={{ gap: theme.spacing.md, overflow: 'hidden' }}>
              {values.imageUris && values.imageUris.length > 0 ? (
                <Image
                  source={{ uri: values.imageUris[0] }}
                  style={[styles.previewHeroImage, { borderRadius: theme.radius.lg }]}
                  contentFit="cover"
                  accessibilityIgnoresInvertColors
                />
              ) : (
                <View
                  style={[
                    styles.previewFallback,
                    { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.lg },
                  ]}
                >
                  <Text style={{ fontSize: 52 }}>{selectedCategory?.emoji ?? '🛍️'}</Text>
                </View>
              )}

              <View style={{ gap: 4 }}>
                <Text variant="title2">{values.title || 'Untitled Request'}</Text>
                <Text variant="title1" color={theme.colors.primary}>
                  {selectedCurrency?.symbol ?? '$'}
                  {values.price || '0.00'}
                </Text>
              </View>

              <View style={{ gap: 6 }}>
                <View style={styles.attributeRow}>
                  <Text variant="caption" tone="tertiary" style={{ width: 100 }}>
                    Category:
                  </Text>
                  <Text variant="body" tone="secondary" style={{ flex: 1 }}>
                    {selectedCategory
                      ? `${selectedCategory.emoji} ${selectedCategory.name}`
                      : 'Uncategorized'}
                  </Text>
                </View>

                <View style={styles.attributeRow}>
                  <Text variant="caption" tone="tertiary" style={{ width: 100 }}>
                    Why I want it:
                  </Text>
                  <Text variant="body" tone="secondary" style={{ flex: 1 }} numberOfLines={3}>
                    {values.reason || 'None specified'}
                  </Text>
                </View>

                <View style={styles.attributeRow}>
                  <Text variant="caption" tone="tertiary" style={{ width: 100 }}>
                    Hold duration:
                  </Text>
                  <Text variant="body" tone="secondary" style={{ flex: 1 }}>
                    {durationLabel(values.votingHours)}
                  </Text>
                </View>
              </View>
            </Card>

            {/* Voting Rules & Audience */}
            <Section title="Voting Settings" emoji="⚙️">
              <View style={{ gap: theme.spacing.ms }}>
                <SelectField
                  label="Who can vote?"
                  placeholder="Choose who sees this"
                  emoji={VISIBILITY_OPTIONS.find((o) => o.value === values.visibility)?.emoji}
                  value={
                    VISIBILITY_OPTIONS.find((o) => o.value === values.visibility)?.label ?? null
                  }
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
                  label="Voting Window Duration"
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
                        Voters cast their vote before seeing current split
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
                label="Publish Request 🚀"
                size="lg"
                fullWidth
                loading={isSubmitting || mutation.isPending}
                onPress={() => void onSubmit()}
              />
              <Button
                label="Back to Photos"
                variant="ghost"
                fullWidth
                onPress={() => {
                  haptics.tap();
                  setStep(2);
                }}
              />
            </View>
          </View>
        )}
      </View>

      {/* ---------------- Pickers & Modals ---------------- */}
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  stepperContainer: {
    gap: 10,
    paddingBottom: 4,
  },
  stepperHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stepTrack: {
    flexDirection: 'row',
    gap: 6,
    height: 4,
  },
  stepSegment: {
    flex: 1,
    height: '100%',
    borderRadius: 2,
  },
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  previewHeroImage: {
    width: '100%',
    height: 200,
  },
  previewFallback: {
    width: '100%',
    height: 160,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attributeRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
});
