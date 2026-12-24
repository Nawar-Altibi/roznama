import type { Data } from '../types';
import { addDays, count, fmtTime, num, toISO, toMinutes } from './dates';
import { habitDue, habitMet, isDone, itemsOn, streak } from './plan';

/** One notification, and the moment it is due (epoch milliseconds). */
export interface Alarm { id: string; at: number; title: string; body: string }

/* The phone rings from this list with the app closed, so it has to reach far enough ahead
   to survive a month of not opening it. The cap keeps the saved list small. */
const AHEAD = 30;
const MOST = 300;

type Plan = Pick<Data, 'items' | 'projects' | 'habits' | 'logs'> & { settings: Partial<Data['settings']> };

const before = (min: number) =>
  min === 60 ? 'بعد ساعة' : `بعد ${count(min, 'دقيقة', 'دقيقتين', 'دقايق')}`;

/** Everything still to ring after `now`, soonest first. */
export function alarms(d: Plan, now: Date, ahead = AHEAD): Alarm[] {
  const today = toISO(now);
  const lead = d.settings.lead ?? 10;
  const morning = d.settings.morning;
  const out: Alarm[] = [];
  for (let n = 0; n <= ahead; n++) {
    const day = addDays(today, n);
    const [y, m, dd] = day.split('-').map(Number);
    // Built from the clock time, so it stays right across a daylight-saving change.
    const push = (id: string, minutes: number, title: string, body: string) => {
      const at = new Date(y, m - 1, dd, 0, minutes).getTime();
      if (at > now.getTime()) out.push({ id: `${id}:${day}`, at, title, body });
    };
    const open = itemsOn(d.items, day).filter((i) => !isDone(i, day));
    for (const i of open) {
      if (!i.time) continue;
      push(i.id, toMinutes(i.time) - lead, i.title, lead ? `${before(lead)}، الساعة ${fmtTime(i.time)}` : 'هلق وقته');
    }
    for (const h of d.habits) {
      if (!h.at || !habitDue(h, day) || habitMet(h, d.logs, day)) continue;
      const run = n === 0 ? streak(h, d.logs, today) : 0;
      push(h.id, toMinutes(h.at), h.title, run > 1 ? `صرلك ${count(run, 'يوم', 'يومين', 'أيام')} ورا بعض، كمّلها اليوم` : 'هلق وقتها');
    }
    if (morning) {
      const tasks = open.filter((i) => i.kind === 'task').length;
      const events = open.filter((i) => i.kind === 'event');
      const due = d.projects.filter((p) => p.due === day && p.status === 'active');
      const parts = [
        tasks && count(tasks, 'مهمة', 'مهمتين', 'مهام'),
        events.length && count(events.length, 'موعد', 'موعدين', 'مواعيد'),
      ].filter(Boolean).join(' و');
      const first = events.find((i) => i.time);
      const body = [
        parts && `عندك ${parts}`,
        first && `أول موعد: ${first.title}، الساعة ${fmtTime(first.time!)}`,
        ...due.map((p) => `اليوم آخر يوم لمشروع «${p.title}»`),
      ].filter(Boolean).join('. ');
      if (body) push('morning', toMinutes(morning), 'يومك', body);
    }
  }
  return out.sort((a, b) => a.at - b.at).slice(0, MOST);
}

/** «٣ تذكيرات جايين، أولهن …» for the settings page. */
export const nextUp = (list: Alarm[]): string | null => {
  if (!list.length) return null;
  const d = new Date(list[0].at);
  const time = fmtTime(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
  return `التذكير الجاي: ${list[0].title}، ${num(d.getDate())}/${num(d.getMonth() + 1)} الساعة ${time}.`;
};
