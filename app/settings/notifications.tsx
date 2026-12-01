import React, { useEffect, useMemo, useState } from 'react';
import { AppState, Linking, Platform, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, toneColor, type Tone } from '@/design/colors';
import { fonts } from '@/design/typography';
import { radius, space } from '@/design/layout';
import { planNotifications } from '@/domain/notifyPlan';
import { useReadings } from '@/hooks/useReadings';
import { notificationPermission, notificationsSupported, requestNotificationPermission } from '@/services/notifications';
import { useDatesStore } from '@/state/datesStore';
import type { NotificationPrefs } from '@/domain/types';
import { useProfileStore } from '@/state/profileStore';
import { toast } from '@/state/toastStore';
import { relativeFuture } from '@/utils/time';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Icon, type IconName } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Segmented } from '@/ui/Segmented';
import { Text } from '@/ui/Text';
import { ToggleRow } from '@/ui/Toggle';
import { t, type Key } from '@/i18n';

const HOURS = [7, 8, 9, 10, 12, 18, 20];
const hour = (h: number) => `${String(h).padStart(2, '0')}:00`;

type Kind = 'dailyBrief' | 'replyNudges' | 'coolingAlerts' | 'dateReminders' | 'filTips';

/** Each kind of notification with its own color, so the list scans at a glance. */
const KINDS: { key: Kind; icon: IconName; tone: Tone; label: Key; hint: Key }[] = [
  { key: 'dateReminders', icon: 'calendar', tone: 'secondary', label: 'notif.dates', hint: 'notif.datesHint' },
  { key: 'replyNudges', icon: 'message-circle', tone: 'primary', label: 'notif.nudges', hint: 'notif.nudgesHint' },
  { key: 'dailyBrief', icon: 'sun', tone: 'warning', label: 'notif.brief', hint: 'notif.briefHint' },
  { key: 'coolingAlerts', icon: 'trending-down', tone: 'accent', label: 'notif.cooling', hint: 'notif.coolingHint' },
  { key: 'filTips', icon: 'zap', tone: 'positive', label: 'notif.tips', hint: 'notif.tipsHint' },
];

export default function NotificationSettings(): React.ReactElement {
  const prefs = useProfileStore((s) => s.profile.notifications);
  const updateNotifications = useProfileStore((s) => s.updateNotifications);
  const dates = useDatesStore((s) => s.dates);
  const { readings, now } = useReadings();
  const [permission, setPermission] = useState<'granted' | 'denied' | 'undetermined'>('undetermined');
  const plan = useMemo(() => planNotifications(readings, dates, { ...prefs, enabled: true }, now).slice(0, 3), [readings, dates, prefs, now]);

  // Checked again on coming back to the app: it may have been changed in the phone's settings.
  useEffect(() => {
    const check = () => void notificationPermission().then(setPermission);
    check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => sub.remove();
  }, []);

  const setEnabled = async (on: boolean) => {
    if (!on) {
      updateNotifications({ enabled: false });
      return;
    }
    const granted = await requestNotificationPermission();
    setPermission(granted ? 'granted' : 'denied');
    if (granted) {
      updateNotifications({ enabled: true });
      toast.success(t('notif.enabled'));
    } else {
      toast.error(notificationsSupported ? t('notif.blocked') : t('notif.unavailable'));
    }
  };

  // Turned on here but blocked in the phone's settings: nothing would arrive, so it isn't "on".
  const blocked = prefs.enabled && permission === 'denied' && notificationsSupported;
  const on = prefs.enabled && !blocked;
  const statusTone = toneColor[on ? 'positive' : 'warning'];

  return (
    <Screen back title={t('notif.title')} subtitle={t('notif.subtitle')} testID="screen-notifications">
      <View style={[styles.status, { borderColor: on ? 'rgba(110,226,174,0.3)' : 'rgba(255,197,110,0.3)' }]}>
        <LinearGradient colors={[statusTone.bg, 'rgba(0,0,0,0)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} pointerEvents="none" />
        <View style={styles.statusHead}>
          <View style={[styles.bell, { backgroundColor: statusTone.bg }]}>
            <Icon name={on ? 'bell' : 'bell-off'} size={26} tint={statusTone.fg} />
          </View>
          <View style={styles.flex}>
            <Text variant="heading">{on ? t('notif.statusOn') : blocked ? t('notif.statusBlocked') : t('notif.statusOff')}</Text>
            <Text variant="small" color="textSecondary">
              {on ? t('notif.statusOnBody') : blocked ? t('notif.blocked') : t('notif.statusOffBody')}
            </Text>
          </View>
        </View>
        {on ? (
          <Button testID="notif-master" label={t('notif.turnOff')} icon="bell-off" variant="ghost" size="sm" onPress={() => void setEnabled(false)} style={styles.offButton} />
        ) : (
          <Button testID="notif-master" label={t('notif.turnOn')} icon="bell" size="lg" full onPress={() => void setEnabled(true)} />
        )}
        {permission === 'denied' && notificationsSupported && Platform.OS !== 'web' ? <Button label={t('notif.openSettings')} variant="secondary" icon="settings" full onPress={() => void Linking.openSettings()} /> : null}
        <Text variant="caption" color="textTertiary">
          {t('notif.allowHint')}
        </Text>
      </View>

      <Section title={t('notif.whatSend')}>
        <Card padded={false} style={!on && styles.dim}>
          {KINDS.map((k, i) => {
            const c = toneColor[k.tone];
            return (
              <View key={k.key} style={[styles.kind, i > 0 && styles.kindBorder]}>
                <View style={[styles.kindIcon, { backgroundColor: c.bg }]}>
                  <Icon name={k.icon} size={17} tint={c.fg} />
                </View>
                <View style={styles.flex}>
                  <ToggleRow label={t(k.label)} description={t(k.hint)} value={prefs[k.key]} onChange={(v) => updateNotifications({ [k.key]: v } as Partial<NotificationPrefs>)} disabled={!on} />
                </View>
              </View>
            );
          })}
        </Card>
      </Section>

      {prefs.dailyBrief ? (
        <Section title={t('notif.briefTime')}>
          <View style={styles.hours}>
            {HOURS.map((h) => {
              const selected = prefs.briefHour === h;
              return (
                <Pressable key={h} haptic="selection" onPress={() => updateNotifications({ briefHour: h })} accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={hour(h)} style={[styles.hour, selected && styles.hourOn]}>
                  <Icon name={h < 12 ? 'sun' : 'sunset'} size={14} tint={selected ? colors.textInverse : colors.textTertiary} />
                  <Text variant="label" tint={selected ? colors.textInverse : colors.textSecondary}>
                    {hour(h)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Section>
      ) : null}

      <Section title={t('notif.quietTitle')}>
        <Card style={styles.quiet}>
          <View style={styles.quietHead}>
            <View style={[styles.kindIcon, { backgroundColor: colors.primarySoft }]}>
              <Icon name="moon" size={17} color="primary" />
            </View>
            <Text style={styles.quietRange}>
              {hour(prefs.quietStart)} → {hour(prefs.quietEnd)}
            </Text>
          </View>
          <Text variant="small" color="textSecondary">
            {t('notif.quietLine', { start: hour(prefs.quietStart), end: hour(prefs.quietEnd) })}
          </Text>
          <Text variant="label" color="textSecondary">{t('notif.starts')}</Text>
          <Segmented accessibilityLabel={t('notif.quietStartA11y')} value={String(prefs.quietStart)} onChange={(v) => updateNotifications({ quietStart: Number(v) })} options={[{ value: '21', label: '21:00' }, { value: '22', label: '22:00' }, { value: '23', label: '23:00' }, { value: '0', label: '00:00' }]} />
          <Text variant="label" color="textSecondary">{t('notif.ends')}</Text>
          <Segmented accessibilityLabel={t('notif.quietEndA11y')} value={String(prefs.quietEnd)} onChange={(v) => updateNotifications({ quietEnd: Number(v) })} options={[{ value: '7', label: '07:00' }, { value: '8', label: '08:00' }, { value: '9', label: '09:00' }, { value: '10', label: '10:00' }]} />
        </Card>
      </Section>

      <Section title={t('notif.max')}>
        <Segmented accessibilityLabel={t('notif.maxA11y')} value={String(prefs.maxPerDay)} onChange={(v) => updateNotifications({ maxPerDay: Number(v) })} options={[{ value: '1', label: '1' }, { value: '2', label: '2' }, { value: '3', label: '3' }, { value: '5', label: '5' }]} />
        <Text variant="caption" color="textTertiary">{t('notif.maxHint')}</Text>
      </Section>

      {plan.length ? (
        <Section title={t('notif.comingUp')}>
          <Text variant="small" color="textSecondary">
            {t('notif.previewHint')}
          </Text>
          {plan.map((n) => (
            <View key={n.id} style={styles.notification}>
              <View style={styles.appIcon}>
                <Icon name="heart" size={14} tint={colors.onPrimary} />
              </View>
              <View style={styles.flex}>
                <View style={styles.notifHead}>
                  <Text variant="caption" color="textSecondary" style={styles.flex}>
                    Fil
                  </Text>
                  <Text variant="caption" color="textTertiary">
                    {relativeFuture(n.at.toISOString(), now)}
                  </Text>
                </View>
                <Text variant="smallStrong">{n.title}</Text>
                <Text variant="small" color="textSecondary">
                  {n.body}
                </Text>
              </View>
            </View>
          ))}
        </Section>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  status: { gap: space.md, padding: space.lg, borderRadius: radius.lg, borderWidth: 1, backgroundColor: colors.surface, overflow: 'hidden' },
  statusHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  bell: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  offButton: { alignSelf: 'flex-start' },
  dim: { opacity: 0.55 },
  kind: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingLeft: space.lg, paddingRight: space.lg },
  kindBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  kindIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  hours: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  hour: {
    flexBasis: '22%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 42,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  hourOn: { backgroundColor: colors.warning, borderColor: colors.warning },
  quiet: { gap: space.md },
  quietHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  quietRange: { fontFamily: fonts.serif, fontSize: 30, lineHeight: 34, color: colors.textPrimary },
  notification: {
    flexDirection: 'row',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceElevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  appIcon: { width: 30, height: 30, borderRadius: 8, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  notifHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
