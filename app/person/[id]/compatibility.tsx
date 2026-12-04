/**
 * Compatibility report (Gold): beyond the chemistry, what the user and this
 * person share, where it might rub, and what to ask to find out. What matters
 * to the user is kept in their profile on this device for next time.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { EmptyState, ErrorState } from '@/fil/States';
import { FilBubble } from '@/fil/FilBubble';
import { FilThinking, PHRASES } from '@/fil/FilThinking';
import { PlanGate, useFeatureAllowed } from '@/features/plans/PlanGate';
import { useAITask } from '@/hooks/useAITask';
import { copyText } from '@/services/clipboard';
import { useReading } from '@/hooks/useReadings';
import { datesContext, personContext, styleContext, transcriptOf } from '@/state/actions';
import { useHistoryStore } from '@/state/historyStore';
import { useProfileStore } from '@/state/profileStore';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Icon } from '@/ui/Icon';
import { Ring } from '@/ui/Meter';
import { RevealOnShow } from '@/ui/RevealOnShow';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { t } from '@/i18n';
import { goBack } from '@/utils/nav';

const scoreColor = (v: number) => (v >= 70 ? colors.positive : v >= 45 ? colors.primary : colors.warning);

export default function Compatibility(): React.ReactElement {
  const { id } = useLocalSearchParams<{ id: string }>();
  const reading = useReading(id);
  const profile = useProfileStore((s) => s.profile);
  const updateProfile = useProfileStore((s) => s.update);
  const log = useHistoryStore((s) => s.log);
  const [aboutMe, setAboutMe] = useState(profile.aboutMe ?? '');
  const task = useAITask('compatibility');
  const allowed = useFeatureAllowed('compatibility');

  if (!reading) {
    return (
      <Screen back>
        <EmptyState mood="worried" title={t('common.personNotFound')} body={t('common.maybeDeleted')} action={{ label: t('common.backToPeople'), onPress: () => router.replace('/(tabs)/people') }} />
      </Screen>
    );
  }
  const { person } = reading;
  const name = person.name;
  // Opened from a link with no page behind it: back leads to the person's Radar.
  const toRadar = () => goBack({ pathname: '/person/[id]/radar', params: { id: person.id } });
  const header = { back: true, onBack: toRadar, title: t('compat.title'), subtitle: t('compat.subtitle', { name }), navTitle: t('radar.nav'), testID: 'screen-compatibility' } as const;

  if (!allowed) {
    return (
      <Screen {...header}>
        <PlanGate task="compatibility">{null}</PlanGate>
      </Screen>
    );
  }

  if (person.messages.every((m) => !m.text.trim())) {
    return (
      <Screen {...header}>
        <EmptyState
          title={t('radar.person.empty.title')}
          body={t('radar.person.empty.body', { name })}
          action={{ label: t('preview.addMessages'), icon: 'plus', onPress: () => router.push({ pathname: '/import', params: { personId: person.id, mode: 'screenshot' } }) }}
        />
      </Screen>
    );
  }

  const run = async () => {
    const mine = aboutMe.trim().slice(0, 1000);
    if (mine !== (profile.aboutMe ?? '')) updateProfile({ aboutMe: mine });
    const out = await task.run({
      task: 'compatibility',
      transcript: transcriptOf(person, 80),
      person: personContext(person, reading.stage),
      aboutMe: mine,
      dates: datesContext(person.id),
      style: styleContext(profile),
    });
    if (out) log({ kind: 'compatibility', title: t('compat.history', { name }), personId: person.id, texts: [out.headline || out.summary, ...out.questions] });
  };

  const out = task.data;
  const score = out ? Math.round(Math.max(0, Math.min(100, out.score))) : 0;
  return (
    <Screen {...header} keyboard>
      <TextField
        testID="compat-about-me"
        label={t('compat.aboutMe')}
        hint={t('compat.aboutMeHint')}
        placeholder={t('compat.aboutMePlaceholder')}
        value={aboutMe}
        onChangeText={setAboutMe}
        multiline
        minHeight={70}
        maxLength={1000}
      />
      <Button testID="compat-run" label={out ? t('compat.again') : t('compat.run')} icon="users" size="lg" full loading={task.status === 'loading'} onPress={() => void run()} />

      {task.status === 'loading' ? <FilThinking phrases={PHRASES.compat} compact /> : null}
      {task.status === 'error' && task.error ? <ErrorState error={task.error} onRetry={task.retry} /> : null}
      {out && task.status === 'success' ? (
        <RevealOnShow key={out.summary}>
          <Animated.View entering={FadeIn} style={styles.results} testID="compat-result">
            {out.enough ? (
              <Card style={styles.card}>
                <View style={styles.head}>
                  <Ring value={score} size={84} stroke={8} color={scoreColor(score)} label={t('compat.scoreA11y', { value: score })} />
                  <View style={styles.flex}>
                    <Text variant="metadata" color="textTertiary">
                      {t('compat.score')}
                    </Text>
                    <Text variant="subheading">{out.headline}</Text>
                  </View>
                </View>
                <Text variant="small" color="textSecondary">
                  {out.summary}
                </Text>
              </Card>
            ) : (
              <Card style={styles.card} testID="compat-not-enough">
                <Text variant="subheading">{t('compat.notEnough')}</Text>
                <Text variant="small" color="textSecondary">
                  {out.summary}
                </Text>
              </Card>
            )}

            {out.together.length ? (
              <Section title={t('compat.together')}>
                <View style={styles.list} testID="compat-together">
                  {out.together.map((o, i) => (
                    <Point key={`${i}-${o.text}`} good text={o.text} evidence={o.evidence} />
                  ))}
                </View>
              </Section>
            ) : null}

            {out.frictions.length ? (
              <Section title={t('compat.frictions')}>
                <View style={styles.list} testID="compat-frictions">
                  {out.frictions.map((o, i) => (
                    <Point key={`${i}-${o.text}`} good={false} text={o.text} evidence={o.evidence} />
                  ))}
                </View>
              </Section>
            ) : null}

            {out.questions.some((q) => q.trim()) ? (
              <Section title={t('compat.questions', { name })}>
                <View style={styles.list} testID="compat-questions">
                  {out.questions
                    .filter((q) => q.trim())
                    .map((q, i) => (
                      <Card key={`${i}-${q}`} testID={`compat-question-${i}`} onPress={() => void copyText(q)} accessibilityHint={t('review.tapCopy')} style={styles.question}>
                        <Text variant="body" style={styles.flex}>
                          {q}
                        </Text>
                        <Icon name="copy" size={16} color="textTertiary" />
                      </Card>
                    ))}
                </View>
              </Section>
            ) : null}
            {out.tip ? <FilBubble text={out.tip} /> : null}
          </Animated.View>
        </RevealOnShow>
      ) : null}
    </Screen>
  );
}

function Point({ good, text, evidence }: { good: boolean; text: string; evidence: string }): React.ReactElement {
  return (
    <View style={styles.point}>
      <View style={[styles.dot, { backgroundColor: good ? colors.positiveSoft : colors.warningSoft }]}>
        <Icon name={good ? 'check' : 'alert-circle'} size={13} color={good ? 'positive' : 'warning'} />
      </View>
      <View style={styles.flex}>
        <Text variant="bodyStrong">{text}</Text>
        {evidence.trim() ? (
          <Text variant="small" color="textSecondary">
            {evidence}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: space.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  results: { gap: space.xl },
  list: { gap: space.sm },
  point: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  question: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  dot: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
