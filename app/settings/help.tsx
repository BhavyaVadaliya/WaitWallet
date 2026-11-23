import React, { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import { ChevronDown, ChevronRight } from 'lucide-react-native';

import { Banner, Button, Card, Screen, ScreenHeader, Section, Text } from '@/components/ui';
import { appConfig } from '@/constants/config';
import { useTheme } from '@/theme';

const FAQS = [
  {
    q: 'Is WaitWallet a wallet or a banking app?',
    a: 'No. Despite the name, WaitWallet never touches money. It is a place to ask other people whether you should buy something. It has no access to any bank, card or payment account, and it cannot move funds.',
  },
  {
    q: 'What is blind voting?',
    a: 'With blind voting on, people must cast their vote before they see how everyone else voted. It stops the crowd following itself, which usually produces more honest advice.',
  },
  {
    q: 'Can I change my vote?',
    a: 'Yes, until voting closes. Your new vote replaces the old one — you never count twice. You can also remove your vote entirely.',
  },
  {
    q: 'Why can I not vote on my own request?',
    a: 'Because it would not tell you anything. The database refuses it outright, so no version of the app can work around it.',
  },
  {
    q: 'Are the "estimated savings" real savings?',
    a: 'No, and we are careful never to call them that. It is the listed price of things you told us you decided to skip. You may have bought something cheaper instead, or bought it later. Treat it as a direction of travel, not an accounting figure.',
  },
  {
    q: 'Who can see my requests?',
    a: 'Whoever you chose when you posted: everyone, only your followers, or only one private group. Private group requests are enforced by database policy, not just hidden in the app.',
  },
  {
    q: 'How do the price game prices work?',
    a: 'They are editorial reference values picked to make the game playable. They are not scraped, not live, and should never be used to judge a real purchase.',
  },
  {
    q: 'Is the purchase advisor financial advice?',
    a: 'No. It is a transparent rule-based scorer that runs on your device, with no AI service behind it. It does not know your income, debts or circumstances. For decisions that matter financially, speak to a qualified adviser.',
  },
  {
    q: 'How do I delete my account?',
    a: 'Settings → Danger zone → Delete my account. It removes your profile, requests, votes, comments and everything else permanently. There is no undo.',
  },
];

export default function HelpScreen() {
  const theme = useTheme();
  const [open, setOpen] = useState<number | null>(null);
  const version = Constants.expoConfig?.version ?? '1.0.0';

  return (
    <Screen scroll padded={false}>
      <ScreenHeader title="Help and support" emoji="💬" />

      <View style={{ paddingHorizontal: theme.spacing.md, gap: theme.spacing.lg }}>
        <Banner
          tone="success"
          emoji="💚"
          title="Think twice. Buy once."
          message="WaitWallet exists to put a pause between wanting something and buying it."
        />

        <Section title="Common questions" emoji="❓">
          <Card padded={false} style={{ paddingVertical: 4 }}>
            {FAQS.map((faq, index) => {
              const expanded = open === index;
              return (
                <Pressable
                  key={faq.q}
                  accessibilityRole="button"
                  accessibilityState={{ expanded }}
                  accessibilityLabel={faq.q}
                  onPress={() => setOpen(expanded ? null : index)}
                  style={({ pressed }) => [
                    styles.faqRow,
                    { backgroundColor: pressed ? theme.colors.surfaceMuted : 'transparent' },
                  ]}
                >
                  <View style={styles.faqHeader}>
                    <Text variant="bodyStrong" style={{ flex: 1 }}>
                      {faq.q}
                    </Text>
                    {expanded ? (
                      <ChevronDown size={18} color={theme.colors.textTertiary} />
                    ) : (
                      <ChevronRight size={18} color={theme.colors.textTertiary} />
                    )}
                  </View>
                  {expanded ? (
                    <Text variant="callout" tone="secondary" style={{ marginTop: 8 }}>
                      {faq.a}
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </Card>
        </Section>

        <Section title="Still stuck?" emoji="📮">
          <Card style={{ gap: theme.spacing.ms }}>
            <Text variant="callout" tone="secondary">
              Send us a message and include what you were doing when it went wrong.
            </Text>
            <Button
              label="Email support"
              variant="secondary"
              fullWidth
              onPress={() => {
                void Linking.openURL(
                  `mailto:${appConfig.supportEmail}?subject=${encodeURIComponent(
                    `WaitWallet ${version} support`,
                  )}`,
                ).catch(() => {});
              }}
            />
            <Text variant="caption" tone="tertiary" align="center">
              {appConfig.supportEmail}
            </Text>
          </Card>
        </Section>

        <Section title="Safety" emoji="🛡️">
          <Card style={{ gap: theme.spacing.ms }}>
            <Text variant="callout" tone="secondary">
              If someone is harassing you, block them from their profile. If a post breaks the
              rules, report it — reports are private and go to a moderator.
            </Text>
            <Button
              label="Manage blocked users"
              variant="outline"
              fullWidth
              onPress={() => router.push('/settings/blocked')}
            />
          </Card>
        </Section>

        <Text variant="caption" tone="tertiary" align="center">
          {appConfig.name} {version}
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  faqRow: { paddingHorizontal: 14, paddingVertical: 14 },
  faqHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
