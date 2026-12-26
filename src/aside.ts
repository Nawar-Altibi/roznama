import { create, type StoreApi, type UseBoundStore } from 'zustand';
import type { ISO } from './types';
import { box } from './lib/box';
import { todayISO } from './lib/dates';
import { clean, eq } from './lib/sync';
import { toast } from './store';

/* What lives beside the planner, not in it: the notes, the books and the podcasts. Each is one record in IndexedDB, which has the
   room, and one document of its own in the account (src/cloud.ts). So writing never sends the whole planner along, and
   an older version of the app that has not heard of them cannot drop them. */

/** Which account it belongs to, the last copy both had (as JSON), and that copy's revision. */
interface Link {
  owner: string | null;
  base: string | null;
  rev: string;
  /** False until it has been read from this device. */
  ready: boolean;
}

export interface Side<T> {
  name: 'notes' | 'books' | 'podcasts';
  none: T;
  use: UseBoundStore<StoreApi<T & Link>>;
  set: (change: Partial<T & Link> | ((s: T & Link) => Partial<T & Link>)) => void;
  read: (x: unknown) => T | null;
  join: (base: T, mine: T, theirs: T, lead?: 'mine' | 'theirs') => T;
  /** The rows alone, without undefined fields. */
  plain: (s: T) => T;
  /** Something here that the account does not have yet. */
  unsaved: () => boolean;
  ready: Promise<void>;
  /** Runs a change and returns the way back from it alone: what is written since then stays. */
  changing: (f: () => void) => () => void;
  undoable: (text: string, f: () => void) => void;
  /** Signing out, or another person's account: nothing stays here. */
  forget: () => void;
}

export function aside<T extends object>({ name, none, read, join, tidy, full }: Pick<Side<T>, 'name' | 'none' | 'read' | 'join'> & {
  /** Puts right what an old copy may hold. */
  tidy: (d: T, today: ISO) => T;
  /** What to say when the device has no room left. */
  full: string;
}): Side<T> {
  const parts = Object.keys(none) as (keyof T)[];
  const blank = (): T & Omit<Link, 'ready'> => ({ ...none, owner: null, base: null, rev: '' });
  const use = create<T & Link>(() => ({ ...blank(), ready: false }));
  const get = use.getState;
  const set = use.setState as Side<T>['set'];
  const plain = (s: T): T => clean(Object.fromEntries(parts.map((k) => [k, s[k]])) as T);

  const tabs = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(`roznama-${name}`);
  let reading = false;
  async function load() {
    const kept = await box.get<T & Link>('copies', name).catch(() => undefined);
    const saved = kept && read(kept);
    reading = true;
    set((s) => {
      const { owner, base, rev } = kept ?? blank();
      const here = saved ? { ...tidy(saved, todayISO()), owner, base, rev } : blank();
      // Whatever was written before they arrived stays.
      return { ...here, ...(s.ready ? {} : join(none, plain(s), plain(here))), ready: true } as Partial<T & Link>;
    });
    reading = false;
  }
  const ready = typeof indexedDB === 'undefined' ? Promise.resolve() : load();

  use.subscribe((s, was) => {
    if (reading || !s.ready || ([...parts, 'owner', 'base', 'rev'] as (keyof (T & Link))[]).every((k) => s[k] === was[k])) return;
    const { owner, base, rev } = s;
    box.set('copies', name, { ...Object.fromEntries(parts.map((k) => [k, s[k]])), owner, base, rev }).then(() => tabs?.postMessage(''), () => toast(full));
  });
  /* Another tab wrote: take what it has, so the two never write over each other. */
  tabs?.addEventListener('message', () => void load());

  const changing = (f: () => void) => {
    const before = plain(get());
    f();
    const after = plain(get());
    return () => set((s) => join(after, before, plain(s)) as Partial<T & Link>);
  };
  return {
    name, none, use, set, read, join, plain, ready, changing,
    unsaved: () => { const s = get(); return !s.base || !eq(plain(s), JSON.parse(s.base)); },
    undoable: (text, f) => toast(text, changing(f)),
    forget: () => set(blank() as Partial<T & Link>),
  };
}
