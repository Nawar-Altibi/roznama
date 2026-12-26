import { describe, expect, it } from 'vitest';
import type { Data, Goal, Habit, Item } from '../types';
import { addMonths, count, fmtHijri, monthGrid, startOfWeek, yearElapsed } from './dates';
import { parseQuick } from './parse';
import { bestStreak, byRank, dayScore, goalPace, goalProgress, goalSpan, habitRate, layoutDay, monthKey, occursOn, overdue, ranked, rankOf, reorder, stepDone, streak, toggleStep } from './plan';

const today = '2026-12-24'; // Thursday
const p = (s: string, projects: { id: string; title: string }[] = []) => parseQuick(s, today, 6, projects);

describe('dates', () => {
  it('clamps month ends and finds the week', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(startOfWeek(today, 6)).toBe('2026-12-19');
    expect(startOfWeek('2026-12-19', 6)).toBe('2026-12-19');
  });
  it('covers a month in whole weeks', () => {
    const g = monthGrid(2027, 0, 6);
    expect(g.length % 7).toBe(0);
    expect(g[0] <= '2027-01-01' && g.at(-1)! >= '2027-01-31').toBe(true);
  });
  it('measures the year', () => {
    expect(yearElapsed(2027, today)).toBe(0);
    expect(yearElapsed(2026, '2026-12-31')).toBe(1);
  });
  it('counts in Arabic', () => {
    expect(count(1, 'مهمة', 'مهمتين', 'مهام')).toBe('مهمة');
    expect(count(2, 'مهمة', 'مهمتين', 'مهام')).toBe('مهمتين');
    expect(count(5, 'مهمة', 'مهمتين', 'مهام')).toBe('٥ مهام');
    expect(count(11, 'مهمة', 'مهمتين', 'مهام')).toBe('١١ مهمة');
    expect(count(102, 'مهمة', 'مهمتين', 'مهام')).toBe('١٠٢ مهمة');
  });
  it('writes the Hijri date', () => expect(fmtHijri(today)).toMatch(/^١[٣-٦] رجب ١٤٤٨$/));
});

describe('quick add', () => {
  it.each([
    ['اتصل بأحمد بكرا', { title: 'اتصل بأحمد', date: '2026-12-25' }],
    ['ادفع الفاتورة بعد بكرا', { title: 'ادفع الفاتورة', date: '2026-12-26' }],
    ['تسليم الوظيفة يوم الأحد', { title: 'تسليم الوظيفة', date: '2026-12-27' }],
    ['غسيل السيارة الخميس', { title: 'غسيل السيارة', date: '2026-12-31' }],
    ['فحص الأسنان ١٥/١', { title: 'فحص الأسنان', date: '2027-01-15' }],
    ['تجديد الجواز ٣ شباط', { title: 'تجديد الجواز', date: '2027-02-03' }],
    ['رتب الغرفة هالأسبوع', { title: 'رتب الغرفة', week: '2026-12-19' }],
    ['ابدأ الكورس الأسبوع الجاي', { title: 'ابدأ الكورس', week: '2026-12-26' }],
    ['ادرس بعد ٣ أيام', { title: 'ادرس', date: '2026-12-27' }],
  ])('%s', (text, want) => expect(p(text)).toMatchObject(want));

  it.each([
    ['اجتماع بكرا الساعة ٥ ونص', '17:30', 'event', '2026-12-25'],
    ['اجتماع الساعة خمسة إلا ربع', '16:45', 'event', today],
    ['رياضة الساعة ٧ الصبح', '07:00', 'task', today],
    ['موعد دكتور السبت ١٠:٣٠', '10:30', 'event', '2026-12-26'],
    ['قراءة ٩ المسا', '21:00', 'task', today],
    ['محاضرة ١٢ الضهر', '12:00', 'event', today],
    ['نوم الساعة ١٢ بالليل', '00:00', 'task', today],
    ['اتصال الساعة 14:00', '14:00', 'task', today],
  ])('%s', (text, time, kind, date) => expect(p(text)).toMatchObject({ time, kind, date }));

  it('reads repeats', () => {
    expect(p('محاضرة كل أحد وثلاثاء الساعة ٩')).toMatchObject({
      title: 'محاضرة', kind: 'event', time: '09:00', date: '2026-12-27', repeat: { every: 'week', days: [0, 2] },
    });
    expect(p('راجع الحسابات كل شهر')).toMatchObject({ repeat: { every: 'month' }, date: today });
  });
  it('reads length, star and project', () => {
    expect(p('اجتماع الفريق بكرا الساعة ٣ لمدة ساعتين')).toMatchObject({ title: 'اجتماع الفريق', minutes: 120, time: '15:00' });
    expect(p('جهز العرض ! #التخرج', [{ id: 'g', title: 'مشروع التخرّج' }])).toEqual({ title: 'جهز العرض', kind: 'task', star: true, projectId: 'g' });
  });
  it('leaves ordinary words alone', () => {
    expect(p('اسأل إذا في أحد بالبيت')).toEqual({ title: 'اسأل إذا في أحد بالبيت', kind: 'task' });
    expect(p('اشتري ٣ كيلو تفاح').title).toBe('اشتري ٣ كيلو تفاح');
    expect(p('جمّع الوصفات بكرا').title).toBe('جمّع الوصفات');
    expect(p('غدًا كلّم الدكتور')).toMatchObject({ title: 'كلّم الدكتور', date: '2026-12-25' });
    expect(p('😀 احتفال بكرا بالبيت').title).toBe('😀 احتفال بالبيت');
    expect(p('خلص الفصل 3').title).toBe('خلص الفصل 3');
    expect(p('نتيجة 45/99').date).toBeUndefined();
    expect(p('اقرأ #كتاب').title).toBe('اقرأ #كتاب');
  });
});

const item = (x: Partial<Item>): Item => ({ id: 'i', kind: 'task', title: 't', order: 0, ...x });
const habit = (x: Partial<Habit> = {}): Habit => ({ id: 'h', title: 'h', days: [0, 1, 2, 3, 4, 5, 6], times: 1, start: '2026-12-01', order: 0, ...x });

describe('plan', () => {
  it('repeats on the right days', () => {
    const monthly = item({ date: '2027-01-31', repeat: { every: 'month' } });
    expect(['2027-01-30', '2027-02-28', '2027-03-30', '2027-03-31'].map((d) => occursOn(monthly, d))).toEqual([false, true, false, true]);
    const weekly = item({ date: today, repeat: { every: 'week' }, skip: ['2026-12-31'] });
    expect(['2026-12-17', today, '2026-12-31', '2027-01-07'].map((d) => occursOn(weekly, d))).toEqual([false, true, false, true]);
    const leap = item({ date: '2028-02-29', repeat: { every: 'year' } });
    expect(occursOn(leap, '2029-02-28')).toBe(true);
  });
  it('finds what was left behind', () => {
    const list = [
      item({ id: 'a', date: '2026-12-20' }), item({ id: 'b', date: today }), item({ id: 'c', week: '2026-12-12' }),
      item({ id: 'd', week: '2026-12-19' }), item({ id: 'e', date: '2026-12-01', doneOn: '2026-12-02' }), item({ id: 'f', kind: 'event', date: '2026-12-01' }),
    ];
    expect(overdue(list, today, 6).map((i) => i.id)).toEqual(['c', 'a']);
  });
  it('counts streaks over due days only', () => {
    const h = habit({ days: [0, 2, 4] }); // Sun, Tue, Thu
    const logs = { h: { '2026-12-22': 1, '2026-12-20': 1, '2026-12-17': 1, '2026-12-13': 1 } };
    expect(streak(h, logs, today)).toBe(3); // today is still open, 15th was missed
    expect(bestStreak(h, logs, today)).toBe(3);
    expect(habitRate(h, logs, '2026-12-13', '2026-12-22')).toBeCloseTo(4 / 5);
    expect(habitRate(h, logs, '2026-11-01', '2026-11-30')).toBeNull();
  });
  it('needs the full count for a habit done many times a day', () => {
    const h = habit({ times: 8 });
    expect(streak(h, { h: { [today]: 7 } }, today)).toBe(0);
    expect(streak(h, { h: { [today]: 8 } }, today)).toBe(1);
  });
  it('scores a day', () => {
    const d = { items: [item({ date: today, doneOn: today }), item({ id: 'x', date: today })], habits: [habit()], logs: { h: { [today]: 1 } } } as unknown as Data;
    expect(dayScore(d, today)).toEqual({ done: 2, total: 3 });
  });
  it('measures goals three ways', () => {
    const g = (x: Partial<Goal>): Goal => ({ id: 'g', title: 'g', year: 2027, measure: 'number', order: 0, ...x });
    const d = { habits: [habit({ times: 2 })], logs: { h: { '2027-01-01': 2, '2027-01-02': 1, '2026-12-31': 2 } } };
    expect(goalProgress(g({ target: 24, current: 6 }), d).ratio).toBe(0.25);
    expect(goalProgress(g({ measure: 'steps', steps: [{ id: '1', title: '', done: true }, { id: '2', title: '', done: false }] }), d).ratio).toBe(0.5);
    expect(goalProgress(g({ measure: 'habit', habitId: 'h', target: 10 }), d).value).toBe(1);
    expect(goalProgress(g({ target: 0 }), d).ratio).toBe(0);
    expect(goalPace(g({ quarter: 1 }), '2027-01-01')).toBeCloseTo(1 / 90);
    expect(goalPace(g({ quarter: 2 }), '2027-01-01')).toBe(0);
    expect(goalPace(g({ quarter: 4 }), '2028-02-01')).toBe(1);
  });
  it('gives a month\'s goal its own month', () => {
    const g = (x: Partial<Goal> = {}): Goal => ({ id: 'g', title: 'g', year: 2027, month: 2, measure: 'tick', order: 0, ...x });
    const d = { habits: [habit({ times: 1 })], logs: { h: { '2027-01-31': 1, '2027-02-01': 1, '2027-02-28': 1, '2027-03-01': 1 } } };
    expect(monthKey(g())).toBe('2027-02');
    expect(goalSpan(g())).toEqual(['2027-02-01', '2027-02-28']);
    expect(goalSpan(g({ year: 2028 }))[1]).toBe('2028-02-29');
    expect(goalSpan(g({ month: undefined }))).toEqual(['2027-01-01', '2027-12-31']);
    expect(goalPace(g(), '2027-01-31')).toBe(0);
    expect(goalPace(g(), '2027-02-14')).toBeCloseTo(0.5);
    expect(goalPace(g(), '2027-03-01')).toBe(1);
    expect(goalProgress(g(), d).ratio).toBe(0);
    expect(goalProgress(g({ done: true }), d).ratio).toBe(1);
    expect(goalProgress(g({ measure: 'habit', habitId: 'h', target: 4 }), d)).toMatchObject({ value: 2, ratio: 0.5 });
  });
  it('puts overlapping blocks side by side', () => {
    const b = layoutDay([item({ id: 'a', time: '09:00', minutes: 120 }), item({ id: 'b', time: '10:00' }), item({ id: 'c', time: '12:00' })]);
    expect(b.map((x) => [x.item.id, x.lane, x.lanes])).toEqual([['a', 0, 2], ['b', 1, 2], ['c', 0, 1]]);
  });
});

describe('order and priority', () => {
  const at = (id: string, order: number, x: Partial<Item> = {}): Item => ({ id, kind: 'task', title: id, order, ...x });
  const inOrder = (rows: Item[]) => [...rows].sort((a, b) => a.order - b.order).map((r) => r.id).join('');
  it('moves a row between the others and leaves the rest of the lists alone', () => {
    const rows = [at('a', 10), at('b', 20), at('x', 25), at('c', 30)];
    const next = reorder(rows, ['c', 'a', 'b']);
    expect(inOrder(next)).toBe('caxb');
    expect(next[2]).toBe(rows[2]);
    expect(next.map((r) => r.order).toSorted((a, b) => a - b)).toEqual([10, 20, 25, 30]);
  });
  it('tells apart rows made in the same instant, and passes over what is gone', () => {
    expect(inOrder(reorder([at('a', 5), at('b', 5), at('c', 5)], ['b', 'gone', 'c', 'a']))).toBe('bca');
  });
  it('keeps the star as the highest priority', () => {
    expect([at('a', 1, { star: true, priority: 3 }), at('b', 1, { priority: 2 }), at('c', 1)].map(rankOf)).toEqual([1, 2, 4]);
    expect(rankOf(ranked(1))).toBe(1);
    expect(ranked(3)).toEqual({ star: undefined, priority: 3 });
  });
  it('sorts by priority, and by hand within one', () => {
    expect(byRank([at('a', 1), at('b', 2, { priority: 3 }), at('c', 3, { star: true }), at('d', 4, { priority: 3 })]).map((i) => i.id).join('')).toBe('cbda');
  });
  it('reads a priority in words', () => {
    const p = (s: string) => parseQuick(s, today, 6);
    expect(p('جهز العرض أولوية عالية')).toEqual({ title: 'جهز العرض', kind: 'task', star: true });
    expect(p('رتب المكتب بكرا اولوية وسط')).toMatchObject({ title: 'رتب المكتب', priority: 2 });
    expect(p('اغسل السيارة أولوية خفيفة')).toMatchObject({ title: 'اغسل السيارة', priority: 3 });
    expect(p('اكتب أولوياتي')).toEqual({ title: 'اكتب أولوياتي', kind: 'task' });
  });
});

describe('steps inside a task', () => {
  const steps = [{ id: 'a', title: 'a', done: false }, { id: 'b', title: 'b', done: true }];
  const one: Item = { id: 't', kind: 'task', title: 't', order: 0, date: today, steps };
  it('stay ticked in a one-off task', () => {
    const next = { ...one, steps: toggleStep(one, 'a', today) };
    expect(next.steps.map((s) => stepDone(next, s, '2027-01-01'))).toEqual([true, true]);
  });
  it('belong to their day in a repeating task', () => {
    const daily: Item = { ...one, repeat: { every: 'day' } };
    const next = { ...daily, steps: toggleStep(daily, 'a', today) };
    expect(next.steps.map((s) => stepDone(next, s, today))).toEqual([true, false]);
    expect(next.steps.map((s) => stepDone(next, s, '2026-12-25'))).toEqual([false, false]);
    expect(toggleStep(next, 'a', today)[0].doneDays).toEqual([]);
  });
});
