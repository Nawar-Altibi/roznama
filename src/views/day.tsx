import { CornerDownLeft, Sunrise } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ISO, Item } from '../types';
import { addDays, count, num, startOfWeek } from '../lib/dates';
import { dayScore, habitDue, inbox, isDone, itemsOn, overdue, weekPool } from '../lib/plan';
import { useStore, useUi } from '../store';
import { useItems } from '../google';
import { Row, useHeld, useToday } from '../ui';
import { QuickAdd } from '../quick-add';
import { Picture } from './photos';

/* What a day's page is made of, for the desktop's columns and for the phone. */

export const MOODS = ['', 'صعب', 'ماشي الحال', 'عادي', 'منيح', 'بيجنن'];

export function useDay(iso: ISO) {
  const today = useToday();
  const s = useStore();
  const items = useHeld(useItems());
  const mine = useHeld(s.items);
  const { weekStart } = s.settings;
  const entry = s.days[iso];
  const isToday = iso === today;
  const closed = isToday && !!entry?.closed;

  /* Rip the page only when the day has just been closed, not when browsing. */
  const [tearing, setTearing] = useState(false);
  const wasClosed = useRef(closed);
  useEffect(() => { wasClosed.current = closed; });
  const ripNow = closed && !wasClosed.current;
  useEffect(() => { if (ripNow) setTearing(true); }, [ripNow]);

  const all = itemsOn(items, iso);
  const tasks = all.filter((i) => i.kind === 'task');
  const open = tasks.filter((i) => !isDone(i, iso));
  const done = tasks.filter((i) => isDone(i, iso));
  const events = all.filter((i) => i.kind === 'event');
  const late = isToday ? overdue(mine, today, weekStart) : [];
  const pool = iso >= today ? weekPool(mine, startOfWeek(iso, weekStart)).filter((i) => !i.doneOn) : [];
  const habits = s.habits.filter((h) => habitDue(h, iso)).sort((a, b) => a.order - b.order);
  const waiting = isToday ? inbox(s.items).length : 0;

  const headline = closed ? 'خلص اليوم'
    : !open.length && !events.length ? (tasks.length ? 'خلّصت كل المهام' : iso < today ? 'ما كان في شي مكتوب' : 'يومك لسا فاضي')
    : [open.length && count(open.length, 'مهمة وحدة', 'مهمتين', 'مهام'), events.length && count(events.length, 'موعد واحد', 'موعدين', 'مواعيد')].filter(Boolean).join(' و');
  return {
    iso, today, isToday, closed, entry, all, open, done, events, late, pool, habits, waiting, headline,
    tearing: tearing || ripNow, torn: () => setTearing(false),
    pullToday: (i: Item) => s.patch('items', i.id, { date: iso, week: undefined }),
  };
}
export type Day = ReturnType<typeof useDay>;

export const Pull = ({ onClick, label = 'لليوم' }: { onClick: () => void; label?: string }) => (
  <button className="btn small quiet pull" onClick={onClick}><CornerDownLeft aria-hidden />{label}</button>
);

export function Look({ iso }: { iso: ISO }) {
  const e = useStore((s) => s.days[iso]);
  if (!e?.note && !e?.mood && !e?.photos?.length) return null;
  return (
    <div className="look">
      {e.mood && <strong>كان يوم {MOODS[e.mood]}</strong>}{e.note && <p>{e.note}</p>}
      {!!e.photos?.length && <div className="photos">{e.photos.map((p, i) => <button key={p.id} className="shot" aria-label={`افتح الصورة ${num(i + 1)}`} onClick={() => useUi.setState({ viewer: { photos: e.photos!, at: i } })}><Picture photo={p} /></button>)}</div>}
    </div>
  );
}

export function Closed({ iso }: { iso: ISO }) {
  const s = useStore();
  const { done, total } = dayScore(s, iso);
  const next = addDays(iso, 1);
  const list = itemsOn(useItems(), next);
  return (
    <>
      <p className="lead">{total ? <>خلّصت {num(done)} من {num(total)}. </> : null}الورقة انقطعت، ارتاح.</p>
      <Look iso={iso} />
      <section className="group">
        <h2><Sunrise aria-hidden /> بكرا</h2>
        {list.length ? <ul className="card">{list.map((i) => <Row key={i.id} item={i} on={next} />)}</ul> : <p className="muted">ما في شي لبكرا لسا.</p>}
      </section>
      <QuickAdd defaults={{ date: next }} placeholder="ضيف مهمة لبكرا…" />
      <button className="btn quiet" onClick={() => s.setDay(iso, { closed: false })}>رجّع ورقة اليوم</button>
    </>
  );
}
