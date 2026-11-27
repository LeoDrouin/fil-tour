import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors } from '@/design/colors';
import type { BadgeId, ChallengeId } from '@/domain/badges';
import { Icon, type IconName } from '@/ui/Icon';
import { t, type Key } from '@/i18n';

export const BADGE_META: Record<BadgeId, { icon: IconName; color: string }> = {
  first_chat: { icon: 'message-circle', color: colors.primary },
  first_date: { icon: 'heart', color: colors.accent },
  five_dates: { icon: 'calendar', color: colors.secondary },
  memory_keeper: { icon: 'bookmark', color: colors.warning },
  chatty: { icon: 'send', color: colors.positive },
  streak_2: { icon: 'zap', color: colors.secondary },
  streak_4: { icon: 'trending-up', color: colors.accent },
  gold: { icon: 'award', color: colors.gold },
  diamond: { icon: 'star', color: '#9BE7FF' },
  fil_fan: { icon: 'cpu', color: colors.primary },
};

export const CHALLENGE_META: Record<ChallengeId, { icon: IconName; color: string }> = {
  month_dates: { icon: 'calendar', color: colors.accent },
  month_people: { icon: 'user-plus', color: colors.primary },
  month_memories: { icon: 'bookmark', color: colors.secondary },
};

export const badgeName = (id: BadgeId, secret: boolean) => (secret ? t('badge.secret.name') : t(`badge.${id}.name` as Key));
export const badgeHint = (id: BadgeId, secret: boolean) => (secret ? t('badge.secret.hint') : t(`badge.${id}.hint` as Key));

/** A badge as a round emblem: its color when earned, grey with a lock until then. */
export function BadgeIcon({ id, earned, size = 56 }: { id: BadgeId; earned: boolean; size?: number }): React.ReactElement {
  const meta = BADGE_META[id];
  const lock = Math.round(size * 0.34);
  return (
    <View style={{ width: size, height: size }} aria-hidden>
      <LinearGradient
        colors={earned ? [`${meta.color}`, `${meta.color}55`] : ['#2E2A38', '#1C1924']}
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.8, y: 1 }}
        style={[styles.disc, { width: size, height: size, borderRadius: size / 2, borderColor: earned ? 'rgba(255,255,255,0.35)' : colors.border }]}
      >
        <Icon name={meta.icon} size={size * 0.42} tint={earned ? '#14101C' : colors.textTertiary} />
      </LinearGradient>
      {!earned ? (
        <View style={[styles.lock, { width: lock, height: lock, borderRadius: lock / 2 }]}>
          <Icon name="lock" size={lock * 0.55} color="textSecondary" />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  disc: { alignItems: 'center', justifyContent: 'center', borderWidth: 1.5 },
  lock: { position: 'absolute', right: -2, bottom: -2, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceHigh, borderWidth: 2, borderColor: colors.bg },
});
