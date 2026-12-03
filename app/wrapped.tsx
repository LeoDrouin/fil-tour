import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { colors } from '@/design/colors';
import { fonts } from '@/design/typography';
import { radius, space } from '@/design/layout';
import { buildWrapped, wrappedMonths, wrappedShareText } from '@/domain/wrapped';
import { EmptyState } from '@/fil/States';
import { Fil } from '@/fil/Fil';
import { useAIActivity } from '@/hooks/useReadings';
import { useNow } from '@/hooks/useNow';
import { shareText } from '@/services/share';
import { useDatesStore } from '@/state/datesStore';
import { usePeopleStore } from '@/state/peopleStore';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { t, tn } from '@/i18n';
import { goBack } from '@/utils/nav';

function Stat({ value, label, testID }: { value: string; label: string; testID?: string }): React.ReactElement {
  return (
    <View style={styles.stat} testID={testID} accessible accessibilityLabel={`${value} ${label}`}>
      <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
        {value}
      </Text>
      <Text variant="caption" tint="rgba(255,255,255,0.8)" numberOfLines={2}>
        {label}
      </Text>
    </View>
  );
}

export default function WrappedScreen(): React.ReactElement {
  const people = usePeopleStore((s) => s.people);
  const dates = useDatesStore((s) => s.dates);
  const ai = useAIActivity();
  const now = useNow();
  const months = useMemo(() => wrappedMonths(people, dates, now), [people, dates, now]);
  const [index, setIndex] = useState(0);
  const at = Math.min(index, months.length - 1);
  const month = months[at] ?? months[0] ?? now;
  const w = useMemo(() => buildWrapped(people, dates, ai, month), [people, dates, ai, month]);

  return (
    <Screen
      back
      onBack={() => goBack('/radar')}
      title={t('wrapped.title')}
      subtitle={t('wrapped.subtitle')}
      testID="screen-wrapped"
      footer={w.hasData ? <Button testID="wrapped-share" label={t('wrapped.share')} icon="share-2" size="lg" full onPress={() => void shareText(wrappedShareText(w))} /> : undefined}
    >
      <View style={styles.switcher}>
        <IconButton testID="wrapped-prev" icon="chevron-left" label={t('wrapped.prev')} variant="filled" disabled={at >= months.length - 1} onPress={() => setIndex(at + 1)} />
        <Text variant="subheading" align="center" style={styles.flex} testID="wrapped-month" accessibilityRole="header">
          {w.label}
        </Text>
        <IconButton testID="wrapped-next" icon="chevron-right" label={t('wrapped.next')} variant="filled" disabled={at === 0} onPress={() => setIndex(at - 1)} />
      </View>

      {!w.hasData ? (
        <EmptyState compact mood="sleepy" title={t('wrapped.empty.title')} body={t('wrapped.empty.body')} testID="wrapped-empty" />
      ) : (
        <Animated.View key={w.label} entering={FadeIn.duration(300)} style={styles.cardWrap} testID="wrapped-card">
          <LinearGradient colors={[colors.primaryStrong, '#C25BD9', colors.accent]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.card}>
            <View style={styles.cardHead}>
              <View style={styles.flex}>
                <Text variant="metadata" tint="rgba(255,255,255,0.8)">
                  {t('wrapped.eyebrow')}
                </Text>
                <Text style={styles.month}>{w.label}</Text>
              </View>
              <Fil mood="excited" size={64} pose="peek" aura={false} particles={false} />
            </View>
            <View style={styles.grid}>
              <Stat testID="wrapped-sent" value={String(w.sent)} label={tn('wrapped.sent.one', 'wrapped.sent.other', w.sent)} />
              <Stat value={String(w.received)} label={tn('wrapped.received.one', 'wrapped.received.other', w.received)} />
              <Stat value={String(w.conversations)} label={tn('wrapped.convs.one', 'wrapped.convs.other', w.conversations)} />
              <Stat value={String(w.dates)} label={tn('wrapped.dates.one', 'wrapped.dates.other', w.dates)} />
              <Stat value={String(w.streak)} label={tn('wrapped.streak.one', 'wrapped.streak.other', w.streak)} />
              <Stat value={w.topEmoji ?? '—'} label={t('wrapped.emoji')} />
            </View>
            <View style={styles.facts}>
              {w.bestDay ? <Text variant="small" tint="#FFFFFF">{t('wrapped.bestDay', { day: w.bestDay })}</Text> : null}
              {w.topPerson ? <Text variant="small" tint="#FFFFFF">{tn('wrapped.topPerson.one', 'wrapped.topPerson.other', w.topPerson.messages, { name: w.topPerson.name })}</Text> : null}
              {w.myReply ? <Text variant="small" tint="#FFFFFF">{t('wrapped.myReply', { time: w.myReply })}</Text> : null}
              {w.newPeople ? <Text variant="small" tint="#FFFFFF">{t('wrapped.newPeople', { count: w.newPeople })}</Text> : null}
              {w.filHelps ? <Text variant="small" tint="#FFFFFF">{t('wrapped.filHelps', { count: w.filHelps })}</Text> : null}
            </View>
            <View style={styles.take}>
              <Text variant="bodyStrong" tint={colors.primaryStrong}>
                {w.takeaway}
              </Text>
            </View>
          </LinearGradient>
          <Text variant="caption" color="textTertiary" align="center">
            {t('wrapped.privacy')}
          </Text>
        </Animated.View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  switcher: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  cardWrap: { gap: space.md },
  card: { borderRadius: radius.lg, padding: space.xl, gap: space.lg, overflow: 'hidden' },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  month: { fontFamily: fonts.serif, fontSize: 32, lineHeight: 36, color: '#FFFFFF' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  // Three across on a wide screen, two on a phone: a label never breaks inside a word.
  stat: { flexBasis: '29%', minWidth: 128, flexGrow: 1, gap: 2, padding: space.md, borderRadius: radius.md, backgroundColor: 'rgba(0,0,0,0.18)' },
  statValue: { fontFamily: fonts.semibold, fontSize: 28, lineHeight: 34, color: '#FFFFFF' },
  facts: { gap: 4 },
  take: { padding: space.md, borderRadius: radius.md, backgroundColor: '#FFFFFF' },
});
