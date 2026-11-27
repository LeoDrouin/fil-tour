import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors } from '@/design/colors';
import { fonts } from '@/design/typography';
import { radius, space } from '@/design/layout';
import { Avatar } from '@/ui/Avatar';
import { Icon } from '@/ui/Icon';
import { Text } from '@/ui/Text';

interface DateTicketProps {
  person: { name: string; photoUri?: string; hue: number };
  /** Small label at the top ("In 2 days", "Your date"). */
  eyebrow: string;
  /** The big line: when it is, or how long until. */
  title: string;
  subtitle: string;
  activity: string;
  place: string;
  /** Greyed out (cancelled). */
  muted?: boolean;
  testID?: string;
}

const WARM = ['rgba(255,143,184,0.34)', 'rgba(255,181,156,0.20)', 'rgba(183,148,255,0.14)'] as const;
const GREY = ['rgba(139,132,150,0.22)', 'rgba(139,132,150,0.08)', 'rgba(139,132,150,0.04)'] as const;

/** A date shown as a ticket: when on top, the plan below the tear line. */
export function DateTicket({ person, eyebrow, title, subtitle, activity, place, muted, testID }: DateTicketProps): React.ReactElement {
  const accent = muted ? colors.muted : colors.accent;
  return (
    <View style={[styles.ticket, { borderColor: muted ? colors.border : 'rgba(255,143,184,0.35)' }]} testID={testID}>
      <LinearGradient colors={muted ? GREY : WARM} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <View style={styles.top}>
        <View style={styles.flex}>
          <View style={[styles.eyebrow, { backgroundColor: muted ? colors.mutedSoft : 'rgba(255,143,184,0.2)' }]}>
            <Icon name={muted ? 'slash' : 'heart'} size={12} tint={accent} />
            <Text variant="caption" tint={accent} style={styles.eyebrowText} numberOfLines={1}>
              {eyebrow}
            </Text>
          </View>
          <Text style={[styles.title, muted && styles.struck]} numberOfLines={2}>
            {title}
          </Text>
          <Text variant="smallStrong" color="textSecondary">
            {subtitle}
          </Text>
        </View>
        <Avatar name={person.name} photoUri={person.photoUri} hue={person.hue} size={64} ring={accent} />
      </View>

      <View style={styles.tear} aria-hidden>
        <View style={[styles.notch, styles.notchLeft]} />
        <View style={styles.dash} />
        <View style={[styles.notch, styles.notchRight]} />
      </View>

      <View style={styles.plan}>
        <View style={styles.row}>
          <View style={[styles.icon, { backgroundColor: colors.secondarySoft }]}>
            <Icon name="coffee" size={15} color="secondary" />
          </View>
          <Text variant="bodyStrong" color={activity ? 'textPrimary' : 'textTertiary'} style={styles.flex} numberOfLines={2}>
            {activity}
          </Text>
        </View>
        <View style={styles.row}>
          <View style={[styles.icon, { backgroundColor: colors.primarySoft }]}>
            <Icon name="map-pin" size={15} color="primary" />
          </View>
          <Text variant="body" color={place ? 'textPrimary' : 'textTertiary'} style={styles.flex} numberOfLines={2}>
            {place}
          </Text>
        </View>
      </View>
    </View>
  );
}

const NOTCH = 18;

const styles = StyleSheet.create({
  ticket: { borderRadius: radius.lg, borderWidth: 1, backgroundColor: colors.surface, overflow: 'hidden' },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, padding: space.lg, paddingBottom: space.md },
  flex: { flex: 1 },
  eyebrow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 5, paddingHorizontal: space.sm + 2, paddingVertical: 4, borderRadius: radius.full, marginBottom: space.sm },
  eyebrowText: { fontFamily: fonts.semibold },
  title: { fontFamily: fonts.serif, fontSize: 34, lineHeight: 38, letterSpacing: -0.4, color: colors.textPrimary },
  struck: { textDecorationLine: 'line-through', color: colors.textSecondary },
  tear: { flexDirection: 'row', alignItems: 'center', height: NOTCH },
  notch: { width: NOTCH, height: NOTCH, borderRadius: NOTCH / 2, backgroundColor: colors.bg },
  notchLeft: { marginLeft: -NOTCH / 2 },
  notchRight: { marginRight: -NOTCH / 2 },
  dash: { flex: 1, height: 0, borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.18)', marginHorizontal: space.xs },
  plan: { gap: space.sm, padding: space.lg, paddingTop: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  icon: { width: 30, height: 30, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
});
