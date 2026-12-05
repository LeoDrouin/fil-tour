import React, { useRef, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { maxFontScale, type } from '@/design/typography';
import { ErrorState } from '@/fil/States';
import { Fil } from '@/fil/Fil';
import { PlanGate } from '@/features/plans/PlanGate';
import { useAITask } from '@/hooks/useAITask';
import { PERSONA_NAME, PERSONAS, PRACTICE_GOALS, type Persona, type PracticeGoal, type PracticeOutput } from '@/services/ai/schemas';
import { styleContext } from '@/state/actions';
import { useProfileStore } from '@/state/profileStore';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { enterToSend } from '@/ui/enterToSend';
import { IconButton } from '@/ui/IconButton';
import { MicButton } from '@/ui/MicButton';
import { useKeyboardDoneBar } from '@/ui/KeyboardDoneBar';
import { AnimatedBar } from '@/ui/Meter';
import { Pressable } from '@/ui/Pressable';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Segmented } from '@/ui/Segmented';
import { Text } from '@/ui/Text';
import { t, type Key } from '@/i18n';
import { goBack } from '@/utils/nav';

const PERSONA_HUE: Record<Persona, number> = { shy: 200, sarcastic: 30, busy: 140, flirty: 330, cold: 240, chatty: 50 };

/** A long practice gets a natural end, so the request never outgrows what the server accepts. */
const MAX_TURNS = 15;

interface Turn {
  from: 'me' | 'them';
  text: string;
  feedback?: PracticeOutput['feedback'];
}

function PracticeChat({ persona, goal, onRestart }: { persona: Persona; goal: PracticeGoal; onRestart: () => void }): React.ReactElement {
  const profile = useProfileStore((s) => s.profile);
  const task = useAITask('practice');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [interest, setInterest] = useState<number | null>(null);
  const [ended, setEnded] = useState(false);
  const [draft, setDraft] = useState('');
  const scroll = useRef<ScrollView>(null);
  const doneBar = useKeyboardDoneBar();
  const name = PERSONA_NAME[persona];
  const mine = turns.filter((x) => x.from === 'me').length;
  const over = ended || mine >= MAX_TURNS;
  const busy = task.status === 'loading';

  const ask = async (history: Turn[]) => {
    const out = await task.run({
      task: 'practice',
      persona,
      goal,
      history: history.slice(-40).map((x) => ({ from: x.from, text: x.text.slice(0, 4000) })),
      style: styleContext(profile),
    });
    if (!out) return;
    setTurns((cur) => {
      const next = [...cur];
      // The coaching goes under the message it is about: the user's latest.
      for (let i = next.length - 1; i >= 0; i--) {
        const turn = next[i];
        if (turn?.from === 'me') {
          next[i] = { ...turn, feedback: out.feedback };
          break;
        }
      }
      return [...next, { from: 'them', text: out.reply }];
    });
    setInterest(Math.max(0, Math.min(100, Math.round(out.interest))));
    if (out.ended) setEnded(true);
  };

  const send = () => {
    const text = draft.trim();
    if (!text || busy || over) return;
    const next: Turn[] = [...turns, { from: 'me', text }];
    setTurns(next);
    setDraft('');
    void ask(next);
  };

  const success = ended && (interest ?? 0) >= 60;
  const footer = over ? (
    <Button testID="practice-restart" label={t('practice.again')} icon="refresh-cw" size="lg" full onPress={onRestart} />
  ) : (
    <View style={styles.inputRow}>
      <TextInput
        testID="practice-input"
        value={draft}
        onChangeText={setDraft}
        placeholder={mine === 0 ? t(`practice.start.${goal}` as Key, { name }) : t('practice.placeholder', { name })}
        placeholderTextColor={colors.textTertiary}
        selectionColor={colors.primary}
        multiline
        maxLength={1000}
        maxFontSizeMultiplier={maxFontScale}
        accessibilityLabel={t('practice.inputA11y', { name })}
        inputAccessoryViewID={doneBar.id}
        {...enterToSend(send)}
        style={styles.input}
      />
      {doneBar.bar}
      <MicButton testID="practice-mic" value={draft} onChange={setDraft} />
      <IconButton
        testID="practice-send"
        icon="arrow-up"
        label={t('practice.send')}
        variant="filled"
        color={draft.trim() && !busy ? 'onPrimary' : 'textTertiary'}
        disabled={!draft.trim() || busy}
        onPress={send}
        style={draft.trim() && !busy ? styles.sendActive : undefined}
      />
    </View>
  );

  return (
    <Screen back onBack={() => goBack('/radar')} scroll={false} keyboard navTitle={t('practice.nav')} navSubtitle={t(`practice.goal.${goal}` as Key)} testID="screen-practice" footer={footer}>
      <ScrollView
        ref={scroll}
        contentContainerStyle={styles.chat}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        onContentSizeChange={() => requestAnimationFrame(() => scroll.current?.scrollToEnd({ animated: true }))}
      >
        <Card style={styles.header} testID="practice-header">
          <View style={styles.row}>
            <Avatar name={name} hue={PERSONA_HUE[persona]} size={44} />
            <View style={styles.flex}>
              <Text variant="subheading">{name}</Text>
              <Text variant="caption" color="textSecondary">
                {t(`practice.persona.${persona}` as Key)}
              </Text>
            </View>
            <Button testID="practice-change" label={t('practice.change')} size="sm" variant="ghost" onPress={onRestart} />
          </View>
          <View style={styles.meter} accessible accessibilityLabel={interest === null ? t('practice.interestNone', { name }) : t('practice.interestA11y', { name, value: interest })}>
            <View style={styles.row}>
              <Text variant="caption" color="textSecondary" style={styles.flex}>
                {t('practice.interest', { name })}
              </Text>
              <Text variant="caption" color="textSecondary">
                {interest === null ? '—' : `${interest}/100`}
              </Text>
            </View>
            <AnimatedBar value={(interest ?? 0) / 100} color={(interest ?? 0) >= 60 ? colors.positive : (interest ?? 0) >= 35 ? colors.primary : colors.warning} />
          </View>
        </Card>

        {turns.length === 0 ? (
          <Text variant="small" color="textTertiary" align="center" style={styles.hint}>
            {t('practice.hint', { name })}
          </Text>
        ) : null}

        {turns.map((turn, i) => (
          <Animated.View key={i} entering={FadeInDown.duration(220)} style={styles.turn}>
            <View style={[styles.bubble, turn.from === 'me' ? styles.mine : styles.theirs]}>
              <Text variant="body" tint={turn.from === 'me' ? colors.onPrimary : colors.textPrimary}>
                {turn.text}
              </Text>
            </View>
            {turn.feedback ? (
              <View style={styles.feedback} testID={`practice-feedback-${i}`} accessible accessibilityLabel={t('practice.feedbackA11y', { score: Math.round(turn.feedback.score), good: turn.feedback.good, better: turn.feedback.better })}>
                <View style={styles.row}>
                  <Fil mood="happy" size={28} pose="peek" aura={false} particles={false} />
                  <Text variant="smallStrong" tint={colors.primary} style={styles.flex}>
                    {t('practice.score', { score: Math.max(0, Math.min(10, Math.round(turn.feedback.score))) })}
                  </Text>
                </View>
                <Text variant="small" color="textSecondary">
                  ✓ {turn.feedback.good}
                </Text>
                <Text variant="small" color="textSecondary">
                  → {turn.feedback.better}
                </Text>
              </View>
            ) : null}
          </Animated.View>
        ))}

        {busy ? (
          <Text variant="caption" color="textTertiary" style={styles.typing} testID="practice-typing">
            {t('practice.typing', { name })}
          </Text>
        ) : null}
        {task.status === 'error' && task.error ? <ErrorState error={task.error} onRetry={task.retry} /> : null}

        {over ? (
          <Animated.View entering={FadeIn}>
            <Card style={styles.result} testID="practice-result">
              <Text variant="heading">{success ? t('practice.win.title') : ended ? t('practice.left.title', { name }) : t('practice.limit.title')}</Text>
              <Text variant="small" color="textSecondary">
                {success ? t('practice.win.body', { name }) : ended ? t('practice.left.body') : t('practice.limit.body')}
              </Text>
            </Card>
          </Animated.View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

export default function Practice(): React.ReactElement {
  const [persona, setPersona] = useState<Persona>('shy');
  const [goal, setGoal] = useState<PracticeGoal>('keep_going');
  const [started, setStarted] = useState(false);
  // Each new practice starts from a clean chat.
  const [round, setRound] = useState(0);

  if (started) {
    return (
      <PracticeChat
        key={round}
        persona={persona}
        goal={goal}
        onRestart={() => {
          setStarted(false);
          setRound((r) => r + 1);
        }}
      />
    );
  }

  return (
    <Screen back onBack={() => goBack('/radar')} title={t('practice.title')} subtitle={t('practice.subtitle')} testID="screen-practice-setup">
      <PlanGate task="practice">
        <Section title={t('practice.who')}>
          <View style={styles.personas}>
            {PERSONAS.map((p) => {
              const on = persona === p;
              return (
                <Pressable
                  key={p}
                  testID={`practice-persona-${p}`}
                  depth="subtle"
                  haptic="selection"
                  onPress={() => setPersona(p)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${PERSONA_NAME[p]}. ${t(`practice.persona.${p}` as Key)}`}
                  style={[styles.persona, on && styles.personaOn]}
                >
                  <Avatar name={PERSONA_NAME[p]} hue={PERSONA_HUE[p]} size={40} ring={on ? colors.primary : undefined} />
                  <View style={styles.flex}>
                    <Text variant="bodyStrong">{PERSONA_NAME[p]}</Text>
                    <Text variant="caption" color="textSecondary">
                      {t(`practice.persona.${p}` as Key)}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </Section>
        <Section title={t('practice.goal')}>
          <Segmented<PracticeGoal>
            accessibilityLabel={t('practice.goal')}
            value={goal}
            onChange={setGoal}
            options={PRACTICE_GOALS.map((g) => ({ value: g, label: t(`practice.goal.${g}` as Key) }))}
          />
          <Text variant="small" color="textSecondary">
            {t(`practice.goalHint.${goal}` as Key, { name: PERSONA_NAME[persona] })}
          </Text>
        </Section>
        <Button testID="practice-start" label={t('practice.go', { name: PERSONA_NAME[persona] })} icon="play" size="lg" full onPress={() => setStarted(true)} />
        <Text variant="caption" color="textTertiary" align="center">
          {t('practice.private')}
        </Text>
      </PlanGate>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  chat: { gap: space.md, paddingBottom: space.lg, paddingTop: space.sm },
  header: { gap: space.md },
  meter: { gap: 6 },
  hint: { marginTop: space.lg },
  turn: { gap: space.xs },
  bubble: { maxWidth: '82%', paddingHorizontal: space.md + 2, paddingVertical: space.sm + 2, borderRadius: radius.lg - 4 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.primary, borderBottomRightRadius: 6 },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.surfaceHigh, borderBottomLeftRadius: 6 },
  feedback: { alignSelf: 'flex-end', maxWidth: '92%', gap: 4, padding: space.md, borderRadius: radius.md, backgroundColor: colors.primarySoft },
  typing: { alignSelf: 'flex-start', paddingLeft: space.sm },
  result: { gap: space.sm },
  personas: { gap: space.sm },
  persona: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  personaOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, paddingBottom: space.xs },
  input: {
    ...type.body,
    flex: 1,
    color: colors.textPrimary,
    backgroundColor: colors.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: space.lg,
    paddingTop: 11,
    paddingBottom: 11,
    maxHeight: 120,
    minHeight: 44,
  },
  sendActive: { backgroundColor: colors.primary, borderColor: colors.primary },
});
