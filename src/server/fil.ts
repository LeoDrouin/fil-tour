/**
 * Server-only AI handler. Validates the request, calls Claude with a
 * structured-output schema, and maps every failure to a typed, user-safe
 * error. Conversation content is never logged.
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { AIRequestSchema, OUTPUT_SCHEMAS, type AIEnvelope, type AIError, type AITask } from '@/services/ai/schemas';
import type { AIUsage } from './auth';
import { SYSTEM_PROMPT, buildUserPrompt } from './prompts';

// Haiku: about 40x cheaper than Opus, which keeps a 10 EUR plan profitable.
export const MODEL = 'claude-haiku-5-5';

type Effort = 'low' | 'medium' | 'high';

const EFFORT: Record<AITask, Effort> = {
  analyze: 'medium',
  profileReview: 'medium',
  openers: 'low',
  replies: 'low',
  transform: 'low',
  dateIdeas: 'low',
  debrief: 'low',
  ask: 'low',
  decode: 'low',
  practice: 'low',
  friendzone: 'medium',
  compatibility: 'medium',
  photoRank: 'medium',
  bio: 'medium',
};

export interface HandlerResult {
  status: number;
  body: AIEnvelope<unknown>;
  /** Tokens billed for this request, retries included (for the admin's cost figures). */
  usage?: AIUsage;
}

function fail(status: number, error: AIError, usage?: AIUsage): HandlerResult {
  return { status, body: { ok: false, error }, ...(usage ? { usage } : {}) };
}

type UsageLike = { input_tokens?: number | null; output_tokens?: number | null; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null };

function addUsage(total: AIUsage | undefined, u: UsageLike | undefined | null): AIUsage | undefined {
  if (!u) return total;
  const base = total ?? { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  return {
    input: base.input + (u.input_tokens ?? 0),
    output: base.output + (u.output_tokens ?? 0),
    cacheRead: base.cacheRead + (u.cache_read_input_tokens ?? 0),
    cacheWrite: base.cacheWrite + (u.cache_creation_input_tokens ?? 0),
  };
}

let client: Anthropic | null = null;
function getClient(apiKey: string): Anthropic {
  if (!client) client = new Anthropic({ apiKey, timeout: 70_000, maxRetries: 1 });
  return client;
}

/* ------------------------------ Rate limit ------------------------------ */

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 30;
const hits = new Map<string, number[]>();

export function rateLimited(key: string, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > MAX_PER_WINDOW;
}

/* -------------------------------- Handler ------------------------------- */

export async function handleAIRequest(raw: unknown, apiKey: string | undefined): Promise<HandlerResult> {
  if (!apiKey) {
    return fail(503, {
      code: 'not_configured',
      message: 'Fil’s AI is not connected yet. Add ANTHROPIC_API_KEY to the server environment (.env) and restart.',
      retryable: false,
    });
  }

  const parsed = AIRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return fail(400, { code: 'bad_request', message: 'That request looked incomplete. Please try again.', retryable: false });
  }
  const req = parsed.data;

  const images = 'images' in req ? req.images : [];
  const content: Anthropic.Beta.BetaContentBlockParam[] = [
    ...images.map(
      (img): Anthropic.Beta.BetaImageBlockParam => ({
        type: 'image',
        source: { type: 'base64', media_type: img.mediaType, data: img.data },
      }),
    ),
    { type: 'text', text: buildUserPrompt(req) },
  ];

  const invalid: AIError = { code: 'invalid_response', message: 'Fil lost the thread there. Try again.', retryable: true };
  let usage: AIUsage | undefined;
  try {
    // An answer can come back hollow (no summary, no replies) or, rarely, not
    // fit the schema at all. One silent retry is cheaper than a blank screen.
    for (let attempt = 0; ; attempt++) {
      let response;
      try {
        response = await getClient(apiKey).beta.messages.parse({
          model: MODEL,
          max_tokens: 16000,
          system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
          messages: [{ role: 'user', content }],
          // Reasoning stays on: turning it off (tried 2026-11-19) cut the cost by 37% but failed
          // 7 of 76 live cases (wrong language, a missed safety issue, unreadable answers).
          output_config: { effort: EFFORT[req.task], format: betaZodOutputFormat(OUTPUT_SCHEMAS[req.task]) },
        });
      } catch (e) {
        // Raised by the SDK when the answer arrived but could not be parsed;
        // API failures are APIError subclasses and are mapped below.
        if (!(e instanceof Anthropic.AnthropicError) || e instanceof Anthropic.APIError) throw e;
        console.warn('[fil-ai] unparseable answer');
        if (attempt >= 1) return fail(502, invalid, usage);
        continue;
      }
      usage = addUsage(usage, response.usage);

      if (response.stop_reason === 'refusal') {
        return fail(422, {
          code: 'refused',
          message: 'Fil can’t help with that one. Try rephrasing, or share a different conversation.',
          retryable: false,
        }, usage);
      }
      const output = response.parsed_output;
      if (output && response.stop_reason !== 'max_tokens' && isComplete(req.task, output)) {
        return { status: 200, body: { ok: true, data: output }, ...(usage ? { usage } : {}) };
      }
      // A cut-off answer would be cut off again: only a hollow one is retried.
      if (attempt >= 1 || !output || response.stop_reason === 'max_tokens') return fail(502, invalid, usage);
    }
  } catch (e) {
    const [status, error] = mapError(e);
    return fail(status, error, usage);
  }
}

const filled = (s: string) => s.trim().length > 0;

/**
 * Whether an answer has what its screen needs. Answers flagged unreadable are
 * complete: their screen shows the issue instead.
 */
export function isComplete(task: AITask, output: unknown): boolean {
  const o = output as Record<string, any>;
  switch (task) {
    case 'analyze':
      return !o.readable || (filled(o.summary) && o.replies.length > 0 && filled(o.nextMove.headline));
    case 'replies':
      return o.replies.length > 0 && o.replies.every((r: { text: string }) => filled(r.text));
    case 'transform':
      return o.versions.length > 0 && o.versions.every((v: { text: string }) => filled(v.text));
    case 'openers':
      return !o.readable || o.openers.length > 0;
    case 'profileReview':
      return !o.readable || filled(o.firstImpression);
    case 'dateIdeas':
      return o.ideas.length > 0;
    case 'debrief':
      return filled(o.read) && o.followUps.length > 0;
    case 'ask':
      return filled(o.answer);
    case 'decode':
      // Something that isn't a message comes back with a summary saying so and nothing else.
      return filled(o.summary) && (o.readings.length === 0 || o.replies.length > 0);
    case 'practice':
      return filled(o.reply) && filled(o.feedback.better);
    case 'friendzone':
      return filled(o.summary) && o.plan.some(filled);
    case 'compatibility':
      return filled(o.summary) && (!o.enough || (filled(o.headline) && o.questions.some(filled)));
    case 'photoRank':
      return !o.readable || (o.ranking.length > 0 && filled(o.summary));
    case 'bio':
      return o.enough ? o.bios.length > 0 && o.bios.every((b: { text: string }) => filled(b.text)) : filled(o.missing);
  }
}

function mapError(e: unknown): [number, AIError] {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
    return [503, { code: 'not_configured', message: 'The AI key on the server was rejected. Check ANTHROPIC_API_KEY.', retryable: false }];
  }
  if (e instanceof Anthropic.RateLimitError) {
    return [429, { code: 'rate_limited', message: 'Fil is getting a lot of requests. Give it a few seconds.', retryable: true }];
  }
  if (e instanceof Anthropic.BadRequestError) {
    return [400, { code: 'bad_request', message: 'That input could not be processed. Screenshots may be too large or unsupported.', retryable: false }];
  }
  if (e instanceof Anthropic.APIConnectionTimeoutError) {
    return [504, { code: 'timeout', message: 'That took too long. Try again.', retryable: true }];
  }
  if (e instanceof Anthropic.InternalServerError) {
    return [503, { code: 'overloaded', message: 'Fil’s brain is busy right now. Try again in a moment.', retryable: true }];
  }
  if (e instanceof Anthropic.APIError) {
    // Log only the status; never the payload, which may contain private messages.
    console.warn(`[fil-ai] upstream error status=${String(e.status)}`);
    return [502, { code: 'upstream', message: 'Something went wrong on Fil’s side. Try again.', retryable: true }];
  }
  console.warn('[fil-ai] unexpected error');
  return [500, { code: 'upstream', message: 'Something went wrong on Fil’s side. Try again.', retryable: true }];
}
