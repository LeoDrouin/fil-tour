/**
 * A sample reply written from the user's style settings, so the style page
 * can show the effect of each setting live, without calling the AI.
 */
import type { StylePrefs } from './types';
import { t, type Key } from '@/i18n';

const HIGH = 0.67;

const EMOJI: Record<StylePrefs['emoji'], string> = { none: '', light: ' 😊', lots: ' 😄🍝✨' };

export function stylePreview(style: Pick<StylePrefs, 'tone' | 'humor' | 'flirt' | 'directness' | 'length' | 'emoji'>): string {
  const parts = [t(`stylePreview.open.${style.tone}` as Key)];
  if (style.length !== 'short') parts.push(t('stylePreview.body'));
  if (style.length === 'long') parts.push(t('stylePreview.more'));
  // Short messages keep a single extra beat; longer ones can carry them all.
  const extras: string[] = [];
  if (style.humor >= HIGH) extras.push(t('stylePreview.humor'));
  if (style.flirt >= HIGH) extras.push(t('stylePreview.flirt'));
  if (style.directness >= HIGH) extras.push(t('stylePreview.direct'));
  parts.push(...(style.length === 'short' ? extras.slice(-1) : extras));
  return parts.join(' ') + EMOJI[style.emoji];
}
