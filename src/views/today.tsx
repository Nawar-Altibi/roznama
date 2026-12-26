import { CalendarCheck, ChevronDown, Plus } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { ISO, Item } from '../types';
import { addDays, count, fmtFull, fmtTime, fromMinutes, num } from '../lib/dates';
import { dayScore, habitMet, isDone, itemsOn, layoutDay } from '../lib/plan';
import { openSheet, undoable, useStore, useUi } from '../store';
import { useItems } from '../google';
import { Empty, Flick, Pager, Row, Top, useColor, useMedia, useNow, useToday, WIDE } from '../ui';
import { Hung, Pad } from '../leaf';
import { QuickAdd } from '../quick-add';
import { ReadingNow } from './books';
import { ListeningNow } from './podcasts';
import { CountStrip } from './countdowns';
import { Closed, Days, Look, minutesOf, NextUp, Pull, useDay, useGoDay, type Day } from './day';
import { byHand, RankSort, TaskList, TaskSorter } from '../tasks';
import { HabitTiles } from './habits';
import { PhoneToday } from './today-phone';

export function Today() {
  const today = useToday();
  const { date } = useParams();
  const wide = useMedia(WIDE);
  const day = useDay(date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today);
  return wide ? <WideToday {...day} /> : <PhoneToday {...day} />;
}

function WideToday(day: Day) {
  const { iso, today, isToday, closed, entry, all, open, done, late, pool, habits, waiting, headline, stars, rest, groups, tearing, torn, pullToday } = day;
  const to = useGoDay();
  const logs = useStore((s) => s.logs);
  const hidden = useStore((s) => s.settings.hidden);
  const byHour = (list: Item[]) => list.filter((i) => !byHand(i)).map((i) => <Row key={i.id} item={i} on={iso} />);
  const close = () => openSheet({ type: 'close-day', on: iso });
  const move = (n: 1 | -1) => to(addDays(iso, n));
  return (
    <>
      <Top className="wall-day">
        <Daylight />
        <Hung drop={46}>
          <Flick onMove={move} onPull={isToday && !closed ? close : undefined}>
            <Pad iso={closed ? addDays(iso, 1) : iso} tearing={tearing} onTorn={torn} turns />
          </Flick>
        </Hung>
        <div className="top-line">
          <div><h1>{headline}</h1>{!isToday && <p>{fmtFull(iso)}</p>}</div>
          <Pager what="اليوم" onMove={move} onNow={() => to(today)} isNow={isToday} nowLabel="اليوم" />
          {isToday && !closed && <button className="btn quiet" onClick={close}><CalendarCheck aria-hidden />خلّص اليوم</button>}
        </div>
        <div className="wall-now"><Stars iso={iso} /><NextUp {...day} /></div>
        <Days iso={iso} />
      </Top>

      <div className="today">
        <aside className="today-side">{isToday && !hidden?.countdowns && <CountStrip />}</aside>

        <section className="today-main">
          {closed ? <Closed iso={iso} /> : (
            <TaskSorter groups={groups} on={iso}>
              {iso >= today && <QuickAdd defaults={{ date: iso }} placeholder="ضيف مهمة لهاليوم…" />}
              {!all.length && !late.length && !pool.length && iso >= today && (
                <Empty title={isToday ? 'شو أهم شي بدك تخلصه اليوم؟' : 'ما في شي لهاليوم لسا.'}>
                  اكتبه فوق. وإذا إله وقت اكتبه معه: «رياضة الساعة ٧ الصبح».
                </Empty>
              )}
              {stars.length > 0 && <section className="group big"><h2>أهم شي</h2><TaskList list="stars" on={iso} before={byHour(stars)} /></section>}
              {late.length > 0 && (
                <section className="group late-group">
                  <h2>باقي من قبل <span>{num(late.length)}</span>
                    {late.length > 1 && <button className="btn small quiet" onClick={() => undoable('انتقلوا كلهم لليوم', () => late.forEach(pullToday))}>كلهم لليوم</button>}
                  </h2>
                  <ul className="card">{late.map((i) => <Row key={i.id} item={i} on={today} showDate><Pull onClick={() => pullToday(i)} /></Row>)}</ul>
                </section>
              )}
              {rest.length > 0 && <section className="group"><h2>{stars.length ? 'باقي المهام' : 'المهام'}<RankSort items={groups.rest.items} /></h2><TaskList list="rest" on={iso} before={byHour(rest)} /></section>}
              {pool.length > 0 && (
                <section className="group">
                  <h2>إذا ضل وقت <span>من مهام الأسبوع</span></h2>
                  <TaskList list="pool" on={iso} tools={(i) => <Pull onClick={() => pullToday(i)} label={isToday ? 'لليوم' : 'لهاليوم'} />} />
                </section>
              )}
              {done.length > 0 && (
                <details className="group done-group" open={!open.length}>
                  <summary><ChevronDown aria-hidden />خلص <span>{num(done.length)}</span></summary>
                  <ul className="card">{done.map((i) => <Row key={i.id} item={i} on={iso} />)}</ul>
                </details>
              )}
              {waiting > 0 && <p className="muted inbox-note">عندك {count(waiting, 'مهمة وحدة', 'مهمتين', 'مهام')} بلا موعد. <Link to="/tasks">رتّبهم</Link></p>}
              {!isToday && entry?.closed && <Look iso={iso} />}
            </TaskSorter>
          )}
        </section>

        <aside className="today-more" aria-label="العادات والمواعيد">
          {habits.length > 0 && !closed && (
            <section className="group">
              <h2>العادات <span>{num(habits.filter((h) => habitMet(h, logs, iso)).length)} من {num(habits.length)}</span></h2>
              <HabitTiles habits={habits} on={iso} locked={iso > today} />
            </section>
          )}
          {isToday && !closed && !hidden?.books && <ReadingNow />}
          {isToday && !closed && !hidden?.podcasts && <ListeningNow />}
          <section className="group">
            <h2>{closed ? 'مواعيد بكرا' : 'المواعيد'}</h2>
            <Timeline iso={closed ? addDays(iso, 1) : iso} isToday={isToday && !closed} />
          </section>
        </aside>
      </div>
    </>
  );
}

/* ---------- on the wall ---------- */

const KHATAM = 'M64 32 54.6 41.4V54.6H41.4L32 64 22.6 54.6H9.4V41.4L0 32 9.4 22.6V9.4H22.6L32 0 41.4 9.4H54.6V22.6Z';

/** The day as a row of the wall's own stars: finishing something lights the next one. */
function Stars({ iso }: { iso: ISO }) {
  const { done, total } = dayScore(useStore(), iso);
  // The last one sends a light over the whole wall.
  const full = total > 0 && done === total;
  const [seen, see] = useState({ iso, full });
  const [wave, setWave] = useState(false);
  if (seen.iso !== iso || seen.full !== full) { see({ iso, full }); if (full && seen.iso === iso) setWave(true); }
  if (!total) return null;
  return (
    <div className="stars" role="img" aria-label={`خلص ${num(done)} من ${num(total)}`}>
      {wave && <span className="wave" onAnimationEnd={() => setWave(false)} />}
      {total <= 16 && <div>{Array.from({ length: total }, (_, i) => <svg key={i} viewBox="-4 -4 72 72" className={i < done ? 'lit' : ''} style={{ '--i': i } as CSSProperties}><path d={KHATAM} /></svg>)}</div>}
      <p>{done === total ? 'خلصوا كلهم' : done ? <><b>{num(done)}</b> من {num(total)} خلصوا</> : <><b>{num(total)}</b> قدامك</>}</p>
    </div>
  );
}

/** The light a window throws on the tiles. It crosses the wall as the day goes, and at night a lamp takes over. */
function Daylight() {
  const now = useNow();
  const hour = now.getHours() + now.getMinutes() / 60;
  // Close enough for a patch of light: noon in Damascus, and days that grow until June.
  const year = (now.getTime() - new Date(now.getFullYear(), 0, 1).getTime()) / 31_557_600_000;
  const half = 6.1 + 1.1 * Math.sin((year - 0.22) * 2 * Math.PI);
  const sun = (hour - (12.6 - half)) / (2 * half);
  if (sun < 0 || sun > 1) return <span className="light lamp" aria-hidden />;
  return (
    <span className="light" aria-hidden style={{ '--sun': sun, '--up': Math.sin(sun * Math.PI) } as CSSProperties}>
      <svg viewBox="0 0 176 226"><path d="M0 78A88 78 0 0 1 54 7V78ZM62 4A88 78 0 0 1 114 4V78H62ZM122 7A88 78 0 0 1 176 78H122ZM0 86H54V152H0ZM62 86H114V152H62ZM122 86H176V152H122ZM0 160H54V226H0ZM62 160H114V226H62ZM122 160H176V226H122Z" /></svg>
    </span>
  );
}

/* ---------- the hours ---------- */

const HOUR = 52;

/** The day's hours, with a line for now. An empty hour offers to be filled. */
function Timeline({ iso, isToday }: { iso: ISO; isToday: boolean }) {
  const list = itemsOn(useItems(), iso);
  const blocks = layoutDay(list);
  const whole = list.filter((i) => i.kind === 'event' && !i.time);
  const now = minutesOf(useNow());
  const from = Math.min(8, ...blocks.map((b) => Math.floor(b.start / 60)), isToday ? Math.floor(now / 60) : 8);
  const to = Math.max(20, ...blocks.map((b) => Math.ceil(b.end / 60)), isToday ? Math.ceil(now / 60) : 20);
  const y = (m: number) => ((m - from * 60) / 60) * HOUR;
  return (
    <div className="card hours">
      {whole.length > 0 && <ul className="whole-day" aria-label="كل اليوم">{whole.map((i) => <Slot key={i.id} item={i} iso={iso} />)}</ul>}
      <div className="timeline" style={{ height: (to - from) * HOUR + 12 }}>
        {isToday && <div className="gone-by" style={{ height: y(now) }} />}
        {Array.from({ length: to - from + 1 }, (_, i) => from + i).map((h) => (
          <div key={h} className="hour" style={{ top: (h - from) * HOUR }}>
            <span className={isToday && Math.abs(h * 60 - now) < 18 ? 'under' : ''}>{num(h % 12 || 12)} {h % 24 < 12 ? 'ص' : 'م'}</span>
            {h < to && h < 24 && !blocks.some((b) => b.start < h * 60 + 60 && b.end > h * 60) && (
              <button aria-label={`ضيف موعد ${fmtTime(fromMinutes(h * 60))}`} onClick={() => useUi.setState({ capture: { date: iso, time: fromMinutes(h * 60) } })}><Plus aria-hidden />موعد {fmtTime(fromMinutes(h * 60))}</button>
            )}
          </div>
        ))}
        <ul>
          {blocks.map((b) => (
            <Slot key={b.item.id} item={b.item} iso={iso} from={b.start} to={b.end} style={{
              top: y(b.start) + 1, height: ((b.end - b.start) / 60) * HOUR - 2,
              insetInlineStart: `${(b.lane / b.lanes) * 100}%`, width: `calc(${100 / b.lanes}% - 3px)`,
            }} />
          ))}
        </ul>
        {isToday && <div className="now-line" style={{ top: y(now) }} aria-label={`هلأ ${fmtTime(fromMinutes(now))}`} role="img"><b>{fmtTime(fromMinutes(now))}</b></div>}
      </div>
    </div>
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
