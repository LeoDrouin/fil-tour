/** Pieces shared by the admin screens. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { isOnline, type AdminUserRow } from '@/domain/admin';
import { PlanBadge } from '@/features/plans/PlanBadge';
import { t } from '@/i18n';
import type { AdminFailure } from '@/services/admin';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Skeleton } from '@/ui/Skeleton';
import { Text } from '@/ui/Text';
import { relativeTime, shortDate } from '@/utils/time';
import { fmtNum } from './format';

/** Placeholder blocks while the first load runs. */
export function AdminSkeleton({ testID }: { testID?: string }): React.ReactElement {
  return (
    <View style={styles.skeleton} testID={testID}>
      <View style={styles.skelRow}>
        <View style={styles.flex}>
          <Skeleton height={112} round={radius.md} />
        </View>
        <View style={styles.flex}>
          <Skeleton height={112} round={radius.md} />
        </View>
      </View>
      <Skeleton height={180} round={radius.lg} />
      <Skeleton height={180} round={radius.lg} />
    </View>
  );
}

/** Nothing to show: why, and a way to try again (none when the account isn't the admin). */
export function AdminError({ reason, onRetry }: { reason: AdminFailure; onRetry: () => void }): React.ReactElement {
  return (
    <Card testID="admin-error">
      <View style={styles.error}>
        <Icon name={reason === 'forbidden' ? 'lock' : reason === 'offline' ? 'wifi-off' : 'alert-triangle'} size={22} tint={reason === 'forbidden' ? colors.textSecondary : colors.warning} />
        <Text variant="body" align="center">
          {t(`admin.error.${reason}`)}
        </Text>
        {reason !== 'forbidden' && reason !== 'not_found' ? <Button label={t('admin.retry')} icon="refresh-cw" variant="secondary" onPress={onRetry} /> : null}
      </View>
    </Card>
  );
}

/** The name an account goes by here: its username, else its email. */
export function accountName(u: { username: string | null; email: string | null }): string {
  return u.username?.trim() || u.email || t('admin.users.noName');
}

/** "Online" or "seen 5 min ago", with a green dot when online. */
export function Presence({ lastSeenAt, now }: { lastSeenAt: string | null; now: number }): React.ReactElement {
  const online = isOnline(lastSeenAt, now);
  return (
    <View style={styles.presence}>
      {online ? <View style={styles.onlineDot} /> : null}
      <Text variant="caption" color={online ? 'positive' : 'textTertiary'} numberOfLines={1}>
        {online ? t('admin.users.online') : lastSeenAt ? t('admin.users.seen', { when: relativeTime(lastSeenAt, new Date(now)) }) : t('admin.users.neverSeen')}
      </Text>
    </View>
  );
}

/** One account in a list: who, plan, presence, today's AI. */
export function UserListItem({ user, now, selfId, onPress }: { user: AdminUserRow; now: number; selfId: string | null; onPress: () => void }): React.ReactElement {
  const name = accountName(user);
  const avatarHue = Math.abs([...user.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)) % 8;
  return (
    <Pressable depth="subtle" onPress={onPress} accessibilityRole="button" accessibilityLabel={`${name}, ${user.email ?? ''}, ${t(`plan.${user.plan}`)}`} style={styles.item} testID={`admin-user-${user.email ?? user.id}`}>
      <Avatar name={name} size={42} hue={avatarHue} />
      <View style={styles.itemBody}>
        <View style={styles.itemTop}>
          <Text variant="bodyStrong" numberOfLines={1} style={styles.shrink}>
            {name}
          </Text>
          {user.id === selfId ? (
            <View style={styles.tag}>
              <Text variant="caption" color="primary">
                {t('admin.users.you')}
              </Text>
            </View>
          ) : null}
          {user.banned ? (
            <View style={[styles.tag, styles.tagBad]}>
              <Text variant="caption" color="negative">
                {t('admin.users.suspended')}
              </Text>
            </View>
          ) : null}
        </View>
        {user.username && user.email ? (
          <Text variant="caption" color="textSecondary" numberOfLines={1}>
            {user.email}
          </Text>
        ) : null}
        <View style={styles.itemMeta}>
          <PlanBadge plan={user.isAdmin ? 'vip' : user.plan} admin={user.isAdmin} />
          {user.planUntil && !user.isAdmin ? (
            <Text variant="caption" color="textTertiary" numberOfLines={1}>
              {t('admin.users.until', { date: shortDate(user.planUntil) })}
            </Text>
          ) : null}
        </View>
        <View style={styles.itemMeta}>
          <Presence lastSeenAt={user.lastSeenAt} now={now} />
          <Text variant="caption" color="textTertiary">
            ·
          </Text>
          <Text variant="caption" color="textTertiary" numberOfLines={1}>
            {t('admin.users.aiToday', { count: fmtNum(user.aiToday) })}
          </Text>
        </View>
      </View>
      <Icon name="chevron-right" size={18} color="textTertiary" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  skeleton: { gap: space.md },
  skelRow: { flexDirection: 'row', gap: space.sm },
  error: { alignItems: 'center', gap: space.md, paddingVertical: space.md },
  presence: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
  onlineDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.positive },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md },
  itemBody: { flex: 1, gap: 3 },
  itemTop: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  itemMeta: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  tag: { paddingHorizontal: space.sm, paddingVertical: 1, borderRadius: radius.full, backgroundColor: colors.primarySoft },
  tagBad: { backgroundColor: colors.negativeSoft },
});
