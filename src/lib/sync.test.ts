import { describe, expect, it } from 'vitest';
import type { Data, Goal, Habit, Item } from '../types';
import { photoIds } from './plan';
import { adopt, eq, merge, pack, shared, unpack, type Shared } from './sync';

const task = (id: string, x: Partial<Item> = {}): Item => ({ id, kind: 'task', title: id, order: 1, ...x });
const habit = (id: string): Habit => ({ id, title: id, days: [0, 1, 2, 3, 4, 5, 6], times: 8, start: '2026-12-01', order: 1 });
const goal = (id: string, x: Partial<Goal> = {}): Goal => ({ id, title: id, year: 2027, measure: 'number', order: 1, ...x });
const data = (x: Partial<Data> = {}): Shared => shared({
  items: [], projects: [], goals: [], habits: [], areas: [{ id: 'work', name: 'شغلي', color: 2 }], logs: {}, days: {}, periods: {},
  settings: { theme: 'auto', digits: 'arab', weekStart: 6, remind: false, lead: 10, morning: '08:00' }, started: true, ...x,
});
const both = (base: Shared, a: Shared, b: Shared) => {
  const one = merge(base, a, b);
  expect(eq(merge(base, one, one), one)).toBe(true);
  return one;
};
const ids = (d: Shared) => d.items.map((i) => i.id);

describe('two devices', () => {
  const base = data({ items: [task('a'), task('b'), task('c')] });
  it('keeps what each one added, in place', () => {
    const phone = data({ items: [task('a'), task('p'), task('b'), task('c')] });
    const laptop = data({ items: [task('a'), task('b'), task('c'), task('l')] });
    expect(ids(both(base, phone, laptop))).toEqual(['a', 'p', 'b', 'c', 'l']);
  });
  it('keeps different edits to the same task', () => {
    const m = both(base, data({ items: [task('a', { doneOn: '2026-12-24' }), task('b'), task('c')] }), data({ items: [task('a', { title: 'جديد' }), task('b'), task('c')] }));
    expect(m.items[0]).toMatchObject({ title: 'جديد', doneOn: '2026-12-24' });
  });
  it('deletes on both, unless the other one edited it', () => {
    const phone = data({ items: [task('c')] });
    const laptop = data({ items: [task('a'), task('b', { title: 'معدّلة' }), task('c')] });
    expect(ids(both(base, phone, laptop)).sort()).toEqual(['b', 'c']);
  });
  it('clears a field on both', () => {
    const b = data({ items: [task('a', { time: '10:00', star: true })] });
    expect(both(b, data({ items: [task('a', { star: true })] }), data({ items: [task('a', { time: '10:00', star: true, notes: 'x' })] })).items[0]).toEqual(task('a', { star: true, notes: 'x' }));
  });
  it('joins the days a repeating task was done', () => {
    const b = data({ items: [task('r', { doneDays: ['01', '02'] })] });
    const m = both(b, data({ items: [task('r', { doneDays: ['01', '02', '03'] })] }), data({ items: [task('r', { doneDays: ['02', '04'] })] }));
    expect(m.items[0].doneDays!.toSorted()).toEqual(['02', '03', '04']);
  });
  it('keeps the steps each one ticked or added, on their days', () => {
    const step = (id: string, x = {}) => ({ id, title: id, done: false, ...x });
    const m = both(data({ items: [task('t', { steps: [step('a'), step('b')] })] }),
      data({ items: [task('t', { steps: [step('a', { done: true, doneDays: ['01'] }), step('b'), step('c')] })] }),
      data({ items: [task('t', { steps: [step('a', { doneDays: ['02'] }), step('b', { done: true })] })] }));
    expect(m.items[0].steps!.map((s) => [s.id, s.done])).toEqual([['a', true], ['b', true], ['c', false]]);
    expect(m.items[0].steps![0].doneDays!.toSorted()).toEqual(['01', '02']);
  });
  it('keeps the photos each one added, and the ones each one removed stay away', () => {
    const ph = (...ids: string[]) => ids.map((id) => ({ id, w: 1, h: 1 }));
    const m = both(data({ items: [task('t', { photos: ph('a', 'b') })], days: { d: { note: 'x' } } }),
      data({ items: [task('t', { photos: ph('b', 'c') })], days: { d: { note: 'x', photos: ph('n') } } }),
      data({ items: [task('t', { photos: ph('a', 'b', 'd') })], days: { d: { note: 'y' } } }));
    expect(m.items[0].photos!.map((p) => p.id).toSorted()).toEqual(['b', 'c', 'd']);
    expect(m.days.d).toEqual({ note: 'y', photos: ph('n') });
    expect([...photoIds(m)].toSorted()).toEqual(['b', 'c', 'd', 'n']);
  });
  it('never leaves a task on a day and in a week pool at once', () => {
    const b = data({ items: [task('a', { date: '2026-12-24' })] });
    const m = both(b, data({ items: [task('a', { week: '2026-12-26' })] }), data({ items: [task('a', { date: '2026-12-25' })] }));
    expect(!!m.items[0].date && !!m.items[0].week).toBe(false);
  });
  it('takes the higher habit count, and adds both amounts to a goal', () => {
    const b = data({ habits: [habit('h')], logs: { h: { d: 3 } }, goals: [goal('g', { current: 100 })] });
    const m = both(b, data({ habits: [habit('h')], logs: { h: { d: 5, e: 1 } }, goals: [goal('g', { current: 110 })] }), data({ habits: [habit('h')], logs: { h: { d: 4, f: 2 } }, goals: [goal('g', { current: 150 })] }));
    expect(m.logs.h).toEqual({ d: 5, e: 1, f: 2 });
    expect(m.goals[0].current).toBe(160);
  });
  it('clears links to a project deleted on the other device', () => {
    const p = { id: 'p', title: 'p', status: 'active' as const, order: 1 };
    const m = both(data({ projects: [p] }), data(), data({ projects: [p], items: [task('n', { projectId: 'p' })] }));
    expect(m.projects).toEqual([]);
    expect(m.items).toEqual([task('n')]);
  });
  it('ours wins when both changed one field', () => {
    expect(both(base, data({ items: [task('a', { title: 'لي' }), task('b'), task('c')] }), data({ items: [task('a', { title: 'لهم' }), task('b'), task('c')] })).items[0].title).toBe('لي');
  });
});

describe('first time on an account', () => {
  const fresh = data({ started: false });
  it('takes the account over an untouched device', () => {
    const theirs = data({ areas: [{ id: 'x', name: 'بيتي', color: 1 }], items: [task('a')] });
    expect(adopt(fresh, fresh, theirs)).toEqual(theirs);
  });
  it('keeps what both had', () => {
    const m = adopt(fresh, data({ items: [task('mine')], periods: { 'y:2027': { focus: 'هون' } } }), data({ items: [task('theirs')], periods: { 'y:2027': { focus: 'هنيك' } } }));
    expect(ids(m).sort()).toEqual(['mine', 'theirs']);
    expect(m.periods['y:2027'].focus).toBe('هنيك');
  });
});

it('undo takes back one change and leaves the later ones', () => {
  const before = data({ items: [task('a'), task('b'), task('c')] });
  const after = data({ items: [task('a'), task('c')] });
  const now = data({ items: [task('a', { star: true }), task('c'), task('from-phone')] });
  expect(merge(after, before, now).items).toEqual([task('a', { star: true }), task('b'), task('c'), task('from-phone')]);
});

it('leaves the look and the notification switch out of the account', () => {
  expect(data().settings).toEqual({ digits: 'arab', weekStart: 6, lead: 10, morning: '08:00' });
});

/** Two devices and an account, random edits, random sync order: they must agree and lose no task. */
it('always settles on one copy', () => {
  let seed = 7;
  const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let round = 0; round < 60; round++) {
    let cloud = data({ habits: [habit('h')], items: [task('0', { projectId: 'p' })], projects: [{ id: 'p', title: 'p', status: 'active', order: 1 }] });
    const devices = [0, 1, 2].map(() => ({ base: structuredClone(cloud), now: structuredClone(cloud) }));
    const made = new Set(['0']);
    const deleted = new Set<string>();
    const sync = (d: (typeof devices)[0]) => { cloud = merge(d.base, d.now, cloud); d.base = structuredClone(cloud); d.now = structuredClone(cloud); };
    for (let i = 0; i < 60; i++) {
      const d = devices[rnd(3)];
      const any = d.now.items[rnd(Math.max(1, d.now.items.length))];
      switch (rnd(8)) {
        case 0: case 1: { const id = `${round}-${i}`; made.add(id); d.now.items.splice(rnd(d.now.items.length + 1), 0, task(id)); break; }
        case 2: if (any) { deleted.add(any.id); d.now.items = d.now.items.filter((x) => x !== any); } break;
        case 3: if (any) any.title = `t${i}`; break;
        case 4: if (any) any.doneDays = [...new Set([...(any.doneDays ?? []), `d${rnd(5)}`])]; break;
        case 5: d.now.logs.h = { ...d.now.logs.h, [`d${rnd(5)}`]: rnd(9) }; break;
        case 6: d.now.periods[`w:${rnd(3)}`] = { focus: `f${i}` }; break;
        default: sync(d);
      }
    }
    devices.forEach(sync); devices.forEach(sync);
    for (const d of devices) expect(eq(d.now, cloud)).toBe(true);
    for (const id of made) if (!deleted.has(id)) expect(cloud.items.some((x) => x.id === id)).toBe(true);
    const settled = JSON.stringify(cloud);
    devices.forEach(sync);
    expect(JSON.stringify(cloud)).toBe(settled); // nothing new, nothing rewritten
  }
});

it('packs and unpacks, with years of room under the 1 MB limit', async () => {
  const words = 'اجتماع تسليم مراجعة مشروع دفتر زيارة أهل دواء كهربا فاتورة سوق رياضة قراءة ملخص اتصال بنك سيارة دكتور عرض خطة'.split(' ');
  const items = Array.from({ length: 10 * 365 }, (_, i) => task(crypto.randomUUID(), { title: [3, 7, 11].map((k) => words[(i * k + (i >> 3)) % words.length]).join(' '), date: `2027-${i % 12}-${i % 28}`, doneOn: `2027-${i % 12}-${i % 28}`, areaId: 'work', order: 1.8e12 + i * 7919 }));
  const year = data({ items });
  const bytes = await pack(year);
  expect(await unpack(bytes)).toEqual(year);
  console.log(`a year of 10 tasks a day: ${Math.round(bytes.length / 1000)} KB packed, ${Math.round(JSON.stringify(year).length / 1000)} KB plain`);
  expect(bytes.length).toBeLessThan(250_000);
});
