import React from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { EmptyState, ErrorState, Screen, ScreenHeader, Skeleton, Text } from '@/components/ui';
import { useCategories } from '@/features/requests/hooks';
import { useTheme } from '@/theme';
import { describeError } from '@/utils/errors';

export default function CategoriesScreen() {
  const theme = useTheme();
  const { data, isLoading, isError, error, refetch } = useCategories();

  if (isLoading) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Categories" emoji="🗂️" />
        <View style={{ paddingHorizontal: theme.spacing.md, gap: theme.spacing.sm }}>
          {[0, 1, 2, 3, 4, 5].map((key) => (
            <Skeleton key={key} height={68} radius={theme.radius.lg} />
          ))}
        </View>
      </Screen>
    );
  }

  if (isError) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Categories" emoji="🗂️" />
        <ErrorState
          message={describeError(error, 'We could not load the categories.')}
          onRetry={() => void refetch()}
        />
      </Screen>
    );
  }

  return (
    <Screen padded={false}>
      <ScreenHeader title="Categories" emoji="🗂️" subtitle="Browse what people are deciding on" />

      <FlatList
        data={data ?? []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.md,
          paddingBottom: theme.spacing.xxl,
          gap: theme.spacing.sm,
        }}
        ListEmptyComponent={
          <EmptyState
            emoji="🗂️"
            title="No categories yet"
            message="An administrator has not set any up."
            compact
          />
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Browse ${item.name}`}
            onPress={() => router.push({ pathname: '/trending', params: { categoryId: item.id } })}
            style={({ pressed }) => [
              styles.row,
              {
                backgroundColor: pressed ? theme.colors.surfaceMuted : theme.colors.surface,
                borderRadius: theme.radius.lg,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <View
              style={[
                styles.emojiTile,
                {
                  backgroundColor: item.color ? `${item.color}22` : theme.colors.primarySoft,
                  borderRadius: theme.radius.md,
                },
              ]}
            >
              <Text style={{ fontSize: 24 }}>{item.emoji}</Text>
            </View>
            <Text variant="bodyStrong" style={{ flex: 1 }}>
              {item.name}
            </Text>
            <Text variant="headline" tone="tertiary">
              ›
            </Text>
          </Pressable>
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 12,
    borderWidth: 1,
  },
  emojiTile: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
