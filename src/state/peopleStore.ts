import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { pickTheirHue } from '@/design/colors';
import type { AppSource, Memory, MemoryCategory, Message, Person, StageId, StoredReading, TimelineEvent } from '@/domain/types';
import { APP_LABEL } from '@/domain/types';
import { mergeIncoming } from '@/domain/dedupe';
import { normText } from '@/domain/text';
import { makeId } from '@/utils/id';
import { persistStorage, STORE_KEYS } from './storage';
import { t } from '@/i18n';

export interface NewPerson {
  name: string;
  source: AppSource;
  channel?: AppSource;
  photoUri?: string;
  notes?: string;
  /** Their color; picked at random when not given. */
  hue?: number;
  isSample?: boolean;
  messages?: Message[];
  memories?: Memory[];
  events?: TimelineEvent[];
  createdAt?: string;
}

export interface NewMemory {
  text: string;
  category: MemoryCategory;
  important?: boolean;
  source?: Memory['source'];
}

interface PeopleState {
  people: Person[];
  addPerson: (input: NewPerson) => string;
  updatePerson: (id: string, patch: Partial<Pick<Person, 'name' | 'photoUri' | 'source' | 'notes' | 'stagePin'>>) => void;
  setChannel: (id: string, channel: AppSource) => void;
  setArchived: (id: string, archived: boolean) => void;
  removePerson: (id: string) => void;
  /** Appends messages, skipping exact duplicates of recent messages. */
  addMessages: (id: string, messages: Message[]) => number;
  updateMessage: (id: string, messageId: string, patch: Partial<Pick<Message, 'text' | 'from' | 'starred'>>) => void;
  removeMessage: (id: string, messageId: string) => void;
  /** Puts back a message just deleted (undo). */
  restoreMessage: (id: string, message: Message, index?: number) => void;
  /** Puts back a memory just deleted (undo). */
  restoreMemory: (id: string, memory: Memory) => void;
  clearMessages: (id: string) => void;
  addMemories: (id: string, memories: NewMemory[]) => number;
  updateMemory: (id: string, memoryId: string, patch: Partial<Pick<Memory, 'text' | 'category' | 'important'>>) => void;
  removeMemory: (id: string, memoryId: string) => void;
  addEvent: (id: string, event: Omit<TimelineEvent, 'id'>) => void;
  removeEvent: (id: string, eventId: string) => void;
  setReading: (id: string, reading: StoredReading) => void;
  clearReadings: () => void;
  clearAllConversations: () => void;
  removeSamples: () => void;
  reset: () => void;
}

const now = () => new Date().toISOString();

function patchPerson(people: Person[], id: string, fn: (p: Person) => Person): Person[] {
  return people.map((p) => (p.id === id ? { ...fn(p), updatedAt: now() } : p));
}

export const usePeopleStore = create<PeopleState>()(
  persist(
    (set, get) => ({
      people: [],

      addPerson: (input) => {
        const id = makeId('p');
        const created = input.createdAt ?? now();
        const person: Person = {
          id,
          name: input.name.trim(),
          photoUri: input.photoUri,
          source: input.source,
          channel: input.channel ?? input.source,
          archived: false,
          notes: input.notes ?? '',
          messages: input.messages ?? [],
          memories: input.memories ?? [],
          events: input.events ?? [{ id: makeId('e'), kind: 'matched', title: t('timeline.matchedOn', { app: APP_LABEL[input.source] }), at: created }],
          hue: input.hue ?? pickTheirHue(),
          isSample: input.isSample,
          createdAt: created,
          updatedAt: created,
        };
        set((s) => ({ people: [person, ...s.people] }));
        return id;
      },

      updatePerson: (id, patch) =>
        set((s) => ({
          people: patchPerson(s.people, id, (p) => {
            const next = { ...p, ...patch, ...(patch.name !== undefined ? { name: patch.name.trim() || p.name } : {}) };
            if (patch.source && patch.source !== p.source) {
              // Never moved apps: where they talk now follows where they met.
              if (p.channel === p.source) next.channel = patch.source;
              // "Matched on …" written by the app follows too; a title the user wrote stays.
              const oldTitle = t('timeline.matchedOn', { app: APP_LABEL[p.source] });
              next.events = p.events.map((e) => (e.kind === 'matched' && e.title === oldTitle ? { ...e, title: t('timeline.matchedOn', { app: APP_LABEL[patch.source!] }) } : e));
            }
            return next;
          }),
        })),

      restoreMessage: (id, message, index) =>
        set((s) => ({
          people: patchPerson(s.people, id, (p) => {
            if (p.messages.some((m) => m.id === message.id)) return p;
            // Back exactly where it was; otherwise by time.
            if (index !== undefined && index >= 0 && index <= p.messages.length) return { ...p, messages: [...p.messages.slice(0, index), message, ...p.messages.slice(index)] };
            return { ...p, messages: [...p.messages, message].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)) };
          }),
        })),

      restoreMemory: (id, memory) =>
        set((s) => ({ people: patchPerson(s.people, id, (p) => (p.memories.some((m) => m.id === memory.id) ? p : { ...p, memories: [memory, ...p.memories] })) })),

      setChannel: (id, channel) =>
        set((s) => ({
          people: patchPerson(s.people, id, (p) =>
            p.channel === channel
              ? p
              : {
                  ...p,
                  channel,
                  events: [
                    ...p.events,
                    {
                      id: makeId('e'),
                      kind: channel === 'whatsapp' || channel === 'imessage' ? 'number_shared' : 'moved_platform',
                      title: channel === 'whatsapp' || channel === 'imessage' ? t('timeline.numbers') : t('timeline.movedTo', { app: APP_LABEL[channel] }),
                      at: now(),
                    },
                  ],
                },
          ),
        })),

      setArchived: (id, archived) => set((s) => ({ people: patchPerson(s.people, id, (p) => ({ ...p, archived })) })),

      removePerson: (id) => set((s) => ({ people: s.people.filter((p) => p.id !== id) })),

      addMessages: (id, messages) => {
        let added = 0;
        set((s) => ({
          people: patchPerson(s.people, id, (p) => {
            // Screenshots overlap and chats get pasted twice: only the repeated part is
            // skipped (even read with different quotes, emoji or a cut-off start), and a
            // saved cut-off message is completed when seen in full.
            const { fresh, completed } = mergeIncoming(p.messages, messages);
            added = fresh.length;
            const addedAt = new Date().toISOString();
            const stamped = fresh.map((m) => (m.addedAt ? m : { ...m, addedAt }));
            const existing = completed.size ? p.messages.map((m) => (completed.has(m.id) ? { ...m, text: completed.get(m.id)! } : m)) : p.messages;
            const merged = [...existing, ...stamped].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
            return { ...p, messages: merged };
          }),
        }));
        return added;
      },

      updateMessage: (id, messageId, patch) =>
        set((s) => ({
          people: patchPerson(s.people, id, (p) => ({ ...p, messages: p.messages.map((m) => (m.id === messageId ? { ...m, ...patch } : m)) })),
        })),

      removeMessage: (id, messageId) =>
        set((s) => ({ people: patchPerson(s.people, id, (p) => ({ ...p, messages: p.messages.filter((m) => m.id !== messageId) })) })),

      clearMessages: (id) => set((s) => ({ people: patchPerson(s.people, id, (p) => ({ ...p, messages: [], reading: undefined })) })),

      addMemories: (id, memories) => {
        const person = get().people.find((p) => p.id === id);
        if (!person) return 0;
        const seen = new Set(person.memories.map((m) => normText(m.text)));
        const fresh: Memory[] = memories
          .filter((m) => {
            const key = normText(m.text);
            if (!key || seen.has(key)) return false;
            seen.add(key);
            return true;
          })
          .map((m) => ({
            id: makeId('mem'),
            text: m.text.trim(),
            category: m.category,
            important: m.important ?? false,
            source: m.source ?? 'user',
            createdAt: now(),
          }));
        if (fresh.length) set((s) => ({ people: patchPerson(s.people, id, (p) => ({ ...p, memories: [...fresh, ...p.memories] })) }));
        return fresh.length;
      },

      updateMemory: (id, memoryId, patch) =>
        set((s) => ({
          people: patchPerson(s.people, id, (p) => ({ ...p, memories: p.memories.map((m) => (m.id === memoryId ? { ...m, ...patch } : m)) })),
        })),

      removeMemory: (id, memoryId) =>
        set((s) => ({ people: patchPerson(s.people, id, (p) => ({ ...p, memories: p.memories.filter((m) => m.id !== memoryId) })) })),

      addEvent: (id, event) =>
        set((s) => ({ people: patchPerson(s.people, id, (p) => ({ ...p, events: [...p.events, { ...event, id: makeId('e') }] })) })),

      removeEvent: (id, eventId) =>
        set((s) => ({ people: patchPerson(s.people, id, (p) => ({ ...p, events: p.events.filter((e) => e.id !== eventId) })) })),

      setReading: (id, reading) => set((s) => ({ people: patchPerson(s.people, id, (p) => ({ ...p, reading })) })),

      clearReadings: () => set((s) => ({ people: s.people.map((p) => ({ ...p, reading: undefined })) })),

      clearAllConversations: () => set((s) => ({ people: s.people.map((p) => ({ ...p, messages: [], reading: undefined })) })),

      removeSamples: () => set((s) => ({ people: s.people.filter((p) => !p.isSample) })),

      reset: () => set({ people: [] }),
    }),
    { name: STORE_KEYS.people, storage: persistStorage, version: 1 },
  ),
);

export function usePerson(id: string | undefined): Person | undefined {
  return usePeopleStore((s) => (id ? s.people.find((p) => p.id === id) : undefined));
}

export type { StageId };
