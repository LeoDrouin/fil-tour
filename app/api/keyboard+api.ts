import { authMode, issueKeyboardKey, revokeKeyboardKey, userFromRequest } from '@/server/auth';

function json(body: unknown, status: number): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

/**
 * The Fil keyboard's key. The keyboard runs apart from the app and can't use its
 * sign-in, so the signed-in app asks for a key here and hands it to the keyboard.
 * A new key replaces the old one. Without accounts (development), no key is needed.
 */
export async function POST(request: Request): Promise<Response> {
  if (authMode() !== 'required') return json({ ok: true, key: null }, 200);
  const userId = await userFromRequest(request);
  if (!userId) {
    return json({ ok: false, error: { code: 'auth_required', message: 'Sign in to turn on the keyboard.', retryable: false } }, 401);
  }
  const key = await issueKeyboardKey(userId);
  if (!key) return json({ ok: false, error: { code: 'upstream', message: 'Couldn’t turn on the keyboard. Try again.', retryable: true } }, 502);
  return json({ ok: true, key }, 200);
}

/** Turns the keyboard's key off (keyboard turned off in the app, or signing out). */
export async function DELETE(request: Request): Promise<Response> {
  if (authMode() !== 'required') return json({ ok: true }, 200);
  const userId = await userFromRequest(request);
  if (!userId) {
    return json({ ok: false, error: { code: 'auth_required', message: 'Sign in again.', retryable: false } }, 401);
  }
  const done = await revokeKeyboardKey(userId);
  return done ? json({ ok: true }, 200) : json({ ok: false, error: { code: 'upstream', message: 'Try again.', retryable: true } }, 502);
}
