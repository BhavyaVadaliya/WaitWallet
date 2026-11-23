import React from 'react';
import { router } from 'expo-router';

import { EmptyState, Screen, ScreenHeader } from '@/components/ui';

export default function NotFoundScreen() {
  return (
    <Screen padded={false}>
      <ScreenHeader title="Lost" emoji="🧭" />
      <EmptyState
        emoji="🧭"
        title="There is nothing here"
        message="That link does not point anywhere in WaitWallet. It may be old, or mistyped."
        actionLabel="Go to the feed"
        onAction={() => router.replace('/(tabs)')}
      />
    </Screen>
  );
}
