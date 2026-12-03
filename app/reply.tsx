import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { PURPOSE_LABEL, REPLY_PURPOSES, type ReplyPurpose } from '@/domain/nextMove';
import { truncate } from '@/domain/text';
import { ErrorState } from '@/fil/States';
import { FilBubble } from '@/fil/FilBubble';
import { FilThinking, PHRASES } from '@/fil/FilThinking';
import { Fil } from '@/fil/Fil';
import { PlanGate } from '@/features/plans/PlanGate';
import { DraftImprover } from '@/features/replies/DraftImprover';
import { DoubleTextNote } from '@/features/radar/RadarParts';
import { doubleTextAdvice } from '@/domain/doubleText';
import { SuggestionDeck } from '@/features/replies/SuggestionDeck';
import { useAITask } from '@/hooks/useAITask';
import { useReading } from '@/hooks/useReadings';
import type { TransformId } from '@/services/ai/schemas';
import { personContext, styleContext, transcriptOf } from '@/state/actions';
import { useHistoryStore } from '@/state/historyStore';
import { useProfileStore } from '@/state/profileStore';
import { Button } from '@/ui/Button';
import { Chip, ChipRow } from '@/ui/Chip';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Segmented } from '@/ui/Segmented';
import { Slider } from '@/ui/Slider';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { t, quote } from '@/i18n';

const MODIFIERS: TransformId[] = ['confident', 'playful', 'flirty', 'direct', 'less_needy', 'natural', 'shorter', 'funnier', 'casual', 'mysterious'];

type Mode = 'write' | 'improve';

/** Intents that answer their last message, so showing it helps; confirming a date or a follow-up doesn't. */
const QUOTES_LAST_MESSAGE: readonly ReplyPurpose[] = ['reply', 'question', 'new_topic', 'ask_out', 'move_platform'];

function isPurpose(v: string | undefined): v is ReplyPurpose {
  return !!v && (REPLY_PURPOSES as readonly string[]).includes(v);
}

export default function ReplyStudio(): React.ReactElement {
  const params = useLocalSearchParams<{ personId?: string; purpose?: string; mode?: string }>();
  const reading = useReading(params.personId);
  const person = reading?.person;
  const profile = useProfileStore((s) => s.profile);
  const log = useHistoryStore((s) => s.log);
  const [mode, setMode] = useState<Mode>(params.mode === 'improve' ? 'improve' : 'write');
  const [purpose, setPurpose] = useState<ReplyPurpose>(isPurpose(params.purpose) ? params.purpose : 'reply');
  // Opened for a given intent (e.g. confirming a date, at the end of the list): it
  // comes first so the selected chip is in view, not scrolled off to the right.
  const [purposes] = useState<readonly ReplyPurpose[]>(() => (isPurpose(params.purpose) ? [params.purpose, ...REPLY_PURPOSES.filter((p) => p !== params.purpose)] : REPLY_PURPOSES));
  const [intensity, setIntensity] = useState(0.5);
  const [mods, setMods] = useState<TransformId[]>([]);
  const [instruction, setInstruction] = useState('');
  const [theirMessage, setTheirMessage] = useState('');
  const [seen, setSeen] = useState<string[]>([]);
  const [disliked, setDisliked] = useState<string[]>([]);
  const task = useAITask('replies');
  const autoRan = useRef(false);

  const hasConversation = !!person && person.messages.length > 0;
  const guard = reading ? doubleTextAdvice(reading.signals, reading.person.name) : null;
  const lastTheirs = person ? [...person.messages].reverse().find((m) => m.from === 'them') : undefined;
  const canGenerate = (p: ReplyPurpose) => !!person || !!theirMessage.trim() || p !== 'reply';

  const generate = async (regenerate = false, forPurpose: ReplyPurpose = purpose) => {
    const transcript = person ? transcriptOf(person, 40) : theirMessage.trim() ? [{ from: 'them' as const, text: theirMessage.trim() }] : [];
    // Thumbs-down texts are always avoided; earlier suggestions only when asking for new ones.
    const avoid = [...new Set([...disliked, ...(regenerate ? seen : [])])].slice(-12);
    const out = await task.run({
      task: 'replies',
      purpose: forPurpose,
      transcript,
      person: reading ? personContext(reading.person, reading.stage) : null,
      style: styleContext(profile),
      intensity,
      modifiers: mods,
      instruction: instruction.trim(),
      avoid,
    });
    if (out) {
      setSeen((s) => [...s, ...out.replies.map((r) => r.text)]);
      log({ kind: 'reply', title: `${PURPOSE_LABEL[forPurpose]}${person ? ` · ${person.name}` : ''}`, personId: person?.id, texts: out.replies.map((r) => r.text) });
    }
  };

  useEffect(() => {
    if (!autoRan.current && hasConversation && mode === 'write') {
      autoRan.current = true;
      void generate();
    }
    // Runs once when the conversation context is available.
  });

  const toggleMod = (m: TransformId) => setMods((cur) => (cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m].slice(-3)));

  return (
    <Screen back keyboard title={person ? t('reply.titleTo', { name: person.name }) : t('reply.title')} navTitle={t('reply.nav')} testID="screen-reply">
      <Segmented<Mode>
        accessibilityLabel={t('reply.modeA11y')}
        value={mode}
        onChange={setMode}
        options={[
          { value: 'write', label: t('reply.mode.write') },
          { value: 'improve', label: t('reply.mode.improve') },
        ]}
      />

      {mode === 'improve' ? (
        <PlanGate task="transform">
          <DraftImprover fixedPersonId={person?.id} />
        </PlanGate>
      ) : (
        <>
          <View style={styles.bleed}>
            <ChipRow style={styles.pad}>
              {purposes.map((p) => (
                <Chip
                  key={p}
                  testID={`purpose-${p}`}
                  label={PURPOSE_LABEL[p]}
                  selected={purpose === p}
                  onPress={() => {
                    // One tap on an intent writes it right away.
                    if (p === purpose && task.status === 'loading') return;
                    setPurpose(p);
                    if (canGenerate(p)) void generate(false, p);
                  }}
                />
              ))}
            </ChipRow>
          </View>

          {lastTheirs && QUOTES_LAST_MESSAGE.includes(purpose) ? (
            <View style={styles.context} accessibilityLabel={t('reply.lastSaidA11y', { name: person?.name ?? '', text: lastTheirs.text })}>
              <Text variant="metadata" color="textTertiary">
                {t('reply.said', { name: person?.name ?? '' })}
              </Text>
              <Text variant="body">{quote(truncate(lastTheirs.text, 220))}</Text>
            </View>
          ) : !person ? (
            <TextField
              testID="reply-their-message"
              label={t('reply.theirMessage')}
              placeholder={t('reply.theirPlaceholder')}
              value={theirMessage}
              onChangeText={setTheirMessage}
              multiline
              minHeight={90}
            />
          ) : null}

          {guard && guard.state !== 'none' && purpose !== 're_engage' && purpose !== 'confirm_date' && purpose !== 'follow_up' ? (
            <DoubleTextNote
              dt={guard}
              testID="reply-double-text"
              action={
                guard.state === 'stop' ? undefined : (
                  <Button
                    testID="reply-switch-nudge"
                    label={t('radar.dt.nudge')}
                    size="sm"
                    variant="ghost"
                    icon="feather"
                    style={styles.nudge}
                    onPress={() => {
                      setPurpose('re_engage');
                      void generate(false, 're_engage');
                    }}
                  />
                )
              }
            />
          ) : null}

          <Section title={t('reply.suggestions')}>
            {task.status === 'loading' ? (
              <FilThinking phrases={PHRASES.replies} compact skeleton />
            ) : task.status === 'error' && task.error ? (
              <ErrorState error={task.error} onRetry={task.retry} />
            ) : task.data ? (
              <Animated.View entering={FadeIn} style={styles.results}>
                <SuggestionDeck
                  suggestions={task.data.replies}
                  personId={person?.id}
                  onDislike={(text) => setDisliked((d) => [...d, text])}
                  onMore={() => void generate(true)}
                />
                {task.data.tip ? (
                  <View style={styles.tip}>
                    <Fil mood="happy" size={44} pose="peek" aura={false} particles={false} />
                    <View style={styles.flex}>
                      <FilBubble text={task.data.tip} />
                    </View>
                  </View>
                ) : null}
              </Animated.View>
            ) : (
              <View style={styles.idle}>
                <Fil mood="curious" size={72} pose="peek" />
                <Text variant="small" color="textSecondary" align="center">
                  {person && !hasConversation ? t('reply.idleNoChat', { name: person.name }) : t('reply.idle')}
                </Text>
              </View>
            )}
          </Section>

          <Section title={t('reply.tune')}>
            <Slider testID="intensity" label={t('reply.intensity')} value={intensity} onChange={setIntensity} ends={[t('reply.gentle'), t('reply.daring')]} accent={colors.accent} />
            <View style={styles.bleed}>
              <ChipRow style={styles.pad}>
                {MODIFIERS.map((m) => (
                  <Chip key={m} label={t(`transform.${m}`)} selected={mods.includes(m)} onPress={() => toggleMod(m)} />
                ))}
              </ChipRow>
            </View>
            <TextField
              testID="reply-instruction"
              placeholder={person?.memories[0] ? t('reply.instructionMemory', { memory: truncate(person.memories[0].text, 30) }) : t('reply.instruction')}
              value={instruction}
              onChangeText={setInstruction}
              maxLength={300}
              accessibilityLabel={t('reply.instructionA11y')}
            />
          </Section>

          <View style={styles.actions}>
            <Button
              testID="reply-generate"
              label={task.data ? t('reply.regenerate') : t('reply.generate')}
              icon={task.data ? 'refresh-cw' : 'zap'}
              size="lg"
              full
              loading={task.status === 'loading'}
              disabled={!canGenerate(purpose)}
              onPress={() => void generate(!!task.data)}
            />
            {person ? <Button label={t('reply.openChat', { name: person.name })} variant="ghost" onPress={() => router.push({ pathname: '/person/[id]/conversation', params: { id: person.id } })} /> : null}
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  nudge: { alignSelf: 'flex-start', marginTop: space.xs },
  bleed: { marginHorizontal: -space.xl },
  pad: { paddingHorizontal: space.xl },
  context: { gap: space.xs, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderLeftWidth: 2, borderLeftColor: colors.primary },
  results: { gap: space.lg },
  tip: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  flex: { flex: 1 },
  idle: { alignItems: 'center', gap: space.sm, paddingVertical: space.lg },
  actions: { gap: space.xs },
});
