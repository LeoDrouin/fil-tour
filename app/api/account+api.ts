import { authMode, deleteUser, userFromRequest } from '@/server/auth';

function json(body: unknown, status: number): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

/**
 * Deletes the signed-in user's account (required by the App Store and Google
 * Play for any app with sign-up). Only the account itself can ask for it.
 */
export async function DELETE(request: Request): Promise<Response> {
  if (authMode() !== 'required') {
    return json({ ok: false, error: { code: 'not_configured', message: 'Accounts are not set up on this server.', retryable: false } }, 503);
  }
  const userId = await userFromRequest(request);
  if (!userId) {
    return json({ ok: false, error: { code: 'auth_required', message: 'Sign in again to delete your account.', retryable: false } }, 401);
  }
  if (!(await deleteUser(userId))) {
    return json({ ok: false, error: { code: 'upstream', message: 'Couldn’t delete the account. Try again.', retryable: true } }, 502);
  }
  return json({ ok: true }, 200);
}
