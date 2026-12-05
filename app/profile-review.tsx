import React, { useState } from 'react';
import { router } from 'expo-router';
import { PlanGate, useFeatureAllowed } from '@/features/plans/PlanGate';
import { Image, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { EmptyState, ErrorState } from '@/fil/States';
import { Fil } from '@/fil/Fil';
import { FilHeadsUp } from '@/fil/FilHeadsUp';
import { FilThinking, PHRASES } from '@/fil/FilThinking';
import { ScreenshotPicker } from '@/features/import/ScreenshotPicker';
import { useAITask } from '@/hooks/useAITask';
import { copyText } from '@/services/clipboard';
import type { PickedImage } from '@/services/images';
import { useScreenshotPick } from '@/features/import/useScreenshotPick';
import { styleContext } from '@/state/actions';
import { useHistoryStore } from '@/state/historyStore';
import { useProfileStore } from '@/state/profileStore';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Icon } from '@/ui/Icon';
import { Bar } from '@/ui/Meter';
import { Screen } from '@/ui/Screen';
import { RevealOnShow } from '@/ui/RevealOnShow';
import { Section } from '@/ui/Section';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { t } from '@/i18n';

const PRIORITY_TONE = { high: 'negative', medium: 'warning', low: 'muted' } as const;
const VERDICT_TONE = { keep: 'positive', improve: 'warning', replace: 'negative' } as const;

export default function ProfileReview(): React.ReactElement {
  const profile = useProfileStore((s) => s.profile);
  const log = useHistoryStore((s) => s.log);
  const [images, setImages] = useState<PickedImage[]>([]);
  const [bio, setBio] = useState('');
  const [prompts, setPrompts] = useState('');
  const task = useAITask('profileReview');
  const data = task.data;

  const { add, preparing, dragging } = useScreenshotPick(6, images.length, setImages);

  const run = async () => {
    const out = await task.run({ task: 'profileReview', images: images.map((i) => i.input), bio: bio.trim(), prompts: prompts.trim(), style: styleContext(profile) });
    if (out) log({ kind: 'profile', title: t('review.log'), texts: [out.bioRewrite] });
  };

  const allowed = useFeatureAllowed('profileReview');
  const canRun = preparing === 0 && (images.length > 0 || bio.trim().length > 10 || prompts.trim().length > 10);
  const improvements = data ? [...data.improvements].sort((a, b) => ['high', 'medium', 'low'].indexOf(a.priority) - ['high', 'medium', 'low'].indexOf(b.priority)) : [];

  if (!allowed) {
    return (
      <Screen back title={t('review.title')} subtitle={t('review.subtitle')} testID="screen-profile-review">
        <PlanGate task="profileReview">{null}</PlanGate>
      </Screen>
    );
  }

  return (
    <Screen back keyboard title={t('review.title')} subtitle={t('review.subtitle')} testID="screen-profile-review">
      <ScreenshotPicker max={6} title={t('review.yourProfile')} hint={t('review.hint')} images={images} onAdd={add} preparing={preparing} dragging={dragging} onRemove={(i) => setImages((p) => p.filter((_, idx) => idx !== i))} />
      <TextField label={t('review.bio')} placeholder={t('review.bioPlaceholder')} value={bio} onChangeText={setBio} multiline minHeight={80} maxLength={2000} />
      <TextField label={t('review.prompts')} placeholder={t('review.promptsPlaceholder')} value={prompts} onChangeText={setPrompts} multiline minHeight={80} maxLength={3000} />
      <Button testID="review-run" label={data ? t('review.again') : t('review.run')} icon="zap" size="lg" full disabled={!canRun} loading={task.status === 'loading'} onPress={run} />

      {task.status === 'loading' ? <FilThinking phrases={PHRASES.profile} compact /> : null}
      {task.status === 'error' && task.error ? <ErrorState error={task.error} onRetry={task.retry} /> : null}
      {data && task.status === 'success' ? (
        data.readable ? (
          <RevealOnShow key={data.firstImpression}>
          <Animated.View entering={FadeIn} style={styles.results}>
            <FilHeadsUp text={data.issue} />
            <Card level="elevated">
              <View style={styles.row}>
                <Fil mood="curious" size={64} pose="peek" aura={false} particles={false} />
                <Text variant="quote" style={styles.flex}>
                  {data.firstImpression}
                </Text>
              </View>
              <View style={styles.scores}>
                {(['photos', 'bio', 'prompts', 'coherence'] as const).map((k) => {
                  const v = Math.max(0, Math.min(10, data.scores[k]));
                  return (
                    <View key={k} style={styles.score} accessible accessibilityLabel={t('review.scoreA11y', { label: t(`review.score.${k}`), value: v })}>
                      <View style={styles.scoreHead}>
                        <Text variant="smallStrong">{t(`review.score.${k}`)}</Text>
                        <Text variant="smallStrong">{v.toFixed(0)}/10</Text>
                      </View>
                      <Bar value={v * 10} color={v >= 7 ? colors.positive : v >= 5 ? colors.primary : colors.warning} />
                    </View>
                  );
                })}
              </View>
            </Card>

            {improvements.length ? (
              <Section title={t('review.improve')}>
                {improvements.map((imp) => (
                  <Card key={`${imp.area}-${imp.issue}`}>
                    <View style={styles.impHead}>
                      <Text variant="subheading" style={styles.flex}>{imp.area}</Text>
                      <Badge label={t(`review.priority.${imp.priority}`)} tone={PRIORITY_TONE[imp.priority]} />
                    </View>
                    <Text variant="small" color="textSecondary">{imp.issue}</Text>
                    <View style={styles.fix}>
                      <Icon name="arrow-right" size={14} color="positive" />
                      <Text variant="small" style={styles.flex}>{imp.fix}</Text>
                    </View>
                  </Card>
                ))}
              </Section>
            ) : null}

            {data.strengths.length ? (
              <Section title={t('review.working')}>
                <Card>
                  {data.strengths.map((s, i) => (
                    <View key={`${i}-${s}`} style={styles.fix}>
                      <Icon name="check" size={14} color="positive" />
                      <Text variant="small" style={styles.flex}>{s}</Text>
                    </View>
                  ))}
                </Card>
              </Section>
            ) : null}

            {data.photoNotes.length && images.length ? (
              <Section title={t('review.photos')}>
                {data.photoNotes.map((n) => {
                  const img = images[n.photo - 1];
                  return (
                    <Card key={`photo-${n.photo}`}>
                      <View style={styles.row}>
                        {img ? <Image source={{ uri: img.uri }} style={styles.thumb} accessibilityLabel={t('review.photoA11y', { n: n.photo })} /> : null}
                        <View style={styles.flex}>
                          <Badge label={t(`review.verdict.${n.verdict}`)} tone={VERDICT_TONE[n.verdict]} />
                          <Text variant="small" color="textSecondary" style={styles.top}>{n.note}</Text>
                        </View>
                      </View>
                    </Card>
                  );
                })}
              </Section>
            ) : null}

            {data.bioRewrite ? (
              <Section title={t('review.bioRewrite')}>
                <Card testID="review-bio-copy" onPress={() => void copyText(data.bioRewrite, t('review.bioCopied'))} accessibilityHint={t('review.tapCopy')}>
                  <Text variant="body">{data.bioRewrite}</Text>
                  <Text variant="caption" color="primary" style={styles.top}>{t('review.tapCopy')}</Text>
                </Card>
                <Button testID="review-write-bio" label={t('review.writeBio')} icon="feather" size="sm" variant="ghost" onPress={() => router.push('/bio')} />
              </Section>
            ) : null}

            {data.conversationHooks.length ? (
              <Section title={t('review.hooks')}>
                <View style={styles.hooks}>
                  {data.conversationHooks.map((h, i) => (
                    <Badge key={`${i}-${h}`} label={h} tone="accent" />
                  ))}
                </View>
              </Section>
            ) : null}
          </Animated.View>
          </RevealOnShow>
        ) : (
          <RevealOnShow key="nothing">
            <EmptyState compact mood="worried" title={t('review.nothing')} body={data.issue || t('review.nothingBody')} />
          </RevealOnShow>
        )
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  results: { gap: space.xxl },
  row: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  flex: { flex: 1 },
  scores: { gap: space.md, marginTop: space.lg },
  score: { gap: space.xs },
  scoreHead: { flexDirection: 'row', justifyContent: 'space-between' },
  cap: { textTransform: 'capitalize' },
  impHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.xs },
  fix: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start', marginTop: space.sm },
  thumb: { width: 64, height: 96, borderRadius: radius.sm },
  top: { marginTop: space.xs },
  hooks: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
