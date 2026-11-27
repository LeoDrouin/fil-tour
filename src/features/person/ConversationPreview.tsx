import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import type { Person, Speaker } from '@/domain/types';
import { relativeTime } from '@/utils/time';
import { Avatar } from '@/ui/Avatar';
import { Badge } from '@/ui/Badge';
import { Card } from '@/ui/Card';
import { Icon } from '@/ui/Icon';
import { Text } from '@/ui/Text';
import { t, tn } from '@/i18n';

interface ConversationPreviewProps {
  person: Person;
  whoseTurn: Speaker | null;
  now: Date;
}

/** One tappable card: the last message, whose turn it is, and the way into the full chat. */
export function ConversationPreview({ person, whoseTurn, now }: ConversationPreviewProps): React.ReactElement {
  const open = () => router.push({ pathname: '/person/[id]/conversation', params: { id: person.id } });
  const last = person.messages[person.messages.length - 1];

  if (!last) {
    return (
      <Card testID="qa-conversation" onPress={open} accessibilityLabel={t('preview.a11y', { name: person.name, count: 0 })}>
        <View style={styles.row}>
          <View style={styles.emptyIcon}>
            <Icon name="message-circle" size={20} color="primary" />
          </View>
          <View style={styles.flex}>
            <Text variant="subheading">{t('person.convEmpty')}</Text>
            <Text variant="small" color="textSecondary">
              {t('person.convEmptyHint')}
            </Text>
          </View>
          <Icon name="chevron-right" size={18} color="textTertiary" />
        </View>
      </Card>
    );
  }

  const mine = last.from === 'me';
  return (
    <Card testID="qa-conversation" onPress={open} padded={false} accessibilityLabel={t('preview.a11y', { name: person.name, count: person.messages.length })}>
      <View style={[styles.row, styles.body]}>
        <Avatar name={person.name} photoUri={person.photoUri} hue={person.hue} size={44} />
        <View style={styles.flex}>
          <View style={styles.titleRow}>
            <Text variant="subheading" style={styles.flex} numberOfLines={1}>
              {person.name}
            </Text>
            {last.timeKnown ? (
              <Text variant="caption" color="textTertiary">
                {relativeTime(last.at, now)}
              </Text>
            ) : null}
          </View>
          <Text variant="small" color="textSecondary" numberOfLines={2}>
            {mine ? t('person.you') : ''}
            {last.text}
          </Text>
        </View>
      </View>
      <View style={styles.foot}>
        {whoseTurn === 'me' ? (
          <Badge label={t('person.yourTurn')} tone="accent" />
        ) : whoseTurn === 'them' ? (
          <Badge label={t('person.theirTurn', { name: person.name })} tone="muted" />
        ) : null}
        <View style={styles.flex} />
        <Text variant="label" color="textSecondary">
          {tn('preview.count_one', 'preview.count_other', person.messages.length)}
        </Text>
        <Icon name="chevron-right" size={16} color="textTertiary" />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  body: { padding: space.lg, alignItems: 'flex-start' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: 2 },
  emptyIcon: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  foot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.highlight,
  },
});
