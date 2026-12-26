import type { ISO, Note, NoteGroup, Notes } from '../types';
import { addDays } from './dates';
import { clean, joinRows } from './sync';

/* Notes without the screen or Firebase: reading them, putting them in order, and joining two copies. */

export const NONE: Notes = { notes: [], groups: [] };
/** Days a note can still be taken back after it was thrown away. */
export const KEEP = 30;

/** What it is called where one line must do. */
type Said = Pick<Note, 'title' | 'text' | 'steps' | 'photos'>;
export const nameOf = (n: Said): string =>
  n.title?.trim() || n.text.trim().split('\n')[0].trim() || n.steps?.[0]?.title || (n.photos?.length ? 'صورة' : '');
export const isBlank = (n: Said) => !nameOf(n);

const byPlace = (a: { order: number }, b: { order: number }) => a.order - b.order;
export const inOrder = <T extends { order: number }>(rows: T[]): T[] => [...rows].sort(byPlace);
export const newestFirst = (rows: Note[]): Note[] => [...rows].sort((a, b) => b.edited - a.edited);

/** What Enter puts at the start of the next line, when this one belongs to a list begun by hand. Empty: the list ends here. */
export function nextInList(line: string): string | null {
  const m = line.match(/^(\s*)(?:([-*•])|([\d٠-٩]+)([.)-]))(\s+)/);
  if (!m) return null;
  if (line.length === m[0].length) return '';
  const [, pad, dot, n, after, gap] = m;
  if (dot) return pad + dot + gap;
  const arab = /[٠-٩]/.test(n);
  const next = String(Number(n.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))) + 1);
  return pad + (arab ? next.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]) : next) + after + gap;
}

/** Links written in it, each once, so they can be opened. */
export const linksIn = (text: string): string[] => [...new Set(text.match(/https?:\/\/[^\s<>"'،]+/g)?.map((l) => l.replace(/[.,;:!?)\]]+$/, '')))];

/** Notes of a deleted group go back to having none, and what was thrown away long ago goes for good. */
export function tidyNotes(d: Notes, today: ISO): Notes {
  const known = new Set(d.groups.map((g) => g.id));
  const old = addDays(today, -KEEP);
  return {
    ...d,
    notes: d.notes.filter((n) => !n.gone || n.gone > old).map((n) => (n.groupId && !known.has(n.groupId) ? { ...n, groupId: undefined } : n)),
  };
}

/** Only what is kept, or null when it is not notes at all. */
export function readNotes(x: unknown): Notes | null {
  const d = x as Notes | null;
  const rows = (r: unknown): r is { id: string; order: number }[] => Array.isArray(r) && r.every((n) => n && typeof n.id === 'string' && typeof n.order === 'number');
  if (!d || typeof d !== 'object' || !rows(d.notes) || !rows(d.groups)) return null;
  if (!d.notes.every((n) => typeof n.text === 'string' && typeof n.edited === 'number') || !d.groups.every((g) => typeof g.name === 'string' && typeof g.color === 'number')) return null;
  return clean({ notes: d.notes, groups: d.groups });
}

/**
 * Two copies against the last one both had. Like the planner, whatever only one side changed is kept. But nothing
 * written may be lost: words changed on both sides are kept twice, the second under the first.
 */
export function joinNotes(base: Notes, mine: Notes, theirs: Notes, lead: 'mine' | 'theirs' = 'mine'): Notes {
  const [b, m, t] = [base, mine, theirs].map((d) => new Map(d.notes.map((n) => [n.id, n])));
  const rows = joinRows(base.notes, mine.notes, theirs.notes, lead, ['notes']) as unknown as Note[];
  const notes = rows.flatMap((n) => {
    const [was, a, c] = [b.get(n.id), m.get(n.id), t.get(n.id)];
    if (!a || !c) return [n];
    const one = { ...n, edited: Math.max(a.edited, c.edited) };
    const wrote = (x: Note) => x.text !== was?.text || x.title !== was?.title;
    // Thrown away here and written in there: the writing stays.
    if (!!a.gone !== !!c.gone && wrote(a.gone ? c : a)) delete one.gone;
    if (a.text === c.text || a.text === was?.text || c.text === was?.text) return [one];
    if (a.text.includes(c.text)) return [{ ...one, text: a.text }];
    if (c.text.includes(a.text)) return [{ ...one, text: c.text }];
    const other = lead === 'mine' ? c : a;
    return [one, { ...other, id: crypto.randomUUID(), title: `${nameOf(other).slice(0, 40)} (نسخة تانية)`, pin: undefined, steps: undefined, photos: undefined, gone: undefined, order: one.order + 1 }];
  });
  return clean({ notes, groups: joinRows(base.groups, mine.groups, theirs.groups, lead, ['groups']) as unknown as NoteGroup[] });
}
