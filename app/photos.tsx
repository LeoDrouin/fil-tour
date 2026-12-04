/**
 * Photo ranking (VIP): the user's own photos, ranked best first, with the one
 * to put first, those to leave out, what each says and how to improve it.
 * Thumbnails come from the photos as they were sent, so removing or adding one
 * afterwards never shifts the ranking onto the wrong picture.
 */
import React, { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { APP_LABEL, type AppSource } from '@/domain/types';
import { EmptyState, ErrorState } from '@/fil/States';
import { FilBubble } from '@/fil/FilBubble';
import { FilHeadsUp } from '@/fil/FilHeadsUp';
import { FilThinking, PHRASES } from '@/fil/FilThinking';
import { ScreenshotPicker } from '@/features/import/ScreenshotPicker';
import { useScreenshotPick } from '@/features/import/useScreenshotPick';
import { cleanRanking } from '@/features/photos/ranking';
import { PlanGate, useFeatureAllowed } from '@/features/plans/PlanGate';
import { useAITask } from '@/hooks/useAITask';
import { PHOTO_RANK_MAX } from '@/services/ai/schemas';
import type { PickedImage } from '@/services/images';
import { styleContext } from '@/state/actions';
import { useHistoryStore } from '@/state/historyStore';
import { useProfileStore } from '@/state/profileStore';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Chip, ChipRow } from '@/ui/Chip';
import { Icon } from '@/ui/Icon';
import { RevealOnShow } from '@/ui/RevealOnShow';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Text } from '@/ui/Text';
import { t } from '@/i18n';

const DATING_APPS: readonly AppSource[] = ['tinder', 'hinge', 'bumble', 'raya', 'feeld', 'happn'];
const ROLE_TONE = { lead: 'positive', keep: 'primary', drop: 'negative' } as const;

export default function Photos(): React.ReactElement {
  const profile = useProfileStore((s) => s.profile);
  const log = useHistoryStore((s) => s.log);
  const [images, setImages] = useState<PickedImage[]>([]);
  const [sent, setSent] = useState<PickedImage[]>([]);
  const mine = DATING_APPS.filter((a) => profile.apps.includes(a));
  const apps = mine.length ? mine : DATING_APPS.slice(0, 3);
  const [app, setApp] = useState<AppSource | null>(mine.length === 1 ? mine[0]! : null);
  const task = useAITask('photoRank');
  const allowed = useFeatureAllowed('photoRank');
  const { add, preparing, dragging } = useScreenshotPick(PHOTO_RANK_MAX, images.length, setImages);
  const header = { back: true, title: t('photos.title'), subtitle: t('photos.subtitle'), testID: 'screen-photos' } as const;

  if (!allowed) {
    return (
      <Screen {...header}>
        <PlanGate task="photoRank">{null}</PlanGate>
      </Screen>
    );
  }

  const canRun = preparing === 0 && images.length >= 2;
  const run = async () => {
    const batch = images.slice(0, PHOTO_RANK_MAX);
    setSent(batch);
    const out = await task.run({ task: 'photoRank', images: batch.map((i) => i.input), app: app ? APP_LABEL[app] : '', style: styleContext(profile) });
    if (out) log({ kind: 'photos', title: t('photos.history'), texts: [out.summary, out.missing].filter((x) => x.trim()) });
  };

  const out = task.data;
  const ranking = out ? cleanRanking(out.ranking, sent.length) : [];
  return (
    <Screen {...header}>
      <ScreenshotPicker
        max={PHOTO_RANK_MAX}
        title={t('photos.pick', { max: PHOTO_RANK_MAX })}
        hint={t('photos.hint')}
        images={images}
        onAdd={add}
        preparing={preparing}
        dragging={dragging}
        onRemove={(i) => setImages((p) => p.filter((_, idx) => idx !== i))}
      />
      <View style={styles.apps}>
        <Text variant="metadata" color="textTertiary">
          {t('photos.app')}
        </Text>
        <View style={styles.bleed}>
          <ChipRow style={styles.pad}>
            <Chip testID="photos-app-any" label={t('photos.anyApp')} selected={app === null} onPress={() => setApp(null)} />
            {apps.map((a) => (
              <Chip key={a} testID={`photos-app-${a}`} label={APP_LABEL[a]} selected={app === a} onPress={() => setApp(a)} />
            ))}
          </ChipRow>
        </View>
      </View>
      {images.length === 1 ? (
        <Text variant="small" color="textSecondary" testID="photos-need-two">
          {t('photos.needTwo')}
        </Text>
      ) : null}
      <Button testID="photos-run" label={out ? t('photos.again') : t('photos.run')} icon="camera" size="lg" full disabled={!canRun} loading={task.status === 'loading'} onPress={() => void run()} />

      {task.status === 'loading' ? <FilThinking phrases={PHRASES.photos} compact /> : null}
      {task.status === 'error' && task.error ? <ErrorState error={task.error} onRetry={task.retry} /> : null}
      {out && task.status === 'success' ? (
        out.readable && ranking.length ? (
          <RevealOnShow key={out.summary}>
            <Animated.View entering={FadeIn} style={styles.results} testID="photos-result">
              <FilHeadsUp text={out.issue} />
              <Section title={t('photos.order')}>
                <View style={styles.list}>
                  {ranking.map((r, i) => {
                    const img = sent[Math.round(r.photo) - 1];
                    const score = Math.round(Math.max(0, Math.min(10, r.score)));
                    const role = t(`photos.role.${r.role}`);
                    return (
                      <Card key={`photo-${r.photo}`} testID={`photos-rank-${i + 1}`} style={[styles.row, r.role === 'lead' && styles.lead]}>
                        <View accessible accessibilityLabel={t('photos.rowA11y', { rank: i + 1, n: Math.round(r.photo), score, role })} style={styles.thumbWrap}>
                          {img ? <Image source={{ uri: img.uri }} style={styles.thumb} accessibilityLabel={t('photos.photoA11y', { n: Math.round(r.photo) })} /> : null}
                          <View style={styles.rank}>
                            <Text variant="caption" tint={colors.textInverse}>
                              {t('photos.rank', { n: i + 1 })}
                            </Text>
                          </View>
                        </View>
                        <View style={styles.flex}>
                          <View style={styles.head}>
                            <Badge label={role} tone={ROLE_TONE[r.role]} />
                            <Text variant="smallStrong" style={styles.score}>
                              {score}/10
                            </Text>
                          </View>
                          {r.vibe ? (
                            <Text variant="bodyStrong" style={styles.top}>
                              {r.vibe}
                            </Text>
                          ) : null}
                          {r.good ? (
                            <Text variant="small" color="textSecondary" style={styles.top}>
                              {r.good}
                            </Text>
                          ) : null}
                          {r.fix.trim() ? (
                            <View style={styles.fix}>
                              <Icon name="arrow-right" size={14} color="warning" />
                              <Text variant="small" style={styles.flex}>
                                {r.fix}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                      </Card>
                    );
                  })}
                </View>
              </Section>
              {out.summary ? <FilBubble text={out.summary} /> : null}
              {out.missing.trim() ? (
                <Card testID="photos-missing" style={styles.missing}>
                  <Icon name="plus-circle" size={16} color="accent" />
                  <View style={styles.flex}>
                    <Text variant="smallStrong">{t('photos.missing')}</Text>
                    <Text variant="small" color="textSecondary">
                      {out.missing}
                    </Text>
                  </View>
                </Card>
              ) : null}
            </Animated.View>
          </RevealOnShow>
        ) : (
          <RevealOnShow key="nothing">
            <EmptyState compact mood="worried" title={t('review.nothing')} body={out.issue || t('review.nothingBody')} />
          </RevealOnShow>
        )
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bleed: { marginHorizontal: -space.xl },
  pad: { paddingHorizontal: space.xl },
  apps: { gap: space.sm },
  results: { gap: space.xl },
  list: { gap: space.md },
  row: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  lead: { borderColor: colors.positive, borderWidth: 1 },
  thumbWrap: { width: 76 },
  thumb: { width: 76, height: 104, borderRadius: radius.sm, backgroundColor: colors.surfaceElevated },
  rank: { position: 'absolute', top: 4, left: 4, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.6)' },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  score: { marginLeft: 'auto' },
  top: { marginTop: space.xs },
  fix: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start', marginTop: space.sm },
  missing: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
});
