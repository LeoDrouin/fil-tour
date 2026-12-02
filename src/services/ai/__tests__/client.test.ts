import NetInfo from '@react-native-community/netinfo';
import { callAI, NETWORK_RETRY_MS } from '../client';
import type { RequestFor } from '../schemas';

const style = { humor: 0.5, flirt: 0.5, directness: 0.5, length: 'short', emoji: 'light', tone: 'warm', favoriteStyle: null, objective: 'relationship', language: 'en' } as const;
const req: RequestFor<'replies'> = {
  task: 'replies',
  purpose: 'reply',
  transcript: [{ from: 'them', text: 'hey!' }],
  person: null,
  style,
  intensity: 0.5,
  modifiers: [],
  instruction: '',
  avoid: [],
};

function response(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('callAI', () => {
  it('returns validated data on success', async () => {
    const data = { replies: [{ style: 'safe', text: 'Hey you', why: 'warm' }], tip: 'Keep it light' };
    const res = await callAI(req, { fetchImpl: jest.fn(() => Promise.resolve(response(200, { ok: true, data }))) });
    expect(res).toEqual({ ok: true, data });
  });

  it('accepts an Ask Fil answer from a server one version behind (no "remember")', async () => {
    const ask: RequestFor<'ask'> = { task: 'ask', question: 'Salut', history: [], person: null, transcript: [], people: [], style };
    const res = await callAI(ask, { fetchImpl: jest.fn(() => Promise.resolve(response(200, { ok: true, data: { answer: 'Salut !', suggestions: [] } }))) });
    expect(res).toEqual({ ok: true, data: { answer: 'Salut !', suggestions: [], remember: [] } });
  });

  it('passes server errors through with their retry hint', async () => {
    const res = await callAI(req, {
      fetchImpl: jest.fn(() => Promise.resolve(response(503, { ok: false, error: { code: 'not_configured', message: 'No key', retryable: false } }))),
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toEqual({ code: 'not_configured', message: 'No key', retryable: false });
  });

  it('rejects malformed success payloads', async () => {
    const res = await callAI(req, { fetchImpl: jest.fn(() => Promise.resolve(response(200, { ok: true, data: { replies: 'nope' } }))) });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('invalid_response');
  });

  it('times out slow requests', async () => {
    const never = jest.fn(
      (_url: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    const res = await callAI(req, { fetchImpl: never, timeoutMs: 20 });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('timeout');
  });

  it('reports network failures as offline and retryable, after one more try', async () => {
    const fetchImpl = jest.fn(() => Promise.reject(new Error('network')));
    const res = await callAI(req, { fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatchObject({ code: 'offline', retryable: true });
  });

  it('a connection just back: the first request fails, the second one goes through', async () => {
    const data = { replies: [{ style: 'safe', text: 'Hey you', why: 'warm' }], tip: 'Keep it light' };
    const fetchImpl = jest.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(response(200, { ok: true, data }));
    const started = Date.now();
    const res = await callAI(req, { fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(Date.now() - started).toBeGreaterThanOrEqual(NETWORK_RETRY_MS - 50);
    expect(res.ok).toBe(true);
  });

  it('no second try once the call is given up (timeout)', async () => {
    const fetchImpl = jest.fn(() => Promise.reject(new Error('network')));
    const res = await callAI(req, { fetchImpl, timeoutMs: 100 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('timeout');
  });

  it('short-circuits when the device is offline', async () => {
    (NetInfo.fetch as jest.Mock).mockResolvedValueOnce({ isConnected: false });
    const fetchImpl = jest.fn();
    const res = await callAI(req, { fetchImpl });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(res.ok).toBe(false);
  });
});
