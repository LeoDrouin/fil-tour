/**
 * The AI contract, shared by the app (client) and the server route.
 * Requests are validated on the server; responses are produced with
 * structured outputs from the same schemas and validated again on device.
 */
import { z } from 'zod';

/* ----------------------------- Shared bits ----------------------------- */

export const REPLY_STYLE = z.enum(['safe', 'playful', 'bold']);
export const MOMENTUM = z.enum(['rising', 'steady', 'cooling', 'stalled']);
export const MEMORY_CATEGORY = z.enum(['work', 'interests', 'food', 'plans', 'people', 'preferences', 'dates', 'other']);

export const TRANSFORMS = [
  'playful',
  'confident',
  'direct',
  'flirty',
  'mysterious',
  'casual',
  'shorter',
  'funnier',
  'less_cringe',
  'natural',
  'less_needy',
  'warmer',
] as const;
export const TRANSFORM = z.enum(TRANSFORMS);
export type TransformId = (typeof TRANSFORMS)[number];

export const TRANSFORM_LABEL: Record<TransformId, string> = {
  playful: 'More playful',
  confident: 'More confident',
  direct: 'More direct',
  flirty: 'More flirty',
  mysterious: 'More mysterious',
  casual: 'More casual',
  shorter: 'Shorter',
  funnier: 'Funnier',
  less_cringe: 'Less cringe',
  natural: 'More natural',
  less_needy: 'Less needy',
  warmer: 'Warmer',
};

export const PURPOSE = z.enum(['reply', 'question', 'new_topic', 'ask_out', 're_engage', 'move_platform', 'confirm_date', 'follow_up']);

export const NEXT_ACTION = z.enum([
  'reply_now',
  'wait',
  'ask_question',
  'change_topic',
  'suggest_date',
  'stop_chasing',
  'playful_ping',
  're_engage_later',
  'move_platform',
]);

const TurnSchema = z.object({ from: z.enum(['me', 'them']), text: z.string().min(1).max(4000) });
export type Turn = z.infer<typeof TurnSchema>;

export const ImageInputSchema = z.object({
  mediaType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
  data: z.string().min(16),
});
export type ImageInput = z.infer<typeof ImageInputSchema>;

export const StyleContextSchema = z.object({
  humor: z.number().min(0).max(1),
  flirt: z.number().min(0).max(1),
  directness: z.number().min(0).max(1),
  length: z.enum(['short', 'medium', 'long']),
  emoji: z.enum(['none', 'light', 'lots']),
  tone: z.enum(['warm', 'playful', 'calm', 'bold']),
  favoriteStyle: REPLY_STYLE.nullable(),
  /** The suggestion style that gets answered most often. */
  worksBest: REPLY_STYLE.nullable().optional(),
  objective: z.enum(['relationship', 'open', 'casual', 'confidence']),
  /** The user's gender, for French agreement about them; null when not given. */
  userGender: z.enum(['man', 'woman', 'other']).nullable().optional(),
  /** App language: Fil's explanations and advice come back in it. */
  language: z.enum(['en', 'fr']).default('en'),
});
export type StyleContext = z.infer<typeof StyleContextSchema>;

export const PersonContextSchema = z.object({
  name: z.string().max(80),
  stage: z.string().max(40),
  channel: z.string().max(40),
  memories: z.array(z.string().max(300)).max(40),
  notes: z.string().max(2000),
  /** The next planned date with them, written out ("Saturday 28 November, 19:30 · Drinks · Le Petit Bar"). */
  plannedDate: z.string().max(300).optional(),
});
export type PersonContext = z.infer<typeof PersonContextSchema>;

const images = z.array(ImageInputSchema).max(6);
const transcript = z.array(TurnSchema).max(80);

/* ------------------------------- Requests ------------------------------ */

export const AnalyzeRequest = z.object({
  task: z.literal('analyze'),
  images,
  transcript,
  person: PersonContextSchema.nullable(),
  style: StyleContextSchema,
});

export const RepliesRequest = z.object({
  task: z.literal('replies'),
  purpose: PURPOSE,
  transcript,
  person: PersonContextSchema.nullable(),
  style: StyleContextSchema,
  intensity: z.number().min(0).max(1),
  modifiers: z.array(TRANSFORM).max(6),
  instruction: z.string().max(600),
  avoid: z.array(z.string().max(1000)).max(12),
});

export const TransformRequest = z.object({
  task: z.literal('transform'),
  text: z.string().min(1).max(2000),
  transforms: z.array(TRANSFORM).min(1).max(6),
  transcript,
  person: PersonContextSchema.nullable(),
  style: StyleContextSchema,
});

export const OpenersRequest = z.object({
  task: z.literal('openers'),
  images,
  profileText: z.string().max(4000),
  context: z.string().max(600),
  style: StyleContextSchema,
  avoid: z.array(z.string().max(600)).max(12),
});

export const ProfileReviewRequest = z.object({
  task: z.literal('profileReview'),
  images,
  bio: z.string().max(2000),
  prompts: z.string().max(3000),
  style: StyleContextSchema,
});

export const DateIdeasRequest = z.object({
  task: z.literal('dateIdeas'),
  person: PersonContextSchema,
  transcript,
  city: z.string().max(120),
  vibe: z.string().max(120),
  budget: z.enum(['low', 'medium', 'high']),
  style: StyleContextSchema,
});

export const DebriefRequest = z.object({
  task: z.literal('debrief'),
  person: PersonContextSchema,
  date: z.object({
    activity: z.string().max(200),
    place: z.string().max(200),
    vibe: z.number().int().min(1).max(5),
    again: z.enum(['yes', 'maybe', 'no']),
    notes: z.string().max(2000),
  }),
  transcript,
  style: StyleContextSchema,
});

export const AskRequest = z.object({
  task: z.literal('ask'),
  /** The user's latest message, or several sent in a row (one per line). */
  question: z.string().min(1).max(4000),
  history: z.array(z.object({ role: z.enum(['user', 'fil']), text: z.string().max(4000) })).max(40),
  person: PersonContextSchema.nullable(),
  /** The user's conversation with that person, so Fil can talk about it. */
  transcript: transcript.default([]),
  /** In the general chat: names of the people saved in the app, to point to their own chat. */
  people: z.array(z.string().max(80)).max(60).default([]),
  style: StyleContextSchema,
});

export const DecodeRequest = z.object({
  task: z.literal('decode'),
  /** The message the user received and wants read. */
  message: z.string().min(1).max(2000),
  /** Anything the user adds ("we had a date yesterday"). */
  context: z.string().max(600),
  transcript,
  person: PersonContextSchema.nullable(),
  style: StyleContextSchema,
});

/** Characters the practice chat can play. */
export const PERSONAS = ['shy', 'sarcastic', 'busy', 'flirty', 'cold', 'chatty'] as const;
export type Persona = (typeof PERSONAS)[number];
/** Each character's name: epicene, so no gender is assumed. */
export const PERSONA_NAME: Record<Persona, string> = { shy: 'Camille', sarcastic: 'Alex', busy: 'Sam', flirty: 'Sasha', cold: 'Charlie', chatty: 'Noa' };
export const PRACTICE_GOALS = ['first_message', 'keep_going', 'ask_out'] as const;
export type PracticeGoal = (typeof PRACTICE_GOALS)[number];

export const PracticeRequest = z.object({
  task: z.literal('practice'),
  persona: z.enum(PERSONAS),
  goal: z.enum(PRACTICE_GOALS),
  /** The practice chat so far; "me" is the user, "them" the character. Ends with the user's message. */
  history: z.array(TurnSchema).min(1).max(40),
  style: StyleContextSchema,
});

export const AIRequestSchema = z.discriminatedUnion('task', [
  AnalyzeRequest,
  RepliesRequest,
  TransformRequest,
  OpenersRequest,
  ProfileReviewRequest,
  DateIdeasRequest,
  DebriefRequest,
  AskRequest,
  DecodeRequest,
  PracticeRequest,
]);
export type AIRequest = z.infer<typeof AIRequestSchema>;
export type AITask = AIRequest['task'];

/* ------------------------------- Outputs ------------------------------- */
// Output schemas avoid numeric bounds and optional fields so they map cleanly
// onto structured outputs; the client clamps numbers where it matters.

export const ReplySchema = z.object({
  style: REPLY_STYLE,
  text: z.string(),
  why: z.string(),
});
export type Reply = z.infer<typeof ReplySchema>;

const Obs = z.object({ text: z.string(), evidence: z.string() });

export const AnalyzeOutputSchema = z.object({
  readable: z.boolean(),
  issue: z.string(),
  detectedName: z.string().nullable(),
  platform: z.string().nullable(),
  messages: z.array(
    z.object({
      from: z.enum(['me', 'them']),
      text: z.string(),
      /** Day label shown for this message: today, yesterday, mon..sun or YYYY-MM-DD. */
      day: z.string().nullable(),
      /** Clock shown for this message, 24h "HH:MM". */
      time: z.string().nullable(),
    }),
  ),
  summary: z.string(),
  tone: z.string(),
  interest: z.number(),
  momentum: MOMENTUM,
  positives: z.array(Obs),
  negatives: z.array(Obs),
  unanswered: z.array(z.string()),
  opportunities: z.array(z.string()),
  nextMove: z.object({ action: NEXT_ACTION, headline: z.string(), why: z.string() }),
  replies: z.array(ReplySchema),
  memories: z.array(z.object({ text: z.string(), category: MEMORY_CATEGORY })),
});
export type AnalyzeOutput = z.infer<typeof AnalyzeOutputSchema>;

export const RepliesOutputSchema = z.object({
  replies: z.array(ReplySchema),
  tip: z.string(),
});
export type RepliesOutput = z.infer<typeof RepliesOutputSchema>;

export const TransformOutputSchema = z.object({
  versions: z.array(z.object({ transform: TRANSFORM, text: z.string(), note: z.string() })),
});
export type TransformOutput = z.infer<typeof TransformOutputSchema>;

export const OpenersOutputSchema = z.object({
  readable: z.boolean(),
  issue: z.string(),
  hooks: z.array(z.string()),
  openers: z.array(z.object({ text: z.string(), hook: z.string(), style: REPLY_STYLE })),
});
export type OpenersOutput = z.infer<typeof OpenersOutputSchema>;

export const ProfileReviewOutputSchema = z.object({
  readable: z.boolean(),
  issue: z.string(),
  firstImpression: z.string(),
  scores: z.object({ photos: z.number(), bio: z.number(), prompts: z.number(), coherence: z.number() }),
  strengths: z.array(z.string()),
  improvements: z.array(z.object({ area: z.string(), issue: z.string(), fix: z.string(), priority: z.enum(['high', 'medium', 'low']) })),
  photoNotes: z.array(z.object({ photo: z.number(), verdict: z.enum(['keep', 'improve', 'replace']), note: z.string() })),
  bioRewrite: z.string(),
  conversationHooks: z.array(z.string()),
});
export type ProfileReviewOutput = z.infer<typeof ProfileReviewOutputSchema>;

export const DateIdeasOutputSchema = z.object({
  timingAdvice: z.string(),
  ideas: z.array(z.object({ title: z.string(), type: z.string(), why: z.string(), where: z.string(), when: z.string() })),
  askMessage: z.string(),
  confirmMessage: z.string(),
  prepTips: z.array(z.string()),
});
export type DateIdeasOutput = z.infer<typeof DateIdeasOutputSchema>;

export const DebriefOutputSchema = z.object({
  read: z.string(),
  nextMove: z.object({ headline: z.string(), why: z.string() }),
  followUps: z.array(ReplySchema),
});
export type DebriefOutput = z.infer<typeof DebriefOutputSchema>;

export const AskOutputSchema = z.object({
  answer: z.string(),
  suggestions: z.array(z.string()),
  /** New lasting facts about the person this chat is about, for their profile. */
  remember: z.array(z.object({ text: z.string(), category: MEMORY_CATEGORY })),
});
export type AskOutput = z.infer<typeof AskOutputSchema>;

export const LIKELIHOOD = z.enum(['likely', 'possible', 'unlikely']);

export const DecodeOutputSchema = z.object({
  /** The most likely reading, hedged. */
  summary: z.string(),
  tone: z.string(),
  /** 0 = crystal clear, 100 = could mean anything. */
  ambiguity: z.number(),
  readings: z.array(z.object({ meaning: z.string(), likelihood: LIKELIHOOD, why: z.string() })),
  replies: z.array(ReplySchema),
  tip: z.string(),
});
export type DecodeOutput = z.infer<typeof DecodeOutputSchema>;

export const PracticeOutputSchema = z.object({
  /** The character's next message. */
  reply: z.string(),
  /** How interested the character is now, 0..100. */
  interest: z.number(),
  /** The character left, or the goal was reached. */
  ended: z.boolean(),
  /** Fil's coaching on the user's latest message. */
  feedback: z.object({ score: z.number(), good: z.string(), better: z.string() }),
});
export type PracticeOutput = z.infer<typeof PracticeOutputSchema>;

export const OUTPUT_SCHEMAS = {
  analyze: AnalyzeOutputSchema,
  replies: RepliesOutputSchema,
  transform: TransformOutputSchema,
  openers: OpenersOutputSchema,
  profileReview: ProfileReviewOutputSchema,
  dateIdeas: DateIdeasOutputSchema,
  debrief: DebriefOutputSchema,
  ask: AskOutputSchema,
  decode: DecodeOutputSchema,
  practice: PracticeOutputSchema,
} as const;

export interface AIOutputs {
  analyze: AnalyzeOutput;
  replies: RepliesOutput;
  transform: TransformOutput;
  openers: OpenersOutput;
  profileReview: ProfileReviewOutput;
  dateIdeas: DateIdeasOutput;
  debrief: DebriefOutput;
  ask: AskOutput;
  decode: DecodeOutput;
  practice: PracticeOutput;
}

export type RequestFor<T extends AITask> = Extract<AIRequest, { task: T }>;

/* ------------------------------ Envelope ------------------------------- */

export const AI_ERROR_CODES = ['not_configured', 'bad_request', 'rate_limited', 'overloaded', 'refused', 'upstream', 'timeout', 'offline', 'invalid_response', 'auth_required', 'quota_exceeded', 'plan_required'] as const;
export type AIErrorCode = (typeof AI_ERROR_CODES)[number];

export interface AIError {
  code: AIErrorCode;
  message: string;
  retryable: boolean;
}

export type AIEnvelope<T> = { ok: true; data: T } | { ok: false; error: AIError };
