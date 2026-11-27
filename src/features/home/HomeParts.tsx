import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, toneColor } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { stagger } from '@/design/motion';
import type { BriefItem } from '@/domain/brief';
import type { DatePlan, HelpArea, Person } from '@/domain/types';
import { Avatar } from '@/ui/Avatar';
import { Card } from '@/ui/Card';
import { Icon, type IconName } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { t, type Key } from '@/i18n';
import { useProfileStore } from '@/state/profileStore';

const KIND_ICON: Record<BriefItem['kind'], IconName> = {
  replied: 'corner-up-left',
  date_soon: 'calendar',
  debrief: 'edit-3',
  opportunity: 'heart',
  cooling: 'thermometer',
  quiet: 'moon',
  follow_up: 'send',
  nudge: 'feather',
};

export function NeedsYouList({ items, people }: { items: BriefItem[]; people: Map<string, Person> }): React.ReactElement {
  return (
    <View style={styles.list}>
      {items.map((item, i) => {
        const person = people.get(item.personId);
        const tone = toneColor[item.tone];
        return (
          <Animated.View key={item.id} entering={FadeInDown.delay(i * stagger).duration(320)}>
            <Pressable
              testID={`needs-${item.kind}`}
              depth="subtle"
              onPress={() => router.push({ pathname: '/person/[id]', params: { id: item.personId } })}
              accessibilityLabel={`${item.title}. ${item.subtitle}`}
              style={styles.need}
            >
              {person ? <Avatar name={person.name} photoUri={person.photoUri} hue={person.hue} size={44} /> : null}
              <View style={styles.needText}>
                <Text variant="subheading" numberOfLines={1}>
                  {item.title}
                </Text>
                <View style={styles.needSub}>
                  <Icon name={KIND_ICON[item.kind]} size={13} tint={tone.fg} />
                  <Text variant="small" color="textSecondary" numberOfLines={1} style={styles.flex}>
                    {item.subtitle}
                  </Text>
                </View>
              </View>
              <Icon name="chevron-right" size={18} color="textTertiary" />
            </Pressable>
          </Animated.View>
        );
      })}
    </View>
  );
}

export function NextDateCard({ date, person, label }: { date: DatePlan; person: Person; label: string }): React.ReactElement {
  return (
    <Card
      testID="next-date-card"
      glow={colors.secondarySoft}
      onPress={() => router.push({ pathname: '/date/[id]', params: { id: date.id } })}
      accessibilityLabel={t('home.nextDate.a11y', { name: person.name, when: label })}
    >
      <View style={styles.dateRow}>
        <View style={styles.dateIcon}>
          <Icon name="calendar" size={20} color="secondary" />
        </View>
        <View style={styles.flex}>
          <Text variant="metadata" color="secondary">
            {t('home.nextDate')}
          </Text>
          <Text variant="heading">
            {person.name} · {label}
          </Text>
          <Text variant="small" color="textSecondary" numberOfLines={1}>
            {[date.activity, date.place].filter(Boolean).join(' · ') || t('home.nextDate.empty')}
          </Text>
        </View>
        <Avatar name={person.name} photoUri={person.photoUri} hue={person.hue} size={44} />
      </View>
    </Card>
  );
}

interface Tool {
  key: string;
  icon: IconName;
  label: Key;
  tint: string;
  href: Href;
}

const TOOLS: Tool[] = [
  { key: 'paste', icon: 'clipboard', label: 'home.tool.paste', tint: colors.secondary, href: { pathname: '/import', params: { mode: 'paste' } } },
  { key: 'reply', icon: 'corner-up-left', label: 'home.tool.reply', tint: colors.accent, href: '/reply' },
  { key: 'improve', icon: 'sliders', label: 'home.tool.improve', tint: colors.primary, href: { pathname: '/reply', params: { mode: 'improve' } } },
  { key: 'openers', icon: 'send', label: 'home.tool.openers', tint: colors.positive, href: '/openers' },
  { key: 'profile', icon: 'user-check', label: 'home.tool.profile', tint: '#8FC3FF', href: '/profile-review' },
  { key: 'date', icon: 'calendar', label: 'home.tool.date', tint: colors.gold, href: '/date/plan' },
];

/** Which tool each onboarding "help me with" choice brings to the front. */
const FIRST_FOR: Partial<Record<HelpArea, string>> = {
  replies: 'reply',
  reading: 'paste',
  ghosting: 'paste',
  openers: 'openers',
  profile: 'profile',
  dates: 'date',
  confidence: 'improve',
};

function useTools(): Tool[] {
  const helpWith = useProfileStore((s) => s.profile.helpWith);
  const first = new Set(helpWith.map((h) => FIRST_FOR[h]).filter(Boolean));
  return [...TOOLS.filter((x) => first.has(x.key)), ...TOOLS.filter((x) => !first.has(x.key))];
}

/** Every way to start: the screenshot reader up front, then each tool one tap away. */
export function ActionHub(): React.ReactElement {
  const tools = useTools();
  return (
    <View style={styles.hub}>
      <Pressable
        testID="capture-screenshot"
        depth="subtle"
        haptic="press"
        onPress={() => router.push({ pathname: '/import', params: { mode: 'screenshot' } })}
        accessibilityLabel={t('home.capture.a11y')}
        accessibilityHint={t('home.capture.hint')}
        style={styles.heroWrap}
      >
        <LinearGradient colors={[colors.primaryStrong, '#C25BD9', colors.accent]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <View style={styles.heroIcon}>
            <Icon name="image" size={22} tint={colors.primaryStrong} />
          </View>
          <View style={styles.heroText}>
            <Text variant="heading" tint="#FFFFFF">
              {t('home.hero.title')}
            </Text>
            <Text variant="small" tint="rgba(255,255,255,0.86)">
              {t('home.hero.body')}
            </Text>
          </View>
          <View style={styles.heroCta}>
            <Text variant="label" tint={colors.primaryStrong}>
              {t('home.hero.cta')}
            </Text>
            <Icon name="arrow-right" size={15} tint={colors.primaryStrong} />
          </View>
        </LinearGradient>
      </Pressable>

      <View style={styles.grid}>
        {tools.map((tool, i) => (
          <Animated.View key={tool.key} entering={FadeInDown.delay(i * stagger).duration(320)} style={styles.tileWrap}>
            <Pressable testID={`tool-${tool.key}`} depth="subtle" onPress={() => router.push(tool.href)} accessibilityLabel={t(tool.label)} style={styles.tile}>
              <View style={[styles.tileIcon, { backgroundColor: `${tool.tint}22` }]}>
                <Icon name={tool.icon} size={19} tint={tool.tint} />
              </View>
              <Text variant="label" numberOfLines={2}>
                {t(tool.label)}
              </Text>
            </Pressable>
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hub: { gap: space.md },
  heroWrap: { borderRadius: radius.lg, overflow: 'hidden' },
  hero: { padding: space.xl, gap: space.md, minHeight: 168 },
  heroIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  heroText: { gap: space.xs },
  heroCta: { flexDirection: 'row', alignItems: 'center', gap: space.xs, alignSelf: 'flex-start', backgroundColor: '#FFFFFF', paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.full },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  tileWrap: { flexBasis: '30%', flexGrow: 1 },
  tile: { gap: space.sm, padding: space.md, minHeight: 104, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  tileIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  list: { gap: space.xs },
  need: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm + 2 },
  needText: { flex: 1, gap: 2 },
  needSub: { flexDirection: 'row', alignItems: 'center', gap: space.xs + 2 },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  dateIcon: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.secondarySoft, alignItems: 'center', justifyContent: 'center' },
});
