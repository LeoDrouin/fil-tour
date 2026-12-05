/** Core domain models. Everything is local-first and serializable. */
import { t, type Lang } from '@/i18n';

export type ID = string;
/** ISO-8601 timestamp. */
export type ISODate = string;

export type Speaker = 'me' | 'them';

export interface Message {
  id: ID;
  from: Speaker;
  text: string;
  at: ISODate;
  /** False when the time was not known (e.g. read from a screenshot). */
  timeKnown: boolean;
  source: 'paste' | 'screenshot' | 'manual';
  starred?: boolean;
  /** Sent from a Fil suggestion of this style. */
  fil?: ReplyStyle;
  /** When it was added to Fil (logged or imported); goals count imports by this, since screenshots carry no time. */
  addedAt?: ISODate;
}

export const APP_SOURCES = [
  'tinder',
  'hinge',
  'bumble',
  'raya',
  'feeld',
  'happn',
  'instagram',
  'whatsapp',
  'imessage',
  'snapchat',
  'telegram',
  'irl',
  'other',
] as const;
export type AppSource = (typeof APP_SOURCES)[number];

export const APP_LABEL: Record<AppSource, string> = {
  tinder: 'Tinder',
  hinge: 'Hinge',
  bumble: 'Bumble',
  raya: 'Raya',
  feeld: 'Feeld',
  happn: 'happn',
  instagram: 'Instagram',
  whatsapp: 'WhatsApp',
  imessage: 'iMessage',
  snapchat: 'Snapchat',
  telegram: 'Telegram',
  get irl() {
    return t('app.irl');
  },
  get other() {
    return t('app.other');
  },
};

/** Dating apps (as opposed to messaging channels). */
export const DATING_APPS: readonly AppSource[] = ['tinder', 'hinge', 'bumble', 'raya', 'feeld', 'happn'];

export const STAGES = ['new', 'talking', 'warming', 'date_planned', 'dating', 'cooling', 'quiet', 'archived'] as const;
export type StageId = (typeof STAGES)[number];

export const MEMORY_CATEGORIES = ['work', 'interests', 'food', 'plans', 'people', 'preferences', 'dates', 'other'] as const;
export type MemoryCategory = (typeof MEMORY_CATEGORIES)[number];

export interface Memory {
  id: ID;
  text: string;
  category: MemoryCategory;
  important: boolean;
  source: 'ai' | 'user';
  createdAt: ISODate;
}

export const TIMELINE_KINDS = [
  'matched',
  'first_message',
  'moved_platform',
  'number_shared',
  'date',
  'slowdown',
  'notable',
  'note',
  'planned',
] as const;
export type TimelineKind = (typeof TIMELINE_KINDS)[number];

export interface TimelineEvent {
  id: ID;
  kind: TimelineKind;
  title: string;
  note?: string;
  at: ISODate;
}

export type Momentum = 'rising' | 'steady' | 'cooling' | 'stalled';

export interface Observation {
  text: string;
  evidence?: string;
}

/** The last AI reading of a conversation, kept so the person page stays rich offline. */
export interface StoredReading {
  at: ISODate;
  summary: string;
  tone: string;
  interest: number;
  momentum: Momentum;
  positives: Observation[];
  negatives: Observation[];
  unanswered: string[];
  opportunities: string[];
}

export interface Person {
  id: ID;
  name: string;
  photoUri?: string;
  /** Where you met. */
  source: AppSource;
  /** Where you talk now. */
  channel: AppSource;
  /** User-pinned stage; otherwise the stage is derived from signals. */
  stagePin?: StageId;
  archived: boolean;
  notes: string;
  messages: Message[];
  memories: Memory[];
  events: TimelineEvent[];
  reading?: StoredReading;
  hue: number;
  isSample?: boolean;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export type DateStatus = 'planned' | 'done' | 'cancelled';

export interface Debrief {
  vibe: 1 | 2 | 3 | 4 | 5;
  again: 'yes' | 'maybe' | 'no';
  notes: string;
  at: ISODate;
}

export interface DatePlan {
  id: ID;
  personId: ID;
  at: ISODate;
  activity: string;
  place: string;
  notes: string;
  status: DateStatus;
  debrief?: Debrief;
  createdAt: ISODate;
  /** When it was added to the phone's calendar. */
  calendarAt?: ISODate;
  safety?: DateSafety;
}

/** Telling a friend where you'll be, and checking in after. */
export interface DateSafety {
  /** When the plan was shared with a friend. */
  sharedAt?: ISODate;
  /** Remind me to check in with that friend after the date. */
  checkIn: boolean;
  /** "Date mode" turned on: Fil keeps an eye out until the user is home. */
  liveSince?: ISODate;
  /** When Fil asks "all good?" (pushed back each time the user says so). */
  checkInAt?: ISODate;
  /** An exit excuse is due then: a notification that looks like an urgent message. */
  excuseAt?: ISODate;
  /** The user said they're home: date mode is over. */
  homeAt?: ISODate;
}

/** Someone the user trusts, told about dates and reached in one tap in date mode. */
export interface TrustedContact {
  name: string;
  /** As typed: Fil only hands it to the phone's own Messages and Phone apps. */
  phone: string;
}

/* ------------------------------ User ------------------------------ */

export const HELP_AREAS = ['replies', 'reading', 'ghosting', 'dates', 'openers', 'profile', 'confidence'] as const;
export type HelpArea = (typeof HELP_AREAS)[number];

export const OBJECTIVES = ['relationship', 'open', 'casual', 'confidence'] as const;
export type Objective = (typeof OBJECTIVES)[number];

export const REPLY_STYLES = ['safe', 'playful', 'bold'] as const;
export type ReplyStyle = (typeof REPLY_STYLES)[number];

export type MessageLength = 'short' | 'medium' | 'long';
export type EmojiUse = 'none' | 'light' | 'lots';
export type BaseTone = 'warm' | 'playful' | 'calm' | 'bold';

export interface StylePrefs {
  /** 0..1 */
  humor: number;
  /** 0..1 */
  flirt: number;
  /** 0..1 */
  directness: number;
  length: MessageLength;
  emoji: EmojiUse;
  tone: BaseTone;
  /** What the user actually picks, so suggestions adapt over time. */
  learned: {
    picks: Record<ReplyStyle, number>;
    /** Suggestions the user marked "not for me", by style. */
    dislikes?: Record<ReplyStyle, number>;
    transforms: Record<string, number>;
    /** Recently copied suggestions, to recognize them once sent. */
    copied?: CopiedSuggestion[];
  };
}

export interface CopiedSuggestion {
  text: string;
  style: ReplyStyle;
  personId?: ID;
  at: ISODate;
}

export interface NotificationPrefs {
  enabled: boolean;
  dailyBrief: boolean;
  /** Hour of day (0-23) for the daily brief. */
  briefHour: number;
  replyNudges: boolean;
  coolingAlerts: boolean;
  dateReminders: boolean;
  filTips: boolean;
  quietStart: number;
  quietEnd: number;
  maxPerDay: number;
}

export const USER_GENDERS = ['man', 'woman', 'other'] as const;
/** How Fil addresses the user (French agreement: « prêt » or « prête »). */
export type UserGender = (typeof USER_GENDERS)[number];

export interface UserProfile {
  name: string;
  /** Not set: Fil phrases things so no agreement is needed. */
  gender?: UserGender;
  /** App language; French until the user picks one. */
  language?: Lang;
  /** The account this device's data belongs to. */
  accountId?: string;
  /** The account's plan when last read from the server: used at launch and offline. */
  lastPlan?: 'free' | 'plus' | 'gold' | 'vip';
  helpWith: HelpArea[];
  apps: AppSource[];
  objective: Objective;
  /** What matters to the user in a relationship, in their words: for compatibility reports. */
  aboutMe?: string;
  /** Told about dates in date mode; kept on the device (and in the encrypted backup) only. */
  trustedContact?: TrustedContact;
  style: StylePrefs;
  notifications: NotificationPrefs;
  onboardedAt?: ISODate;
}
