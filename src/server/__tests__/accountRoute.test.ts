/**
 * Deleting an account from the app: only the signed-in account itself, and
 * only when accounts are set up on the server.
 */
import { DELETE } from '../../../app/api/account+api';

const mockAuth = {
  mode: 'required' as 'required' | 'off' | 'misconfigured',
  user: 'user-1' as string | null,
  deleted: true,
};
const mockDelete = jest.fn();

jest.mock('@/server/auth', () => ({
  authMode: () => mockAuth.mode,
  userFromRequest: () => Promise.resolve(mockAuth.user),
  deleteUser: (id: string) => {
    mockDelete(id);
    return Promise.resolve(mockAuth.deleted);
  },
}));

const request = () => new Request('http://localhost/api/account', { method: 'DELETE', headers: { Authorization: 'Bearer token' } });

beforeEach(() => {
  mockAuth.mode = 'required';
  mockAuth.user = 'user-1';
  mockAuth.deleted = true;
  mockDelete.mockReset();
});

it('deletes the account of whoever is signed in', async () => {
  const res = await DELETE(request());
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
  expect(mockDelete).toHaveBeenCalledWith('user-1');
});

it('refuses without a signed-in account', async () => {
  mockAuth.user = null;
  const res = await DELETE(request());
  expect(res.status).toBe(401);
  expect(mockDelete).not.toHaveBeenCalled();
});

it('refuses when accounts are not set up on the server', async () => {
  mockAuth.mode = 'off';
  const res = await DELETE(request());
  expect(res.status).toBe(503);
  expect(mockDelete).not.toHaveBeenCalled();
});

it('says so when the deletion fails', async () => {
  mockAuth.deleted = false;
  const res = await DELETE(request());
  expect(res.status).toBe(502);
  expect((await res.json()).error.retryable).toBe(true);
});
