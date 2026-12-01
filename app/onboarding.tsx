import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useKeyboardOpen } from '@/hooks/useKeyboardOpen';
import Animated, { FadeIn, FadeInRight, FadeOutLeft, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@/design/colors';
import { radius, size, space } from '@/design/layout';
import { spring } from '@/design/motion';
import type { FilMood } from '@/domain/filMood';
import { APP_LABEL, DATING_APPS, HELP_AREAS, OBJECTIVES, type AppSource, type HelpArea } from '@/domain/types';
import { Fil } from '@/fil/Fil';
import { FilBubble } from '@/fil/FilBubble';
import { GenderPicker } from '@/features/onboarding/GenderPicker';
import { HELP_ICON, HELP_LABEL, OBJECTIVE_OPTIONS } from '@/features/onboarding/options';
import { haptics } from '@/services/haptics';
import { useHardwareBack } from '@/hooks/useHardwareBack';
import { requestNotificationPermission } from '@/services/notifications';
import { savedCode } from '@/services/backup';
import { cloudInfo } from '@/services/sync/sync';
import { shortDate } from '@/utils/time';
import { addSamplePerson } from '@/state/actions';
import { useProfileStore } from '@/state/profileStore';
import { Button } from '@/ui/Button';
import { Chip, ChipRow } from '@/ui/Chip';
import { Icon } from '@/ui/Icon';
import { IconButton } from '@/ui/IconButton';
import { Pressable } from '@/ui/Pressable';
import { Slider } from '@/ui/Slider';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { supabase } from '@/services/supabase';
import { getLanguage, LANG_LABEL, LANGS, t, type Key, type Lang } from '@/i18n';
import { Segmented } from '@/ui/Segmented';

const STEPS = 7;
const MOODS: FilMood[] = ['happy', 'curious', 'thinking', 'excited', 'proud', 'alert', 'celebrating'];
const LINES: Key[] = ['onb.line0', 'onb.line1', 'onb.line2', 'onb.line3', 'onb.line4', 'onb.line5', 'onb.line6'];

function stylePreview(humor: number, flirt: number, directness: number): string {
  if (flirt > 0.65 && directness > 0.6) return t('onb.preview1');
  if (flirt > 0.65) return t('onb.preview2');
  if (humor > 0.65 && directness > 0.6) return t('onb.preview3');
  if (humor > 0.65) return t('onb.preview4');
  if (directness > 0.65) return t('onb.preview5');
  return t('onb.preview6');
}

function Progress({ step }: { step: number }): React.ReactElement {
  const [width, setWidth] = useState(0);
  const style = useAnimatedStyle(() => ({ width: withSpring((width * (step + 1)) / STEPS, spring.soft) }));
  return (
    <View
      style={styles.track}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 1, max: STEPS, now: step + 1 }}
    >
      <Animated.View style={[styles.fill, style]} />
    </View>
  );
}

const ONBOARD_APPS: AppSource[] = [...DATING_APPS, 'instagram', 'irl'];

export default function Onboarding(): React.ReactElement {
  const insets = useSafeAreaInsets();
  const profile = useProfileStore((s) => s.profile);
  const update = useProfileStore((s) => s.update);
  const updateStyle = useProfileStore((s) => s.updateStyle);
  const updateNotifications = useProfileStore((s) => s.updateNotifications);
  const completeOnboarding = useProfileStore((s) => s.completeOnboarding);
  const [step, setStep] = useState(0);
  const keyboardOpen = useKeyboardOpen();
  const scroller = useRef<ScrollView>(null);
  // Signed in on a new device of an account that already syncs: offer its data before starting from scratch.
  const [backupAt, setBackupAt] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void Promise.all([cloudInfo().catch(() => null), savedCode().catch(() => null)]).then(([info, code]) => {
      if (alive && info && !code) setBackupAt(info.at);
    });
    return () => {
      alive = false;
    };
  }, []);
  // Every step starts at the top, whatever was scrolled on the previous one.
  useEffect(() => {
    scroller.current?.scrollTo({ y: 0, animated: false });
  }, [step]);

  const next = () => {
    haptics.tap();
    setStep((s) => Math.min(STEPS - 1, s + 1));
  };
  const back = () => setStep((s) => Math.max(0, s - 1));
  // Android's back button goes to the previous step instead of leaving the app.
  useHardwareBack(() => {
    if (step === 0) return false;
    back();
    return true;
  });

  const finish = (then: 'import' | 'example' | 'home') => {
    completeOnboarding();
    haptics.success();
    if (then === 'example') {
      const id = addSamplePerson();
      router.replace('/(tabs)');
      router.push({ pathname: '/person/[id]', params: { id } });
    } else if (then === 'import') {
      router.replace('/(tabs)');
      router.push({ pathname: '/import', params: { mode: 'screenshot' } });
    } else {
      router.replace('/(tabs)');
    }
  };

  const toggleHelp = (h: HelpArea) => update({ helpWith: profile.helpWith.includes(h) ? profile.helpWith.filter((x) => x !== h) : [...profile.helpWith, h] });
  const toggleApp = (a: AppSource) => update({ apps: profile.apps.includes(a) ? profile.apps.filter((x) => x !== a) : [...profile.apps, a] });
  const s = profile.style;

  const body = (() => {
    switch (step) {
      case 0:
        return (
          <View style={styles.gap}>
            {backupAt ? (
              <View style={styles.restore} testID="onb-restore">
                <Text variant="subheading">{t('onb.restoreTitle')}</Text>
                <Text variant="small" color="textSecondary">
                  {t('onb.restoreBody', { when: shortDate(backupAt) })}
                </Text>
                <Button testID="onb-restore-go" label={t('onb.restoreCta')} icon="download-cloud" variant="secondary" full onPress={() => router.push('/account')} />
              </View>
            ) : null}
            <Text variant="hero">{t('onb.meet')}</Text>
            <Segmented
              accessibilityLabel={t('you.language')}
              value={getLanguage()}
              onChange={(language: Lang) => update({ language })}
              options={LANGS.map((l) => ({ value: l, label: LANG_LABEL[l] }))}
            />
            {/* With accounts, the name is the username chosen at sign-up. */}
            {!supabase ? <TextField testID="onb-name" label={t('onb.nameLabel')} placeholder={t('onb.namePlaceholder')} value={profile.name} onChangeText={(name) => update({ name })} autoCapitalize="words" maxLength={40} returnKeyType="next" onSubmitEditing={next} /> : null}
            <GenderPicker />
          </View>
        );
      case 1:
        return (
          <View style={styles.grid}>
            {HELP_AREAS.map((h) => {
              const on = profile.helpWith.includes(h);
              return (
                <Pressable key={h} testID={`onb-help-${h}`} haptic="selection" onPress={() => toggleHelp(h)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={HELP_LABEL[h]} style={[styles.tile, on && styles.tileOn]}>
                  <Icon name={HELP_ICON[h]} size={20} tint={on ? colors.primary : colors.textSecondary} />
                  <Text variant="smallStrong" color={on ? 'textPrimary' : 'textSecondary'}>
                    {HELP_LABEL[h]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        );
      case 2:
        return (
          <ChipRow scroll={false}>
            {ONBOARD_APPS.map((a) => (
              <Chip key={a} label={APP_LABEL[a]} selected={profile.apps.includes(a)} onPress={() => toggleApp(a)} />
            ))}
          </ChipRow>
        );
      case 3:
        return (
          <View style={styles.gap}>
            <Slider testID="onb-humor" label={t('style.humor')} value={s.humor} onChange={(humor) => updateStyle({ humor })} ends={[t('style.sincere'), t('style.funny')]} accent={colors.secondary} />
            <Slider label={t('style.flirt')} value={s.flirt} onChange={(flirt) => updateStyle({ flirt })} ends={[t('style.subtle'), t('style.flirty')]} accent={colors.accent} />
            <Slider label={t('style.directness')} value={s.directness} onChange={(directness) => updateStyle({ directness })} ends={[t('style.easygoing'), t('style.direct')]} />
            <View style={styles.preview} accessibilityLabel={t('onb.previewA11y', { text: stylePreview(s.humor, s.flirt, s.directness) })}>
              <Text variant="metadata" color="textTertiary">
                {t('onb.previewLabel')}
              </Text>
              <Animated.View key={stylePreview(s.humor, s.flirt, s.directness)} entering={FadeIn.duration(200)} style={styles.previewBubble}>
                <Text variant="body" tint={colors.onPrimary}>
                  {stylePreview(s.humor, s.flirt, s.directness)}
                </Text>
              </Animated.View>
            </View>
          </View>
        );
      case 4:
        return (
          <View style={styles.list}>
            {OBJECTIVES.map((o) => {
              const on = profile.objective === o;
              return (
                <Pressable key={o} haptic="selection" onPress={() => update({ objective: o })} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={OBJECTIVE_OPTIONS[o].label} style={[styles.option, on && styles.tileOn]}>
                  <View style={styles.flex}>
                    <Text variant="subheading">{OBJECTIVE_OPTIONS[o].label}</Text>
                    <Text variant="small" color="textSecondary">{OBJECTIVE_OPTIONS[o].body}</Text>
                  </View>
                  <View style={[styles.radio, on && styles.radioOn]}>{on ? <View style={styles.radioDot} /> : null}</View>
                </Pressable>
              );
            })}
          </View>
        );
      case 5:
        return (
          <View style={styles.gap}>
            {[t('onb.notif1'), t('onb.notif2'), t('onb.notif3')].map((line) => (
              <View key={line} style={styles.bullet}>
                <Icon name="check" size={16} color="positive" />
                <Text variant="body">{line}</Text>
              </View>
            ))}
            <Text variant="small" color="textSecondary">{t('onb.quietNote')}</Text>
          </View>
        );
      default:
        return (
          <View style={styles.gap}>
            <Text variant="title">{profile.name ? t('onb.allSetName', { name: profile.name }) : t('onb.allSet')}</Text>
            <Text variant="body" color="textSecondary">
              {t('onb.allSetBody')}
            </Text>
          </View>
        );
    }
  })();

  const footer = (() => {
    if (step === 5) {
      return (
        <>
          <Button
            testID="onb-notif-on"
            label={t('onb.notifOn')}
            icon="bell"
            size="lg"
            full
            onPress={async () => {
              const ok = await requestNotificationPermission();
              updateNotifications({ enabled: ok });
              next();
            }}
          />
          <Button testID="onb-notif-skip" label={t('onb.notNow')} variant="ghost" onPress={next} full />
        </>
      );
    }
    if (step === 6) {
      return (
        <>
          <Button testID="onb-start" label={t('onb.start')} icon="image" size="lg" full onPress={() => finish('import')} />
          <Button testID="onb-example" label={t('onb.example')} variant="secondary" full onPress={() => finish('example')} />
          <Button testID="onb-home" label={t('onb.home')} variant="ghost" full onPress={() => finish('home')} />
        </>
      );
    }
    return <Button testID="onb-next" label={step === 0 ? t('onb.niceToMeet') : t('onb.continue')} iconRight="arrow-right" size="lg" full onPress={next} />;
  })();

  return (
    <View style={[styles.root, { paddingTop: insets.top + space.sm }]} testID="screen-onboarding">
      <View style={styles.top}>
        <View style={styles.backSlot}>{step > 0 ? <IconButton icon="chevron-left" label={t('common.back')} onPress={back} testID="onb-back" /> : null}</View>
        <Progress step={step} />
        <View style={styles.backSlot} />
      </View>
      {/* Android draws behind the keyboard (edge-to-edge): pad only while it is up, or the button hides behind it. */}
      <KeyboardAvoidingView style={styles.flex} behavior="padding" enabled={Platform.OS === 'ios' || keyboardOpen}>
        <ScrollView ref={scroller} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.column}>
            <View style={styles.filArea}>
              <Fil mood={MOODS[step] ?? 'happy'} size={step === 0 || step === 6 ? 150 : 110} />
              {/* Stretched: a bubble shrunk to its text loses the last word on Android. */}
              <FilBubble key={step} text={t(LINES[step] ?? 'onb.line0')} tail="none" style={styles.bubble} />
            </View>
            <Animated.View key={step} entering={FadeInRight.duration(280)} exiting={FadeOutLeft.duration(160)}>
              {body}
            </Animated.View>
          </View>
        </ScrollView>
        <View style={[styles.footer, { paddingBottom: keyboardOpen ? space.sm : Math.max(insets.bottom, space.lg) }]}>
          <View style={[styles.column, styles.footerInner]}>{footer}</View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.md, gap: space.sm },
  backSlot: { width: 44 },
  track: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.surfaceHigh, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2, backgroundColor: colors.primary },
  scroll: { flexGrow: 1, paddingHorizontal: space.xl, paddingVertical: space.lg },
  column: { width: '100%', maxWidth: size.contentMax, alignSelf: 'center', gap: space.xxl },
  filArea: { alignItems: 'center', gap: space.lg },
  bubble: { alignSelf: 'stretch' },
  gap: { gap: space.lg },
  restore: { gap: space.sm, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surfaceElevated, borderWidth: 1, borderColor: colors.primary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  tile: { width: '47%', flexGrow: 1, minHeight: 84, padding: space.lg, gap: space.sm, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  tileOn: { borderColor: colors.primary, backgroundColor: colors.surfaceElevated },
  list: { gap: space.md },
  option: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, minHeight: 72 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  preview: { gap: space.sm, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.bgDeep },
  previewBubble: { alignSelf: 'flex-end', maxWidth: '88%', backgroundColor: colors.primary, paddingHorizontal: space.md + 2, paddingVertical: space.sm + 2, borderRadius: radius.lg - 4, borderBottomRightRadius: 6 },
  bullet: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  footer: { paddingHorizontal: space.xl, paddingTop: space.md },
  footerInner: { gap: space.sm },
});
