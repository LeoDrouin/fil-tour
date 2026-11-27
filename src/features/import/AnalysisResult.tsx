import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { colors, personColor } from '@/design/colors';
import { radius, space } from '@/design/layout';
import type { FilMood } from '@/domain/filMood';
import type { Speaker } from '@/domain/types';
import type { AnalyzeOutput } from '@/services/ai/schemas';
import { Fil } from '@/fil/Fil';
import { FilHeadsUp } from '@/fil/FilHeadsUp';
import { SuggestionDeck } from '@/features/replies/SuggestionDeck';
import { Badge } from '@/ui/Badge';
import { Card } from '@/ui/Card';
import { Icon, type IconName } from '@/ui/Icon';
import { Ring } from '@/ui/Meter';
import { Pressable } from '@/ui/Pressable';
import { Section } from '@/ui/Section';
import { Text } from '@/ui/Text';
import { t, tn, quote } from '@/i18n';

const MOMENTUM_TONE = { rising: 'positive', steady: 'primary', cooling: 'warning', stalled: 'negative' } as const;

export function moodForInterest(interest: number, momentum: AnalyzeOutput['momentum']): FilMood {
  if (momentum === 'stalled') return 'worried';
  if (interest >= 75) return 'excited';
  if (interest >= 55) return 'happy';
  if (momentum === 'cooling') return 'worried';
  return 'thinking';
}

function Signal({ icon, color, text, evidence }: { icon: IconName; color: string; text: string; evidence?: string }): React.ReactElement {
  return (
    <View style={styles.signal}>
      <Icon name={icon} size={15} tint={color} />
      <View style={styles.flex}>
        <Text variant="small">{text}</Text>
        {evidence ? (
          <Text variant="caption" color="textTertiary">
            {quote(evidence)}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/**
 * The AI's own heads-up, or ours when it transcribed a message cut by the edge
 * of a screenshot ("…" at the start) without saying so.
 */
export function headsUpFor(result: AnalyzeOutput): string {
  if (result.issue.trim()) return result.issue;
  return result.messages.some((m) => /^(…|\.\.\.)/.test(m.text.trim())) ? t('import.cutOff') : '';
}

interface AnalysisResultProps {
  result: AnalyzeOutput;
  speakers: Speaker[];
  onFlip: (index: number) => void;
  name: string;
  personId?: string;
  /** Their color, so their messages look the same as everywhere else. */
  hue?: number;
}

/** The screenshot reading: verdict first, then evidence, then what to say. */
export function AnalysisResult({ result, speakers, onFlip, name, personId, hue }: AnalysisResultProps): React.ReactElement {
  const [showChat, setShowChat] = useState(false);
  const interest = Math.max(0, Math.min(100, Math.round(result.interest)));
  return (
    <View style={styles.wrap} testID="analysis-result">
      <FilHeadsUp text={headsUpFor(result)} />
      <Animated.View entering={FadeInDown.duration(380)}>
        <Card level="elevated" style={styles.hero}>
          <View style={styles.heroTop}>
            <Fil mood={moodForInterest(interest, result.momentum)} size={96} />
            <View style={styles.heroMeta}>
              <Ring value={interest} size={84} label={t('result.interest')} color={interest >= 60 ? colors.positive : interest >= 40 ? colors.primary : colors.warning} />
            </View>
          </View>
          <View style={styles.badges}>
            <Badge label={t(`result.momentum.${result.momentum}`)} tone={MOMENTUM_TONE[result.momentum]} />
            {result.tone ? <Badge label={result.tone} tone="muted" dot={false} /> : null}
            {result.platform ? <Badge label={result.platform} tone="muted" dot={false} /> : null}
          </View>
          <Text variant="quote">{result.summary}</Text>
        </Card>
      </Animated.View>

      <Section title={t('result.nextMove')}>
        <Card>
          <Text variant="heading">{result.nextMove.headline}</Text>
          <Text variant="small" color="textSecondary" style={styles.top}>
            {result.nextMove.why}
          </Text>
        </Card>
      </Section>

      {result.replies.length > 0 ? (
        <Section title={t('result.whatToSay')}>
          <SuggestionDeck suggestions={result.replies} personId={personId} />
        </Section>
      ) : null}

      {result.positives.length + result.negatives.length > 0 ? (
        <Section title={t('result.signals')}>
          <Card>
            <View style={styles.signals}>
              {result.positives.map((p) => (
                <Signal key={`p-${p.text}`} icon="check-circle" color={colors.positive} text={p.text} evidence={p.evidence} />
              ))}
              {result.negatives.map((p) => (
                <Signal key={`n-${p.text}`} icon="alert-triangle" color={colors.warning} text={p.text} evidence={p.evidence} />
              ))}
            </View>
          </Card>
        </Section>
      ) : null}

      {result.unanswered.length > 0 ? (
        <Section title={t('result.unanswered')}>
          <Card>
            <View style={styles.signals}>
              {result.unanswered.map((q, i) => (
                <Signal key={`${i}-${q}`} icon="help-circle" color={colors.primary} text={q} />
              ))}
            </View>
          </Card>
        </Section>
      ) : null}

      {result.opportunities.length > 0 ? (
        <Section title={t('result.opportunities')}>
          <Card>
            <View style={styles.signals}>
              {result.opportunities.map((o, i) => (
                <Signal key={`${i}-${o}`} icon="zap" color={colors.accent} text={o} />
              ))}
            </View>
          </Card>
        </Section>
      ) : null}

      <Section title={t('result.whoSaid')} action={{ label: showChat ? t('result.hide') : t('result.show', { count: result.messages.length }), onPress: () => setShowChat((v) => !v) }}>
        {showChat ? (
          <View style={styles.chat}>
            <Text variant="caption" color="textTertiary">
              {t('result.tapFix')}
            </Text>
            {result.messages.map((m, i) => {
              const mine = speakers[i] === 'me';
              return (
                <Pressable
                  key={`${i}-${m.text.slice(0, 12)}`}
                  depth="subtle"
                  haptic="selection"
                  onPress={() => onFlip(i)}
                  accessibilityLabel={t('result.bubbleA11y', { who: mine ? t('paste.you') : name, text: m.text })}
                  style={[styles.bubble, mine ? styles.mine : [styles.theirs, { backgroundColor: personColor(hue) }]]}
                >
                  <Text variant="small" tint={colors.onPrimary}>
                    {m.text}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : (
          <Text variant="small" color="textSecondary">
            {tn('result.readCount_one', 'result.readCount_other', result.messages.length, { them: speakers.filter((s) => s === 'them').length, name: name || t('paste.them') })}
          </Text>
        )}
      </Section>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xxl },
  flex: { flex: 1 },
  hero: { gap: space.md },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroMeta: { alignItems: 'center' },
  badges: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  top: { marginTop: space.xs },
  signals: { gap: space.md },
  signal: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  chat: { gap: space.xs + 2, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.bgDeep },
  bubble: { maxWidth: '84%', paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.md },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.primary },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.surfaceElevated },
});
