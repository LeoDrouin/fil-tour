import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, toneColor, type Tone } from '@/design/colors';
import { radius, space } from '@/design/layout';
import type { DoubleText } from '@/domain/doubleText';
import type { Flag } from '@/domain/flags';
import { FRIENDZONE_LABEL, type Clue, type FriendzoneVerdict } from '@/domain/friendzone';
import { Badge } from '@/ui/Badge';
import { Icon, type IconName } from '@/ui/Icon';
import { Text } from '@/ui/Text';
import { t, quote } from '@/i18n';

export const VERDICT_TONE: Record<FriendzoneVerdict, Tone> = {
  romantic: 'accent',
  ambiguous: 'warning',
  friendzone: 'secondary',
  cold: 'muted',
  unknown: 'muted',
};

export function VerdictBadge({ verdict }: { verdict: FriendzoneVerdict }): React.ReactElement {
  return <Badge label={FRIENDZONE_LABEL[verdict]} tone={VERDICT_TONE[verdict]} />;
}

/** Friends ↔ romance: a gradient line with a marker at the score. */
export function FriendzoneGauge({ score }: { score: number | null }): React.ReactElement {
  const pos = score === null ? null : Math.max(0, Math.min(100, score));
  return (
    <View
      style={styles.gauge}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={pos === null ? t('radar.gaugeNone') : t('radar.gaugeA11y', { value: pos })}
      accessibilityValue={pos === null ? undefined : { min: 0, max: 100, now: pos }}
    >
      <View style={styles.gaugeTrack}>
        <LinearGradient colors={[colors.secondary, colors.warning, colors.accent]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
        {pos !== null ? <View style={[styles.gaugeMarker, { left: `${pos}%` }]} /> : null}
      </View>
      <View style={styles.gaugeEnds}>
        <Text variant="caption" color="textTertiary">
          {t('radar.friends')}
        </Text>
        <Text variant="caption" color="textTertiary">
          {t('radar.romance')}
        </Text>
      </View>
    </View>
  );
}

export function ClueRow({ clue }: { clue: Clue }): React.ReactElement {
  return (
    <View style={styles.row}>
      <View style={[styles.dot, { backgroundColor: clue.good ? colors.positiveSoft : colors.warningSoft }]}>
        <Icon name={clue.good ? 'check' : 'alert-circle'} size={13} color={clue.good ? 'positive' : 'warning'} />
      </View>
      <Text variant="small" style={styles.flex}>
        {clue.text}
        {clue.quote ? <Text variant="small" color="textTertiary">{`  ${quote(clue.quote)}`}</Text> : null}
      </Text>
    </View>
  );
}

/** The user's share against theirs: one bar split where the user's part ends. */
export function BalanceBar({ myShare, name, height = 10 }: { myShare: number; name: string; height?: number }): React.ReactElement {
  const mine = Math.round(Math.max(0, Math.min(1, myShare)) * 100);
  return (
    <View accessible accessibilityLabel={t('radar.balanceA11y', { mine, theirs: 100 - mine, name })} style={styles.balance}>
      <View style={[styles.balanceTrack, { height, borderRadius: height / 2 }]}>
        <View style={{ flex: Math.max(mine, 1), backgroundColor: colors.primary }} />
        <View style={styles.balanceGap} />
        <View style={{ flex: Math.max(100 - mine, 1), backgroundColor: colors.accent }} />
      </View>
    </View>
  );
}

export function FlagRow({ flag, testID }: { flag: Flag; testID?: string }): React.ReactElement {
  const red = flag.kind === 'red';
  const tone = toneColor[red ? (flag.id === 'money' || flag.id === 'pressure' ? 'negative' : 'warning') : 'positive'];
  return (
    <View style={[styles.flag, { borderLeftColor: tone.fg }]} testID={testID} accessible accessibilityLabel={`${red ? t('radar.redFlag') : t('radar.greenFlag')}: ${flag.title}. ${flag.detail}`}>
      <View style={[styles.flagIcon, { backgroundColor: tone.bg }]}>
        <Icon name={red ? 'flag' : 'thumbs-up'} size={15} tint={tone.fg} />
      </View>
      <View style={styles.flex}>
        <Text variant="smallStrong">{flag.title}</Text>
        <Text variant="small" color="textSecondary">
          {flag.detail}
        </Text>
        {flag.quote ? (
          <Text variant="caption" color="textTertiary">
            {quote(flag.quote)}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const DT_ICON: Record<DoubleText['state'], IconName> = { none: 'check', wait: 'clock', nudge_ok: 'send', stop: 'pause-circle' };

/** The double-text guard, wherever the user is about to write. */
export function DoubleTextNote({ dt, action, testID }: { dt: DoubleText; action?: React.ReactNode; testID?: string }): React.ReactElement | null {
  if (dt.state === 'none') return null;
  const tone = toneColor[dt.state === 'nudge_ok' ? 'positive' : dt.state === 'stop' ? 'negative' : 'warning'];
  return (
    <View style={[styles.dt, { backgroundColor: tone.bg, borderColor: `${tone.fg}40` }]} testID={testID} accessible={!action} accessibilityLabel={`${dt.title}. ${dt.detail}`}>
      <Icon name={DT_ICON[dt.state]} size={18} tint={tone.fg} />
      <View style={styles.flex}>
        <Text variant="smallStrong" tint={tone.fg}>
          {dt.title}
        </Text>
        <Text variant="small" color="textSecondary">
          {dt.detail}
        </Text>
        {action}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gauge: { gap: 6 },
  gaugeTrack: { height: 10, borderRadius: 5, overflow: 'visible', backgroundColor: colors.surfaceHigh },
  gaugeMarker: {
    position: 'absolute',
    top: -5,
    width: 20,
    height: 20,
    marginLeft: -10,
    borderRadius: 10,
    backgroundColor: colors.textPrimary,
    borderWidth: 4,
    borderColor: colors.bg,
  },
  gaugeEnds: { flexDirection: 'row', justifyContent: 'space-between' },
  row: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start', paddingVertical: 3 },
  dot: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  balance: { gap: 4 },
  balanceTrack: { flexDirection: 'row', overflow: 'hidden', backgroundColor: colors.surfaceHigh },
  balanceGap: { width: 2, backgroundColor: colors.bg },
  flag: { flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, borderLeftWidth: 3 },
  flagIcon: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  dt: { flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.md, borderWidth: 1, alignItems: 'flex-start' },
});
