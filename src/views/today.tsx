import { ChevronDown } from 'lucide-react';
import { useEffect, useState, type CSSProperties } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { ISO, Item } from '../types';
import { addDays, count, fmtFull, fmtTime, fromMinutes, num } from '../lib/dates';
import { habitMet, isDone, itemsOn, layoutDay } from '../lib/plan';
import { openSheet, undoable, useStore, useUi } from '../store';
import { useItems } from '../google';
import { Empty, Head, Pager, Row, useColor, useMedia, useToday, WIDE } from '../ui';
import { Pad } from '../leaf';
import { QuickAdd } from '../quick-add';
import { CountStrip } from './countdowns';
import { Closed, Look, Pull, useDay } from './day';
import { HabitLine } from './habits';
import { PhoneToday } from './today-phone';

export function Today() {
  const today = useToday();
  const { date } = useParams();
  const wide = useMedia(WIDE);
  const day = useDay(date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today);
  return wide ? <WideToday {...day} /> : <PhoneToday {...day} />;
}

function WideToday({ iso, today, isToday, closed, entry, all, open, done, late, pool, habits, waiting, headline, tearing, torn, pullToday }: ReturnType<typeof useDay>) {
  const go = useNavigate();
  const logs = useStore((s) => s.logs);
  const stars = open.filter((i) => i.star);
  const rest = open.filter((i) => !i.star);
  return (
    <div className="today">
      <aside className="today-side" aria-label="الورقة">
        <Pad iso={closed ? addDays(iso, 1) : iso} tearing={tearing} onTorn={torn} />
        <Pager
          what="اليوم" onMove={(n) => { const d = addDays(iso, n); go(d === today ? '/' : `/day/${d}`); }}
          onNow={() => go('/')} isNow={isToday} nowLabel="اليوم"
        />
        {isToday && !closed && <button className="btn quiet close-day" onClick={() => openSheet({ type: 'close-day', on: iso })}>خلّص اليوم</button>}
        {isToday && <CountStrip />}
      </aside>

      <section className="today-main">
        <Head title={headline} sub={isToday ? undefined : fmtFull(iso)} />

        {closed ? <Closed iso={iso} /> : (
          <>
            {iso >= today && <QuickAdd defaults={{ date: iso }} placeholder="ضيف مهمة لهاليوم…" />}

            {late.length > 0 && (
              <section className="group late-group">
                <h2>باقي من قبل <span>{num(late.length)}</span>
                  <button className="btn small quiet" onClick={() => undoable('انتقلوا كلهم لليوم', () => late.forEach(pullToday))}>كلهم لليوم</button>
                </h2>
                <ul>{late.map((i) => <Row key={i.id} item={i} on={today} showDate><Pull onClick={() => pullToday(i)} /></Row>)}</ul>
              </section>
            )}

            {stars.length > 0 && <section className="group big"><h2>أهم شي</h2><ul>{stars.map((i) => <Row key={i.id} item={i} on={iso} />)}</ul></section>}
            {rest.length > 0 && <section className="group">{(stars.length > 0 || late.length > 0) && <h2>{stars.length ? 'باقي المهام' : 'المهام'}</h2>}<ul>{rest.map((i) => <Row key={i.id} item={i} on={iso} />)}</ul></section>}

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
            <h2>العادات <span>{num(habits.filter((h) => habitMet(h, logs, iso)).length)}/{num(habits.length)}</span></h2>
            <ul className="habit-lines">{habits.map((h) => <HabitLine key={h.id} habit={h} on={iso} locked={iso > today} />)}</ul>
          </section>
        )}
        <section>
          <h2>{closed ? 'مواعيد بكرا' : 'المواعيد'}</h2>
          <Timeline iso={closed ? addDays(iso, 1) : iso} isToday={isToday && !closed} />
        </section>
      </aside>
    </div>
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
