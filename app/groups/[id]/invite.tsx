import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Copy, Link2, Search, UserPlus } from 'lucide-react-native';

import { Avatar, Banner, Button, Card, Input, Screen, ScreenHeader, Text } from '@/components/ui';
import { qk } from '@/lib/query-keys';
import { storageUrl } from '@/lib/supabase';
import { createInvitation, fetchGroup, invitationLink } from '@/services/groups';
import { searchProfiles } from '@/services/social';
import { useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import { describeError } from '@/utils/errors';
import { haptics } from '@/utils/haptics';

export default function InviteToGroupScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ id?: string }>();
  const groupId = typeof params.id === 'string' ? params.id : undefined;
  const userId = useUserId();

  const [term, setTerm] = useState('');
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const group = useQuery({
    queryKey: qk.groups.detail(groupId ?? 'none'),
    queryFn: () => fetchGroup(groupId!, userId),
    enabled: Boolean(groupId),
  });

  const people = useQuery({
    queryKey: ['search', 'people', term],
    queryFn: () => searchProfiles(term),
    enabled: term.trim().length >= 2,
  });

  const inviteDirect = useMutation({
    mutationFn: (inviteeId: string) =>
      createInvitation({ groupId: groupId!, inviteeId, maxUses: 1 }),
    onSuccess: () => {
      haptics.success();
      Alert.alert('Invitation sent', 'They will see it in their notifications.');
      setTerm('');
    },
    onError: (err) => {
      haptics.error();
      setError(describeError(err, 'We could not send that invitation.'));
    },
  });

  /**
   * A shareable link carries a bearer token: anyone holding it can join
   * until it expires or hits its use limit. That is why the limits are
   * explicit rather than unlimited by default.
   */
  const makeLink = useMutation({
    mutationFn: () =>
      createInvitation({ groupId: groupId!, inviteeId: null, maxUses: 20, validDays: 14 }),
    onSuccess: (invitation) => {
      haptics.success();
      setLink(invitationLink(invitation.token));
      setCopied(false);
    },
    onError: (err) => {
      haptics.error();
      setError(describeError(err, 'We could not create an invite link.'));
    },
  });

  const copy = async () => {
    if (!link) return;
    await Clipboard.setStringAsync(link);
    setCopied(true);
    haptics.success();
  };

  return (
    <Screen scroll keyboardAvoiding padded={false}>
      <ScreenHeader title="Invite people" emoji="✉️" subtitle={group.data?.name} />

      <View style={{ paddingHorizontal: theme.spacing.md, gap: theme.spacing.md }}>
        {error ? <Banner tone="danger" emoji="⚠️" title={error} /> : null}

        <Card style={{ gap: theme.spacing.ms }}>
          <Text variant="headline">🔗 Share a link</Text>
          <Text variant="subhead" tone="secondary">
            Anyone with this link can join, up to 20 people. It expires in 14 days.
          </Text>

          {link ? (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Copy the invite link"
                onPress={() => void copy()}
                style={[
                  styles.linkBox,
                  {
                    backgroundColor: theme.colors.surfaceMuted,
                    borderRadius: theme.radius.md,
                  },
                ]}
              >
                <Link2 size={16} color={theme.colors.textTertiary} />
                <Text variant="caption" tone="secondary" numberOfLines={1} style={{ flex: 1 }}>
                  {link}
                </Text>
                <Copy size={16} color={theme.colors.primary} />
              </Pressable>
              <Text
                variant="caption"
                color={copied ? theme.colors.primary : theme.colors.textTertiary}
              >
                {copied ? '✅ Copied to your clipboard' : 'Tap to copy'}
              </Text>
            </>
          ) : (
            <Button
              label="Create an invite link"
              variant="secondary"
              icon={Link2}
              fullWidth
              loading={makeLink.isPending}
              onPress={() => makeLink.mutate()}
            />
          )}
        </Card>

        <Card style={{ gap: theme.spacing.ms }}>
          <Text variant="headline">👤 Invite someone directly</Text>
          <Input
            placeholder="Search by name or username"
            icon={Search}
            value={term}
            onChangeText={setTerm}
            autoCapitalize="none"
            autoCorrect={false}
          />

          {term.trim().length >= 2 ? (
            people.isLoading ? (
              <Text variant="subhead" tone="secondary">
                Searching…
              </Text>
            ) : (people.data?.length ?? 0) === 0 ? (
              <Text variant="subhead" tone="secondary">
                Nobody matches that.
              </Text>
            ) : (
              <View style={{ gap: theme.spacing.sm }}>
                {people.data!.map((person) => (
                  <View key={person.id} style={styles.personRow}>
                    <Avatar
                      uri={storageUrl('avatars', person.avatar_url)}
                      name={person.display_name ?? person.username}
                      size={36}
                    />
                    <View style={{ flex: 1 }}>
                      <Text variant="subhead" numberOfLines={1}>
                        {person.display_name || person.username}
                      </Text>
                      <Text variant="caption" tone="tertiary">
                        @{person.username}
                      </Text>
                    </View>
                    <Button
                      label="Invite"
                      size="sm"
                      icon={UserPlus}
                      loading={inviteDirect.isPending && inviteDirect.variables === person.id}
                      onPress={() => inviteDirect.mutate(person.id)}
                    />
                  </View>
                ))}
              </View>
            )
          ) : (
            <Text variant="caption" tone="tertiary">
              Type at least two characters to search.
            </Text>
          )}
        </Card>

        <Button label="Done" variant="ghost" fullWidth onPress={() => router.back()} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  linkBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
  },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
