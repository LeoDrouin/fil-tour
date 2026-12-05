/**
 * Typed client for Fil's AI route. Never throws: every outcome is an
 * envelope with a user-safe error, so screens can always render a state.
 */
import {
  OUTPUT_SCHEMAS,
  type AIEnvelope,
  type AIError,
  type AIOutputs,
  type AITask,
  type RequestFor,
} from './schemas';
import { t } from '@/i18n';
import { refreshAccount } from '@/services/account';
import { deviceOffline } from '@/services/online';
import { accessToken } from '@/services/supabase';

/** Override for production builds; empty means same origin / Expo dev server. */
export const API_BASE = (process.env.EXPO_PUBLIC_FIL_API_URL ?? '').replace(/\/$/, '');
const BASE_URL = API_BASE;
export const AI_ENDPOINT = `${BASE_URL}/api/ai`;

const TIMEOUT_MS: Record<AITask, number> = {
  analyze: 90_000,
  profileReview: 90_000,
  openers: 60_000,
  replies: 50_000,
  transform: 45_000,
  dateIdeas: 60_000,
  debrief: 50_000,
  ask: 50_000,
  decode: 50_000,
  practice: 45_000,
  friendzone: 60_000,
  compatibility: 60_000,
  photoRank: 120_000,
  bio: 60_000,
};

/**
 * A connection just back (Wi-Fi joined, plane mode off, a browser back online) often
 * fails its very first request: one more try this long after, before saying so.
 */
export const NETWORK_RETRY_MS = 1500;

/** Waits, unless the call is given up meanwhile (then rejects). */
function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new Error('aborted'));
    });
  });
}

function error(code: AIError['code'], message: string, retryable: boolean): { ok: false; error: AIError } {
  return { ok: false, error: { code, message, retryable } };
}

function isEnvelopeError(v: unknown): v is { ok: false; error: AIError } {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as { ok?: unknown; error?: { code?: unknown; message?: unknown } };
  return o.ok === false && typeof o.error?.code === 'string' && typeof o.error?.message === 'string';
}

async function authHeaders(): Promise<Record<string, string>> {
  const token = await accessToken().catch(() => null);
  return { 'Content-Type': 'application/json', Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

export interface CallOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export async function callAI<T extends AITask>(req: RequestFor<T>, opts: CallOptions = {}): Promise<AIEnvelope<AIOutputs[T]>> {
  if (await deviceOffline()) {
    return error('offline', t('aiMsg.offlineDevice'), true);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), opts.timeoutMs ?? TIMEOUT_MS[req.task]);
  const onOuterAbort = () => controller.abort();
  opts.signal?.addEventListener('abort', onOuterAbort);

  try {
    const send = async () =>
      (opts.fetchImpl ?? fetch)(AI_ENDPOINT, {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify(req),
        signal: controller.signal,
      });
    let res: Response;
    try {
      res = await send();
    } catch (e) {
      if (controller.signal.aborted) throw e;
      await pause(NETWORK_RETRY_MS, controller.signal);
      res = await send();
    }

    let payload: unknown;
    try {
      payload = await res.json();
    } catch {
      return error(
        res.status === 404 ? 'not_configured' : 'upstream',
        res.status === 404 ? t('aiMsg.unreachable') : t('aiMsg.unexpected'),
        res.status !== 404,
      );
    }

    if (isEnvelopeError(payload)) {
      // The server read the plan just now: if it disagrees with the app (changed meanwhile),
      // the app catches up, so gates and counters match what the server enforces.
      if (payload.error.code === 'plan_required' || payload.error.code === 'quota_exceeded' || payload.error.code === 'trial_over') void refreshAccount();
      return { ok: false, error: { ...payload.error, retryable: Boolean(payload.error.retryable) } };
    }

    let data = (payload as { ok?: unknown; data?: unknown })?.data;
    // A server one version behind answers Ask Fil without "remember": still a good answer.
    if (req.task === 'ask' && data && typeof data === 'object' && !('remember' in data)) data = { ...data, remember: [] };
    const schema = OUTPUT_SCHEMAS[req.task];
    const parsed = schema.safeParse(data);
    if (!res.ok || !parsed.success) {
      return error('invalid_response', t('aiMsg.invalid_response'), true);
    }
    return { ok: true, data: parsed.data as AIOutputs[T] };
  } catch {
    if (opts.signal?.aborted) return error('timeout', t('aiMsg.cancelled'), true);
    if (controller.signal.aborted) return error('timeout', t('aiMsg.timeout'), true);
    return error('offline', t('aiMsg.offline'), true);
  } finally {
    clearTimeout(timeout);
    opts.signal?.removeEventListener('abort', onOuterAbort);
  }
}

export interface AIStatus {
  reachable: boolean;
  configured: boolean;
}

/** Health check used by Settings. */
export async function checkAIStatus(fetchImpl: typeof fetch = fetch): Promise<AIStatus> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetchImpl(AI_ENDPOINT, { signal: controller.signal });
    const body = (await res.json()) as { configured?: unknown };
    return { reachable: res.ok, configured: body.configured === true };
  } catch {
    return { reachable: false, configured: false };
  } finally {
    clearTimeout(timer);
  }
}
