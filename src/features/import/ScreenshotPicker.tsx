import React from 'react';
import { ActivityIndicator, Image, Platform, StyleSheet, View } from 'react-native';
import { useDesktop } from '@/design/responsive';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import type { PickedImage } from '@/services/images';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { t } from '@/i18n';

export const MAX_SCREENSHOTS = 6;

interface ScreenshotPickerProps {
  images: PickedImage[];
  onAdd: () => void;
  onRemove: (index: number) => void;
  max?: number;
  title?: string;
  hint?: string;
  /** Photos chosen and still being read: shown as tiles with a spinner. */
  preparing?: number;
  /** Computer: files are being dragged over the window (see useScreenshotPick). */
  dragging?: boolean;
}

/** Thumbnails of the chosen screenshots, in order, plus an add tile. */
export function ScreenshotPicker({ images, onAdd, onRemove, max = MAX_SCREENSHOTS, title = t('shots.choose'), hint, preparing = 0, dragging = false }: ScreenshotPickerProps): React.ReactElement {
  const desktop = useDesktop();
  if (dragging) {
    return (
      <View testID="shots-drop-zone" style={[styles.drop, styles.dropActive]}>
        <View style={styles.dropIcon}>
          <Icon name="download" size={26} color="primary" />
        </View>
        <Text variant="heading" align="center">
          {t('shots.dropHere')}
        </Text>
      </View>
    );
  }
  if (images.length === 0 && preparing === 0) {
    return (
      <Pressable testID="pick-screenshots" depth="subtle" onPress={onAdd} accessibilityLabel={t('shots.choose')} accessibilityHint={t('shots.pickHint', { max })} style={styles.drop}>
        <View style={styles.dropIcon}>
          <Icon name="image" size={26} color="primary" />
        </View>
        <Text variant="heading" align="center">
          {title}
        </Text>
        <Text variant="small" color="textSecondary" align="center">
          {hint ?? t('shots.hint', { max })}
        </Text>
        {Platform.OS === 'web' ? (
          <Text variant="caption" color="textTertiary" align="center">
            {desktop ? t('shots.dropHint') : null}
          </Text>
        ) : null}
      </Pressable>
    );
  }
  return (
    <Animated.View layout={LinearTransition} style={styles.grid}>
      {images.map((img, i) => (
        <Animated.View key={img.uri} entering={FadeIn} exiting={FadeOut} layout={LinearTransition} style={styles.thumbWrap}>
          <Image source={{ uri: img.uri }} style={styles.thumb} resizeMode="cover" accessibilityLabel={t('shots.thumb', { n: i + 1 })} />
          <View style={styles.index}>
            <Text variant="caption">{i + 1}</Text>
          </View>
          <Pressable onPress={() => onRemove(i)} accessibilityLabel={t('shots.remove', { n: i + 1 })} style={styles.remove} hitSlop={8}>
            <Icon name="x" size={14} color="textPrimary" />
          </Pressable>
        </Animated.View>
      ))}
      {Array.from({ length: preparing }, (_, i) => (
        <View key={`preparing-${i}`} testID="shot-preparing" accessible accessibilityLabel={t('shots.preparing')} style={[styles.thumbWrap, styles.add]}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ))}
      {images.length + preparing < max && preparing === 0 ? (
        <Pressable onPress={onAdd} accessibilityLabel={t('shots.addMore')} style={[styles.thumbWrap, styles.add]}>
          <Icon name="plus" size={22} color="textSecondary" />
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  dropActive: { borderColor: colors.primary, backgroundColor: colors.primarySoft, borderStyle: 'solid' },
  drop: {
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.x4,
    paddingHorizontal: space.xl,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(183,148,255,0.4)',
    backgroundColor: colors.surface,
  },
  dropIcon: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: space.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  thumbWrap: { width: '30%', aspectRatio: 0.52, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surface },
  thumb: { width: '100%', height: '100%' },
  index: { position: 'absolute', left: 6, top: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.scrim, alignItems: 'center', justifyContent: 'center' },
  remove: { position: 'absolute', right: 4, top: 4, width: 28, height: 28, borderRadius: 14, backgroundColor: colors.scrim, alignItems: 'center', justifyContent: 'center' },
  add: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderStyle: 'dashed', borderColor: colors.borderStrong },
});
