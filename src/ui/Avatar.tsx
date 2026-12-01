import React, { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, personColor } from '@/design/colors';
import { fonts } from '@/design/typography';
import { initials } from '@/domain/text';
import { Text } from './Text';

interface AvatarProps {
  name: string;
  photoUri?: string;
  hue?: number;
  size?: number;
  /** Status ring color (stage). */
  ring?: string;
}

export function Avatar({ name, photoUri, hue = 0, size = 48, ring }: AvatarProps): React.ReactElement {
  const color = personColor(hue);
  const inner = ring ? size - 6 : size;
  // A photo that can't be shown (file gone, unreadable) falls back to initials.
  const [broken, setBroken] = useState<string | null>(null);
  const showPhoto = !!photoUri && broken !== photoUri;
  return (
    <View
      aria-hidden
      style={[
        styles.ring,
        { width: size, height: size, borderRadius: size / 2 },
        ring ? { borderColor: ring, borderWidth: 1.5 } : null,
      ]}
    >
      {showPhoto ? (
        <Image source={{ uri: photoUri }} onError={() => setBroken(photoUri ?? null)} style={{ width: inner, height: inner, borderRadius: inner / 2 }} />
      ) : (
        <LinearGradient
          colors={[`${color}55`, `${color}14`]}
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.9, y: 1 }}
          style={[styles.mono, { width: inner, height: inner, borderRadius: inner / 2 }]}
        >
          <Text style={{ fontFamily: fonts.serif, fontSize: inner * 0.42, lineHeight: inner * 0.5, color }} maxFontSizeMultiplier={1}>
            {initials(name)}
          </Text>
        </LinearGradient>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { alignItems: 'center', justifyContent: 'center' },
  mono: { alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
});
