/**
 * Fil's friendzone read: the AI rereads the conversation, confirms or corrects
 * the Radar's on-device verdict, and says what to do. The Radar's own reading
 * stays free; this one counts as one AI use.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { ClueRow, FriendzoneGauge, VerdictBadge } from '@/features/radar/RadarParts';
import { SuggestionDeck } from '@/features/replies/SuggestionDeck';
import { EmptyState, ErrorState } from '@/fil/States';
import { FilThinking, PHRASES } from '@/fil/FilThinking';
import { useAITask } from '@/hooks/useAITask';
import { useRadar } from '@/hooks/useReadings';
import { datesContext, personContext, styleContext, transcriptOf } from '@/state/actions';
import { useHistoryStore } from '@/state/historyStore';
import { useProfileStore } from '@/state/profileStore';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Icon } from '@/ui/Icon';
import { RevealOnShow } from '@/ui/RevealOnShow';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { t, type Key } from '@/i18n';
import { goBack } from '@/utils/nav';

export default function FriendzoneRead(): React.ReactElement {
  const { id } = useLocalSearchParams<{ id: string }>();
  const data = useRadar(id);
  const profile = useProfileStore((s) => s.profile);
  const log = useHistoryStore((s) => s.log);
  const [context, setContext] = useState('');
  const task = useAITask('friendzone');

  if (!data) {
    return (
      <Screen back>
        <EmptyState mood="worried" title={t('common.personNotFound')} body={t('common.maybeDeleted')} action={{ label: t('common.backToPeople'), onPress: () => router.replace('/(tabs)/people') }} />
      </Screen>
    );
  }
  const { reading, radar } = data;
  const { person } = reading;
  const name = person.name;
  const fz = radar.friendzone;
  // Opened from a link with no page behind it: back leads to the person's Radar.
  const toRadar = () => goBack({ pathname: '/person/[id]/radar', params: { id: person.id } });
  const header = { back: true, onBack: toRadar, title: t('fzai.title'), subtitle: t('fzai.subtitle', { name }), navTitle: t('radar.nav'), testID: 'screen-friendzone' } as const;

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
    const out = await task.run({
      task: 'friendzone',
      transcript: transcriptOf(person, 80),
      person: personContext(person, reading.stage),
      radar: {
        verdict: fz.verdict,
        score: fz.score,
        clues: fz.clues.map((c) => `${c.good ? '+' : '-'} ${c.text}${c.quote ? ` ("${c.quote}")` : ''}`.slice(0, 300)).slice(0, 8),
      },
      dates: datesContext(person.id),
      context: context.trim().slice(0, 600),
      style: styleContext(profile),
    });
    if (out) log({ kind: 'friendzone', title: t('fzai.history', { name }), personId: person.id, texts: [out.summary, ...out.plan, ...out.replies.map((r) => r.text)] });
  };

  const out = task.data;
  return (
    <Screen {...header} keyboard>
      <Card style={styles.card} testID="fzai-radar">
        <View style={styles.head}>
          <Text variant="metadata" color="textTertiary" style={styles.flex}>
            {t('fzai.radarSays')}
          </Text>
          <VerdictBadge verdict={fz.verdict} />
        </View>
        <Text variant="subheading">{fz.title}</Text>
        <Text variant="small" color="textSecondary">
          {fz.detail}
        </Text>
      </Card>

      <TextField testID="fzai-context" label={t('fzai.context')} placeholder={t('fzai.contextPlaceholder')} value={context} onChangeText={setContext} multiline minHeight={70} maxLength={600} />
      <Button testID="fzai-run" label={out ? t('fzai.again') : t('fzai.run')} icon="heart" size="lg" full loading={task.status === 'loading'} onPress={() => void run()} />

      {task.status === 'loading' ? <FilThinking phrases={PHRASES.friendzone} compact /> : null}
      {task.status === 'error' && task.error ? <ErrorState error={task.error} onRetry={task.retry} /> : null}
      {out && task.status === 'success' ? (
        <RevealOnShow key={out.summary}>
          <Animated.View entering={FadeIn} style={styles.results} testID="fzai-result">
            <Card style={styles.card}>
              <View style={styles.head}>
                <Text variant="metadata" color="textTertiary" style={styles.flex}>
                  {t('fzai.reading')}
                </Text>
                <VerdictBadge verdict={out.verdict} />
              </View>
              <Text variant="subheading">{t(`fz.title.${out.verdict}` as Key)}</Text>
              <FriendzoneGauge score={Number.isFinite(out.interest) ? Math.round(out.interest) : null} />
              <Text variant="quote" style={styles.summary}>
                {out.summary}
              </Text>
              {out.nuance.trim() ? (
                <View style={styles.nuance} testID="fzai-nuance">
                  <Icon name="info" size={16} color="accent" />
                  <View style={styles.flex}>
                    <Text variant="smallStrong">{t('fzai.nuance')}</Text>
                    <Text variant="small" color="textSecondary">
                      {out.nuance}
                    </Text>
                  </View>
                </View>
              ) : null}
            </Card>

            {out.signals.length ? (
              <Section title={t('fzai.signals')}>
                <View style={styles.list}>
                  {out.signals.map((c, i) => (
                    <ClueRow key={`${i}-${c.text}`} clue={{ good: c.good, text: c.text, ...(c.quote.trim() ? { quote: c.quote } : {}) }} />
                  ))}
                </View>
              </Section>
            ) : null}

            <Section title={t('fzai.plan')}>
              <View style={styles.list} testID="fzai-plan">
                {out.plan
                  .filter((s) => s.trim())
                  .map((s, i) => (
                    <View key={`${i}-${s}`} style={styles.step} accessible accessibilityLabel={t('fzai.step', { n: i + 1, text: s })}>
                      <View style={styles.stepNo}>
                        <Text variant="smallStrong" tint={colors.primary}>
                          {i + 1}
                        </Text>
                      </View>
                      <Text variant="body" style={styles.flex}>
                        {s}
                      </Text>
                    </View>
                  ))}
              </View>
            </Section>

            <Section title={t('fzai.replies')}>
              {out.replies.length ? (
                <SuggestionDeck suggestions={out.replies} personId={person.id} logToConversation />
              ) : (
                <Card>
                  <Text variant="small" color="textSecondary">
                    {t('fzai.noReplies')}
                  </Text>
                </Card>
              )}
            </Section>
          </Animated.View>
        </RevealOnShow>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: space.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  results: { gap: space.xl },
  summary: { fontSize: 19, lineHeight: 25 },
  nuance: { flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surfaceElevated },
  list: { gap: space.sm },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  stepNo: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft },
});
