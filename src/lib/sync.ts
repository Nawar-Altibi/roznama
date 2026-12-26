import type { Data } from '../types';

/* Joining two copies of the planner, field by field, against the last copy both had seen.
   Whatever only one side changed is kept. Nothing here knows about Firebase or the screen. */

type J = unknown;
type Obj = Record<string, J>;
type RowOf = Obj & { id: string };

/** What the account keeps: all but what belongs to one device (its look, its leave to notify). */
export type Shared = Omit<Data, 'settings'> & { settings: Partial<Data['settings']> };

/** Drops undefined fields, so "not there" is always the same thing. */
export const clean = <T>(x: T): T => JSON.parse(JSON.stringify(x));

export function shared(d: Data | Shared): Shared {
  const { theme: _theme, remind: _remind, ...settings } = d.settings;
  return clean({ ...d, settings });
}

const isObj = (x: J): x is Obj => !!x && typeof x === 'object' && !Array.isArray(x);

/** Deep equality for plain JSON; the order of keys does not matter. */
export function eq(a: J, b: J): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const x = Object.keys(a);
  return x.length === Object.keys(b).length && x.every((k) => k in b && eq((a as Obj)[k], (b as Obj)[k]));
}

const ROWS = new Set(['items', 'projects', 'goals', 'habits', 'areas', 'steps', 'photos', 'lines']);
const DAY_LISTS = new Set(['doneDays', 'skip']);

export function join(base: J, mine: J, theirs: J, lead: 'mine' | 'theirs', path: string[]): J {
  if (eq(mine, theirs) || eq(mine, base)) return theirs;
  if (eq(theirs, base)) return mine;
  // Both sides changed it.
  const key = path.at(-1) ?? '';
  if (ROWS.has(key)) return joinRows(base, mine, theirs, lead, path);
  if (DAY_LISTS.has(key)) {
    const [b, m, t] = [base, mine, theirs].map((x) => new Set((x as string[] | undefined) ?? []));
    return [...new Set([...t, ...m])].filter((d) => (m.has(d) && t.has(d)) || !b.has(d));
  }
  // Deleted here, edited there: the edit stays.
  if (mine === undefined && isObj(theirs)) return theirs;
  if (theirs === undefined && isObj(mine)) return mine;
  if (isObj(mine) && isObj(theirs) && key !== 'repeat') {
    const out: Obj = {};
    for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
      const v = join(isObj(base) ? base[k] : undefined, mine[k], theirs[k], lead, [...path, k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  if (typeof mine === 'number' && typeof theirs === 'number') {
    if (path[0] === 'logs' || path.at(-2) === 'log') return Math.max(mine, theirs);
    if (key === 'current' && typeof base === 'number') return mine + theirs - base; // both added to it
  }
  return lead === 'mine' ? mine : theirs;
}

export function joinRows(base: J, mine: J, theirs: J, lead: 'mine' | 'theirs', path: string[]): RowOf[] {
  const [b, m, t] = [base, mine, theirs].map((x) => new Map(((x as RowOf[] | undefined) ?? []).map((r) => [r.id, r])));
  // Their order, with rows only we have put back after the row they followed here.
  const ids = [...t.keys()];
  let before: string | null = null;
  for (const id of m.keys()) {
    if (!t.has(id)) ids.splice(before === null ? 0 : ids.indexOf(before) + 1, 0, id);
    before = id;
  }
  return ids.map((id) => join(b.get(id), m.get(id), t.get(id), lead, [...path, id])).filter((r) => r !== undefined) as RowOf[];
}

/** Clears links to rows the other device deleted, and the habit counts of deleted habits. */
export function tidy<T extends Shared>(d: T): T {
  const has = (rows: { id: string }[]) => new Set(rows.map((r) => r.id));
  const ids = { projectId: has(d.projects), goalId: has(d.goals), areaId: has(d.areas), habitId: has(d.habits) };
  const fix = <R extends object>(rows: R[]) => rows.map((row) => {
    const r = { ...row } as Obj;
    for (const [k, known] of Object.entries(ids)) if (typeof r[k] === 'string' && !known.has(r[k])) delete r[k];
    if (r.date && r.week) delete r.week; // given a day here and a week there: the day says more
    return r as R;
  });
  return {
    ...d, items: fix(d.items), projects: fix(d.projects), goals: fix(d.goals), habits: fix(d.habits),
    logs: Object.fromEntries(Object.entries(d.logs).filter(([id]) => ids.habitId.has(id))),
  };
}

/** `base` is the last copy both sides had. If both changed the same field, ours wins. */
export const merge = <T extends Shared>(base: T, mine: T, theirs: T): T => tidy(join(base, mine, theirs, 'mine', []) as T);

/** First time this device meets the account: everything from both, and the account leads. */
export const adopt = (untouched: Shared, mine: Shared, theirs: Shared): Shared => tidy(join(untouched, mine, theirs, 'theirs', []) as Shared);

/* The account holds one compressed copy. */
const through = async (part: BlobPart, t: CompressionStream | DecompressionStream) =>
  new Uint8Array(await new Response(new Blob([part]).stream().pipeThrough(t)).arrayBuffer());
export const pack = (d: unknown) => through(JSON.stringify(d), new CompressionStream('gzip'));
export const unpack = async (bytes: Uint8Array): Promise<unknown> =>
  JSON.parse(new TextDecoder().decode(await through(bytes as Uint8Array<ArrayBuffer>, new DecompressionStream('gzip'))));
