import { aiIsTrial, planAllows, requiredPlan } from '@/domain/plans';
import { authMode, consumeQuota, KEYBOARD_HEADER, planOf, recordAICall, userFromKeyboardKey, userFromRequest } from '@/server/auth';
import { MODEL, handleAIRequest, rateLimited } from '@/server/fil';
import { AIRequestSchema } from '@/services/ai/schemas';

const MAX_BODY_BYTES = 20 * 1024 * 1024;

/** What the Fil keyboard may ask for with its key: replies to a message, nothing else. */
const KEYBOARD_TASKS: readonly string[] = ['replies'];

function json(body: unknown, status: number): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

/** Health check: lets the app show whether Fil's AI is connected. */
export function GET(): Response {
  return json({ ok: true, configured: Boolean(process.env.ANTHROPIC_API_KEY), accounts: authMode() === 'required', model: MODEL }, 200);
}

export async function POST(request: Request): Promise<Response> {
  const length = Number(request.headers.get('content-length') ?? '0');
  if (length > MAX_BODY_BYTES) {
    return json({ ok: false, error: { code: 'bad_request', message: 'Those images are too large. Try fewer or smaller screenshots.', retryable: false } }, 413);
  }

  const client = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  if (rateLimited(client)) {
    return json({ ok: false, error: { code: 'rate_limited', message: 'Slow down a little, then try again.', retryable: true } }, 429);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: { code: 'bad_request', message: 'That request could not be read.', retryable: false } }, 400);
  }

  // The Fil keyboard asks for replies only, with or without accounts.
  const task = typeof body === 'object' && body !== null ? (body as { task?: unknown }).task : undefined;
  if (request.headers.has(KEYBOARD_HEADER) && !KEYBOARD_TASKS.includes(task as never)) {
    return json({ ok: false, error: { code: 'bad_request', message: 'The keyboard can only ask for replies.', retryable: false } }, 400);
  }

  const mode = authMode();
  // Set once the request has counted against an account's quota: its result is then recorded.
  let counted: { userId: string; task: string } | null = null;
  if (mode === 'misconfigured') {
    return json({ ok: false, error: { code: 'not_configured', message: 'Accounts are not set up on this server (SUPABASE_SECRET_KEY).', retryable: false } }, 503);
  }
  if (mode === 'required') {
    // The Fil keyboard has a key of its own instead of a sign-in, good for replies only.
    const fromKeyboard = request.headers.has(KEYBOARD_HEADER);
    const userId = fromKeyboard ? await userFromKeyboardKey(request) : await userFromRequest(request);
    if (!userId) {
      return json({ ok: false, error: { code: 'auth_required', message: fromKeyboard ? 'Open Fil and turn the keyboard on again.' : 'Sign in to use Fil’s AI.', retryable: false } }, 401);
    }
    if (rateLimited(`user:${userId}`)) {
      return json({ ok: false, error: { code: 'rate_limited', message: 'Slow down a little, then try again.', retryable: true } }, 429);
    }
    const parsed = AIRequestSchema.safeParse(body);
    // Some features belong to higher plans: refuse them before spending any quota.
    const needed = parsed.success ? requiredPlan(parsed.data.task) : null;
    if (needed) {
      const plan = await planOf(userId);
      if (!plan) {
        return json({ ok: false, error: { code: 'upstream', message: 'Couldn’t check your account. Try again.', retryable: true } }, 503);
      }
      if (parsed.success && !planAllows(plan, parsed.data.task)) {
        return json({ ok: false, error: { code: 'plan_required', message: needed === 'vip' ? 'This feature is part of the VIP plan.' : 'This feature is part of the Gold and VIP plans.', retryable: false } }, 403);
      }
    }
    // Only requests that can succeed count against the quota.
    if (process.env.ANTHROPIC_API_KEY && parsed.success) {
      const quota = await consumeQuota(userId);
      if (!quota) {
        return json({ ok: false, error: { code: 'upstream', message: 'Couldn’t check your account. Try again.', retryable: true } }, 503);
      }
      if (quota.blocked) {
        return json({ ok: false, error: { code: 'auth_required', message: 'This account has been suspended.', retryable: false } }, 403);
      }
      if (!quota.allowed) {
        // The free plan is a trial: nothing comes back tomorrow, a plan, credits or a referral is the way on.
        if (aiIsTrial(quota.plan)) {
          return json({ ok: false, error: { code: 'trial_over', message: `You’ve used the free plan’s ${quota.quota} AI requests. A plan, credits or inviting a friend brings more.`, retryable: false } }, 429);
        }
        return json({ ok: false, error: { code: 'quota_exceeded', message: `You’ve used today’s ${quota.quota} AI requests. They come back tomorrow, or use credits.`, retryable: false } }, 429);
      }
      counted = { userId, task: parsed.data.task };
    }
  }

  const result = await handleAIRequest(body, process.env.ANTHROPIC_API_KEY);
  if (counted) await recordAICall(counted.userId, counted.task, result.body.ok, result.usage);
  return json(result.body, result.status);
}
