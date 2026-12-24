import { describe, expect, it } from 'vitest';
import type { Data, Habit, Item } from '../types';
import { alarms, alertLabel, nextUp } from './remind';

const NOW = new Date(2026, 11, 24, 9, 0); // a Thursday
const item = (x: Partial<Item>): Item => ({ id: 'i', kind: 'event', title: 'دكتور الأسنان', date: '2026-12-24', time: '17:00', order: 0, ...x });
const habit = (x: Partial<Habit>): Habit => ({ id: 'h', title: 'قراءة', days: [0, 1, 2, 3, 4, 5, 6], times: 1, start: '2026-12-01', order: 0, at: '21:00', ...x });
const plan = (x: Partial<Data> = {}, settings: Partial<Data['settings']> = {}): Data => ({
  items: [], projects: [], goals: [], habits: [], areas: [], logs: {}, days: {}, periods: {}, started: true, ...x,
  settings: { theme: 'auto', digits: 'arab', weekStart: 6, remind: true, lead: 10, morning: '', ...settings },
});
const at = (...x: [number, number, number, number, number]) => new Date(...x).getTime();

describe('alarms', () => {
  it('rings before an appointment, by as much as was asked', () => {
    expect(alarms(plan({ items: [item({})] }), NOW)).toEqual([
      { id: 'i:2026-12-24', at: at(2026, 11, 24, 16, 50), title: 'دكتور الأسنان', body: 'بعد ١٠ دقايق، الساعة ٥ م' }]);
    const hour = alarms(plan({ items: [item({})] }, { lead: 60 }), NOW)[0];
    expect([hour.at, hour.body]).toEqual([at(2026, 11, 24, 16, 0), 'بعد ساعة، الساعة ٥ م']);
    expect(alarms(plan({ items: [item({})] }, { lead: 0 }), NOW)[0].body).toBe('هلق وقته');
  });
  it('reaches back over midnight for something just after it', () => {
    expect(alarms(plan({ items: [item({ date: '2026-12-25', time: '00:05' })] }), NOW)[0].at).toBe(at(2026, 11, 24, 23, 55));
  });
  it('leaves out what is past, done, skipped or has no hour', () => {
    const items = [item({ time: '09:05' }), item({ kind: 'task', doneOn: '2026-12-24' }), item({ time: undefined }),
      item({ repeat: { every: 'day' }, skip: ['2026-12-24'], doneDays: ['2026-12-25'] })];
    expect(alarms(plan({ items }), NOW)[0].at).toBe(at(2026, 11, 26, 16, 50));
  });
  it('follows the reminders an item has of its own', () => {
    const mine = (x: Partial<Item>, ahead?: number) => alarms(plan({ items: [item(x)] }), NOW, ahead).map((a) => [a.id, a.at, a.body]);
    expect(mine({ alerts: [60, 0, 60] })).toEqual([
      ['i/60:2026-12-24', at(2026, 11, 24, 16, 0), 'بعد ساعة، الساعة ٥ م'], ['i/0:2026-12-24', at(2026, 11, 24, 17, 0), 'هلق وقته']]);
    expect(mine({ alerts: [] })).toEqual([]);
    expect(mine({ date: '2026-12-26', alerts: [1440, 2880, 90] }).map((a) => a[2])).toEqual(['بعد يومين، الساعة ٥ م', 'بكرا، الساعة ٥ م', 'بعد ساعة و٣٠ د، الساعة ٥ م']);
    expect(mine({ date: '2027-01-28', alerts: [10080] })).toEqual([['i/10080:2027-01-28', at(2027, 0, 21, 17, 0), 'بعد أسبوع، الساعة ٥ م']]); // past the 30 days, rings inside them
    expect(mine({ date: '2027-02-08', alerts: [10080] })).toEqual([]);
  });
  it('counts from nine in the morning when there is no hour', () => {
    const day = (alerts?: number[]) => alarms(plan({ items: [item({ time: undefined, date: '2026-12-27', alerts })] }), NOW).map((a) => [a.at, a.body]);
    expect(day()).toEqual([]);
    expect(day([0, 720, 1440, 2880])).toEqual([[at(2026, 11, 25, 9, 0), 'بعد يومين'], [at(2026, 11, 26, 9, 0), 'بكرا'], [at(2026, 11, 26, 21, 0), 'بكرا'], [at(2026, 11, 27, 9, 0), 'اليوم']]);
  });
  it('names them', () => {
    expect([0, 5, 60, 120, 1440, 2880, 10080].map((m) => alertLabel(m, true))).toEqual(['بوقته', 'قبل ٥ دقايق', 'قبل ساعة', 'قبل ساعتين', 'قبل بيوم', 'قبل بيومين', 'قبل بأسبوع']);
    expect([0, 720, 1440, 10080].map((m) => alertLabel(m, false))).toEqual(['بنفس اليوم، ٩ ص', 'قبل بيوم، ٩ م', 'قبل بيوم، ٩ ص', 'قبل بأسبوع، ٩ ص']);
  });
  it('reminds of a habit on its days until it is done', () => {
    const list = alarms(plan({ habits: [habit({ days: [4, 5] })], logs: { h: { '2026-12-24': 1 } } }), NOW);
    expect(list.slice(0, 2).map((a) => a.at)).toEqual([at(2026, 11, 25, 21, 0), at(2026, 11, 31, 21, 0)]);
    expect(alarms(plan({ habits: [habit({ at: undefined }), habit({ archived: true })] }), NOW)).toEqual([]);
  });
  it('mentions a run of days, only for today', () => {
    const logs = { h: { '2026-12-21': 1, '2026-12-22': 1, '2026-12-23': 1 } };
    const [today, tomorrow] = alarms(plan({ habits: [habit({ start: '2026-12-21' })], logs }), NOW);
    expect(today.body).toBe('صرلك ٣ أيام ورا بعض، كمّلها اليوم');
    expect(tomorrow.body).toBe('هلق وقتها');
  });
  it('sums the morning up, and says nothing on an empty day', () => {
    const items = [item({ date: '2026-12-25' }), item({ id: 'a', kind: 'task', time: undefined, date: '2026-12-25' }), item({ id: 'b', kind: 'task', time: undefined, date: '2026-12-25' })];
    const projects = [{ id: 'p', title: 'التخرج', status: 'active' as const, due: '2026-12-25', order: 0 }];
    const list = alarms(plan({ items, projects }, { morning: '08:00' }), NOW).filter((a) => a.id.startsWith('morning'));
    expect(list).toEqual([{ id: 'morning:2026-12-25', at: at(2026, 11, 25, 8, 0), title: 'يومك',
      body: 'عندك مهمتين وموعد. أول موعد: دكتور الأسنان، الساعة ٥ م. اليوم آخر يوم لمشروع «التخرج»' }]);
  });
  it('covers a month, soonest first, and stays bounded', () => {
    const items = Array.from({ length: 12 }, (_, i) => item({ id: `i${i}`, time: `${10 + i}:00`, repeat: { every: 'day' } }));
    const list = alarms(plan({ items }), NOW);
    expect(list.length).toBe(300);
    expect(list.every((a, i) => !i || list[i - 1].at <= a.at)).toBe(true);
    const daily = alarms(plan({ habits: [habit({})] }), NOW);
    expect(daily.at(-1)!.at).toBe(at(2027, 0, 23, 21, 0));
    expect(nextUp(daily)).toBe('التذكير الجاي: قراءة، ٢٤/١٢ الساعة ٩ م.');
    expect(nextUp([])).toBe(null);
  });
});
