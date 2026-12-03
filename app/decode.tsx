import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { truncate } from '@/domain/text';
import { ErrorState } from '@/fil/States';
import { FilBubble } from '@/fil/FilBubble';
import { FilThinking, PHRASES } from '@/fil/FilThinking';
import { SuggestionDeck } from '@/features/replies/SuggestionDeck';
import { useAITask } from '@/hooks/useAITask';
import { useReading } from '@/hooks/useReadings';
import { personContext, styleContext, transcriptOf } from '@/state/actions';
import { useHistoryStore } from '@/state/historyStore';
import { usePeopleStore } from '@/state/peopleStore';
import { useProfileStore } from '@/state/profileStore';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Chip, ChipRow } from '@/ui/Chip';
import { AnimatedBar } from '@/ui/Meter';
import { RevealOnShow } from '@/ui/RevealOnShow';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { t, type Key } from '@/i18n';
import { goBack } from '@/utils/nav';

const LIKELY_TONE = { likely: 'positive', possible: 'warning', unlikely: 'muted' } as const;

function ambiguityLabel(v: number): Key {
  if (v < 34) return 'decode.clear';
  if (v < 67) return 'decode.mixed';
  return 'decode.blurry';
}

export default function Decode(): React.ReactElement {
  const params = useLocalSearchParams<{ personId?: string; text?: string }>();
  const people = usePeopleStore((s) => s.people);
  const [personId, setPersonId] = useState<string | null>(params.personId ?? null);
  const reading = useReading(personId ?? undefined);
  const person = reading?.person;
  const profile = useProfileStore((s) => s.profile);
  const log = useHistoryStore((s) => s.log);
  const [message, setMessage] = useState(params.text ?? '');
  const [context, setContext] = useState('');
  const task = useAITask('decode');
  const choices = people.filter((p) => !p.archived || p.id === personId);
  const lastTheirs = person ? [...person.messages].reverse().find((m) => m.from === 'them' && m.text.trim()) : undefined;
  const data = task.data;

  const run = async () => {
    const text = message.trim();
    if (!text) return;
    const out = await task.run({
      task: 'decode',
      message: text.slice(0, 2000),
      context: context.trim().slice(0, 600),
      transcript: person ? transcriptOf(person, 40) : [],
      person: reading ? personContext(reading.person, reading.stage) : null,
      style: styleContext(profile),
    });
    if (out) log({ kind: 'decode', title: `${t('decode.title')}${person ? ` · ${person.name}` : ''}`, personId: person?.id, texts: [out.summary, ...out.replies.map((r) => r.text)] });
  };

  return (
    <Screen back onBack={() => goBack('/radar')} keyboard title={t('decode.title')} subtitle={t('decode.subtitle')} testID="screen-decode">
      {!params.personId && choices.length > 0 ? (
        <View style={styles.bleed}>
          <ChipRow style={styles.pad}>
            <Chip testID="decode-person-none" label={t('decode.nobody')} selected={personId === null} onPress={() => setPersonId(null)} />
            {choices.map((p) => (
              <Chip key={p.id} testID={`decode-person-${p.name}`} label={p.name} selected={personId === p.id} onPress={() => setPersonId(p.id)} />
            ))}
          </ChipRow>
        </View>
      ) : null}

      <TextField
        testID="decode-message"
        label={person ? t('decode.messageFrom', { name: person.name }) : t('decode.message')}
        placeholder={t('decode.placeholder')}
        value={message}
        onChangeText={setMessage}
        multiline
        minHeight={90}
        maxLength={2000}
      />
      {lastTheirs && message.trim() !== lastTheirs.text.trim() ? (
        <Button
          testID="decode-use-last"
          label={t('decode.useLast', { text: truncate(lastTheirs.text, 40) })}
          variant="ghost"
          size="sm"
          icon="corner-down-right"
          onPress={() => setMessage(lastTheirs.text)}
        />
      ) : null}
      <TextField testID="decode-context" label={t('decode.context')} placeholder={t('decode.contextPlaceholder')} value={context} onChangeText={setContext} maxLength={600} />
      <Button testID="decode-run" label={data ? t('decode.again') : t('decode.run')} icon="search" size="lg" full disabled={!message.trim()} loading={task.status === 'loading'} onPress={() => void run()} />

      {task.status === 'loading' ? <FilThinking phrases={PHRASES.decode} compact /> : null}
      {task.status === 'error' && task.error ? <ErrorState error={task.error} onRetry={task.retry} /> : null}
      {data && task.status === 'success' ? (
        <RevealOnShow key={data.summary}>
          <Animated.View entering={FadeIn} style={styles.results} testID="decode-result">
            <Card style={styles.card}>
              <View style={styles.head}>
                <Text variant="metadata" color="textTertiary" style={styles.flex}>
                  {t('decode.reading')}
                </Text>
                {data.tone ? <Badge label={data.tone} tone="primary" dot={false} /> : null}
              </View>
              <Text variant="quote" style={styles.summary}>
                {data.summary}
              </Text>
              {data.readings.length ? (
                <View style={styles.meter} accessible accessibilityLabel={t('decode.ambiguityA11y', { value: Math.round(data.ambiguity), label: t(ambiguityLabel(data.ambiguity)) })}>
                  <View style={styles.head}>
                    <Text variant="caption" color="textSecondary" style={styles.flex}>
                      {t('decode.ambiguity')}
                    </Text>
                    <Text variant="caption" color="textSecondary">
                      {t(ambiguityLabel(data.ambiguity))}
                    </Text>
                  </View>
                  <AnimatedBar value={Math.max(0, Math.min(100, data.ambiguity)) / 100} color={data.ambiguity >= 67 ? colors.warning : colors.primary} />
                </View>
              ) : null}
            </Card>

            {data.readings.length ? (
              <Section title={t('decode.meanings')}>
                {data.readings.map((r, i) => (
                  <View key={`${i}-${r.meaning}`} style={styles.meaning}>
                    <View style={styles.head}>
                      <Text variant="bodyStrong" style={styles.flex}>
                        {r.meaning}
                      </Text>
                      <Badge label={t(`decode.likely.${r.likelihood}` as Key)} tone={LIKELY_TONE[r.likelihood]} />
                    </View>
                    <Text variant="small" color="textSecondary">
                      {r.why}
                    </Text>
                  </View>
                ))}
              </Section>
            ) : null}

            {data.replies.length ? (
              <Section title={t('decode.replies')}>
                <SuggestionDeck suggestions={data.replies} personId={person?.id} logToConversation={!!person} />
              </Section>
            ) : null}
            {data.tip ? <FilBubble text={data.tip} /> : null}
          </Animated.View>
        </RevealOnShow>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bleed: { marginHorizontal: -space.xl },
  pad: { paddingHorizontal: space.xl },
  results: { gap: space.xl },
  card: { gap: space.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  summary: { fontSize: 19, lineHeight: 25 },
  meter: { gap: 6 },
  meaning: { gap: 4, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
});
