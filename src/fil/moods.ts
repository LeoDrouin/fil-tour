import { colors } from '@/design/colors';
import type { FilMood } from '@/domain/filMood';

export type Particle = 'none' | 'sparkle' | 'heart' | 'z' | 'question' | 'bang' | 'orbit';

export interface MoodStyle {
  label: string;
  aura: string;
  auraStrength: number;
  /** Half-period of one breath, ms. */
  breath: number;
  /** Float amplitude, px. */
  float: number;
  /** Resting head tilt, degrees. */
  tilt: number;
  scale: number;
  particle: Particle;
  /** Artwork brightness (sleepy dims slightly). */
  opacity: number;
}

/**
 * How each mood changes Fil's presence. The artwork itself is never altered:
 * only its motion, the light around it and small particles change.
 */
export const MOOD_STYLE: Record<FilMood, MoodStyle> = {
  neutral: { label: 'calm', aura: colors.primary, auraStrength: 0.34, breath: 3400, float: 3, tilt: 0, scale: 1, particle: 'none', opacity: 1 },
  happy: { label: 'happy', aura: '#C9A7FF', auraStrength: 0.5, breath: 3000, float: 4, tilt: 2, scale: 1.01, particle: 'sparkle', opacity: 1 },
  thinking: { label: 'thinking', aura: colors.primary, auraStrength: 0.46, breath: 4400, float: 2, tilt: -5, scale: 1, particle: 'orbit', opacity: 1 },
  curious: { label: 'curious', aura: '#8FC3FF', auraStrength: 0.4, breath: 3200, float: 3, tilt: 7, scale: 1, particle: 'question', opacity: 1 },
  worried: { label: 'worried', aura: colors.secondary, auraStrength: 0.32, breath: 2600, float: 1.5, tilt: -3, scale: 0.98, particle: 'none', opacity: 0.96 },
  excited: { label: 'excited', aura: colors.accent, auraStrength: 0.56, breath: 2200, float: 6, tilt: 3, scale: 1.02, particle: 'heart', opacity: 1 },
  sleepy: { label: 'sleepy', aura: '#6F6A8A', auraStrength: 0.22, breath: 5200, float: 1.5, tilt: 8, scale: 0.98, particle: 'z', opacity: 0.86 },
  proud: { label: 'proud', aura: colors.positive, auraStrength: 0.42, breath: 3200, float: 3, tilt: 0, scale: 1.03, particle: 'sparkle', opacity: 1 },
  alert: { label: 'alert', aura: colors.warning, auraStrength: 0.46, breath: 2400, float: 2, tilt: 0, scale: 1.01, particle: 'bang', opacity: 1 },
  celebrating: { label: 'celebrating', aura: colors.accent, auraStrength: 0.68, breath: 2000, float: 7, tilt: 4, scale: 1.03, particle: 'heart', opacity: 1 },
};
