import { router } from 'expo-router';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import type { FilMood } from '@/domain/filMood';
import type { AIError } from '@/services/ai/schemas';
import { Button } from '@/ui/Button';
import type { IconName } from '@/ui/Icon';
import { Text } from '@/ui/Text';
import { Fil } from './Fil';
import { getLanguage, t } from '@/i18n';

interface EmptyStateProps {
  title: string;
  body: string;
  mood?: FilMood;
  action?: { label: string; onPress: () => void; icon?: IconName };
  secondary?: { label: string; onPress: () => void };
  compact?: boolean;
  testID?: string;
}

/** Designed empty state: Fil, one honest line, one clear action. */
export function EmptyState({ title, body, mood = 'curious', action, secondary, compact, testID }: EmptyStateProps): React.ReactElement {
  return (
    <Animated.View testID={testID} entering={FadeInDown.duration(360)} style={[styles.empty, compact && styles.compact]}>
      <Fil mood={mood} size={compact ? 88 : 116} pose={compact ? 'peek' : 'sit'} />
      <View style={styles.text}>
        <Text variant={compact ? 'heading' : 'title'} align="center">
          {title}
        </Text>
        <Text variant="body" color="textSecondary" align="center">
          {body}
        </Text>
      </View>
      {action ? <Button label={action.label} icon={action.icon} onPress={action.onPress} size="lg" /> : null}
      {secondary ? <Button label={secondary.label} variant="ghost" onPress={secondary.onPress} /> : null}
    </Animated.View>
  );
}

/**
 * English keeps the server's specific message; other languages use a translated
 * one per error code. A missing AI key is explained to users in plain words, and
 * the setup hint only shows in development builds.
 */
function errorMessage(error: AIError): string {
  if (error.code === 'not_configured') return __DEV__ ? `${t('aiMsg.not_configured')} ${t('aiMsg.not_configuredDev')}` : t('aiMsg.not_configured');
  return getLanguage() === 'en' ? error.message : t(`aiMsg.${error.code}`);
}

/** Inline error with Fil, the reason, and retry when it can help. */
export function ErrorState({ error, onRetry, onDismiss }: { error: AIError; onRetry?: () => void; onDismiss?: () => void }): React.ReactElement {
  return (
    <Animated.View entering={FadeInDown.duration(280)} style={styles.error} accessibilityRole="alert">
      <Fil mood="worried" size={72} pose="peek" aura={false} particles={false} />
      <View style={styles.errorText}>
        <Text variant="subheading">{t(`aiError.${error.code}`)}</Text>
        <Text variant="small" color="textSecondary">
          {errorMessage(error)}
        </Text>
        <View style={styles.errorActions}>
          {error.code === 'auth_required' ? <Button label={t('aiError.signIn')} icon="log-in" size="sm" onPress={() => router.push('/account')} /> : null}
          {error.code === 'quota_exceeded' || error.code === 'trial_over' || error.code === 'plan_required' ? <Button label={t('plans.see')} icon="star" size="sm" onPress={() => router.push('/plans')} /> : null}
          {/* Out of requests: a friend who joins brings some back, for free. */}
          {error.code === 'quota_exceeded' || error.code === 'trial_over' ? <Button testID="error-invite" label={t('credits.inviteShort')} icon="gift" size="sm" variant="secondary" onPress={() => router.push('/invite')} /> : null}
          {error.retryable && onRetry ? <Button label={t('common.tryAgain')} icon="refresh-cw" size="sm" onPress={onRetry} /> : null}
          {onDismiss ? <Button label={t('common.dismiss')} size="sm" variant="ghost" onPress={onDismiss} /> : null}
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: 'center', gap: space.lg, paddingVertical: space.x3, paddingHorizontal: space.lg },
  compact: { paddingVertical: space.xl, gap: space.md },
  text: { gap: space.sm, alignItems: 'center', maxWidth: 340 },
  error: {
    flexDirection: 'row',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    alignItems: 'flex-start',
  },
  errorText: { flex: 1, gap: space.xs },
  errorActions: { flexDirection: 'row', gap: space.sm, marginTop: space.sm, flexWrap: 'wrap' },
});
