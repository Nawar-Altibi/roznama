import { create } from 'zustand';
import type { Note, NoteGroup } from './types';
import { aside } from './aside';
import { isBlank, joinNotes, NONE, readNotes, tidyNotes } from './lib/notes';
import { reorder } from './lib/plan';

export const notes = aside({ name: 'notes', none: NONE, read: readNotes, join: joinNotes, tidy: tidyNotes, full: 'ما انحفظ آخر تعديل بالملاحظات، ما ضل مساحة على هالجهاز.' });
export const useNotes = notes.use;
const { set } = notes;

/** What the page of notes shows, as long as the app is open. */
export const useNotesView = create<{ /** The group being looked at. Null: all of them. */ at: string | null; /** All that have no group are shown, not the first few. */ whole: boolean }>(() => ({ at: null, whole: false }));

/** Writes in a note. The first words in a new one make it. */
export function write(id: string, change: Partial<Note>) {
  const now = Date.now();
  set((s) => (s.notes.some((n) => n.id === id)
    ? { notes: s.notes.map((n) => (n.id === id ? { ...n, ...change, edited: now } : n)) }
    : { notes: [{ ...change, text: change.text ?? '', id, edited: now, order: -now }, ...s.notes] }));
}
/** Moves it, pins it or colours it, which is not writing in it. */
export const place = (id: string, change: Pick<Partial<Note>, 'pin' | 'groupId' | 'gone' | 'color'>) =>
  set((s) => ({ notes: s.notes.map((n) => (n.id === id ? { ...n, ...change } : n)) }));
export const arrangeNotes = (ids: string[]) => set((s) => ({ notes: reorder(s.notes, ids) }));
/** One left with nothing in it was never a note. */
export const dropBlank = (id: string) => {
  const n = useNotes.getState().notes.find((x) => x.id === id);
  if (n && isBlank(n)) set((s) => ({ notes: s.notes.filter((x) => x.id !== id) }));
};

export function addGroup(name: string): string {
  const id = crypto.randomUUID();
  // The first colour no other group has, then round again.
  set((s) => {
    const free = [0, 1, 2, 3, 4, 5].find((c) => !s.groups.some((g) => g.color === c));
    return { groups: [...s.groups, { id, name, color: free ?? s.groups.length % 6, order: Date.now() }] };
  });
  return id;
}
export const setGroup = (id: string, change: Partial<NoteGroup>) => set((s) => ({ groups: s.groups.map((g) => (g.id === id ? { ...g, ...change } : g)) }));
/** Its notes stay, with no group. */
export const removeGroup = (id: string) =>
  set((s) => ({ groups: s.groups.filter((g) => g.id !== id), notes: s.notes.map((n) => (n.groupId === id ? { ...n, groupId: undefined } : n)) }));
