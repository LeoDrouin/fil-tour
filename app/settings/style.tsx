import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { stylePreview } from '@/domain/stylePreview';
import { APP_LABEL, DATING_APPS, HELP_AREAS, OBJECTIVES, type BaseTone, type EmojiUse, type MessageLength, type Objective } from '@/domain/types';
import { HELP_ICON, HELP_LABEL, OBJECTIVE_OPTIONS } from '@/features/onboarding/options';
import { t } from '@/i18n';
import { useProfileStore } from '@/state/profileStore';
import { Card } from '@/ui/Card';
import { Chip, ChipRow } from '@/ui/Chip';
import { Pressable } from '@/ui/Pressable';
import { Screen } from '@/ui/Screen';
import { GenderPicker } from '@/features/onboarding/GenderPicker';
import { Section } from '@/ui/Section';
import { Slider } from '@/ui/Slider';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';

const TONES: { value: BaseTone; emoji: string }[] = [
  { value: 'warm', emoji: '🤗' },
  { value: 'playful', emoji: '😜' },
  { value: 'calm', emoji: '😌' },
  { value: 'bold', emoji: '🔥' },
];

const LENGTHS: { value: MessageLength; lines: number; label: 'style.short' | 'style.medium' | 'style.long'; hint: 'style.lengthShort' | 'style.lengthMedium' | 'style.lengthLong' }[] = [
  { value: 'short', lines: 1, label: 'style.short', hint: 'style.lengthShort' },
  { value: 'medium', lines: 2, label: 'style.medium', hint: 'style.lengthMedium' },
  { value: 'long', lines: 3, label: 'style.long', hint: 'style.lengthLong' },
];

const EMOJIS: { value: EmojiUse; sample: string; label: 'style.emojiNone' | 'style.emojiLight' | 'style.emojiLots' }[] = [
  { value: 'none', sample: 'Aa', label: 'style.emojiNone' },
  { value: 'light', sample: '🙂', label: 'style.emojiLight' },
  { value: 'lots', sample: '😍🔥', label: 'style.emojiLots' },
];

const GOAL_EMOJI: Record<Objective, string> = { relationship: '💞', open: '🌱', casual: '🍹', confidence: '💪' };

const LEARNED_COLOR = { safe: colors.positive, playful: colors.secondary, bold: colors.accent } as const;

/** A selectable tile: the visual first, the word under it. */
function Tile({ selected, onPress, label, hint, children, accent = colors.primary, half, testID }: { selected: boolean; onPress: () => void; label: string; hint?: string; children: React.ReactNode; accent?: string; half?: boolean; testID?: string }): React.ReactElement {
  return (
    <Pressable
      testID={testID}
      haptic="selection"
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      style={[styles.tile, half && styles.half, selected && { backgroundColor: `${accent}22`, borderColor: accent }]}
    >
      {children}
      <Text variant="label" color={selected ? 'textPrimary' : 'textSecondary'} align="center" numberOfLines={2}>
        {label}
      </Text>
      {hint ? (
        <Text variant="caption" color="textTertiary" align="center" numberOfLines={2}>
          {hint}
        </Text>
      ) : null}
    </Pressable>
  );
}

export default function StyleSettings(): React.ReactElement {
  const profile = useProfileStore((s) => s.profile);
  const update = useProfileStore((s) => s.update);
  const updateStyle = useProfileStore((s) => s.updateStyle);
  const s = profile.style;
  const picks = s.learned.picks;
  const total = picks.safe + picks.playful + picks.bold;
  const preview = stylePreview(s);

  return (
    <Screen back keyboard title={t('style.title')} subtitle={t('style.subtitle')} testID="screen-style">
      <View style={styles.preview}>
        <LinearGradient colors={['rgba(183,148,255,0.18)', 'rgba(255,143,184,0.08)', 'rgba(0,0,0,0)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} pointerEvents="none" />
        <Text variant="metadata" color="primary">
          {t('style.previewTitle')}
        </Text>
        <View style={[styles.bubble, styles.theirs]}>
          <Text variant="body">{t('style.previewThem')}</Text>
        </View>
        <Animated.View key={preview} entering={FadeIn.duration(220)} style={[styles.bubble, styles.mine]} testID="style-preview">
          <Text variant="body" tint={colors.onPrimary}>
            {preview}
          </Text>
        </Animated.View>
        <Text variant="caption" color="textTertiary">
          {t('style.previewHint')}
        </Text>
      </View>

      <Card testID="style-gender">
        <GenderPicker hint={false} />
      </Card>

      <Section title={t('style.voice')}>
        <Card style={styles.sliders}>
          <Slider testID="style-humor" label={`😄  ${t('style.humor')}`} value={s.humor} onChange={(humor) => updateStyle({ humor })} ends={[t('style.sincere'), t('style.funny')]} accent={colors.secondary} />
          <Slider label={`💋  ${t('style.flirt')}`} value={s.flirt} onChange={(flirt) => updateStyle({ flirt })} ends={[t('style.subtle'), t('style.flirty')]} accent={colors.accent} />
          <Slider label={`🎯  ${t('style.directness')}`} value={s.directness} onChange={(directness) => updateStyle({ directness })} ends={[t('style.easygoing'), t('style.direct')]} />
        </Card>
      </Section>

      <Section title={t('style.tone')}>
        <View style={styles.grid}>
          {TONES.map((tone) => (
            <Tile key={tone.value} testID={`tone-${tone.value}`} selected={s.tone === tone.value} onPress={() => updateStyle({ tone: tone.value })} label={t(`you.tone.${tone.value}`)} accent={colors.accent} half>
              <Text style={styles.emoji}>{tone.emoji}</Text>
            </Tile>
          ))}
        </View>
      </Section>

      <Section title={t('style.length')}>
        <View style={styles.grid}>
          {LENGTHS.map((l) => {
            const selected = s.length === l.value;
            return (
              <Tile key={l.value} testID={`length-${l.value}`} selected={selected} onPress={() => updateStyle({ length: l.value })} label={t(l.label)} hint={t(l.hint)} accent={colors.secondary}>
                <View style={styles.lines} aria-hidden>
                  {Array.from({ length: l.lines }, (_, i) => (
                    <View key={i} style={[styles.line, { width: i === l.lines - 1 && l.lines > 1 ? '60%' : '100%', backgroundColor: selected ? colors.secondary : colors.surfaceHigh }]} />
                  ))}
                </View>
              </Tile>
            );
          })}
        </View>
      </Section>

      <Section title={t('style.emoji')}>
        <View style={styles.grid}>
          {EMOJIS.map((e) => (
            <Tile key={e.value} testID={`emoji-${e.value}`} selected={s.emoji === e.value} onPress={() => updateStyle({ emoji: e.value })} label={t(e.label)} accent={colors.warning}>
              <Text style={[styles.emoji, e.value === 'none' && styles.noEmoji]}>{e.sample}</Text>
            </Tile>
          ))}
        </View>
      </Section>

      <Section title={t('style.lookingFor')}>
        <Text variant="caption" color="textTertiary">
          {t('style.lookingForHint')}
        </Text>
        <View style={styles.grid}>
          {OBJECTIVES.map((o) => (
            <Tile key={o} testID={`goal-${o}`} selected={profile.objective === o} onPress={() => update({ objective: o })} label={OBJECTIVE_OPTIONS[o].label} accent={colors.positive} half>
              <Text style={styles.emoji}>{GOAL_EMOJI[o]}</Text>
            </Tile>
          ))}
        </View>
      </Section>

      <Section title={t('style.learned')}>
        <Card style={styles.learned}>
          {total === 0 ? (
            <Text variant="small" color="textSecondary">
              {t('style.learnedEmpty')}
            </Text>
          ) : (
            <>
              {(['safe', 'playful', 'bold'] as const).map((k) => {
                const pct = Math.round((picks[k] / total) * 100);
                return (
                  <View key={k} style={styles.learnedRow} accessibilityLabel={t('style.learnedLine', { style: t(`deck.${k}`), pct })}>
                    <Text variant="smallStrong" style={styles.learnedLabel}>
                      {t(`deck.${k}`)}
                    </Text>
                    <View style={styles.bar}>
                      <View style={[styles.barFill, { width: `${Math.max(pct, 2)}%`, backgroundColor: LEARNED_COLOR[k] }]} />
                    </View>
                    <Text variant="label" color="textSecondary" style={styles.pct}>
                      {pct} %
                    </Text>
                  </View>
                );
              })}
              <Text variant="caption" color="textTertiary">
                {t('style.learnedHint')}
              </Text>
            </>
          )}
        </Card>
      </Section>

      <Section title={t('style.you')}>
        <Card style={styles.you}>
          <TextField label={t('style.yourName')} placeholder={t('style.namePlaceholder')} value={profile.name} onChangeText={(name) => update({ name })} maxLength={40} autoCapitalize="words" />
          <View style={styles.group}>
            <Text variant="label" color="textSecondary">{t('style.apps')}</Text>
            <Text variant="caption" color="textTertiary">{t('style.appsHint')}</Text>
            <ChipRow scroll={false}>
              {DATING_APPS.map((a) => {
                const on = profile.apps.includes(a);
                return <Chip key={a} label={APP_LABEL[a]} selected={on} onPress={() => update({ apps: on ? profile.apps.filter((x) => x !== a) : [...profile.apps, a] })} />;
              })}
            </ChipRow>
          </View>
          <View style={styles.group}>
            <Text variant="label" color="textSecondary">{t('style.helpWith')}</Text>
            <Text variant="caption" color="textTertiary">{t('style.helpWithHint')}</Text>
            <ChipRow scroll={false}>
              {HELP_AREAS.map((h) => {
                const on = profile.helpWith.includes(h);
                return <Chip key={h} label={HELP_LABEL[h]} icon={HELP_ICON[h]} selected={on} onPress={() => update({ helpWith: on ? profile.helpWith.filter((x) => x !== h) : [...profile.helpWith, h] })} />;
              })}
            </ChipRow>
          </View>
        </Card>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  preview: { gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: 'rgba(183,148,255,0.28)', overflow: 'hidden' },
  bubble: { maxWidth: '85%', paddingHorizontal: space.md + 2, paddingVertical: space.sm + 2, borderRadius: radius.lg - 4 },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.surfaceHigh, borderBottomLeftRadius: 6 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.primary, borderBottomRightRadius: 6 },
  sliders: { gap: space.lg },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: {
    flexBasis: '30%',
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 92,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  half: { flexBasis: '45%' },
  emoji: { fontSize: 26, lineHeight: 32 },
  noEmoji: { fontSize: 20, color: colors.textSecondary },
  lines: { width: 44, gap: 4, height: 28, justifyContent: 'center' },
  line: { height: 5, borderRadius: 3 },
  learned: { gap: space.md },
  learnedRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  learnedLabel: { width: 76 },
  bar: { flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.surfaceHigh, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4 },
  pct: { width: 44, textAlign: 'right' },
  you: { gap: space.lg },
  group: { gap: space.sm },
});
