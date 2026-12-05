/**
 * Cross-store actions and AI context builders. Screens call these instead of
 * reaching into several stores, so deletion stays complete and consistent.
 */
import { kv } from './kv';
import type { DatePlan, Person, StageId, UserProfile } from '@/domain/types';
import { APP_LABEL } from '@/domain/types';
import { STAGE_LABEL } from '@/domain/stage';
import { isUpcomingDate } from '@/domain/dateWindow';
import { replyOutcomes, worksBest } from '@/domain/outcomes';
import type { PersonContext, StyleContext, Turn } from '@/services/ai/schemas';
import { forgetCode } from '@/services/backup';
import { deleteCloudCopy, forgetSyncState } from '@/services/sync/sync';
import { deleteStoredPhoto, deleteAllStoredPhotos } from '@/services/images';
import { signOut } from '@/services/supabase';
import { forgetKeyboard } from '@/services/keyboardKey';
import { usePeopleStore } from './peopleStore';
import { useDatesStore } from './datesStore';
import { useHistoryStore } from './historyStore';
import { favoriteStyle, useProfileStore } from './profileStore';
import { useIntroStore } from './introStore';
import { usePollsStore } from './pollsStore';
import { useRewardsStore } from './rewardsStore';
import { buildSamplePerson } from './sample';
import { getLanguage } from '@/i18n';

export function deletePerson(id: string): void {
  const person = usePeopleStore.getState().people.find((p) => p.id === id);
  if (person?.photoUri) deleteStoredPhoto(person.photoUri);
  usePeopleStore.getState().removePerson(id);
  useDatesStore.getState().removeForPerson(id);
  useHistoryStore.getState().removeForPerson(id);
}

export function addSamplePerson(): string {
  const existing = usePeopleStore.getState().people.find((p) => p.isSample);
  if (existing) return existing.id;
  return usePeopleStore.getState().addPerson(buildSamplePerson());
}

export function removeSamplePeople(): void {
  const samples = usePeopleStore.getState().people.filter((p) => p.isSample);
  samples.forEach((p) => deletePerson(p.id));
}

/**
 * Clears people, dates, history and preferences from this device; the session stays.
 * `keepIntro`: another account just signed in on this phone. That person went
 * through sign-in already, so the welcome tour isn't shown to them again.
 */
export function resetLocalData({ keepIntro = false }: { keepIntro?: boolean } = {}): void {
  usePeopleStore.getState().reset();
  useDatesStore.getState().reset();
  useHistoryStore.getState().reset();
  useProfileStore.getState().reset();
  useRewardsStore.getState().reset();
  usePollsStore.getState().reset();
  void forgetKeyboard().catch(() => undefined);
  if (!keepIntro) useIntroStore.getState().reset();
  deleteAllStoredPhotos();
  void forgetCode().catch(() => undefined);
  void forgetSyncState().catch(() => undefined);
}

/**
 * Wipes everything Fil stores on this device and the cloud copy, and signs
 * out. The user's other devices see the cloud copy gone and wipe theirs too
 * (services/sync).
 */
export async function deleteAllData(): Promise<void> {
  await deleteCloudCopy().catch(() => undefined);
  await forgetCode().catch(() => undefined);
  await signOut().catch(() => undefined);
  resetLocalData();
  await kv.clear();
}

export function styleContext(profile: UserProfile): StyleContext {
  const s = profile.style;
  return {
    humor: s.humor,
    flirt: s.flirt,
    directness: s.directness,
    length: s.length,
    emoji: s.emoji,
    tone: s.tone,
    favoriteStyle: favoriteStyle(s),
    worksBest: worksBest(replyOutcomes(usePeopleStore.getState().people, new Date())),
    objective: profile.objective,
    userGender: profile.gender ?? null,
    language: getLanguage(),
  };
}

export function personContext(person: Person, stage: StageId): PersonContext {
  const memories = [...person.memories].sort((a, b) => Number(b.important) - Number(a.important)).slice(0, 40);
  // Clamped to what the server accepts: one over-long field would refuse the whole request.
  return {
    name: person.name.slice(0, 80),
    stage: STAGE_LABEL[stage].slice(0, 40),
    channel: APP_LABEL[person.channel].slice(0, 40),
    memories: memories.map((m) => (m.important ? `${m.text.slice(0, 285)} (important)` : m.text.slice(0, 300))),
    notes: person.notes.slice(0, 2000),
    ...(plannedDateOf(person.id) ? { plannedDate: plannedDateOf(person.id) } : {}),
  };
}

/** The next planned date with this person, spelled out for the AI (in English, like the rest of the prompt). */
function plannedDateOf(personId: string): string | undefined {
  const now = new Date();
  const next = useDatesStore
    .getState()
    .dates.filter((d) => d.personId === personId && isUpcomingDate(d, now))
    .sort((a, b) => a.at.localeCompare(b.at))[0];
  if (!next) return undefined;
  const when = new Date(next.at).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  return [when, next.activity, next.place].filter(Boolean).join(' · ').slice(0, 300);
}

/** A date written out for Fil, in English like the rest of the prompt. */
function dateLine(d: DatePlan): string {
  const when = d.at.slice(0, 10);
  const what = [d.activity, d.place].filter(Boolean).join(' at ');
  const debrief = d.debrief ? ` · vibe ${d.debrief.vibe}/5 · again: ${d.debrief.again}${d.debrief.notes ? ` · notes: ${d.debrief.notes}` : ''}` : '';
  return `${d.status} · ${when}${what ? ` · ${what}` : ''}${debrief}`.slice(0, 200);
}

/** The last 10 dates with someone, oldest first, written out for Fil. */
export function datesContext(personId: string): string[] {
  return useDatesStore
    .getState()
    .dates.filter((d) => d.personId === personId)
    .sort((a, b) => a.at.localeCompare(b.at))
    .slice(-10)
    .map(dateLine);
}

export function transcriptOf(person: Person, max = 40): Turn[] {
  // Empty messages (a photo, a deleted text) would make the request invalid.
  return person.messages
    .filter((m) => m.text.trim())
    .slice(-max)
    .map((m) => ({ from: m.from, text: m.text.slice(0, 4000) }));
}
