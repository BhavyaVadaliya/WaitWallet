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
        numColumns={2}
        columnWrapperStyle={{ gap: 12 }}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.md,
          paddingBottom: theme.spacing.xxl,
          gap: 12,
        }}
        ListEmptyComponent={
          <EmptyState
            emoji="🗂️"
            title="No categories yet"
            message="An administrator has not set any up."
            compact
          />
        }
        renderItem={({ item, index }) => {
          const colors = [
            '#6366F1', // Iris
            '#F43F5E', // Coral
            '#0EA5E9', // Sky Blue
            '#F59E0B', // Amber
            '#10B981', // Emerald
            '#8B5CF6', // Violet
            '#EC4899', // Pink
            '#3B82F6', // Blue
          ];
          const tileBg = item.color || colors[index % colors.length];

          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Browse ${item.name}`}
              onPress={() =>
                router.push({ pathname: '/trending', params: { categoryId: item.id } })
              }
              style={({ pressed }) => [
                styles.tile,
                {
                  backgroundColor: tileBg,
                  borderRadius: 20,
                  opacity: pressed ? 0.88 : 1,
                },
                theme.shadow(1),
              ]}
            >
              <Text style={{ fontSize: 36, marginBottom: 6 }}>{item.emoji}</Text>
              <Text variant="headline" color="#FFFFFF" align="center">
                {item.name}
              </Text>
            </Pressable>
          );
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    height: 120,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
});
