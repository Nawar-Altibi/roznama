import { CalendarCheck, ChevronDown, Plus, Search as SearchIcon, Settings as Gear } from 'lucide-react';
import { Fragment, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import type { ISO, Item } from '../types';
import { addDays, count, diffDays, fmtTime, num, toMinutes } from '../lib/dates';
import { dayScore, habitMet } from '../lib/plan';
import { openSheet, undoable, useStore, useUi } from '../store';
import { Empty, Flick, Row, useColor, useNow } from '../ui';
import { Pad } from '../leaf';
import { QuickAdd } from '../quick-add';
import { SyncMark } from './account';
import { ReadingNow } from './books';
import { ListeningNow } from './podcasts';
import { CountStrip } from './countdowns';
import { Closed, Days, Look, minutesOf, NextUp, Pull, useGoDay, type Day } from './day';
import { byHand, RankSort, TaskHint, TaskList, TaskSorter } from '../tasks';
import { HabitTiles } from './habits';

/** Today on a phone: the leaf and the day in one look, the week to walk through, then what there is to do. */
export function PhoneToday(day: Day) {
  const { iso, today, isToday, closed, entry, all, open, done, events, late, pool, habits, waiting, stars, groups, pullToday } = day;
  const logs = useStore((s) => s.logs);
  const hidden = useStore((s) => s.settings.hidden);
  const timed = [...events, ...open.filter((i) => !i.star && i.time)].sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''));
  return (
    <>
      <Hero {...day} />
      <Days iso={iso} />
      {closed ? <Closed iso={iso} /> : (
        <TaskSorter groups={groups} on={iso}>
          {stars.length > 0 && <section className="group big"><h2>أهم شي</h2><TaskList list="stars" on={iso} before={stars.filter((i) => !byHand(i)).map((i) => <Row key={i.id} item={i} on={iso} />)} /></section>}
          {timed.length > 0 && <Agenda list={timed} iso={iso} isToday={isToday} />}
          {late.length > 0 && (
            <details className="group late-group" open={late.length < 3}>
              <summary><ChevronDown aria-hidden />باقي من قبل <span>{num(late.length)}</span></summary>
              <ul className="card">{late.map((i) => <Row key={i.id} item={i} on={today} showDate><Pull onClick={() => pullToday(i)} /></Row>)}</ul>
              {late.length > 1 && <button className="btn quiet" onClick={() => undoable('انتقلوا كلهم لليوم', () => late.forEach(pullToday))}>كلهم لليوم</button>}
            </details>
          )}
          {(groups.rest.items.length > 0 || (iso >= today && all.length > 0)) && (
            <section className="group">
              <h2>{stars.length ? 'باقي المهام' : 'المهام'}<RankSort items={groups.rest.items} /></h2>
              <TaskList list="rest" on={iso} after={iso >= today && <li><QuickAdd defaults={{ date: iso }} placeholder="ضيف مهمة لهاليوم…" /></li>} />
              <TaskHint of={groups.rest.items} />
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
              <HabitTiles habits={habits} on={iso} locked={iso > today} />
            </section>
          )}
          {isToday && !hidden?.books && <ReadingNow />}
          {isToday && !hidden?.podcasts && <ListeningNow />}
          {isToday && !hidden?.countdowns && <CountStrip />}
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
    </>
  );
}

/** The leaf: sideways for another day, down to tear today off. */
function Hero(day: Day) {
  const { iso, today, isToday, closed, headline, tearing, torn } = day;
  const to = useGoDay();
  const { done, total } = dayScore(useStore(), iso);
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
          <NextUp {...day} />
          {isToday && !closed && <button className="btn close-day" onClick={close}><CalendarCheck aria-hidden />خلّص اليوم</button>}
          {!isToday && <button className="btn close-day" onClick={() => to(today)}>رجاع لليوم</button>}
        </div>
      </div>
    </header>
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
