import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Tag } from 'lucide-react-native';

import {
  Banner,
  Button,
  EmptyState,
  Input,
  LoadingState,
  Screen,
  ScreenHeader,
  SelectField,
  Sheet,
  SheetOption,
  Text,
} from '@/components/ui';
import { CURRENCIES, URGENCY_OPTIONS } from '@/constants';
import { useCategories, useRequest } from '@/features/requests/hooks';
import { qk } from '@/lib/query-keys';
import { updateRequest } from '@/services/requests';
import { useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import { describeError } from '@/utils/errors';
import { haptics } from '@/utils/haptics';

/**
 * Editing is deliberately narrower than creating.
 *
 * Visibility, the voting window and blind voting are fixed once people
 * have started voting - changing them mid-vote would move the goalposts
 * on everyone who already took part.
 */
const editSchema = z.object({
  title: z.string().trim().min(3, 'At least 3 characters.').max(120),
  description: z.string().trim().max(4000).optional().or(z.literal('')),
  price: z
    .union([z.string(), z.number()])
    .transform((v) => (typeof v === 'number' ? v : Number(String(v).replace(',', '.'))))
    .refine((v) => Number.isFinite(v) && v >= 0, 'Enter the price as a number.'),
  currency: z.string().length(3),
  reason: z.string().trim().min(3, 'Tell people why.').max(1000),
  currentAlternative: z.string().trim().max(500).optional().or(z.literal('')),
  urgency: z.enum(['low', 'medium', 'high']),
  categoryId: z.string().nullable().optional(),
});

type EditInput = z.input<typeof editSchema>;
type EditOutput = z.output<typeof editSchema>;

export default function EditRequestScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ id?: string }>();
  const id = typeof params.id === 'string' ? params.id : undefined;

  const viewerId = useUserId();
  const queryClient = useQueryClient();
  const categories = useCategories();

  const [sheet, setSheet] = useState<'currency' | 'category' | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const { data: request, isLoading } = useRequest(id);

  const {
    control,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<EditInput, unknown, EditOutput>({
    resolver: zodResolver(editSchema),
    defaultValues: {
      title: '',
      description: '',
      price: '',
      currency: 'USD',
      reason: '',
      currentAlternative: '',
      urgency: 'medium',
      categoryId: null,
    },
  });

  // Populate once the request arrives.
  useEffect(() => {
    if (!request) return;
    reset({
      title: request.title,
      description: request.description ?? '',
      price: String(request.price),
      currency: request.currency,
      reason: request.reason,
      currentAlternative: request.current_alternative ?? '',
      urgency: request.urgency,
      categoryId: request.category_id,
    });
  }, [request, reset]);

  const values = watch();
  const selectedCategory = categories.data?.find((c) => c.id === values.categoryId) ?? null;

  const mutation = useMutation({
    mutationFn: (data: EditOutput) =>
      updateRequest(id!, {
        title: data.title,
        description: data.description || null,
        price: data.price,
        currency: data.currency,
        reason: data.reason,
        currentAlternative: data.currentAlternative || null,
        urgency: data.urgency,
        categoryId: data.categoryId ?? null,
      }),
    onSuccess: () => {
      haptics.success();
      void queryClient.invalidateQueries({ queryKey: qk.requests.detail(id!) });
      void queryClient.invalidateQueries({ queryKey: qk.requests.all });
      router.back();
    },
    onError: (error) => {
      haptics.error();
      setFormError(describeError(error, 'We could not save your changes.'));
    },
  });

  const onSubmit = handleSubmit((data) => {
    setFormError(null);
    mutation.mutate(data);
  });

  if (isLoading) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Edit request" />
        <LoadingState />
      </Screen>
    );
  }

  if (!request) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Edit request" />
        <EmptyState emoji="🔍" title="That request is not available" />
      </Screen>
    );
  }

  if (viewerId !== request.author_id) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Edit request" />
        <EmptyState
          emoji="🔒"
          title="This is not yours to edit"
          message="Only the person who posted a request can change it."
          actionLabel="Go back"
          onAction={() => router.back()}
        />
      </Screen>
    );
  }

  const selectedCurrency = CURRENCIES.find((c) => c.code === values.currency);

  return (
    <Screen scroll keyboardAvoiding padded={false}>
      <ScreenHeader title="Edit request" emoji="✏️" />

      <View style={{ paddingHorizontal: theme.spacing.md, gap: theme.spacing.md }}>
        {formError ? <Banner tone="danger" emoji="⚠️" title={formError} /> : null}

        {request.buy_votes + request.wait_votes > 0 ? (
          <Banner
            tone="warning"
            emoji="🗳️"
            title="People have already voted"
            message="Keep your edits to corrections. Changing what you are asking about makes existing votes meaningless."
          />
        ) : null}

        <Controller
          control={control}
          name="title"
          render={({ field: { onChange, onBlur, value } }) => (
            <Input
              label="What is it?"
              icon={Tag}
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              error={errors.title?.message}
              maxLength={120}
            />
          )}
        />

        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 2 }}>
            <Controller
              control={control}
              name="price"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  label="Price"
                  prefix={selectedCurrency?.symbol}
                  keyboardType="decimal-pad"
                  value={String(value ?? '')}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.price?.message}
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

        <SelectField
          label="Category"
          placeholder="Pick a category"
          emoji={selectedCategory?.emoji}
          value={selectedCategory?.name ?? null}
          onPress={() => setSheet('category')}
        />

        <Controller
          control={control}
          name="reason"
          render={({ field: { onChange, onBlur, value } }) => (
            <Input
              label="Why do you want it?"
              multiline
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              error={errors.reason?.message}
              maxLength={1000}
              showCounter
            />
          )}
        />

        <Controller
          control={control}
          name="description"
          render={({ field: { onChange, onBlur, value } }) => (
            <Input
              label="Description"
              multiline
              value={value ?? ''}
              onChangeText={onChange}
              onBlur={onBlur}
              error={errors.description?.message}
              maxLength={4000}
            />
          )}
        />

        <Controller
          control={control}
          name="currentAlternative"
          render={({ field: { onChange, onBlur, value } }) => (
            <Input
              label="What are you using now?"
              value={value ?? ''}
              onChangeText={onChange}
              onBlur={onBlur}
            />
          )}
        />

        <View style={{ gap: 6 }}>
          <Text variant="subhead" tone="secondary">
            Urgency
          </Text>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {URGENCY_OPTIONS.map((option) => (
              <Button
                key={option.value}
                label={`${option.emoji} ${option.label}`}
                size="sm"
                variant={values.urgency === option.value ? 'primary' : 'outline'}
                onPress={() => setValue('urgency', option.value)}
              />
            ))}
          </View>
        </View>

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
    </Screen>
  );
}
