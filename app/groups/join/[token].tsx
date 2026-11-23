import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { Button, EmptyState, LoadingState, Screen, ScreenHeader } from '@/components/ui';
import { acceptInvitation } from '@/services/groups';
import { useAuthStore } from '@/store/auth';
import { describeError } from '@/utils/errors';
import { haptics } from '@/utils/haptics';

/**
 * Deep-link target for a group invite link.
 *
 * Redeeming happens through accept_group_invitation(), which validates
 * the token, its expiry and its use count server-side. The screen's job
 * is only to report the outcome.
 */
export default function JoinGroupScreen() {
  const params = useLocalSearchParams<{ token?: string }>();
  const token = typeof params.token === 'string' ? params.token : undefined;

  const status = useAuthStore((s) => s.status);
  const initialised = useAuthStore((s) => s.initialised);

  const [state, setState] = useState<'idle' | 'working' | 'done' | 'failed'>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const attempted = useRef(false);

  useEffect(() => {
    if (!token || !initialised || attempted.current) return;

    if (status === 'signedOut') {
      // Remember where we were so the invite is redeemed after sign-in.
      useAuthStore.getState().setPendingRedirect(`/groups/join/${token}`);
      router.replace('/(auth)/sign-in');
      return;
    }

    if (status !== 'signedIn') return;

    attempted.current = true;

    acceptInvitation(token)
      .then((group) => {
        haptics.success();
        setState('done');
        router.replace(`/groups/${group.id}`);
      })
      .catch((error) => {
        haptics.error();
        setState('failed');
        setMessage(describeError(error, 'That invitation could not be used.'));
      });
  }, [token, status, initialised]);

  if (!token) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Join a group" emoji="🔗" />
        <EmptyState
          emoji="🔗"
          title="That link is incomplete"
          message="Ask whoever invited you to send it again."
          actionLabel="Go to groups"
          onAction={() => router.replace('/(tabs)/groups')}
        />
      </Screen>
    );
  }

  if (state === 'failed') {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Join a group" emoji="🔗" />
        <EmptyState
          emoji="😕"
          title="This invitation did not work"
          message={message ?? 'It may have expired, been revoked, or already been used.'}
        >
          <View style={{ width: '100%', gap: 10, marginTop: 16 }}>
            <Button
              label="Go to my groups"
              fullWidth
              onPress={() => router.replace('/(tabs)/groups')}
            />
          </View>
        </EmptyState>
      </Screen>
    );
  }

  return (
    <Screen padded={false}>
      <ScreenHeader title="Joining…" emoji="🔗" showBack={false} />
      <LoadingState label="Checking your invitation…" />
    </Screen>
  );
}
