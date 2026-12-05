import type { Href } from 'expo-router';

/** Maps a notification path to a typed route; unknown paths are ignored. */
export function hrefFromPath(path: string): Href | null {
  const person = /^\/person\/([\w-]+)$/.exec(path);
  if (person?.[1]) return { pathname: '/person/[id]', params: { id: person[1] } };
  const live = /^\/date\/live\/([\w-]+)$/.exec(path);
  if (live?.[1]) return { pathname: '/date/live/[id]', params: { id: live[1] } };
  const date = /^\/date\/([\w-]+)$/.exec(path);
  if (date?.[1]) return { pathname: '/date/[id]', params: { id: date[1] } };
  const reply = /^\/reply\/([\w-]+)$/.exec(path);
  if (reply?.[1]) return { pathname: '/reply', params: { personId: reply[1], purpose: 'reply' } };
  if (path === '/brief') return '/brief';
  return null;
}
