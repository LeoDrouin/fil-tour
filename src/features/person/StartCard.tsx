import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, toneColor, type Tone } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { Fil } from '@/fil/Fil';
import { Icon, type IconName } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { t } from '@/i18n';

interface StartStep {
  icon: IconName;
  tone: Tone;
  title: string;
  hint: string;
  done: boolean;
  onPress: () => void;
  testID?: string;
}

/** For someone just added: the three things that make Fil useful, ticked off as they're done. */
export function StartCard({ name, steps }: { name: string; steps: StartStep[] }): React.ReactElement {
  const done = steps.filter((s) => s.done).length;
  return (
    <View style={styles.card} testID="start-card">
      <LinearGradient colors={['rgba(183,148,255,0.18)', 'rgba(255,143,184,0.08)', 'rgba(0,0,0,0)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <View style={styles.head}>
        <Fil mood="curious" size={52} pose="peek" aura={false} particles={false} />
        <View style={styles.flex}>
          <Text variant="heading">{t('person.start.title', { name })}</Text>
          <Text variant="caption" color="textTertiary">
            {t('person.start.progress', { done })}
          </Text>
        </View>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${(done / steps.length) * 100}%` }]} />
      </View>
      <View style={styles.steps}>
        {steps.map((s) => {
          const c = toneColor[s.tone];
          return (
            <Pressable key={s.title} testID={s.testID} depth="subtle" onPress={s.onPress} accessibilityLabel={`${s.title}. ${s.hint}`} accessibilityState={{ checked: s.done }} style={[styles.step, s.done && styles.stepDone]}>
              <View style={[styles.icon, { backgroundColor: s.done ? colors.positiveSoft : c.bg }]}>
                <Icon name={s.done ? 'check' : s.icon} size={18} tint={s.done ? colors.positive : c.fg} />
              </View>
              <View style={styles.flex}>
                <Text variant="bodyStrong" color={s.done ? 'textTertiary' : 'textPrimary'} style={s.done && styles.struck}>
                  {s.title}
                </Text>
                {!s.done ? (
                  <Text variant="caption" color="textSecondary">
                    {s.hint}
                  </Text>
                ) : null}
              </View>
              {!s.done ? <Icon name="chevron-right" size={18} color="textTertiary" /> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: 'rgba(183,148,255,0.28)', overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1, gap: 2 },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.surfaceHigh, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.primary },
  steps: { gap: space.sm },
  step: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surfaceElevated },
  stepDone: { backgroundColor: 'transparent' },
  icon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  struck: { textDecorationLine: 'line-through' },
});
