import { CalendarCheck, ChevronDown, Plus, Search as SearchIcon, Settings as Gear } from 'lucide-react';
import { Fragment, type CSSProperties } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { ISO, Item } from '../types';
import { addDays, count, DAYS_SHORT, dayOf, diffDays, fmtFull, fmtLength, fmtTime, num, toMinutes, weekDays, weekday } from '../lib/dates';
import { dayScore, habitMet, isDone, itemsOn } from '../lib/plan';
import { openSheet, undoable, useStore, useUi } from '../store';
import { useItems } from '../google';
import { Empty, Flick, Row, useColor, useNow, useToday } from '../ui';
import { Pad } from '../leaf';
import { QuickAdd } from '../quick-add';
import { SyncMark } from './account';
import { CountStrip } from './countdowns';
import { Closed, Look, Pull, type Day } from './day';
import { HabitTile } from './habits';

/** Today on a phone: the leaf and the day in one look, the week to walk through, then what there is to do. */
export function PhoneToday(day: Day) {
  const { iso, today, isToday, closed, entry, all, open, done, events, late, pool, habits, waiting, pullToday } = day;
  const logs = useStore((s) => s.logs);
  const stars = open.filter((i) => i.star);
  const timed = [...events, ...open.filter((i) => !i.star && i.time)].sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''));
  const rest = open.filter((i) => !i.star && !i.time);
  return (
    <>
      <Hero {...day} />
      <Week iso={iso} />
      {closed ? <Closed iso={iso} /> : (
        <>
          {stars.length > 0 && <section className="group big"><h2>أهم شي</h2><ul className="card">{stars.map((i) => <Row key={i.id} item={i} on={iso} />)}</ul></section>}
          {timed.length > 0 && <Agenda list={timed} iso={iso} isToday={isToday} />}
          {late.length > 0 && (
            <details className="group late-group" open={late.length < 3}>
              <summary><ChevronDown aria-hidden />باقي من قبل <span>{num(late.length)}</span></summary>
              <ul className="card">{late.map((i) => <Row key={i.id} item={i} on={today} showDate><Pull onClick={() => pullToday(i)} /></Row>)}</ul>
              {late.length > 1 && <button className="btn quiet" onClick={() => undoable('انتقلوا كلهم لليوم', () => late.forEach(pullToday))}>كلهم لليوم</button>}
            </details>
          )}
          {(rest.length > 0 || (iso >= today && all.length > 0)) && (
            <section className="group">
              <h2>{stars.length ? 'باقي المهام' : 'المهام'}</h2>
              <ul className="card">{rest.map((i) => <Row key={i.id} item={i} on={iso} />)}{iso >= today && <li><QuickAdd defaults={{ date: iso }} placeholder="ضيف مهمة لهاليوم…" /></li>}</ul>
            </section>
          )}
          {!all.length && iso >= today && (
            <Empty title={isToday ? 'شو أهم شي بدك تخلصه اليوم؟' : 'ما في شي لهاليوم لسا.'}>
              <button className="btn" onClick={() => useUi.setState({ capture: { date: iso, star: true, hint: 'شو أهم شي؟' } })}><Plus aria-hidden />اكتبه</button>
            </Empty>
          )}
          {habits.length > 0 && (
            <section className="group">
              <h2>العادات <span>{num(habits.filter((h) => habitMet(h, logs, iso)).length)} من {num(habits.length)}</span></h2>
              <ul className="habit-tiles">{habits.map((h) => <HabitTile key={h.id} habit={h} on={iso} locked={iso > today} />)}</ul>
            </section>
          )}
          {isToday && <CountStrip />}
          {pool.length > 0 && (
            <section className="group">
              <h2>إذا ضل وقت <span>من مهام الأسبوع</span></h2>
              <ul className="card">{pool.map((i) => <Row key={i.id} item={i} on={iso}><Pull onClick={() => pullToday(i)} label={isToday ? 'لليوم' : 'لهاليوم'} /></Row>)}</ul>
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
        </>
      )}
    </>
  );
}

const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes();
const useGoDay = () => { const go = useNavigate(); const today = useToday(); return (d: ISO) => go(d === today ? '/' : `/day/${d}`); };

/** The leaf: sideways for another day, down to tear today off. */
function Hero({ iso, today, isToday, closed, headline, tearing, torn }: Day) {
  const s = useStore();
  const items = useItems();
  const to = useGoDay();
  const now = minutesOf(useNow());
  const { done, total } = dayScore(s, iso);
  const next = isToday && !closed ? itemsOn(items, iso).find((i) => i.time && !isDone(i, iso) && toMinutes(i.time) > now) : undefined;
  const wait = next ? toMinutes(next.time!) - now : 0;
  const away = diffDays(today, iso);
  const close = () => openSheet({ type: 'close-day', on: iso });
  return (
    <header className="top hero">
      <div className="top-line">
        <h1>{headline}</h1>
        <button className="icon-btn" onClick={() => useUi.setState({ search: true })} aria-label="دوّر"><SearchIcon /></button>
        <Link className="icon-btn" to="/settings" aria-label="الإعدادات"><Gear /><SyncMark /></Link>
      </div>
      <div className="hero-day">
        <Flick onMove={(n) => to(addDays(iso, n))} onPull={isToday && !closed ? close : undefined}>
          <Pad iso={closed ? addDays(iso, 1) : iso} tearing={tearing} onTorn={torn} />
        </Flick>
        <div className="hero-say">
          {!isToday && <p><b>{away === 1 ? 'بكرا' : away === -1 ? 'مبارح' : away > 0 ? `بعد ${count(away, 'يوم', 'يومين', 'أيام')}` : `من ${count(-away, 'يوم', 'يومين', 'أيام')}`}</b></p>}
          {total > 0 && (
            <div className="score" role="img" aria-label={`خلص ${done} من ${total}`}>
              <p>{done ? <><b>{num(done)}</b> من {num(total)} خلصوا</> : <><b>{num(total)}</b> قدامك</>}</p>
              <i><i style={{ transform: `scaleX(${done / total})` }} /></i>
            </div>
          )}
          {next && (
            <button className="next-up" onClick={() => openSheet({ type: 'item', id: next.id, on: iso })}>
              <span>بعد {fmtLength(wait < 60 ? wait : Math.round(wait / 60) * 60)}</span>
              <strong>{next.title}</strong>
            </button>
          )}
          {isToday && !closed && <button className="btn close-day" onClick={close}><CalendarCheck aria-hidden />خلّص اليوم</button>}
          {!isToday && <button className="btn close-day" onClick={() => to(today)}>رجاع لليوم</button>}
        </div>
      </div>
    </header>
  );
}

/** Seven small leaves that stay in reach while the page scrolls. */
function Week({ iso }: { iso: ISO }) {
  const today = useToday();
  const items = useItems();
  const weekStart = useStore((s) => s.settings.weekStart);
  const to = useGoDay();
  return (
    <nav className="days fillet" aria-label="أيام الأسبوع">
      <Flick className="days-in" onMove={(n) => to(addDays(iso, n * 7))}>
        {weekDays(iso, weekStart).map((d) => {
          const left = itemsOn(items, d).filter((i) => !isDone(i, d)).length;
          return (
            <button
              key={d} className={`${d === today ? 'now' : ''} ${weekday(d) === 5 ? 'friday' : ''}`} aria-current={d === iso ? 'date' : undefined}
              aria-label={`${fmtFull(d)}${left ? `، ${count(left, 'شغلة وحدة', 'شغلتين', 'شغلات')}` : ''}`} onClick={() => to(d)}
            >
              <span>{DAYS_SHORT[weekday(d)]}</span><b>{num(dayOf(d))}</b><i data-n={Math.min(3, left)} />
            </button>
          );
        })}
      </Flick>
    </nav>
  );
}

/** What has an hour, in order, with a line where the day is now. */
function Agenda({ list, iso, isToday }: { list: Item[]; iso: ISO; isToday: boolean }) {
  const now = minutesOf(useNow());
  const at = isToday ? list.findIndex((i) => i.time && toMinutes(i.time) > now) : -1;
  return (
    <section className="group agenda">
      <h2>المواعيد</h2>
      <ul>
        {list.map((i, n) => (
          <Fragment key={i.id}>
            {n === at && n > 0 && <li className="now-mark" aria-label={`هلأ ${fmtTime(`${Math.floor(now / 60)}:${String(now % 60).padStart(2, '0')}`)}`}><span>هلأ</span></li>}
            <Block item={i} iso={iso} past={isToday && !!i.time && toMinutes(i.time) + (i.minutes ?? 60) <= now} />
          </Fragment>
        ))}
      </ul>
    </section>
  );
}
function Block({ item, iso, past }: { item: Item; iso: ISO; past: boolean }) {
  const color = useColor(item);
  const [hour, half] = item.time ? fmtTime(item.time).split(' ') : ['', ''];
  return (
    <li className={`block ${past ? 'past' : ''}`} style={{ '--c': color } as CSSProperties}>
      <time dateTime={item.time}>{hour ? <><b>{hour}</b>{half}</> : 'كل اليوم'}</time>
      <Row as="div" item={item} on={iso} />
    </li>
  );
}
