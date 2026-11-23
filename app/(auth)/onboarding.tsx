import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { Button, Card, Text } from '@/components/ui';
import { updateProfile } from '@/services/social';
import { useAuthStore } from '@/store/auth';
import { useTheme } from '@/theme';

/**
 * Three onboarding slides.
 *
 * Kept as one route with local step state rather than three routes: it
 * makes the progress dots trivial and means the back gesture leaves
 * onboarding entirely rather than stepping back one slide at a time.
 */
const SLIDES = [
  {
    emoji: '🛍️',
    title: "Post what you're tempted to buy",
    body: 'Post the product, the price and why you want it. Pictures help people give you a real opinion.',
  },
  {
    emoji: '🤔',
    title: 'Friends & community vote BUY or WAIT',
    body: 'Friends and strangers vote BUY or WAIT, and tell you why. Turn on blind voting to keep opinions honest.',
  },
  {
    emoji: '💚',
    title: 'You make the final call',
    body: 'Nobody spends your money but you. Record what you decided and watch the habit build over time.',
  },
];

export default function OnboardingScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(0);
  const [finishing, setFinishing] = useState(false);

  const profile = useAuthStore((s) => s.profile);
  const setProfile = useAuthStore((s) => s.setProfile);

  const slide = SLIDES[step]!;
  const isLast = step === SLIDES.length - 1;

  const finish = async () => {
    setFinishing(true);
    try {
      if (profile) {
        const updated = await updateProfile(profile.id, { onboarding_done: true });
        setProfile(updated);
      }
    } catch {
      // Not being able to persist the flag should not trap the user in
      // onboarding; they can always continue.
    } finally {
      setFinishing(false);
      // A deep link that waited for sign-in (an invite, say) runs now
      // that onboarding is out of the way.
      const next = useAuthStore.getState().consumePendingRedirect();
      router.replace((next ?? '/(tabs)') as never);
    }
  };

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: theme.colors.background,
          paddingTop: insets.top + theme.spacing.lg,
          paddingBottom: insets.bottom + theme.spacing.lg,
        },
      ]}
    >
      <View style={styles.skipRow}>
        {!isLast ? (
          <Button label="Skip" variant="ghost" size="sm" onPress={finish} />
        ) : (
          <View style={{ height: 38 }} />
        )}
      </View>

      <View style={styles.body}>
        <View
          style={[
            styles.emojiCircle,
            { backgroundColor: theme.colors.primarySoft, borderColor: theme.colors.border },
            theme.shadow(1),
          ]}
        >
          <Text style={styles.emoji}>{slide.emoji}</Text>
        </View>

        <Text variant="title1" align="center" style={styles.titleText}>
          {slide.title}
        </Text>
        <Text variant="body" tone="secondary" align="center" style={styles.bodyText}>
          {slide.body}
        </Text>

        {step === 1 ? (
          <Card
            elevation={1}
            style={{
              width: '100%',
              maxWidth: 260,
              padding: 12,
              gap: 8,
              marginTop: 12,
              borderRadius: 16,
            }}
          >
            <Text variant="caption" tone="tertiary" align="center" style={{ fontWeight: '600' }}>
              InterePoll Community Preview
            </Text>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text variant="caption" color={theme.colors.buy} style={{ fontWeight: '700' }}>
                BUY 68%
              </Text>
              <Text variant="caption" color={theme.colors.wait} style={{ fontWeight: '700' }}>
                WAIT 32%
              </Text>
            </View>
            <View
              style={{
                height: 6,
                borderRadius: 3,
                backgroundColor: theme.colors.wait,
                overflow: 'hidden',
                flexDirection: 'row',
              }}
            >
              <View style={{ width: '68%', height: '100%', backgroundColor: theme.colors.buy }} />
            </View>
          </Card>
        ) : null}
      </View>

      <View style={{ gap: theme.spacing.lg, paddingHorizontal: theme.spacing.md }}>
        <View style={styles.dots}>
          {SLIDES.map((item, index) => (
            <View
              key={item.title}
              style={{
                width: index === step ? 24 : 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: index === step ? theme.colors.primary : theme.colors.borderStrong,
              }}
            />
          ))}
        </View>

        <Button
          label={isLast ? "Let's go 🎉" : 'Next'}
          size="lg"
          fullWidth
          loading={finishing}
          onPress={() => (isLast ? finish() : setStep((s) => s + 1))}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'space-between' },
  skipRow: { alignItems: 'flex-end', paddingHorizontal: 16 },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, paddingHorizontal: 24 },
  emojiCircle: {
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  emoji: { fontSize: 54, lineHeight: 64 },
  titleText: {
    fontSize: 26,
    fontFamily: 'Manrope_800ExtraBold',
    letterSpacing: -0.5,
  },
  bodyText: {
    maxWidth: 310,
    fontSize: 15,
    lineHeight: 22,
  },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
});
