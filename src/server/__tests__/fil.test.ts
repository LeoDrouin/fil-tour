import { buildUserPrompt, SYSTEM_PROMPT } from '../prompts';
import { handleAIRequest, isComplete, rateLimited } from '../fil';
import { AIRequestSchema } from '@/services/ai/schemas';
import { SAMPLE_AI_REQUESTS } from '@/domain/testing/aiRequests';

// jest.mock calls are hoisted above imports, so the handler uses this mock.

const mockParse = jest.fn();

jest.mock('@anthropic-ai/sdk', () => {
  const actual = jest.requireActual('@anthropic-ai/sdk');
  function MockAnthropic(): unknown {
    return { beta: { messages: { parse: mockParse } } };
  }
  const names = ['AnthropicError', 'APIError', 'AuthenticationError', 'PermissionDeniedError', 'RateLimitError', 'BadRequestError', 'APIConnectionTimeoutError', 'InternalServerError'];
  Object.assign(MockAnthropic, Object.fromEntries(names.map((n) => [n, actual[n]])));
  return { __esModule: true, default: MockAnthropic };
});

const style = { humor: 0.5, flirt: 0.5, directness: 0.5, length: 'short', emoji: 'light', tone: 'warm', favoriteStyle: null, objective: 'relationship', language: 'en' };
const valid = {
  task: 'replies',
  purpose: 'ask_out',
  transcript: [
    { from: 'them', text: 'I love sushi' },
    { from: 'me', text: 'same!' },
  ],
  person: { name: 'Maya', stage: 'Warming up', channel: 'Hinge', memories: ['Has a dog called Milo'], notes: '' },
  style,
  intensity: 0.7,
  modifiers: ['confident'],
  instruction: 'mention Thursday',
  avoid: [],
};

beforeEach(() => mockParse.mockReset());

describe('handleAIRequest', () => {
  it('explains how to connect the AI when no key is configured', async () => {
    const r = await handleAIRequest(valid, undefined);
    expect(r.status).toBe(503);
    expect(r.body).toMatchObject({ ok: false, error: { code: 'not_configured' } });
    expect(mockParse).not.toHaveBeenCalled();
  });

  it('rejects invalid requests before calling the model', async () => {
    const r = await handleAIRequest({ task: 'replies', transcript: 'nope' }, 'key');
    expect(r.status).toBe(400);
    expect(mockParse).not.toHaveBeenCalled();
  });

  it('calls Claude with structured output and the Fil system prompt', async () => {
    const data = { replies: [{ style: 'safe', text: 'Sushi Thursday?', why: 'uses her interest' }], tip: 'Be specific' };
    mockParse.mockResolvedValueOnce({ stop_reason: 'end_turn', parsed_output: data });
    const r = await handleAIRequest(valid, 'key');
    expect(r).toEqual({ status: 200, body: { ok: true, data } });
    const args = mockParse.mock.calls[0]?.[0];
    expect(args.model).toBe('claude-haiku-5-5');
    // Haiku has no server-side fallback: sending one would be rejected.
    expect(args.fallbacks).toBeUndefined();
    expect(args.output_config.effort).toBe('low');
    expect(args.output_config.format).toBeDefined();
    expect(args.system[0].text).toBe(SYSTEM_PROMPT);
  });

  it('maps refusals and truncated outputs to user-safe errors', async () => {
    mockParse.mockResolvedValueOnce({ stop_reason: 'refusal', parsed_output: null });
    expect((await handleAIRequest(valid, 'key')).body).toMatchObject({ ok: false, error: { code: 'refused' } });
    mockParse.mockResolvedValueOnce({ stop_reason: 'max_tokens', parsed_output: null });
    expect((await handleAIRequest(valid, 'key')).body).toMatchObject({ ok: false, error: { code: 'invalid_response', retryable: true } });
  });

  it('retries once when the answer comes back hollow', async () => {
    const hollow = { replies: [], tip: '' };
    const data = { replies: [{ style: 'safe', text: 'Sushi Thursday?', why: 'uses her interest' }], tip: 'Be specific' };
    mockParse.mockResolvedValueOnce({ stop_reason: 'end_turn', parsed_output: hollow }).mockResolvedValueOnce({ stop_reason: 'end_turn', parsed_output: data });
    expect(await handleAIRequest(valid, 'key')).toEqual({ status: 200, body: { ok: true, data } });
    expect(mockParse).toHaveBeenCalledTimes(2);
  });

  it('gives up after a second hollow answer', async () => {
    mockParse.mockResolvedValue({ stop_reason: 'end_turn', parsed_output: { replies: [], tip: '' } });
    expect((await handleAIRequest(valid, 'key')).body).toMatchObject({ ok: false, error: { code: 'invalid_response', retryable: true } });
    expect(mockParse).toHaveBeenCalledTimes(2);
  });

  it('retries once when the answer does not fit the schema', async () => {
    const { AnthropicError } = jest.requireActual('@anthropic-ai/sdk');
    const data = { replies: [{ style: 'safe', text: 'Sushi Thursday?', why: 'uses her interest' }], tip: 'Be specific' };
    mockParse.mockRejectedValueOnce(new AnthropicError('Failed to parse structured output')).mockResolvedValueOnce({ stop_reason: 'end_turn', parsed_output: data });
    expect(await handleAIRequest(valid, 'key')).toEqual({ status: 200, body: { ok: true, data } });
    mockParse.mockReset().mockRejectedValue(new AnthropicError('Failed to parse structured output'));
    expect((await handleAIRequest(valid, 'key')).body).toMatchObject({ ok: false, error: { code: 'invalid_response', retryable: true } });
    expect(mockParse).toHaveBeenCalledTimes(2);
  });

  it('does not retry a cut-off answer', async () => {
    mockParse.mockResolvedValueOnce({ stop_reason: 'max_tokens', parsed_output: null });
    expect((await handleAIRequest(valid, 'key')).body).toMatchObject({ ok: false, error: { code: 'invalid_response' } });
    expect(mockParse).toHaveBeenCalledTimes(1);
  });

  it('accepts an unreadable analysis as complete', () => {
    expect(isComplete('analyze', { readable: false, summary: '', replies: [], nextMove: { headline: '' } })).toBe(true);
    expect(isComplete('analyze', { readable: true, summary: '', replies: [], nextMove: { headline: '' } })).toBe(false);
  });

  it('maps API errors by type', async () => {
    const Anthropic = jest.requireActual('@anthropic-ai/sdk').default;
    mockParse.mockRejectedValueOnce(new Anthropic.RateLimitError(429, {}, 'slow down', new Headers()));
    expect((await handleAIRequest(valid, 'key')).body).toMatchObject({ ok: false, error: { code: 'rate_limited', retryable: true } });
    mockParse.mockRejectedValueOnce(new Anthropic.AuthenticationError(401, {}, 'bad key', new Headers()));
    expect((await handleAIRequest(valid, 'key')).body).toMatchObject({ ok: false, error: { code: 'not_configured' } });
  });
});

describe('prompts', () => {
  it('puts memories, purpose and instructions in the user prompt', () => {
    const p = buildUserPrompt({
      task: 'replies',
      purpose: 'ask_out',
      transcript: [{ from: 'them', text: 'I love sushi' }],
      person: { name: 'Maya', stage: 'Warming up', channel: 'Hinge', memories: ['Has a dog called Milo'], notes: '' },
      style: { humor: 0.5, flirt: 0.5, directness: 0.5, length: 'short', emoji: 'light', tone: 'warm', favoriteStyle: null, objective: 'relationship', language: 'en' },
      intensity: 0.7,
      modifiers: ['confident'],
      instruction: 'mention Thursday',
      avoid: [],
    });
    expect(p).toContain('Has a dog called Milo');
    expect(p).toContain('suggests meeting in person');
    expect(p).toContain('mention Thursday');
    expect(p).toContain('Maya: I love sushi');
  });

  it('tells Fil when the pictures come from a screen recording, and only then', () => {
    const style = { humor: 0.5, flirt: 0.5, directness: 0.5, length: 'short', emoji: 'light', tone: 'warm', favoriteStyle: null, objective: 'relationship', language: 'fr' } as const;
    const image = { mediaType: 'image/jpeg', data: '/9j/x' } as const;
    const video = buildUserPrompt({ task: 'analyze', images: [image, image, image], video: true, transcript: [], person: null, style });
    expect(video).toContain('from 3 pictures taken in order from a screen recording');
    expect(video).toContain('a later picture can show earlier messages');
    const shots = buildUserPrompt({ task: 'analyze', images: [image, image], transcript: [], person: null, style });
    expect(shots).toContain('from 2 screenshot(s), in order');
    expect(shots).not.toContain('screen recording');
  });

  it('an analysis reads up to 10 pictures (a screen recording); other tasks still 6', () => {
    const images = (n: number) => Array.from({ length: n }, () => ({ mediaType: 'image/jpeg', data: '/9j/fake-image-data-0000' }));
    const ok = (task: 'analyze' | 'openers', n: number) => AIRequestSchema.safeParse({ ...SAMPLE_AI_REQUESTS[task], images: images(n), ...(task === 'analyze' ? { video: true } : {}) }).success;
    expect(ok('analyze', 10)).toBe(true);
    expect(ok('analyze', 11)).toBe(false);
    expect(ok('openers', 6)).toBe(true);
    expect(ok('openers', 7)).toBe(false);
  });

  it('keeps the system prompt free of certainty about feelings', () => {
    expect(SYSTEM_PROMPT).toContain('Never say someone "is ghosting"');
  });
});

describe('rateLimited', () => {
  it('allows bursts up to the limit per client', () => {
    const t = 1_000_000;
    let limited = false;
    for (let i = 0; i < 31; i++) limited = rateLimited('client-x', t + i);
    expect(limited).toBe(true);
    expect(rateLimited('client-y', t)).toBe(false);
  });
});
