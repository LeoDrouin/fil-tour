import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, personColor, toneColor } from '@/design/colors';
import { fonts } from '@/design/typography';
import { radius, space } from '@/design/layout';
import { SLOT_SHORT } from '@/domain/bestTime';
import type { DateReadyLevel } from '@/domain/dateReady';
import { formatMins } from '@/domain/signals';
import { EmptyState } from '@/fil/States';
import { PlanBadge } from '@/features/plans/PlanBadge';
import { BalanceBar, ClueRow, DoubleTextNote, FlagRow, FriendzoneGauge, VerdictBadge } from '@/features/radar/RadarParts';
import { useRadar } from '@/hooks/useReadings';
import { Avatar } from '@/ui/Avatar';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Icon } from '@/ui/Icon';
import { Ring } from '@/ui/Meter';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Text } from '@/ui/Text';
import { t } from '@/i18n';
import { goBack } from '@/utils/nav';

const READY_COLOR: Record<DateReadyLevel, string> = {
  unknown: colors.textTertiary,
  not_yet: colors.warning,
  soon: colors.primary,
  now: colors.positive,
  planned: colors.secondary,
};

export default function PersonRadar(): React.ReactElement {
  const { id } = useLocalSearchParams<{ id: string }>();
  const data = useRadar(id);

  if (!data) {
    return (
      <Screen back>
        <EmptyState mood="worried" title={t('common.personNotFound')} body={t('common.maybeDeleted')} action={{ label: t('common.backToPeople'), onPress: () => router.replace('/(tabs)/people') }} />
      </Screen>
    );
  }
  const { reading, radar } = data;
  const { person } = reading;
  // Opened from a link with no page behind it: back leads to the person.
  const toPerson = () => goBack({ pathname: '/person/[id]', params: { id: person.id } });
  const name = person.name;
  const hue = personColor(person.hue);

  if (person.messages.length === 0) {
    return (
      <Screen back onBack={toPerson} title={t('radar.person.title')} navTitle={t('radar.nav')} testID="screen-person-radar">
        <EmptyState
          title={t('radar.person.empty.title')}
          body={t('radar.person.empty.body', { name })}
          action={{ label: t('preview.addMessages'), icon: 'plus', onPress: () => router.push({ pathname: '/import', params: { personId: person.id, mode: 'screenshot' } }) }}
        />
      </Screen>
    );
  }

  const { friendzone: fz, investment: inv, flags, bestTime: best, doubleText: dt, ready, topics } = radar;
  const reds = flags.filter((f) => f.kind === 'red');
  const greens = flags.filter((f) => f.kind === 'green');
  const readyColor = READY_COLOR[ready.level];
  const upcoming = reading.upcomingDate;

  return (
    <Screen wide back onBack={toPerson} title={t('radar.person.title')} subtitle={t('radar.person.subtitle', { name })} navTitle={t('radar.nav')} testID="screen-person-radar">
      <Animated.View entering={FadeInDown.duration(320)} style={styles.hero} testID="radar-friendzone">
        <LinearGradient colors={[`${hue}33`, `${hue}0A`, 'rgba(0,0,0,0)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} pointerEvents="none" />
        <View style={styles.heroHead}>
          <Avatar name={name} photoUri={person.photoUri} hue={person.hue} size={52} ring={hue} />
          <View style={styles.flex}>
            <Text variant="metadata" color="textTertiary">
              {t('radar.fz.eyebrow')}
            </Text>
            <Text style={styles.verdict}>{fz.title}</Text>
          </View>
          <VerdictBadge verdict={fz.verdict} />
        </View>
        <Text variant="small" color="textSecondary">
          {fz.detail}
        </Text>
        <FriendzoneGauge score={fz.score} />
        {fz.clues.length ? (
          <View style={styles.list}>
            <Text variant="metadata" color="textTertiary">
              {t('radar.fz.why')}
            </Text>
            {fz.clues.map((c, i) => (
              <ClueRow key={`${i}-${c.text}`} clue={c} />
            ))}
          </View>
        ) : null}
        <View style={styles.advice}>
          <Icon name="zap" size={16} color="primary" />
          <View style={styles.flex}>
            <Text variant="subheading">{fz.advice.title}</Text>
            <Text variant="small" color="textSecondary">
              {fz.advice.detail}
            </Text>
          </View>
        </View>
        <View style={styles.fzActions}>
          <Button
            testID="radar-fz-deep"
            label={t('radar.fz.deep')}
            icon="heart"
            size="sm"
            onPress={() => router.push({ pathname: '/person/[id]/friendzone', params: { id: person.id } })}
          />
          <Button
            testID="radar-ask-fil"
            label={t('radar.fz.askFil')}
            icon="message-circle"
            variant="secondary"
            size="sm"
            onPress={() => router.push({ pathname: '/ask', params: { personId: person.id, q: fz.askFil } })}
          />
        </View>
      </Animated.View>

      {dt.state !== 'none' ? (
        <DoubleTextNote
          dt={dt}
          testID="radar-double-text"
          action={
            dt.state === 'nudge_ok' ? (
              <Button label={t('radar.dt.nudge')} size="sm" variant="ghost" icon="feather" style={styles.inlineButton} onPress={() => router.push({ pathname: '/reply', params: { personId: person.id, purpose: 're_engage' } })} />
            ) : undefined
          }
        />
      ) : null}

      <Section title={t('radar.invest.title')}>
        <Card style={styles.card} testID="radar-investment">
          <View style={styles.rowHead}>
            <Text variant="subheading" style={styles.flex}>
              {inv.title}
            </Text>
          </View>
          {inv.myShare !== null ? (
            <>
              <View style={styles.ends}>
                <Text variant="smallStrong" tint={colors.primary}>
                  {t('radar.you')} · {Math.round(inv.myShare * 100)} %
                </Text>
                <Text variant="smallStrong" tint={colors.accent} numberOfLines={1} style={styles.endRight}>
                  {name} · {100 - Math.round(inv.myShare * 100)} %
                </Text>
              </View>
              <BalanceBar myShare={inv.myShare} name={name} />
              {inv.headline ? <Text variant="body">{inv.headline}</Text> : null}
              <View style={styles.dims}>
                {inv.dims.map((d) => (
                  <View key={d.key} style={styles.dim} accessible accessibilityLabel={t('radar.dimA11y', { label: d.label, mine: d.mine, name, theirs: d.theirs })}>
                    <View style={styles.rowHead}>
                      <Text variant="caption" color="textSecondary" style={styles.flex}>
                        {d.label}
                      </Text>
                      <Text variant="caption" tint={colors.primary}>
                        {d.mine}
                      </Text>
                      <Text variant="caption" color="textTertiary">
                        ·
                      </Text>
                      <Text variant="caption" tint={colors.accent}>
                        {d.theirs}
                      </Text>
                    </View>
                    <BalanceBar myShare={d.myShare} name={name} height={5} />
                  </View>
                ))}
              </View>
            </>
          ) : null}
          <Text variant="small" color="textSecondary">
            {inv.advice}
          </Text>
        </Card>
      </Section>

      <Section title={t('radar.flags.title')}>
        <View style={styles.list} testID="radar-flags">
          {flags.length === 0 ? (
            <Card>
              <Text variant="small" color="textSecondary">
                {t('radar.flags.none', { name })}
              </Text>
            </Card>
          ) : (
            [...reds, ...greens].map((f) => <FlagRow key={f.id} flag={f} testID={`flag-${f.id}`} />)
          )}
        </View>
      </Section>

      <Section title={t('radar.ready.title')}>
        <Card style={styles.card} testID="radar-ready">
          <View style={styles.readyHead}>
            <Ring value={ready.score} size={76} stroke={7} color={readyColor} label={t('radar.ready.ringA11y')} />
            <View style={styles.flex}>
              <Text variant="subheading" tint={readyColor}>
                {ready.title}
              </Text>
              <Text variant="small" color="textSecondary">
                {ready.detail}
              </Text>
            </View>
          </View>
          {ready.reasons.map((r, i) => (
            <ClueRow key={`${i}-${r.text}`} clue={{ good: r.good, text: r.text }} />
          ))}
          {ready.level === 'planned' && upcoming ? (
            <Button label={t('radar.ready.open')} icon="calendar" variant="secondary" onPress={() => router.push({ pathname: '/date/[id]', params: { id: upcoming.id } })} />
          ) : ready.level === 'now' || ready.level === 'soon' ? (
            <View style={styles.actions}>
              <Button testID="radar-ask-out" label={t('radar.ready.write')} icon="edit-3" size="sm" style={styles.flex} onPress={() => router.push({ pathname: '/reply', params: { personId: person.id, purpose: 'ask_out' } })} />
              <Button label={t('radar.ready.plan')} icon="calendar" size="sm" variant="secondary" style={styles.flex} onPress={() => router.push({ pathname: '/date/plan', params: { personId: person.id } })} />
            </View>
          ) : null}
        </Card>
      </Section>

      <Section title={t('radar.best.title')}>
        <Card style={styles.card} testID="radar-best-time">
          <View style={styles.rowHead}>
            <Icon name="clock" size={16} color="accent" />
            <Text variant="subheading" style={styles.flex}>
              {best.title}
            </Text>
            {best.isNow ? <Badge label={t('radar.best.now')} tone="positive" /> : null}
          </View>
          <Text variant="small" color="textSecondary">
            {best.detail}
          </Text>
          {best.slots.length ? (
            <View style={styles.slots} accessible accessibilityLabel={best.slots.map((s) => `${SLOT_SHORT[s.slot]}: ${s.messages}${s.replyMins !== null ? `, ~${formatMins(s.replyMins)}` : ''}`).join('. ')}>
              {best.slots.map((s) => {
                const on = s.slot === best.best;
                return (
                  <View key={s.slot} style={styles.slot}>
                    <View style={styles.slotTrack}>
                      <View style={[styles.slotFill, { height: `${Math.max(6, s.activity * 100)}%`, backgroundColor: on ? colors.accent : colors.surfaceHigh }]} />
                    </View>
                    <Text variant="caption" tint={on ? colors.accent : colors.textTertiary} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                      {SLOT_SHORT[s.slot]}
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : null}
        </Card>
      </Section>

      <Section title={t('radar.topics.title')}>
        <Card style={styles.card} testID="radar-topics">
          {!topics.ready ? (
            <Text variant="small" color="textSecondary">
              {t('radar.topics.notYet', { name })}
            </Text>
          ) : topics.hot.length === 0 && topics.cold.length === 0 ? (
            <Text variant="small" color="textSecondary">
              {t('radar.topics.flat', { name })}
            </Text>
          ) : (
            <>
              {topics.hot.length ? (
                <View style={styles.topicGroup}>
                  <Text variant="metadata" tint={toneColor.positive.fg}>
                    {t('radar.topics.hot', { name })}
                  </Text>
                  <View style={styles.chips}>
                    {topics.hot.map((x) => (
                      <Badge key={x.id} label={`${x.label} · +${Math.round(x.lift * 100)} %`} tone="positive" dot={false} />
                    ))}
                  </View>
                </View>
              ) : null}
              {topics.cold.length ? (
                <View style={styles.topicGroup}>
                  <Text variant="metadata" color="textTertiary">
                    {t('radar.topics.cold')}
                  </Text>
                  <View style={styles.chips}>
                    {topics.cold.map((x) => (
                      <Badge key={x.id} label={`${x.label} · ${Math.round(x.lift * 100)} %`} tone="muted" dot={false} />
                    ))}
                  </View>
                </View>
              ) : null}
            </>
          )}
        </Card>
      </Section>

      <Section title={t('radar.compat.title')}>
        <Card
          style={styles.card}
          testID="radar-compat"
          onPress={() => router.push({ pathname: '/person/[id]/compatibility', params: { id: person.id } })}
          accessibilityLabel={`${t('radar.compat.title')}. ${t('radar.compat.body', { name })}`}
        >
          <View style={styles.rowHead}>
            <Icon name="users" size={16} color="accent" />
            <Text variant="subheading" style={styles.flex}>
              {t('radar.compat.open')}
            </Text>
            <PlanBadge plan="gold" />
          </View>
          <Text variant="small" color="textSecondary">
            {t('radar.compat.body', { name })}
          </Text>
        </Card>
      </Section>

      <Button
        testID="radar-decode"
        label={t('radar.decodeThis', { name })}
        icon="search"
        variant="secondary"
        full
        onPress={() => router.push({ pathname: '/decode', params: { personId: person.id } })}
      />
      <Text variant="caption" color="textTertiary" align="center">
        {t('radar.disclaimer')}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, overflow: 'hidden' },
  heroHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  verdict: { fontFamily: fonts.serif, fontSize: 26, lineHeight: 30, color: colors.textPrimary },
  list: { gap: space.sm },
  advice: { flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: colors.primarySoft },
  inlineButton: { alignSelf: 'flex-start', marginTop: space.xs },
  fzActions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  card: { gap: space.md },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  ends: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md },
  endRight: { flexShrink: 1, textAlign: 'right' },
  dims: { gap: space.md, paddingTop: space.xs },
  dim: { gap: 4 },
  readyHead: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  actions: { flexDirection: 'row', gap: space.sm },
  slots: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-end', height: 96 },
  slot: { flex: 1, alignItems: 'center', gap: 4, height: '100%' },
  slotTrack: { flex: 1, width: '100%', justifyContent: 'flex-end', borderRadius: 6, overflow: 'hidden', backgroundColor: colors.surfaceElevated },
  slotFill: { width: '100%', borderRadius: 6 },
  topicGroup: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
