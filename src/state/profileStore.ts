import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { NotificationPrefs, ReplyStyle, StylePrefs, UserProfile } from '@/domain/types';
import { persistStorage, STORE_KEYS } from './storage';

const MAX_COPIED = 60;

export const DEFAULT_STYLE: StylePrefs = {
  humor: 0.6,
  flirt: 0.4,
  directness: 0.5,
  length: 'short',
  emoji: 'light',
  tone: 'warm',
  learned: { picks: { safe: 0, playful: 0, bold: 0 }, transforms: {} },
};

export const DEFAULT_NOTIFICATIONS: NotificationPrefs = {
  enabled: false,
  dailyBrief: true,
  briefHour: 9,
  replyNudges: true,
  coolingAlerts: true,
  dateReminders: true,
  filTips: true,
  quietStart: 23,
  quietEnd: 8,
  maxPerDay: 3,
};

export const DEFAULT_PROFILE: UserProfile = {
  name: '',
  helpWith: [],
  apps: [],
  objective: 'relationship',
  style: DEFAULT_STYLE,
  notifications: DEFAULT_NOTIFICATIONS,
};

interface ProfileState {
  profile: UserProfile;
  update: (patch: Partial<Omit<UserProfile, 'style' | 'notifications'>>) => void;
  updateStyle: (patch: Partial<Omit<StylePrefs, 'learned'>>) => void;
  updateNotifications: (patch: Partial<NotificationPrefs>) => void;
  completeOnboarding: () => void;
  recordPick: (style: ReplyStyle, text?: string, personId?: string) => void;
  /** A thumbs down on a suggestion: that style counts against the user's favorite. */
  recordDislike: (style: ReplyStyle) => void;
  recordTransform: (id: string) => void;
  reset: () => void;
}

export const useProfileStore = create<ProfileState>()(
  persist(
    (set) => ({
      profile: DEFAULT_PROFILE,
      update: (patch) => set((s) => ({ profile: { ...s.profile, ...patch } })),
      updateStyle: (patch) => set((s) => ({ profile: { ...s.profile, style: { ...s.profile.style, ...patch } } })),
      updateNotifications: (patch) =>
        set((s) => ({ profile: { ...s.profile, notifications: { ...s.profile.notifications, ...patch } } })),
      completeOnboarding: () => set((s) => ({ profile: { ...s.profile, onboardedAt: new Date().toISOString() } })),
      recordPick: (style, text, personId) =>
        set((s) => {
          const learned = s.profile.style.learned;
          const copied = text ? [...(learned.copied ?? []), { text, style, personId, at: new Date().toISOString() }].slice(-MAX_COPIED) : learned.copied;
          return {
            profile: {
              ...s.profile,
              style: { ...s.profile.style, learned: { ...learned, picks: { ...learned.picks, [style]: learned.picks[style] + 1 }, copied } },
            },
          };
        }),
      recordDislike: (style) =>
        set((s) => {
          const learned = s.profile.style.learned;
          const dislikes = { safe: 0, playful: 0, bold: 0, ...learned.dislikes };
          return { profile: { ...s.profile, style: { ...s.profile.style, learned: { ...learned, dislikes: { ...dislikes, [style]: dislikes[style] + 1 } } } } };
        }),
      recordTransform: (id) =>
        set((s) => {
          const learned = s.profile.style.learned;
          return {
            profile: {
              ...s.profile,
              style: {
                ...s.profile.style,
                learned: { ...learned, transforms: { ...learned.transforms, [id]: (learned.transforms[id] ?? 0) + 1 } },
              },
            },
          };
        }),
      reset: () => set({ profile: DEFAULT_PROFILE }),
    }),
    { name: STORE_KEYS.profile, storage: persistStorage, version: 1 },
  ),
);

/** The user's most-picked reply style, once there is enough evidence. */
export function favoriteStyle(style: StylePrefs): ReplyStyle | null {
  const p = style.learned.picks;
  const d = { safe: 0, playful: 0, bold: 0, ...style.learned.dislikes };
  const total = p.safe + p.playful + p.bold;
  if (total < 4) return null;
  // Each thumbs down cancels a pick: a style the user keeps rejecting is not their favorite.
  const score = (s: ReplyStyle) => p[s] - d[s];
  const order: ReplyStyle[] = ['safe', 'playful', 'bold'];
  const best = order.sort((a, b) => score(b) - score(a))[0];
  return best && score(best) > 0 ? best : null;
}
