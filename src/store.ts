import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { FoundEpisode } from './lib/podcatalog';
import type { Area, Book, Books, Data, DayEntry, Episode, Goal, Habit, ISO, Item, Notes, Period, Photo, Podcasts, Project, SectionKey, Settings } from './types';
import { setDigits, todayISO } from './lib/dates';
import { reorder } from './lib/plan';
import { clean, merge, type Shared } from './lib/sync';
import { onPhone } from './native';

const KEY = 'roznama';

export const DEFAULT_AREAS: Area[] = [
  { id: 'faith', name: 'ديني', color: 5 },
  { id: 'health', name: 'صحتي', color: 0 },
  { id: 'work', name: 'شغلي', color: 2 },
  { id: 'study', name: 'دراستي', color: 4 },
  { id: 'people', name: 'أهلي ورفقاتي', color: 1 },
  { id: 'money', name: 'مصاري', color: 3 },
];

export const emptyData = (): Data => ({
  items: [], projects: [], goals: [], habits: [],
  areas: DEFAULT_AREAS,
  logs: {}, days: {}, periods: {},
  settings: { theme: 'auto', digits: 'arab', weekStart: 6, remind: false, lead: 10, morning: '08:00' },
  started: false,
});

interface Tables { items: Item; projects: Project; goals: Goal; habits: Habit; areas: Area }
type Table = keyof Tables;
type New<T> = Omit<T, 'id' | 'order'>;

/** Which account this device is linked to, and the last copy both had (as JSON).
    Kept in the same record as the data, so the two can never drift apart, even across tabs. */
interface Link { owner: string | null; base: string | null }

interface Actions {
  add: <K extends Table>(table: K, row: New<Tables[K]>) => string;
  patch: <K extends Table>(table: K, id: string, change: Partial<Tables[K]>) => void;
  remove: (table: Table, id: string) => void;
  /** Puts these rows in this order. */
  arrange: (table: 'items' | 'habits', ids: string[]) => void;
  toggleItem: (id: string, on: ISO) => void;
  logHabit: (id: string, on: ISO, n: number) => void;
  setDay: (on: ISO, change: Partial<DayEntry>) => void;
  setPeriod: (key: string, change: Partial<Period>) => void;
  setSettings: (change: Partial<Settings>) => void;
  /** Puts a section in the menus, or takes it out. */
  show: (key: SectionKey, on: boolean) => void;
  replace: (data: Data) => void;
  /** After a sync: notes what the account holds, and takes in what came from it (null: nothing new). */
  link: (owner: string, base: string, data: Shared | null) => void;
  /** Signing out leaves the device empty. */
  unlink: () => void;
}

/** Links that point at a deleted row are cleared, never left dangling. */
const LINKS: Partial<Record<Table, 'projectId' | 'goalId' | 'areaId' | 'habitId'>> = {
  projects: 'projectId', goals: 'goalId', areas: 'areaId', habits: 'habitId',
};

const safeStorage = {
  getItem: (k: string) => localStorage.getItem(k),
  removeItem: (k: string) => localStorage.removeItem(k),
  setItem: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      toast('ما انحفظ آخر تعديل، المساحة ممتلئة. نزّل نسخة احتياطية من الإعدادات.');
    }
  },
};

export const useStore = create<Data & Link & Actions>()(
  persist(
    (set) => ({
      ...emptyData(),
      owner: null,
      base: null,
      add: (table, row) => {
        const id = crypto.randomUUID();
        set((s) => ({ [table]: [...s[table], { ...row, id, order: Date.now() }] }) as Partial<Data>);
        return id;
      },
      patch: (table, id, change) =>
        set((s) => ({ [table]: (s[table] as { id: string }[]).map((r) => (r.id === id ? { ...r, ...change } : r)) }) as Partial<Data>),
      remove: (table, id) =>
        set((s) => {
          const link = LINKS[table];
          const next: Record<string, unknown> = {};
          for (const t of ['items', 'projects', 'goals', 'habits', 'areas'] as const) {
            const rows = (s[t] as { id: string }[]).filter((r) => t !== table || r.id !== id);
            next[t] = link
              ? rows.map((r) => ((r as Record<string, unknown>)[link] === id ? { ...r, [link]: undefined } : r))
              : rows;
          }
          if (table === 'habits') {
            const { [id]: _gone, ...logs } = s.logs;
            next.logs = logs;
          }
          return next as Partial<Data>;
        }),
      arrange: (table, ids) => set((s) => ({ [table]: reorder<Item | Habit>(s[table], ids) }) as Partial<Data>),
      toggleItem: (id, on) =>
        set((s) => ({
          items: s.items.map((i) => {
            if (i.id !== id) return i;
            if (!i.repeat) return { ...i, doneOn: i.doneOn ? undefined : on };
            const days = i.doneDays ?? [];
            return { ...i, doneDays: days.includes(on) ? days.filter((d) => d !== on) : [...days, on] };
          }),
        })),
      logHabit: (id, on, n) => set((s) => ({ logs: { ...s.logs, [id]: { ...s.logs[id], [on]: Math.max(0, n) } } })),
      setDay: (on, change) => set((s) => ({ days: { ...s.days, [on]: { ...s.days[on], ...change } } })),
      setPeriod: (key, change) => set((s) => ({ periods: { ...s.periods, [key]: { ...s.periods[key], ...change } } })),
      setSettings: (change) => set((s) => ({ settings: { ...s.settings, ...change } })),
      // The map stays even when empty, so a section shown again here is not hidden by an older copy elsewhere.
      show: (key, on) => set((s) => { const { [key]: _, ...rest } = s.settings.hidden ?? {}; return { settings: { ...s.settings, hidden: on ? rest : { ...rest, [key]: true } } }; }),
      replace: (data) => set(data),
      link: (owner, base, data) => set((s) => (data ? { ...data, settings: { ...s.settings, ...data.settings }, owner, base } : { owner, base })),
      unlink: () => set((s) => ({ ...emptyData(), settings: { ...emptyData().settings, theme: s.settings.theme }, owner: null, base: null })),
    }),
    {
      name: KEY,
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      merge: (saved, now) => {
        const s = saved as Partial<Data> | undefined;
        return { ...now, ...s, settings: { ...now.settings, ...s?.settings } };
      },
    },
  ),
);

/* Digits are read outside React by the formatters, so keep them in step before any render. */
setDigits(useStore.getState().settings.digits);
useStore.subscribe((s) => setDigits(s.settings.digits));

/* A second tab must not write an old copy over a newer one. */
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) void useStore.persist.rehydrate();
  });
}

export const snapshot = (): Data => {
  const { items, projects, goals, habits, areas, logs, days, periods, settings, started } = useStore.getState();
  return { items, projects, goals, habits, areas, logs, days, periods, settings, started };
};

/* ---------- backup ---------- */

/** `notes`, `books` and `podcasts` go in the same file, beside the planner. */
export async function downloadBackup(beside: { notes: Notes; books: Books; podcasts: Podcasts }) {
  const name = `roznama-${todayISO()}.json`;
  const text = JSON.stringify({ app: KEY, version: 1, data: snapshot(), ...beside });
  if (onPhone) {
    if ((await (await import('./phone')).Phone.saveFile({ name, text })).saved) toast('انحفظت النسخة');
    return;
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Checks a backup file and returns its data, or null if it is not one of ours. */
export function readBackup(text: string): Data | null {
  try {
    const file = JSON.parse(text);
    const data = file?.app === KEY ? parseData(file.data) : null;
    return data && { ...data, started: true };
  } catch {
    return null;
  }
}

/** Data from outside (a file, the account), checked and with any missing setting filled in. */
export function parseData(x: unknown): Data | null {
  try {
    const d = x as Data;
    const rows = (x: unknown) => Array.isArray(x) && x.every((r) => r && typeof r.id === 'string');
    const map = (x: unknown) => !!x && typeof x === 'object' && !Array.isArray(x);
    const titled = (x: { title?: unknown }[]) => x.every((r) => typeof r.title === 'string');
    if (![d.items, d.projects, d.goals, d.habits, d.areas].every(rows)) return null;
    if (![d.items, d.projects, d.goals, d.habits].every(titled) || ![d.logs, d.days, d.periods].every(map)) return null;
    if (!d.habits.every((h: Habit) => Array.isArray(h.days) && h.times > 0 && typeof h.start === 'string')) return null;
    const base = emptyData();
    return { ...base, ...d, settings: { ...base.settings, ...d.settings } };
  } catch {
    return null;
  }
}

/* ---------- what is open on screen ---------- */

export type SheetState =
  | { type: 'item'; id: string; on?: ISO }
  | { type: 'project' | 'goal' | 'habit'; id: string }
  | { type: 'close-day'; on: ISO }
  | { type: 'review'; week: ISO }
  | { type: 'note-group' | 'book-done'; id: string }
  | { type: 'new-book'; state: Book['state'] }
  | { type: 'reading-aim' }
  /** From nothing, from one of the shows followed, or for an episode already found. */
  | { type: 'new-episode'; state?: Episode['state']; show?: string; found?: FoundEpisode };

/** What a new item starts with, by where it is added from. */
export type Draft = Partial<Pick<Item, 'date' | 'week' | 'time' | 'projectId' | 'goalId' | 'areaId' | 'star' | 'priority' | 'countdown'>>;

interface Ui {
  sheet: SheetState | null;
  capture: (Draft & { hint?: string }) | null;
  /** Just ticked on a phone: it stays in its list for a moment, so the tick is seen. */
  fresh: { id: string; on: ISO }[];
  search: boolean;
  viewer: { photos: Photo[]; at: number } | null;
  /** A repeating item about to be deleted: this day only, or all of it? */
  del: { id: string; on?: ISO } | null;
  toast: { id: number; text: string; undo?: () => void } | null;
}
export const useUi = create<Ui>()(() => ({ sheet: null, capture: null, fresh: [], search: false, viewer: null, del: null, toast: null }));
export const openSheet = (sheet: SheetState | null) => useUi.setState({ sheet });
export const linger = (id: string, on: ISO) => {
  useUi.setState((s) => ({ fresh: [...s.fresh, { id, on }] }));
  setTimeout(() => useUi.setState((s) => ({ fresh: s.fresh.filter((f) => f.id !== id) })), 640);
};

export function toast(text: string, undo?: () => void) {
  useUi.setState({ toast: { id: Date.now(), text, undo } });
}
/** Runs a change and offers to take it back. `also` takes back what was changed outside the planner with it. */
export function undoable(text: string, change: () => void, also?: () => void) {
  const before = clean(snapshot());
  change();
  const after = clean(snapshot());
  // Takes back this change alone: whatever was done since, here or on another device, stays.
  toast(text, () => { useStore.getState().replace(merge(after, before, clean(snapshot()))); also?.(); });
}

/** One tap and it is gone, with a way back. A repeating item asks first what is meant. */
export function deleteItem(item: Item, on?: ISO) {
  if (item.repeat) useUi.setState({ del: { id: item.id, on } });
  else undoable(item.kind === 'event' ? 'انحذف الموعد' : 'انحذفت المهمة', () => useStore.getState().remove('items', item.id));
}
