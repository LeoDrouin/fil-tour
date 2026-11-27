import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, personColor, toneColor, type Tone } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { ACTION_LABEL } from '@/domain/nextMove';
import { STAGE_LABEL, STAGE_TONE } from '@/domain/stage';
import type { PersonReading } from '@/domain/reading';
import { APP_LABEL } from '@/domain/types';
import { relativeTime } from '@/utils/time';
import { Avatar } from '@/ui/Avatar';
import { Badge } from '@/ui/Badge';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { t } from '@/i18n';

export function stageTone(r: PersonReading): Tone {
  return STAGE_TONE[r.stage];
}

/** A person as a card: who, their last message in a bubble, and Fil's next move. */
export function PersonRow({ reading, now }: { reading: PersonReading; now: Date }): React.ReactElement {
  const { person, signals, stage, move } = reading;
  const last = person.messages[person.messages.length - 1];
  const tone = toneColor[STAGE_TONE[stage]];
  const hue = personColor(person.hue);
  const mine = last?.from === 'me';
  const yourTurn = signals.whoseTurn === 'me' && signals.count > 0;
  const lastLine = last ? (mine ? t('row.you', { text: last.text }) : last.text) : t('row.noMessages');
  const where = person.channel !== person.source ? `${APP_LABEL[person.source]} → ${APP_LABEL[person.channel]}` : APP_LABEL[person.source];
  return (
    <Pressable
      testID={`person-row-${person.name}`}
      depth="subtle"
      onPress={() => router.push({ pathname: '/person/[id]', params: { id: person.id } })}
      accessibilityLabel={`${person.name}, ${STAGE_LABEL[stage]}${yourTurn ? t('row.a11yTurn') : ''}. ${lastLine}${/[.!?…]$/.test(lastLine.trim()) ? '' : '.'} ${t('row.a11yMove', { move: ACTION_LABEL[move.action] })}`}
      style={[styles.card, yourTurn && styles.cardTurn]}
    >
      <LinearGradient colors={[`${hue}26`, `${hue}00`]} start={{ x: 0, y: 0 }} end={{ x: 0.7, y: 0.6 }} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <View style={styles.head}>
        <Avatar name={person.name} photoUri={person.photoUri} hue={person.hue} size={52} ring={tone.fg} />
        <View style={styles.flex}>
          <View style={styles.line}>
            <Text variant="heading" numberOfLines={1} style={styles.name}>
              {person.name}
            </Text>
            {person.isSample ? <Badge label={t('common.example')} tone="muted" dot={false} /> : null}
          </View>
          <Text variant="caption" color="textTertiary" numberOfLines={1}>
            {where}
            {last?.timeKnown ? ` · ${relativeTime(last.at, now)}` : ''}
          </Text>
        </View>
        {yourTurn ? <Badge label={t('row.yourTurn')} tone="accent" /> : null}
      </View>

      <View style={[styles.bubble, mine ? styles.bubbleMine : last ? [styles.bubbleTheirs, { backgroundColor: `${hue}2E` }] : styles.bubbleEmpty]}>
        <Text variant="small" color={last ? 'textPrimary' : 'textTertiary'} numberOfLines={2}>
          {lastLine}
        </Text>
      </View>

      <View style={styles.move}>
        <View style={styles.moveIcon}>
          <Icon name="zap" size={12} color="primary" />
        </View>
        <Text variant="label" color="primary" numberOfLines={1} style={styles.flex}>
          {ACTION_LABEL[move.action]}
        </Text>
        <Icon name="chevron-right" size={16} color="textTertiary" />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  cardTurn: { borderWidth: 1, borderColor: 'rgba(255,143,184,0.35)' },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  name: { flexShrink: 1 },
  flex: { flex: 1 },
  bubble: { paddingHorizontal: space.md + 2, paddingVertical: space.sm + 2, borderRadius: radius.md },
  bubbleTheirs: { backgroundColor: colors.surfaceHigh, borderTopLeftRadius: 6, marginRight: space.x3 },
  bubbleMine: { backgroundColor: colors.primarySoft, borderTopRightRadius: 6, marginLeft: space.x3 },
  bubbleEmpty: { backgroundColor: colors.highlight, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border },
  move: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  moveIcon: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
});
