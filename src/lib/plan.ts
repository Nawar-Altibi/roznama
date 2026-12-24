import type { Data, Goal, Habit, ISO, Item, Project, Step } from '../types';
import { addDays, dayOf, diffDays, monthOf, startOfWeek, toMinutes, weekday, yearElapsed, yearOf } from './dates';

/* ---------- items ---------- */

export function occursOn(item: Item, iso: ISO): boolean {
  if (!item.date || iso < item.date) return false;
  if (!item.repeat) return iso <= (item.until ?? item.date);
  if (item.skip?.includes(iso)) return false;
  const { every, days } = item.repeat;
  if (every === 'day') return true;
  if (every === 'week') return days?.length ? days.includes(weekday(iso)) : weekday(iso) === weekday(item.date);
  // The 31st falls on the last day of shorter months.
  const wanted = dayOf(item.date);
  const last = dayOf(addDays(iso, 1)) === 1;
  const sameDay = dayOf(iso) === wanted || (last && dayOf(iso) < wanted);
  return every === 'month' ? sameDay : sameDay && monthOf(iso) === monthOf(item.date);
}

export const isDone = (item: Item, iso?: ISO): boolean =>
  item.repeat ? !!iso && !!item.doneDays?.includes(iso) : !!item.doneOn;

/** The steps of a repeating task start empty every time it comes round. */
export const stepDone = (item: Item, step: Step, on: ISO): boolean => (item.repeat ? !!step.doneDays?.includes(on) : step.done);
export const toggleStep = (item: Item, id: string, on: ISO): Step[] =>
  (item.steps ?? []).map((s) => {
    if (s.id !== id) return s;
    if (!item.repeat) return { ...s, done: !s.done };
    const days = s.doneDays ?? [];
    return { ...s, doneDays: days.includes(on) ? days.filter((d) => d !== on) : [...days, on] };
  });

/** Every photo something still points at. */
export const photoIds = (d: Pick<Data, 'items' | 'projects' | 'days'>): Set<string> =>
  new Set([...d.items, ...d.projects, ...Object.values(d.days)].flatMap((x) => x.photos ?? []).map((p) => p.id));

/** All-day events lead the day; tasks with no hour come after what has one. */
const when = (i: Item) => i.time ?? (i.kind === 'event' ? '' : '99');
const byPlan = (a: Item, b: Item) => when(a).localeCompare(when(b)) || a.order - b.order;

/** One day of something that takes several: its hour is on the first, and that day ends at midnight. */
const dayOfMany = (i: Item, iso: ISO): Item =>
  !i.until || !i.time ? i : iso === i.date ? { ...i, minutes: 24 * 60 - toMinutes(i.time) } : { ...i, time: undefined, minutes: undefined };

export const itemsOn = (items: Item[], iso: ISO): Item[] => items.filter((i) => occursOn(i, iso)).map((i) => dayOfMany(i, iso)).sort(byPlan);

/** One-off tasks whose day, or whose week, went by unfinished. */
export const overdue = (items: Item[], today: ISO, weekStart: number): Item[] => {
  const week = startOfWeek(today, weekStart);
  return items
    .filter((i) => i.kind === 'task' && !i.repeat && !i.doneOn && (i.date ? i.date < today : !!i.week && i.week < week))
    .sort((a, b) => (a.date ?? a.week!).localeCompare(b.date ?? b.week!) || a.order - b.order);
};
export const weekPool = (items: Item[], week: ISO) =>
  items.filter((i) => !i.date && i.week === week).sort((a, b) => a.order - b.order);
export const inbox = (items: Item[]) =>
  items.filter((i) => i.kind === 'task' && !i.date && !i.week && !i.doneOn).sort((a, b) => a.order - b.order);

export const areaOf = (d: Pick<Data, 'projects' | 'goals'>, x: { areaId?: string; projectId?: string; goalId?: string }): string | undefined => {
  if (x.areaId) return x.areaId;
  const p = x.projectId && d.projects.find((y) => y.id === x.projectId);
  if (p) return areaOf(d, p);
  return x.goalId ? d.goals.find((g) => g.id === x.goalId)?.areaId : undefined;
};

/** Lanes for a day timeline, so overlapping blocks sit side by side. */
export function layoutDay(items: Item[]): { item: Item; start: number; end: number; lane: number; lanes: number }[] {
  const blocks = items
    .filter((i) => i.time)
    .map((item) => {
      const start = toMinutes(item.time!);
      return { item, start, end: start + Math.max(item.minutes ?? 60, 30), lane: 0, lanes: 1 };
    })
    .sort((a, b) => a.start - b.start || b.end - a.end);
  let group: typeof blocks = [];
  let groupEnd = -1;
  const close = () => {
    const lanes = Math.max(0, ...group.map((b) => b.lane)) + 1;
    group.forEach((b) => { b.lanes = lanes; });
    group = [];
  };
  for (const b of blocks) {
    if (b.start >= groupEnd) close();
    const busy = new Set(group.filter((g) => g.end > b.start).map((g) => g.lane));
    while (busy.has(b.lane)) b.lane++;
    group.push(b);
    groupEnd = Math.max(groupEnd, b.end);
  }
  close();
  return blocks;
}

/* ---------- habits ---------- */

type Logs = Data['logs'];

export const habitDue = (h: Habit, iso: ISO) => !h.archived && iso >= h.start && h.days.includes(weekday(iso));
export const habitMet = (h: Habit, logs: Logs, iso: ISO) => (logs[h.id]?.[iso] ?? 0) >= h.times;

/** Due days in a row, up to today. An unfinished today does not break it yet. */
export function streak(h: Habit, logs: Logs, today: ISO): number {
  if (!h.days.length) return 0;
  let n = 0;
  for (let d = today; d >= h.start; d = addDays(d, -1)) {
    if (habitMet(h, logs, d)) n++;
    else if (h.days.includes(weekday(d)) && d !== today) break;
  }
  return n;
}
export function bestStreak(h: Habit, logs: Logs, today: ISO): number {
  let best = 0;
  let run = 0;
  for (let d = h.start; d <= today; d = addDays(d, 1)) {
    if (habitMet(h, logs, d)) best = Math.max(best, ++run);
    else if (h.days.includes(weekday(d)) && d !== today) run = 0;
  }
  return best;
}
/** Share of due days that were met between two days, or null if none were due. */
export function habitRate(h: Habit, logs: Logs, from: ISO, to: ISO): number | null {
  let due = 0;
  let met = 0;
  for (let d = from < h.start ? h.start : from; d <= to; d = addDays(d, 1)) {
    if (!h.days.includes(weekday(d))) continue;
    due++;
    if (habitMet(h, logs, d)) met++;
  }
  return due ? met / due : null;
}

/* ---------- a day, a goal, a project ---------- */

export function dayScore(d: Data, iso: ISO): { done: number; total: number } {
  const tasks = d.items.filter((i) => i.kind === 'task' && occursOn(i, iso));
  const habits = d.habits.filter((h) => habitDue(h, iso));
  return {
    done: tasks.filter((t) => isDone(t, iso)).length + habits.filter((h) => habitMet(h, d.logs, iso)).length,
    total: tasks.length + habits.length,
  };
}

export function goalProgress(g: Goal, d: Pick<Data, 'habits' | 'logs'>): { value: number; target: number; ratio: number } {
  let value = g.current ?? 0;
  let target = g.target ?? 0;
  if (g.measure === 'steps') {
    value = g.steps?.filter((s) => s.done).length ?? 0;
    target = g.steps?.length ?? 0;
  } else if (g.measure === 'habit') {
    const h = d.habits.find((x) => x.id === g.habitId);
    value = h ? Object.entries(d.logs[h.id] ?? {}).filter(([day, n]) => yearOf(day) === g.year && n >= h.times).length : 0;
  }
  return { value, target, ratio: target > 0 ? Math.min(1, value / target) : 0 };
}

/** Where the goal should be by today if progress were even across its window. */
export function goalPace(g: Goal, today: ISO): number {
  if (!g.quarter) return yearElapsed(g.year, today);
  const start = `${g.year}-${String(g.quarter * 3 - 2).padStart(2, '0')}-01`;
  const next = g.quarter === 4 ? `${g.year + 1}-01-01` : `${g.year}-${String(g.quarter * 3 + 1).padStart(2, '0')}-01`;
  return Math.min(1, Math.max(0, (diffDays(start, today) + 1) / diffDays(start, next)));
}

export function projectProgress(p: Project, items: Item[]) {
  const mine = items.filter((i) => i.projectId === p.id && i.kind === 'task' && !i.repeat);
  const open = mine.filter((i) => !i.doneOn);
  const next = [...open].sort(
    (a, b) => Number(!!b.star) - Number(!!a.star) || (a.date ?? a.week ?? '9').localeCompare(b.date ?? b.week ?? '9') || a.order - b.order,
  )[0];
  return { done: mine.length - open.length, total: mine.length, next };
}
