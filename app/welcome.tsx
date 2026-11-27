import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeIn, FadeInDown, FadeInRight, FadeInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { colors } from '@/design/colors';
import { fonts } from '@/design/typography';
import { radius, size, space } from '@/design/layout';
import { PAID_PLANS, PLAN_INFO, type Plan } from '@/domain/plans';
import { Fil } from '@/fil/Fil';
import { DateTicket } from '@/features/dates/DateTicket';
import { TierBadge } from '@/features/goals/TierBadge';
import { AnimatedBar } from '@/features/goals/tiers';
import { PLAN_STYLE, PlanBadge } from '@/features/plans/PlanBadge';
import { planBenefits, planPrice } from '@/features/plans/planInfo';
import { haptics } from '@/services/haptics';
import { useHardwareBack } from '@/hooks/useHardwareBack';
import { supabase, useSession } from '@/services/supabase';
import { useIntroStore } from '@/state/introStore';
import { t } from '@/i18n';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { IconButton } from '@/ui/IconButton';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';

const STEPS = 4;
const PLANS_STEP = STEPS - 1;

/** Slide 1: a conversation read at a glance. */
function ReadingMock(): React.ReactElement {
  return (
    <View style={styles.mockWrap}>
      <Fil mood="happy" size={104} />
      <Animated.View entering={FadeInUp.delay(200).duration(400)} style={styles.mockCard}>
        <View style={styles.mockHead}>
          <View style={styles.dot} />
          <Text variant="label" color="positive">
            {t('welcome.mock.read')}
          </Text>
        </View>
        {[
          { label: t('welcome.mock.engagement'), value: 0.88, color: colors.primary },
          { label: t('welcome.mock.momentum'), value: 0.64, color: colors.accent },
        ].map((m, i) => (
          <View key={m.label} style={styles.metric}>
            <Text variant="caption" color="textSecondary" style={styles.metricLabel}>
              {m.label}
            </Text>
            <View style={styles.flex}>
              <AnimatedBar value={m.value} color={m.color} height={6} delay={350 + i * 150} />
            </View>
          </View>
        ))}
        <View style={styles.mockNext}>
          <Icon name="zap" size={13} color="primary" />
          <Text variant="label" color="primary" style={styles.flex}>
            {t('welcome.mock.next')}
          </Text>
        </View>
      </Animated.View>
    </View>
  );
}

/** Slide 2: their message, and three ways to answer it. */
function RepliesMock(): React.ReactElement {
  const cards = [
    { label: t('deck.safe'), color: colors.positive, text: t('welcome.mock.safe') },
    { label: t('deck.playful'), color: colors.secondary, text: t('welcome.mock.playful') },
    { label: t('deck.bold'), color: colors.accent, text: t('welcome.mock.bold') },
  ];
  return (
    <View style={styles.mockWrap}>
      <View style={[styles.bubble, styles.theirs]}>
        <Text variant="body">{t('welcome.mock.them')}</Text>
      </View>
      <View style={styles.replies}>
        {cards.map((c, i) => (
          <Animated.View key={c.label} entering={FadeInRight.delay(200 + i * 140).duration(380)} style={[styles.reply, { borderColor: `${c.color}55` }]}>
            <View style={[styles.replyPill, { backgroundColor: `${c.color}22` }]}>
              <Text variant="caption" tint={c.color} style={styles.pillText}>
                {c.label}
              </Text>
            </View>
            <Text variant="body" style={styles.flex}>
              {c.text}
            </Text>
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

/** Slide 3: a planned date and a tier reached. */
function DatesMock(): React.ReactElement {
  return (
    <View style={styles.mockWrap}>
      <View style={styles.ticketWrap}>
        <DateTicket person={{ name: 'Maya', hue: 1 }} eyebrow={t('welcome.mock.tomorrow')} title="Maya" subtitle={t('welcome.mock.when')} activity={t('welcome.mock.what')} place="Paris 10e" />
      </View>
      <Animated.View entering={FadeInUp.delay(300).springify()} style={styles.tierToast}>
        <TierBadge tier="gold" size={48} pulse />
        <Text variant="bodyStrong" tint="#FFD46B">
          {t('welcome.mock.tier')}
        </Text>
      </Animated.View>
    </View>
  );
}

const SLIDES = [
  { title: 'welcome.s1.title', body: 'welcome.s1.body', Visual: ReadingMock },
  { title: 'welcome.s2.title', body: 'welcome.s2.body', Visual: RepliesMock },
  { title: 'welcome.s3.title', body: 'welcome.s3.body', Visual: DatesMock },
] as const;

/**
 * The first thing a new install shows, before any account: what Fil does,
 * in three short slides, then the plans. Then sign-up (or onboarding).
 */
export default function Welcome(): React.ReactElement {
  const insets = useSafeAreaInsets();
  const session = useSession();
  const finish = useIntroStore((s) => s.finish);
  const [step, setStep] = useState(0);
  const [plan, setPlan] = useState<Plan>('gold');
  const scroller = useRef<ScrollView>(null);

  useEffect(() => {
    scroller.current?.scrollTo({ y: 0, animated: false });
  }, [step]);

  const go = (to: number) => {
    haptics.tap();
    setStep(Math.max(0, Math.min(PLANS_STEP, to)));
  };
  // Android's back button steps back through the slides, like the on-screen arrow.
  useHardwareBack(() => {
    if (step === 0) return false;
    go(step - 1);
    return true;
  });
  const done = (chosen: Plan | null) => {
    haptics.success();
    finish(chosen);
    router.replace(supabase && !session ? '/login' : '/');
  };

  const slide = step < PLANS_STEP ? SLIDES[step] : null;

  return (
    <View style={[styles.root, { paddingTop: insets.top + space.sm }]} testID="screen-welcome">
      <LinearGradient colors={['rgba(143,91,255,0.22)', 'rgba(255,143,184,0.06)', 'rgba(11,10,15,0)']} style={styles.glow} pointerEvents="none" />
      <View style={styles.top}>
        <View style={styles.side}>
          {step > 0 ? <IconButton icon="chevron-left" label={t('common.back')} onPress={() => go(step - 1)} testID="welcome-back" /> : null}
        </View>
        <View style={styles.dots} accessibilityLabel={t('welcome.progress', { step: step + 1, total: STEPS })}>
          {Array.from({ length: STEPS }, (_, i) => (
            <View key={i} style={[styles.progressDot, i === step && styles.progressDotOn, i < step && styles.progressDotDone]} />
          ))}
        </View>
        <View style={[styles.side, styles.sideRight]}>
          {step < PLANS_STEP ? <Button testID="welcome-skip" label={t('welcome.skip')} variant="ghost" size="sm" onPress={() => go(PLANS_STEP)} /> : null}
        </View>
      </View>

      <ScrollView ref={scroller} contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.column}>
          {slide ? (
            <Animated.View key={step} entering={FadeInRight.duration(320)} style={styles.slide}>
              <slide.Visual />
              <View style={styles.copy}>
                <Text variant="hero" align="center" accessibilityRole="header">
                  {t(slide.title)}
                </Text>
                <Text variant="body" color="textSecondary" align="center">
                  {t(slide.body)}
                </Text>
              </View>
            </Animated.View>
          ) : (
            <Animated.View key="plans" entering={FadeIn.duration(300)} style={styles.plans}>
              <View style={styles.copy}>
                <Text variant="hero" align="center" accessibilityRole="header">
                  {t('welcome.plans.title')}
                </Text>
                <Text variant="body" color="textSecondary" align="center">
                  {t('welcome.plans.subtitle')}
                </Text>
              </View>
              {PAID_PLANS.map((p, i) => {
                const selected = plan === p;
                const accent = PLAN_STYLE[p].fg;
                return (
                  <Animated.View key={p} entering={FadeInDown.delay(i * 90).duration(320)}>
                    <Pressable
                      testID={`welcome-plan-${p}`}
                      haptic="selection"
                      onPress={() => setPlan(p)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      accessibilityLabel={`${t(`plan.${p}`)}, ${planPrice(p)}`}
                      style={[styles.plan, selected && { borderColor: accent, backgroundColor: `${accent}14` }]}
                    >
                      {p === 'gold' ? (
                        <View style={[styles.popular, { backgroundColor: accent }]}>
                          <Text variant="caption" tint={colors.textInverse} style={styles.pillText}>
                            {t('welcome.plans.popular')}
                          </Text>
                        </View>
                      ) : null}
                      <View style={styles.planHead}>
                        <View style={[styles.radio, selected && { borderColor: accent }]}>{selected ? <View style={[styles.radioDot, { backgroundColor: accent }]} /> : null}</View>
                        <PlanBadge plan={p} size="md" />
                        <View style={styles.flex} />
                        <Text style={styles.price}>{planPrice(p)}</Text>
                      </View>
                      <View style={styles.perDay}>
                        <Icon name="cpu" size={14} tint={accent} />
                        <Text variant="smallStrong">{t('plans.perDay', { count: PLAN_INFO[p].dailyAI })}</Text>
                      </View>
                      {selected
                        ? planBenefits(p).map((b, j) => (
                            <Animated.View key={b.key} entering={FadeInDown.delay(j * 40).duration(240)} style={styles.benefit}>
                              <Icon name={b.icon} size={14} tint={accent} />
                              <Text variant="small" color="textSecondary" style={styles.flex}>
                                {t(b.key, b.params)}
                              </Text>
                            </Animated.View>
                          ))
                        : null}
                    </Pressable>
                  </Animated.View>
                );
              })}
            </Animated.View>
          )}
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.lg) }]}>
        <View style={styles.column}>
          {step < PLANS_STEP ? (
            <>
              <Button testID="welcome-next" label={step === PLANS_STEP - 1 ? t('welcome.seePlans') : t('welcome.next')} iconRight="arrow-right" size="lg" full onPress={() => go(step + 1)} />
              {step === 0 ? <Button testID="welcome-have-account" label={t('welcome.haveAccount')} variant="ghost" onPress={() => done(null)} /> : null}
            </>
          ) : (
            <>
              <Button testID="welcome-start" label={t('welcome.plans.startWith', { plan: t(`plan.${plan}`) })} iconRight="arrow-right" size="lg" full onPress={() => done(plan)} />
              <Text variant="caption" color="textTertiary" align="center">
                {t('welcome.plans.soonNote', { plan: t(`plan.${plan}`) })}
              </Text>
            </>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  glow: { position: 'absolute', top: 0, left: 0, right: 0, height: 420 },
  flex: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.md, minHeight: 44 },
  side: { width: 96, flexDirection: 'row' },
  sideRight: { justifyContent: 'flex-end' },
  dots: { flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 6 },
  progressDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.surfaceHigh },
  progressDotOn: { width: 22, backgroundColor: colors.primary },
  progressDotDone: { backgroundColor: 'rgba(183,148,255,0.5)' },
  scroll: { flexGrow: 1, paddingHorizontal: space.xl, paddingVertical: space.lg },
  column: { width: '100%', maxWidth: size.contentMax, alignSelf: 'center', gap: space.sm },
  slide: { gap: space.xxl, alignItems: 'stretch' },
  copy: { gap: space.sm },
  mockWrap: { alignItems: 'center', gap: space.lg, minHeight: 300, justifyContent: 'center' },
  mockCard: { alignSelf: 'stretch', gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surfaceElevated, borderWidth: 1, borderColor: 'rgba(183,148,255,0.25)' },
  mockHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.positive },
  metric: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  metricLabel: { width: 84 },
  mockNext: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingTop: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  bubble: { maxWidth: '82%', paddingHorizontal: space.md + 2, paddingVertical: space.sm + 2, borderRadius: radius.lg - 4 },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.surfaceHigh, borderBottomLeftRadius: 6 },
  replies: { alignSelf: 'stretch', gap: space.sm },
  reply: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1 },
  replyPill: { paddingHorizontal: space.sm, paddingVertical: 3, borderRadius: radius.full, minWidth: 74, alignItems: 'center' },
  pillText: { fontFamily: fonts.semibold },
  ticketWrap: { alignSelf: 'stretch' },
  tierToast: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, paddingLeft: space.sm, paddingRight: space.lg, borderRadius: radius.full, backgroundColor: 'rgba(255,212,107,0.12)', borderWidth: 1, borderColor: 'rgba(255,212,107,0.35)' },
  plans: { gap: space.md },
  plan: { gap: space.sm, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.border },
  popular: { position: 'absolute', top: -1, right: space.lg, paddingHorizontal: space.sm, paddingVertical: 2, borderBottomLeftRadius: radius.sm, borderBottomRightRadius: radius.sm },
  planHead: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.xs },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  price: { fontFamily: fonts.serif, fontSize: 24, lineHeight: 28, color: colors.textPrimary },
  perDay: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: 22 + space.md },
  benefit: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: 22 + space.md },
  footer: { paddingHorizontal: space.xl, paddingTop: space.md, gap: space.sm, backgroundColor: colors.bg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
