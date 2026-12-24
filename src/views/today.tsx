import { ChevronDown, CornerDownLeft, Sunrise } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { ISO, Item } from '../types';
import { addDays, count, fmtFull, fmtTime, fromMinutes, num, startOfWeek } from '../lib/dates';
import { dayScore, habitDue, habitMet, inbox, isDone, itemsOn, layoutDay, overdue, weekPool } from '../lib/plan';
import { openSheet, undoable, useStore, useUi } from '../store';
import { useItems } from '../google';
import { Empty, Head, Pager, Row, useColor, useMedia, useToday, WIDE } from '../ui';
import { Pad } from '../leaf';
import { QuickAdd } from '../quick-add';
import { CountStrip } from './countdowns';
import { HabitLine } from './habits';
import { Picture } from './photos';

export const MOODS = ['', 'صعب', 'ماشي الحال', 'عادي', 'منيح', 'بيجنن'];

export function Today() {
  const today = useToday();
  const { date } = useParams();
  const go = useNavigate();
  const wide = useMedia(WIDE);
  const iso = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today;
  const s = useStore();
  const items = useItems();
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
  const stars = open.filter((i) => i.star);
  const rest = open.filter((i) => !i.star);
  const late = isToday ? overdue(s.items, today, weekStart) : [];
  const pool = iso >= today ? weekPool(s.items, startOfWeek(iso, weekStart)).filter((i) => !i.doneOn) : [];
  const habits = s.habits.filter((h) => habitDue(h, iso)).sort((a, b) => a.order - b.order);
  const waiting = isToday ? inbox(s.items).length : 0;

  const headline = closed ? 'خلص اليوم'
    : !open.length && !events.length ? (tasks.length ? 'خلّصت كل المهام' : iso < today ? 'ما كان في شي مكتوب' : 'يومك لسا فاضي')
    : [open.length && count(open.length, 'مهمة وحدة', 'مهمتين', 'مهام'), events.length && count(events.length, 'موعد واحد', 'موعدين', 'مواعيد')].filter(Boolean).join(' و');
  const pullToday = (i: Item) => s.patch('items', i.id, { date: iso, week: undefined });

  return (
    <div className="today">
      <aside className="today-side" aria-label="الورقة">
        <Pad iso={closed ? addDays(iso, 1) : iso} tearing={tearing || ripNow} onTorn={() => setTearing(false)} />
        <Pager
          what="اليوم" onMove={(n) => { const d = addDays(iso, n); go(d === today ? '/' : `/day/${d}`); }}
          onNow={() => go('/')} isNow={isToday} nowLabel="اليوم"
        />
        {isToday && !closed && <button className="btn quiet close-day" onClick={() => openSheet({ type: 'close-day', on: iso })}>خلّص اليوم</button>}
        {wide && isToday && <CountStrip />}
      </aside>

      <section className="today-main">
        <Head title={headline} sub={isToday ? undefined : fmtFull(iso)} />
        {!wide && isToday && <CountStrip />}

        {closed ? <Closed iso={iso} /> : (
          <>
            {iso >= today && <QuickAdd defaults={{ date: iso }} placeholder="ضيف مهمة لهاليوم…" />}

            {!wide && events.length > 0 && <section className="group"><h2>المواعيد</h2><ul>{events.map((i) => <Row key={i.id} item={i} on={iso} />)}</ul></section>}

            {late.length > 0 && (
              <section className="group late-group">
                <h2>باقي من قبل <span>{num(late.length)}</span>
                  <button className="btn small quiet" onClick={() => undoable('انتقلوا كلهم لليوم', () => late.forEach(pullToday))}>كلهم لليوم</button>
                </h2>
                <ul>{late.map((i) => <Row key={i.id} item={i} on={today} showDate><Pull onClick={() => pullToday(i)} /></Row>)}</ul>
              </section>
            )}

            {stars.length > 0 && <section className="group big"><h2>أهم شي</h2><ul>{stars.map((i) => <Row key={i.id} item={i} on={iso} />)}</ul></section>}
            {rest.length > 0 && <section className="group">{(stars.length > 0 || late.length > 0 || (!wide && events.length > 0)) && <h2>{stars.length ? 'باقي المهام' : 'المهام'}</h2>}<ul>{rest.map((i) => <Row key={i.id} item={i} on={iso} />)}</ul></section>}

            {!all.length && !late.length && !pool.length && iso >= today && (
              <Empty title={isToday ? 'شو أهم شي بدك تخلصه اليوم؟' : 'ما في شي لهاليوم لسا.'}>
                اكتبه فوق. وإذا إله وقت اكتبه معه: «رياضة الساعة ٧ الصبح».
              </Empty>
            )}

            {pool.length > 0 && (
              <section className="group">
                <h2>إذا ضل وقت، من مهام الأسبوع <span>{num(pool.length)}</span></h2>
                <ul>{pool.map((i) => <Row key={i.id} item={i} on={iso}><Pull onClick={() => pullToday(i)} label={isToday ? 'لليوم' : 'لهاليوم'} /></Row>)}</ul>
              </section>
            )}

            {done.length > 0 && (
              <details className="group done-group" open={!open.length}>
                <summary><ChevronDown aria-hidden />خلص <span>{num(done.length)}</span></summary>
                <ul>{done.map((i) => <Row key={i.id} item={i} on={iso} />)}</ul>
              </details>
            )}
            {waiting > 0 && <p className="muted inbox-note">عندك {count(waiting, 'مهمة وحدة', 'مهمتين', 'مهام')} بلا موعد. <Link to="/tasks">رتّبهم</Link></p>}
            {!isToday && entry?.closed && <Look iso={iso} />}
          </>
        )}
      </section>

      <aside className="today-more" aria-label="العادات والمواعيد">
        {habits.length > 0 && !closed && (
          <section>
            <h2>العادات <span>{num(habits.filter((h) => habitMet(h, s.logs, iso)).length)}/{num(habits.length)}</span></h2>
            <ul className="habit-lines">{habits.map((h) => <HabitLine key={h.id} habit={h} on={iso} locked={iso > today} />)}</ul>
          </section>
        )}
        {wide && (
          <section>
            <h2>{closed ? 'مواعيد بكرا' : 'المواعيد'}</h2>
            <Timeline iso={closed ? addDays(iso, 1) : iso} isToday={isToday && !closed} />
          </section>
        )}
      </aside>
    </div>
  );
}

const Pull = ({ onClick, label = 'لليوم' }: { onClick: () => void; label?: string }) => (
  <button className="btn small quiet pull" onClick={onClick}><CornerDownLeft aria-hidden />{label}</button>
);

function Look({ iso }: { iso: ISO }) {
  const e = useStore((s) => s.days[iso]);
  if (!e?.note && !e?.mood && !e?.photos?.length) return null;
  return (
    <div className="look">
      {e.mood && <strong>كان يوم {MOODS[e.mood]}</strong>}{e.note && <p>{e.note}</p>}
      {!!e.photos?.length && <div className="photos">{e.photos.map((p, i) => <button key={p.id} className="shot" aria-label={`افتح الصورة ${num(i + 1)}`} onClick={() => useUi.setState({ viewer: { photos: e.photos!, at: i } })}><Picture photo={p} /></button>)}</div>}
    </div>
  );
}

function Closed({ iso }: { iso: ISO }) {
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
        {list.length ? <ul>{list.map((i) => <Row key={i.id} item={i} on={next} />)}</ul> : <p className="muted">ما في شي لبكرا لسا.</p>}
      </section>
      <QuickAdd defaults={{ date: next }} placeholder="ضيف مهمة لبكرا…" />
      <button className="btn quiet" onClick={() => s.setDay(iso, { closed: false })}>رجّع ورقة اليوم</button>
    </>
  );
}

const HOUR = 52;

/** The day's hours, with a line for now. Tap an empty hour to put something in it. */
function Timeline({ iso, isToday }: { iso: ISO; isToday: boolean }) {
  const list = itemsOn(useItems(), iso);
  const blocks = layoutDay(list);
  const whole = list.filter((i) => i.kind === 'event' && !i.time);
  const now = useMinutes();
  const from = Math.min(8, ...blocks.map((b) => Math.floor(b.start / 60)), isToday ? Math.floor(now / 60) : 8);
  const to = Math.max(20, ...blocks.map((b) => Math.ceil(b.end / 60)), isToday ? Math.ceil(now / 60) : 20);
  const y = (m: number) => ((m - from * 60) / 60) * HOUR;
  return (
    <>
    {whole.length > 0 && <ul className="whole-day" aria-label="كل اليوم">{whole.map((i) => <Slot key={i.id} item={i} iso={iso} />)}</ul>}
    <div className="timeline" style={{ height: (to - from) * HOUR + 12 }}>
      {Array.from({ length: to - from + 1 }, (_, i) => from + i).map((h) => (
        <div key={h} className="hour" style={{ top: (h - from) * HOUR }}>
          <span>{num(h % 12 || 12)} {h % 24 < 12 ? 'ص' : 'م'}</span>
          {h < to && h < 24 && !blocks.some((b) => b.start < h * 60 + 60 && b.end > h * 60) && (
            <button aria-label={`ضيف موعد ${fmtTime(fromMinutes(h * 60))}`} onClick={() => useUi.setState({ capture: { date: iso, time: fromMinutes(h * 60) } })} />
          )}
        </div>
      ))}
      {isToday && <div className="now-line" style={{ top: y(now) }} aria-label={`هلأ ${fmtTime(fromMinutes(now))}`} role="img" />}
      <ul>
        {blocks.map((b) => (
          <Slot key={b.item.id} item={b.item} iso={iso} from={b.start} to={b.end} style={{
            top: y(b.start) + 1, height: ((b.end - b.start) / 60) * HOUR - 2,
            insetInlineStart: `${(b.lane / b.lanes) * 100}%`, width: `calc(${100 / b.lanes}% - 3px)`,
          }} />
        ))}
      </ul>
    </div>
    </>
  );
}

/** A block on the timeline, or above it when it has no hour. */
function Slot({ item, iso, from, to = 0, style }: { item: Item; iso: ISO; from?: number; to?: number; style?: CSSProperties }) {
  const color = useColor(item);
  const done = isDone(item, iso);
  return (
    <li style={{ ...style, '--c': color } as CSSProperties} className={`slot ${done ? 'is-done' : ''} ${from !== undefined && to - from < 45 ? 'short' : ''}`}>
      <button onClick={() => openSheet({ type: 'item', id: item.id, on: iso })}>
        <strong>{item.title}</strong>
        {from !== undefined && <span>{fmtTime(fromMinutes(from))}{item.minutes ? ` – ${fmtTime(fromMinutes(to))}` : ''}</span>}
      </button>
    </li>
  );
}

function useMinutes(): number {
  const read = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
  const [m, set] = useState(read);
  useEffect(() => { const t = setInterval(() => set(read()), 30_000); return () => clearInterval(t); }, []);
  return m;
}


