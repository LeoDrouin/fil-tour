import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import type { NextMove } from '@/domain/nextMove';
import type { FilMood } from '@/domain/filMood';
import { Fil } from '@/fil/Fil';
import { setArchived } from '@/features/person/personActions';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { Text } from '@/ui/Text';
import { t } from '@/i18n';

const MOOD_FOR: Partial<Record<NextMove['action'], FilMood>> = {
  suggest_date: 'excited',
  reply_now: 'alert',
  confirm_date: 'excited',
  follow_up_date: 'happy',
  debrief: 'curious',
  wait: 'neutral',
  stop_chasing: 'worried',
  re_engage_later: 'sleepy',
  playful_ping: 'curious',
  change_topic: 'thinking',
  move_platform: 'happy',
  start: 'curious',
};

export function runMoveCta(move: NextMove, personId: string): void {
  const cta = move.cta;
  if (!cta) return;
  switch (cta.kind) {
    case 'reply':
      router.push({ pathname: '/reply', params: { personId, purpose: cta.purpose } });
      return;
    case 'plan_date':
      router.push({ pathname: '/date/plan', params: { personId } });
      return;
    case 'open_date':
      router.push({ pathname: '/date/[id]', params: { id: cta.dateId } });
      return;
    case 'import':
      router.push({ pathname: '/import', params: { personId, mode: 'paste' } });
      return;
    case 'archive':
      void setArchived(personId, true);
      return;
  }
}

/** The single most useful thing to do with this person, right now. */
export function NextMoveCard({ move, personId }: { move: NextMove; personId: string }): React.ReactElement {
  const confidence = t(`move.conf.${move.confidence}`);
  return (
    <View style={styles.card} testID="next-move">
      <LinearGradient colors={['rgba(183,148,255,0.16)', 'rgba(183,148,255,0.02)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <View style={styles.top}>
        <Text variant="metadata" color="primary" style={styles.flex} numberOfLines={1}>
          {t('person.advice')}
        </Text>
        {/* Confidence only means something once there is a conversation to read. */}
        {move.action !== 'start' ? <Badge label={confidence} tone={move.confidence === 'high' ? 'positive' : move.confidence === 'medium' ? 'primary' : 'muted'} /> : null}
      </View>
      <View style={styles.head}>
        <Fil mood={MOOD_FOR[move.action] ?? 'neutral'} size={52} pose="peek" aura={false} particles={false} />
        <Text variant="heading" style={styles.flex}>
          {move.headline}
        </Text>
      </View>
      <Text variant="small" color="textSecondary">
        {move.detail}
      </Text>
      {move.cta ? (
        <Button testID="next-move-cta" label={move.cta.label} full icon={move.cta.kind === 'reply' ? 'edit-3' : move.cta.kind === 'plan_date' ? 'calendar' : undefined} iconRight={move.cta.kind === 'reply' || move.cta.kind === 'plan_date' ? undefined : 'arrow-right'} onPress={() => runMoveCta(move, personId)} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.lg,
    gap: space.md,
    borderWidth: 1,
    borderColor: 'rgba(183,148,255,0.24)',
    overflow: 'hidden',
  },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1 },
});
