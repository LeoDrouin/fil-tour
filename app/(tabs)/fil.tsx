import React, { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { router, type Href } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { stagger } from '@/design/motion';
import { maxFontScale, type } from '@/design/typography';
import { Fil } from '@/fil/Fil';
import { FilBubble } from '@/fil/FilBubble';
import { useBrief } from '@/hooks/useReadings';
import { useHistoryStore } from '@/state/historyStore';
import { saveDraft, sendToFil } from '@/features/ask/askEngine';
import { useFeatureAccess } from '@/features/plans/PlanGate';
import { PlanBadge } from '@/features/plans/PlanBadge';
import { relativeTime } from '@/utils/time';
import { truncate } from '@/domain/text';
import { Icon, type IconName } from '@/ui/Icon';
import { IconButton } from '@/ui/IconButton';
import { MicButton } from '@/ui/MicButton';
import { Pressable } from '@/ui/Pressable';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Text } from '@/ui/Text';
import { t, type Key } from '@/i18n';

interface Tool {
  key: string;
  title: Key;
  body: Key;
  icon: IconName;
  tint: string;
  href: Href;
  /** Reserved to a plan: its badge on the tile. */
  plan?: 'gold' | 'vip';
}

const TOOLS: Tool[] = [
  { key: 'analyze', title: 'hub.tool.analyze', body: 'hub.tool.analyzeBody', icon: 'image', tint: colors.primary, href: { pathname: '/import', params: { mode: 'screenshot' } } },
  { key: 'reply', title: 'hub.tool.reply', body: 'hub.tool.replyBody', icon: 'edit-3', tint: colors.accent, href: '/reply' },
  { key: 'openers', title: 'hub.tool.openers', body: 'hub.tool.openersBody', icon: 'send', tint: colors.positive, href: '/openers' },
  { key: 'profile', title: 'hub.tool.profile', body: 'hub.tool.profileBody', icon: 'user-check', tint: '#8FC3FF', href: '/profile-review' },
  { key: 'date', title: 'hub.tool.date', body: 'hub.tool.dateBody', icon: 'calendar', tint: colors.warning, href: '/date/plan' },
  { key: 'decode', title: 'radar.tool.decode', body: 'radar.tool.decodeBody', icon: 'search', tint: '#8FC3FF', href: '/decode' },
  { key: 'practice', title: 'radar.tool.practice', body: 'radar.tool.practiceBody', icon: 'play-circle', tint: colors.accent, href: '/practice', plan: 'gold' },
  { key: 'bio', title: 'hub.tool.bio', body: 'hub.tool.bioBody', icon: 'feather', tint: '#8FC3FF', href: '/bio', plan: 'gold' },
  { key: 'polls', title: 'poll.mine', body: 'poll.rowHint', icon: 'bar-chart-2', tint: colors.primary, href: '/polls' },
  { key: 'photos', title: 'hub.tool.photos', body: 'hub.tool.photosBody', icon: 'camera', tint: colors.gold, href: '/photos', plan: 'vip' },
];

export default function FilHub(): React.ReactElement {
  const { presence } = useBrief();
  const entries = useHistoryStore((s) => s.entries);
  const [q, setQ] = useState('');

  const access = useFeatureAccess('ask');

  const ask = () => {
    const text = q.trim();
    setQ('');
    // Sent from here rather than through the URL: a URL parameter would be sent
    // again if Android rebuilds the screen after the app was in the background.
    if (text && access !== 'blocked') sendToFil(null, text, { now: true });
    // Not in the plan: the question waits as the chat's draft instead of being lost.
    else if (text) saveDraft(null, text);
    router.push('/ask');
  };

  return (
    <Screen tab navTitle={t('hub.nav')} testID="screen-fil" actions={<IconButton icon="clock" label={t('hub.history')} variant="filled" onPress={() => router.push('/history')} />}>
      <View style={styles.hero}>
        <Fil mood={presence.mood} size={120} onPress={() => router.push('/ask')} />
        <FilBubble text={presence.line} tail="none" />
      </View>

      {access === 'blocked' ? (
        // Not in the plan: say so before anything is typed, and open the explanation on tap.
        <Pressable testID="hub-ask-locked" onPress={() => router.push('/ask')} accessibilityRole="button" accessibilityLabel={t('hub.askLockedA11y')} style={styles.ask}>
          <Icon name="lock" size={16} color="textTertiary" />
          <Text variant="body" color="textTertiary" numberOfLines={1} style={styles.flex}>
            {t('hub.askPlaceholder')}
          </Text>
          <PlanBadge plan="gold" size="sm" />
        </Pressable>
      ) : (
      <View style={styles.ask}>
        <TextInput
          testID="hub-ask"
          value={q}
          onChangeText={setQ}
          placeholder={t('hub.askPlaceholder')}
          placeholderTextColor={colors.textTertiary}
          selectionColor={colors.primary}
          returnKeyType="send"
          onSubmitEditing={ask}
          maxFontSizeMultiplier={maxFontScale}
          accessibilityLabel={t('hub.askA11y')}
          style={styles.askInput}
        />
        <MicButton testID="hub-mic" value={q} onChange={setQ} />
        <IconButton icon="arrow-up" label={t('hub.ask')} variant="filled" tint={colors.primary} onPress={ask} />
      </View>
      )}

      <Section title={t('hub.tools')}>
        <View style={styles.grid}>
          {TOOLS.map((tool, i) => (
            <Animated.View key={tool.key} entering={FadeInDown.delay(i * stagger).duration(300)} style={styles.cell}>
              <Pressable testID={`tool-${tool.key}`} depth="normal" onPress={() => router.push(tool.href)} accessibilityLabel={`${t(tool.title)}. ${t(tool.body)}`} style={styles.tool}>
                <View style={styles.toolHead}>
                  <View style={[styles.toolIcon, { backgroundColor: `${tool.tint}1F` }]}>
                    <Icon name={tool.icon} size={20} tint={tool.tint} />
                  </View>
                  {tool.plan ? <PlanBadge plan={tool.plan} /> : null}
                </View>
                <Text variant="subheading">{t(tool.title)}</Text>
                <Text variant="caption" color="textSecondary" numberOfLines={2}>
                  {t(tool.body)}
                </Text>
              </Pressable>
            </Animated.View>
          ))}
        </View>
      </Section>

      {entries.length > 0 ? (
        <Section title={t('hub.recently')} action={{ label: t('hub.allHistory'), onPress: () => router.push('/history') }}>
          {entries.slice(0, 3).map((e) => (
            <View key={e.id} style={styles.recent}>
              <Text variant="smallStrong">{e.title}</Text>
              <Text variant="small" color="textSecondary" numberOfLines={1}>
                {truncate(e.texts[0] ?? '', 80)}
              </Text>
              <Text variant="caption" color="textTertiary">
                {relativeTime(e.createdAt)}
              </Text>
            </View>
          ))}
        </Section>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: space.md },
  ask: { flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: colors.surface, borderRadius: radius.full, paddingLeft: space.lg, paddingRight: space.xs, borderWidth: 1, borderColor: colors.borderStrong, minHeight: 54 },
  askInput: { ...type.body, flex: 1, color: colors.textPrimary, paddingVertical: space.sm },
  flex: { flex: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  cell: { width: '47.5%', flexGrow: 1 },
  tool: { padding: space.lg, gap: space.xs, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, minHeight: 138 },
  toolHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: space.sm, marginBottom: space.sm },
  toolIcon: { width: 40, height: 40, borderRadius: radius.sm + 2, alignItems: 'center', justifyContent: 'center' },
  recent: { gap: 2, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
});
