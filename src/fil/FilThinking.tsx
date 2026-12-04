import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { space } from '@/design/layout';
import { Button } from '@/ui/Button';
import { Skeleton } from '@/ui/Skeleton';
import { Text } from '@/ui/Text';
import { Fil } from './Fil';
import { t, type Key } from '@/i18n';

type PhraseSet = 'analyze' | 'replies' | 'transform' | 'openers' | 'profile' | 'dates' | 'debrief' | 'ask' | 'decode' | 'friendzone' | 'compat' | 'photos';
const phrases = (key: Key): string[] => t(key).split('|');

/** Rotating loading lines per task, read in the current language. */
export const PHRASES: Record<PhraseSet, string[]> = {
  get analyze() {
    return phrases('thinking.analyze');
  },
  get replies() {
    return phrases('thinking.replies');
  },
  get transform() {
    return phrases('thinking.transform');
  },
  get openers() {
    return phrases('thinking.openers');
  },
  get profile() {
    return phrases('thinking.profile');
  },
  get dates() {
    return phrases('thinking.dates');
  },
  get debrief() {
    return phrases('thinking.debrief');
  },
  get ask() {
    return phrases('thinking.ask');
  },
  get decode() {
    return phrases('thinking.decode');
  },
  get friendzone() {
    return phrases('thinking.friendzone');
  },
  get compat() {
    return phrases('thinking.compat');
  },
  get photos() {
    return phrases('thinking.photos');
  },
};

interface FilThinkingProps {
  phrases: readonly string[];
  onCancel?: () => void;
  /** Show placeholder lines under the message (for result areas). */
  skeleton?: boolean;
  compact?: boolean;
}

/** Contextual loading: Fil thinking with rotating, specific phrases. Never a bare spinner. */
export function FilThinking({ phrases, onCancel, skeleton = true, compact = false }: FilThinkingProps): React.ReactElement {
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setI((n) => (n + 1) % phrases.length), 1700);
    return () => clearInterval(id);
  }, [phrases.length]);
  const phrase = phrases[i] ?? '';
  return (
    <View style={[styles.wrap, compact && styles.compact]} accessibilityLiveRegion="polite" accessibilityLabel={phrase}>
      <Fil mood="thinking" size={compact ? 84 : 128} />
      {/* Full width, not shrunk to the text: Android measures a shrunk line a hair too narrow and drops its last word. */}
      <Animated.View key={phrase} entering={FadeIn.duration(240)} exiting={FadeOut.duration(160)} style={styles.phrase}>
        <Text variant="quote" align="center" color="textSecondary">
          {phrase}
        </Text>
      </Animated.View>
      {skeleton ? (
        <View style={styles.lines}>
          <Skeleton height={14} width="92%" />
          <Skeleton height={14} width="74%" />
          <Skeleton height={14} width="83%" />
        </View>
      ) : null}
      {onCancel ? <Button label={t('common.cancel')} variant="ghost" size="sm" onPress={onCancel} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: space.lg, paddingVertical: space.xxl },
  compact: { paddingVertical: space.lg, gap: space.md },
  phrase: { alignSelf: 'stretch' },
  lines: { alignSelf: 'stretch', gap: space.sm, alignItems: 'center' },
});
