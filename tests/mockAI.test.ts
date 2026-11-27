/**
 * The stand-in AI server used by the phone tours (scripts/mock-ai.mjs) must
 * answer every task in the shape the app accepts, or the tour would only
 * ever see "unexpected answer" screens.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { OUTPUT_SCHEMAS, type AITask } from '@/services/ai/schemas';

const PORT = 8799;
const URL = `http://localhost:${PORT}/api/ai`;
let server: ChildProcess;

beforeAll(async () => {
  server = spawn(process.execPath, [path.join(__dirname, '..', 'scripts', 'mock-ai.mjs'), String(PORT)], {
    env: { ...process.env, MOCK_AI_DELAY_MS: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise<void>((resolve) => server.stdout!.once('data', () => resolve()));
});

afterAll(() => {
  server.kill();
});

const post = async (body: object) => {
  const res = await fetch(URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, json: (await res.json()) as { ok: boolean; data?: unknown; error?: { code: string } } };
};

const person = { name: 'Maya', stage: 'talking', channel: 'Hinge', memories: [], notes: '' };
const REQUESTS: Record<AITask, object> = {
  analyze: { task: 'analyze' },
  replies: { task: 'replies', purpose: 'question' },
  transform: { task: 'transform', text: 'Salut ça va', transforms: ['shorter', 'warmer'] },
  openers: { task: 'openers' },
  profileReview: { task: 'profileReview' },
  dateIdeas: { task: 'dateIdeas', person },
  debrief: { task: 'debrief', person },
  ask: { task: 'ask', question: 'Comment proposer un date ?', person },
};

it.each(Object.keys(REQUESTS) as AITask[])('%s: answers in the shape the app accepts', async (task) => {
  const { status, json } = await post(REQUESTS[task]);
  expect(status).toBe(200);
  expect(json.ok).toBe(true);
  const parsed = OUTPUT_SCHEMAS[task].safeParse(json.data);
  expect(parsed.success).toBe(true);
});

it('says it is configured, like the real server with its key', async () => {
  const res = await fetch(URL);
  expect(((await res.json()) as { configured: boolean }).configured).toBe(true);
});

it('asking Fil something with ERREUR answers a retryable server error', async () => {
  const { status, json } = await post({ task: 'ask', question: 'Test ERREUR', person: null });
  expect(status).toBe(502);
  expect(json.error?.code).toBe('upstream');
});
