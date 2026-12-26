import { ArchiveRestore, ArrowRight, Check, ChevronRight, Play, Plus, SearchX, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import type { Episode, ISO, Moment, Photo, Show } from '../types';
import { KEEP, lastRead, readBetween, readOn } from '../lib/books';
import { addDays, count, DAYS, DAYS_SHORT, fmtDay, fmtLength, fmtNear, MONTHS, monthOf, num, weekDays, weekday, yearOf } from '../lib/dates';
import { fold } from '../lib/fold';
import { inOrder } from '../lib/notes';
import { artAt, episodesOf, findPodcasts, fromApple, fromLink, linkIn, pictureOf, placeOf, showOf, type Finds, type FoundEpisode, type FoundShow } from '../lib/podcatalog';
import { byLastHeard, clock, hear, heardIn, heardOnes, linkAt, live, minuteOf, reached, toClock } from '../lib/podcasts';
import { takeIn } from '../photos';
import { addEpisode, addShow, arrangeEpisodes, hearIt, podcasts as side, reach, reopenIt, setEpisode, setShow, usePodcasts } from '../podcasts';
import { Handle, Sorted, Sorter, SortHint, useGrip, type Grip } from '../sort';
import { openSheet, toast, useStore } from '../store';
import { AutoText, Choice, Empty, Field, Head, knock, Progress, Sheet, Tick, Top, useMedia, useToday, WIDE } from '../ui';
import { Folded, PicturePick, Stars, StarPick } from './books';
import { Picture } from './photos';

/* Podcasts. An old wooden radio on the tiled wall holds the week: its dial is lit by what was listened to. Under it
   the episode left in the middle, the ones waiting, what is new from the shows followed, and what was heard. */

const episodes = (n: number) => count(n, 'حلقة وحدة', 'حلقتين', 'حلقات');
const colour = (x?: Pick<Show, 'color'>) => ({ '--c': `var(--a${(x?.color ?? 5) % 6})` }) as CSSProperties;
const pageOfEpisode = (id: string) => `/podcasts/${encodeURIComponent(id)}`;
const pageOfShow = (id: string) => `/podcasts/show/${encodeURIComponent(id)}`;
const STATES: [Episode['state'], string][] = [['done', 'سمعتها'], ['now', 'عم اسمعها'], ['next', 'بدي اسمعها']];
/** Long ones are said in hours: nobody counts the minutes of forty hours. */
const heardFor = (min: number) => fmtLength(min >= 600 ? Math.round(min / 60) * 60 : min);

const useLive = () => { const s = usePodcasts(); return { ...live(s), ready: s.ready }; };

/* ---------- the picture of a show ---------- */

const asked = new Set<string>();
/** Fetches the picture of a show once it is followed. It fails quietly: there is a cassette in its place. */
async function bringCover(show: Show) {
  if (show.cover || asked.has(show.id) || (!show.art && !fromApple(show.id))) return;
  asked.add(show.id);
  try {
    const more = fromApple(show.id) && !(show.art && show.by) ? await showOf(show.id) : undefined;
    const art = show.art ?? more?.art;
    const [cover] = art ? await takeIn([await pictureOf(art)]) : [];
    const now = usePodcasts.getState().shows.find((x) => x.id === show.id);
    if (now) setShow(show.id, { by: now.by ?? more?.by, ...(cover && !now.cover ? { cover, art: undefined } : {}) });
  } catch { /* asked again the next time the app is opened */ }
}
function useCovers() {
  const { shows, ready } = usePodcasts();
  useEffect(() => { if (ready && navigator.onLine) shows.forEach((s) => { if (!s.gone) void bringCover(s); }); }, [shows, ready]);
}

const Tape = ({ title }: { title: string }) => <span className="tape"><b>{title}</b><i /></span>;
const Cover = ({ show, title = '', className = '' }: { show?: Show; title?: string; className?: string }) => (
  <span className={`cover square ${className}`} style={colour(show)} aria-hidden>{show?.cover ? <Picture photo={show.cover} /> : <Tape title={show?.title ?? title} />}</span>
);
/** The same for one only found so far. */
const FoundCover = ({ show }: { show?: FoundShow }) => {
  const [lost, lose] = useState(false);
  return <span className="cover square" style={colour()} aria-hidden>{show?.art && !lost ? <img src={artAt(show.art, 200)} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => lose(true)} /> : <Tape title={show?.title ?? ''} />}</span>;
};

/* ---------- the radio ---------- */

/** What was heard this week, a bar for each day on the lit scale, and the needle on today. */
function Radio({ list }: { list: Episode[] }) {
  const today = useToday();
  const week = weekDays(today, useStore((s) => s.settings.weekStart));
  const heard = week.map((d) => readBetween(list, d, d));
  const total = heard.reduce((a, b) => a + b, 0);
  const most = Math.max(...heard);
  const year = yearOf(today);
  const ofYear = heardIn(list, year);
  const said = week.map((d, i) => heard[i] && `${DAYS[weekday(d)]} ${fmtLength(heard[i])}`).filter(Boolean).join('، ');
  return (
    <div className="radio-line">
      <figure className="radio" data-on={total > 0 || undefined}>
        <div className="cloth" aria-hidden />
        <div className="dial" role="img" aria-label={total ? `سمعت هالأسبوع: ${said}` : 'ما سمعت شي هالأسبوع لسا'}>
          {week.map((d, i) => (
            <span key={d} className={d === today ? 'now' : ''} title={d > today ? undefined : `${fmtDay(d)}: ${heard[i] ? fmtLength(heard[i]) : 'ولا شي'}`} style={{ '--p': heard[i] / Math.max(most, 60) } as CSSProperties}>
              {/* the longest day says how long, and the needle's own day */}
              <i className={heard[i] ? 'on' : ''}>{heard[i] > 0 && (heard[i] === most || d === today) && <b>{clock(heard[i])}</b>}</i>
              <small>{DAYS_SHORT[weekday(d)]}</small>
            </span>
          ))}
        </div>
      </figure>
      <p className="shelf-say radio-say">
        <span>{total ? <>سمعت <b>{heardFor(total)}</b> هالأسبوع</> : 'الراديو بيضوي بس تسجّل أول حلقة هالأسبوع.'}</span>
        {ofYear.length > 0 && <span>{episodes(ofYear.length)} بـ {num(year)}، {heardFor(readBetween(list, `${year}-01-01`, `${year}-12-31`))}</span>}
      </p>
    </div>
  );
}

/* ---------- how far it is ---------- */

const finish = (e: Episode, today: ISO) => { side.undoable(`سمعت «${e.title}»`, () => hearIt(e.id, today)); knock(); };

/** The minute it was left at: pulled along the scale, or written as the player says it. */
function Scrub({ e, brief }: { e: Episode; brief?: boolean }) {
  const today = useToday();
  const at = minuteOf(e);
  const [pull, setPull] = useState<number | null>(null);
  const [text, setText] = useState<string | null>(null);
  const bar = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const typed = text === null ? null : toClock(text, e.minutes);
  const shown = pull ?? typed ?? at;
  const save = (min: number | null) => {
    setPull(null);
    setText(null);
    if (min === null || min === at) return;
    if (e.minutes && min >= e.minutes) { finish(e, today); return; }
    const now = readOn(reached(e, min, today), today);
    side.undoable(`وقفت عند ${clock(min)}${now > 0 ? `، سمعت ${fmtLength(now)} اليوم` : ''}`, () => reach(e.id, min));
  };
  const keep = useRef(save);
  keep.current = save;
  // The browser says «change» once the finger lets go; React's own onChange speaks all along the way.
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    // A finger that came down here only to turn the page has moved it on the way: the browser takes that finger over
    // to scroll, and what it did here does not count.
    let scrolled = false;
    const down = () => { scrolled = false; };
    const taken = () => { scrolled = true; setPull(null); };
    const letGo = () => { if (scrolled) setPull(null); else keep.current(Number(el.value)); };
    const all = [['pointerdown', down], ['pointercancel', taken], ['change', letGo]] as const;
    for (const [name, f] of all) el.addEventListener(name, f);
    return () => { for (const [name, f] of all) el.removeEventListener(name, f); };
  }, [e.minutes, brief]);
  return (
    <div className="scrub">
      {e.minutes ? (
        <input
          ref={bar} type="range" min={0} max={e.minutes} step={1} value={shown} aria-label={`وين وقفت بـ «${e.title}»`} aria-valuetext={`${clock(shown)} من ${clock(e.minutes)}`}
          style={{ '--at': shown / e.minutes } as CSSProperties} onChange={(x) => setPull(Number(x.target.value))} onPointerUp={(x) => x.currentTarget.blur()}
        />
      ) : null}
      {brief ? <p>{shown || e.minutes ? <>وقفت عند <b>{clock(shown)}</b>{e.minutes ? ` من ${clock(e.minutes)}` : ''}</> : 'لسا بأولها'}</p> : (
        <form onSubmit={(x) => { x.preventDefault(); field.current?.blur(); }}>
          <label>
            <span>وقفت عند</span>
            <input
              ref={field} className="input" inputMode="decimal" enterKeyHint="done" autoComplete="off" value={text ?? (shown ? clock(shown) : '')} placeholder={num(0)} aria-label={`وقفت بـ «${e.title}» عند الدقيقة`}
              onFocus={(x) => x.target.select()} onChange={(x) => setText(x.target.value)} onBlur={() => { if (text !== null) save(typed); }} onKeyDown={(x) => { if (x.key === 'Escape') { x.stopPropagation(); setText(null); } }}
            />
            <span>{e.minutes ? `من ${clock(e.minutes)}` : 'دقيقة'}</span>
          </label>
          {typed !== null && typed !== at
            ? <button className="btn small" onPointerDown={(x) => x.preventDefault()}>احفظ</button>
            : <button type="button" className="btn small quiet" onClick={() => finish(e, today)}><Check aria-hidden />خلصتها</button>}
        </form>
      )}
    </div>
  );
}

/** Opens it where it is listened to; on YouTube at the very minute it was left. */
const OpenIt = ({ e, onOpen, children, className = 'icon-btn solid' }: { e: Episode; onOpen?: () => void; children?: ReactNode; className?: string }) =>
  (e.link ? <a className={className} href={linkAt(e.link, e.state === 'now' ? minuteOf(e) : 0)} target="_blank" rel="noopener noreferrer" onClick={onOpen} aria-label={`افتح «${e.title}» بـ ${placeOf(e.link)}`} title={`افتحها بـ ${placeOf(e.link)}`}><Play aria-hidden />{children}</a> : null);

function Playing({ e, show, brief }: { e: Episode; show?: Show; brief?: boolean }) {
  const today = useToday();
  const last = lastRead(e);
  return (
    <li className="card playing" style={colour(show)}>
      <Link to={pageOfEpisode(e.id)} state="list" tabIndex={-1} aria-hidden><Cover show={show} title={e.title} /></Link>
      <Link to={pageOfEpisode(e.id)} state="list"><strong dir="auto">{e.title}</strong><small>{[show?.title, !brief && last && last !== today && `آخر مرة ${fmtNear(last, today)}`].filter(Boolean).join('، ')}</small></Link>
      <OpenIt e={e} />
      <Scrub key={minuteOf(e)} e={e} brief={brief} />
    </li>
  );
}

/** On the page of today: the one left in the middle, to go on with. */
export function ListeningNow() {
  const { shows, episodes: all } = useLive();
  const now = all.filter((e) => e.state === 'now').sort(byLastHeard);
  if (!now.length) return null;
  return (
    <section className="group">
      <h2><Link to="/podcasts">عم اسمع</Link></h2>
      <ul className="listening brief">{now.slice(0, 2).map((e) => <Playing key={e.id} e={e} show={shows.find((s) => s.id === e.showId)} brief />)}</ul>
    </section>
  );
}

/* ---------- rows ---------- */

const Meta = ({ parts }: { parts: (string | false | undefined | 0)[] }) => { const said = parts.filter(Boolean) as string[]; return said.length ? <span className="row-meta">{said.map((x) => <span key={x}>{x}</span>)}</span> : null; };

function Waiting({ e, show, grip }: { e: Episode; show?: Show; grip?: Grip }) {
  const wide = useMedia(WIDE);
  const today = useToday();
  const at = minuteOf(e);
  const begin = () => side.undoable(`عم تسمع «${e.title}»`, () => reopenIt(e.id, 'now'));
  return (
    <li ref={grip?.ref} className={`row pod-row ${grip?.className ?? ''}`} style={{ ...colour(show), ...grip?.style }} {...grip?.on}>
      {wide && grip && <Handle grip={grip} label={e.title} />}
      <Tick on={false} label={`سمعت: ${e.title}`} onToggle={() => finish(e, today)} />
      <Link className="row-body" to={pageOfEpisode(e.id)} state="list"><Cover show={show} title={e.title} /><span><span className="row-title" dir="auto">{e.title}</span><Meta parts={[show?.title, at > 0 ? `وقفت عند ${clock(at)}` : e.minutes && fmtLength(e.minutes)]} /></span></Link>
      {e.link ? <OpenIt e={e} onOpen={begin} className="icon-btn" /> : <button className="btn small quiet" onClick={begin}>بلّش</button>}
    </li>
  );
}
const MovingWaiting = (p: { e: Episode; show?: Show }) => <Waiting {...p} grip={useGrip(p.e.id)} />;

function Heard({ e, show, alone }: { e: Episode; show?: Show; /** Under its own show, which need not be said. */ alone?: boolean }) {
  const today = useToday();
  return (
    <li className="row pod-row">
      <Link className="row-body" to={pageOfEpisode(e.id)} state="list">
        {!alone && <Cover show={show} title={e.title} />}
        <span><span className="row-title" dir="auto">{e.title}</span><Meta parts={[!alone && show?.title, e.heard ? fmtNear(e.heard, today) : 'من زمان', e.minutes && fmtLength(e.minutes)]} /></span>
      </Link>
      {e.stars ? <Stars value={e.stars} /> : null}
    </li>
  );
}

/** One the catalogue told of: already here it says so, otherwise one tap keeps it for later. */
function FoundRow({ f, mine, named, onPick }: { f: FoundEpisode; mine: Episode[]; named?: boolean; onPick: (f: FoundEpisode) => void }) {
  const today = useToday();
  const here = mine.find((e) => e.id === f.id);
  return (
    <li className="row pod-row">
      <button type="button" className="row-body" onClick={() => onPick(f)}>
        <span><span className="row-title" dir="auto">{f.title}</span><Meta parts={[named && f.show?.title, f.out && fmtNear(f.out, today), f.minutes && fmtLength(f.minutes)]} /></span>
      </button>
      {here ? <span className="here">{here.state === 'done' && <Check aria-hidden />}{here.state === 'done' ? 'سمعتها' : here.state === 'now' ? 'عم تسمعها' : 'بالقائمة'}</span>
        : <button type="button" className="btn small quiet" aria-label={`خليها لبعدين: ${f.title}`} onClick={() => toast('انضافت لبعدين', addEpisode(f, (e) => ({ ...e, state: 'next' })))}>لبعدين</button>}
    </li>
  );
}

/* ---------- what the catalogue has ---------- */

const FRESH = 60 * 60_000;
const heardOf = new Map<string, { at: number; finds: Finds }>();
/** The latest episodes of some shows, kept for an hour. */
function useCatalogue(ids: string[], limit: number): { finds: Finds | null; state: 'busy' | 'fail' | 'ready'; again: () => void } {
  const key = `${[...ids].sort().join()}:${limit}`;
  const [, turn] = useState(0);
  const [failed, fail] = useState('');
  const [last, keep] = useState<Finds | null>(null); // stays in sight while more of the same is on its way
  const got = heardOf.get(key);
  const finds = got && Date.now() - got.at < FRESH ? got.finds : null;
  const again = useCallback(() => { fail(''); turn((n) => n + 1); }, []);
  useEffect(() => {
    if (finds) { keep(finds); return; }
    if (!ids.length || failed === key) return;
    const c = new AbortController();
    const late = setTimeout(() => c.abort('late'), 20_000);
    episodesOf(ids, limit, c.signal).then((f) => { heardOf.set(key, { at: Date.now(), finds: f }); turn((n) => n + 1); }, () => { if (!c.signal.aborted || c.signal.reason === 'late') fail(key); }).finally(() => clearTimeout(late));
    return () => c.abort();
  }, [key, finds, failed]); // eslint-disable-line react-hooks/exhaustive-deps -- the key says which shows and how many
  return { finds: finds ?? last, state: finds ? 'ready' : failed === key ? 'fail' : 'busy', again };
}

/** The episodes of one show as the catalogue lists them, the newest first. */
function Feed({ show, mine, onPick }: { show: string; mine: Episode[]; onPick: (f: FoundEpisode) => void }) {
  const [all, setAll] = useState(false);
  const [q, setQ] = useState('');
  const { finds, state, again } = useCatalogue([show], all || q ? 200 : 25);
  if (state === 'fail') return <p className="muted">ما وصلنا لحلقاته. تأكد من النت و<button type="button" className="link small" onClick={again}>جرّب كمان مرة</button></p>;
  if (!finds) return <p className="muted" role="status">عم نجيب حلقاته…</p>;
  const words = fold(q).split(/\s+/).filter(Boolean);
  const list = finds.episodes.filter((f) => words.every((w) => fold(f.title).includes(w)));
  return (
    <div className="feed">
      {(finds.episodes.length > 9 || q) && <input className="input" type="search" value={q} placeholder="دوّر بين حلقاته…" aria-label="دوّر بين حلقاته" onChange={(e) => setQ(e.target.value)} />}
      {list.length ? <ul className="card">{list.map((f) => <FoundRow key={f.id} f={f} mine={mine} onPick={onPick} />)}</ul> : <p className="muted" role="status">{state === 'busy' ? 'عم ندوّر بالأقدم…' : q ? 'ما في حلقة بهالاسم بآخر ٢٠٠.' : 'ما في حلقات هلق.'}</p>}
      {!all && !q && finds.episodes.length >= 25 && <button type="button" className="btn quiet" onClick={() => setAll(true)}>الأقدم</button>}
    </div>
  );
}

/** Out in the last two weeks, from the shows followed, and not here yet. */
function News({ shows, mine }: { shows: Show[]; mine: Episode[] }) {
  const today = useToday();
  const [all, setAll] = useState(false);
  const { finds } = useCatalogue(shows.filter((s) => !s.quiet && fromApple(s.id)).map((s) => s.id), 5);
  const from = addDays(today, -14);
  const list = (finds?.episodes ?? []).filter((f) => f.out && f.out > from && !mine.some((e) => e.id === f.id) && shows.some((s) => !s.quiet && s.id === f.show?.id)).sort((a, b) => b.out!.localeCompare(a.out!));
  if (!list.length) return null;
  return (
    <section className="group">
      <h2>نزل جديد <span>{num(list.length)}</span></h2>
      <ul className="card">{(all ? list : list.slice(0, 3)).map((f) => <FoundRow key={f.id} f={f} mine={mine} named onPick={(found) => openSheet({ type: 'new-episode', found })} />)}</ul>
      {!all && list.length > 3 && <button className="btn quiet more" onClick={() => setAll(true)}>كلهن</button>}
    </section>
  );
}

/* ---------- all of it ---------- */

const SOME = 8;

export function PodcastsPage() {
  const { shows, episodes: list, ready } = useLive();
  const every = usePodcasts();
  const today = useToday();
  const wide = useMedia(WIDE);
  const [whole, setWhole] = useState(false);
  useCovers();
  if (!ready) return <Head title="بودكاست" />;
  const showOfIt = (e?: Episode) => shows.find((s) => s.id === e?.showId);
  const now = list.filter((e) => e.state === 'now').sort(byLastHeard);
  const next = inOrder(list.filter((e) => e.state === 'next'));
  const heard = heardOnes(list);
  const of = (id: string) => next.find((e) => e.id === id);
  // A show thrown away stands for its episodes too.
  const goneShows = every.shows.filter((s) => s.gone);
  const gone = every.episodes.filter((e) => e.gone && !goneShows.some((s) => s.id === e.showId));
  return (
    <>
      <Top className="wall-podcasts">
        <div className="top-line">
          <div><h1>بودكاست</h1></div>
          {wide && <button className="btn quiet" onClick={() => openSheet({ type: 'new-episode' })}><Plus aria-hidden />ضيف حلقة</button>}
        </div>
        <Radio list={list} />
      </Top>
      {!list.length && !shows.length && (
        <Empty title="شو عم تسمع هالفترة؟">
          اكتب اسم الحلقة أو البرنامج، أو الصق رابطها من يوتيوب أو سبوتيفاي، وغلافها ومدتها بيجوا لحالهن.
          <button className="btn" onClick={() => openSheet({ type: 'new-episode' })}><Plus aria-hidden />ضيف حلقة</button>
        </Empty>
      )}
      {now.length > 0 && <section className="group"><h2>عم اسمع</h2><ul className="listening">{now.map((e) => <Playing key={e.id} e={e} show={showOfIt(e)} />)}</ul></section>}
      {(list.length > 0 || shows.length > 0) && (
        <section className="group">
          <h2>بدي اسمعها {next.length > 0 && <span>{num(next.length)}</span>}<button className="btn small quiet" onClick={() => openSheet({ type: 'new-episode', state: 'next' })}><Plus aria-hidden />حلقة</button></h2>
          {next.length ? (
            <Sorter lists={{ next: next.map((e) => e.id) }} onDrop={(_, __, ids) => arrangeEpisodes(ids)} lift={(id) => { const e = of(id); return e && <ul className="card"><Waiting e={e} show={showOfIt(e)} /></ul>; }}>
              <ul className="card"><Sorted list="next">{(id) => { const e = of(id); return e && <MovingWaiting key={id} e={e} show={showOfIt(e)} />; }}</Sorted></ul>
            </Sorter>
          ) : <p className="muted reading-none">حدا نصحك بحلقة؟ خليها هون لوقتها.</p>}
          {!wide && next.length > 1 && <SortHint what="أي حلقة" />}
        </section>
      )}
      <News shows={shows} mine={every.episodes} />
      {shows.length > 0 && (
        <section className="group">
          <h2>برامجي <span>{num(shows.length)}</span></h2>
          <ul className="shows">{[...shows].sort((a, b) => a.title.localeCompare(b.title, 'ar')).map((s) => {
            const n = heard.filter((e) => e.showId === s.id).length;
            return <li key={s.id}><Link to={pageOfShow(s.id)} state="list"><Cover show={s} /><strong dir="auto">{s.title}</strong>{n > 0 && <small>{episodes(n)}</small>}</Link></li>;
          })}</ul>
        </section>
      )}
      {heard.length > 0 && (
        <section className="group">
          <h2>سمعتها <span>{num(heard.length)}</span></h2>
          <HeardList list={whole ? heard : heard.slice(0, SOME)} today={today} row={(e) => <Heard key={e.id} e={e} show={showOfIt(e)} />} />
          {!whole && heard.length > SOME && <button className="btn quiet more" onClick={() => setWhole(true)}>كلهن</button>}
        </section>
      )}
      {gone.length + goneShows.length > 0 && (
        <Folded title="المحذوفة" n={gone.length + goneShows.length}>
          <ul className="card">
            {goneShows.map((s) => <li key={s.id} className="row"><span className="row-body"><span className="row-title" dir="auto">{s.title}</span><Meta parts={['برنامج مع حلقاته']} /></span><button className="btn small quiet" onClick={() => setShow(s.id, { gone: undefined })}><ArchiveRestore aria-hidden />رجّعه</button></li>)}
            {gone.map((e) => <li key={e.id} className="row"><span className="row-body"><span className="row-title" dir="auto">{e.title}</span></span><button className="btn small quiet" onClick={() => setEpisode(e.id, { gone: undefined })}><ArchiveRestore aria-hidden />رجّعها</button></li>)}
          </ul>
          <p className="muted">بتنمسح لحالها بعد {num(KEEP)} يوم من حذفها.</p>
        </Folded>
      )}
    </>
  );
}

/** By the month they were heard in, when there is more than one. */
function HeardList({ list, today, row }: { list: Episode[]; today: ISO; row: (e: Episode) => ReactNode }) {
  const months = [...new Set(list.map((e) => e.heard?.slice(0, 7) ?? ''))];
  return <>{months.map((m) => (
    <div key={m} className="heard-month">
      {months.length > 1 && <h3>{!m ? 'من زمان' : `${MONTHS[monthOf(`${m}-01`)]}${m.slice(0, 4) === today.slice(0, 4) ? '' : ` ${num(m.slice(0, 4))}`}`}</h3>}
      <ul className="card">{list.filter((e) => (e.heard?.slice(0, 7) ?? '') === m).map(row)}</ul>
    </div>
  ))}</>;
}

/* ---------- a new one ---------- */

type Draft = FoundEpisode & { /** Written by hand, whole or in part. */ own?: boolean };

export function NewEpisodeSheet({ state: first = 'done', show: from, found, onClose }: { state?: Episode['state']; show?: string; found?: FoundEpisode; onClose: () => void }) {
  const today = useToday();
  const go = useNavigate();
  const { shows } = useLive();
  const mine = usePodcasts((s) => s.episodes);
  const start = shows.find((s) => s.id === from);
  const [draft, setDraft] = useState<Draft | null>(found ?? null);
  const [show, browse] = useState<FoundShow | null>(start && fromApple(start.id) ? start : null);
  const [q, setQ] = useState('');
  const [finds, setFinds] = useState<Finds | 'busy' | 'none' | 'fail' | null>(null);
  const [state, setState] = useState(first);
  const [when, setWhen] = useState<'today' | 'before' | 'ago'>('today');
  const [at, setAt] = useState('');
  const [name, setName] = useState(''); // of the show, when it is written by hand
  const [length, setLength] = useState('');
  const [missing, setMissing] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const title = useRef<HTMLInputElement>(null);
  const going = useRef<AbortController | null>(null);
  useEffect(() => () => going.current?.abort(), []);
  // Each step starts at its top, with the first thing to write in under the hand.
  const step = draft ? 'draft' : show ? 'show' : 'search';
  useEffect(() => {
    const box = document.querySelector('dialog[open].sheet');
    box?.querySelector('.sheet-body')?.scrollTo(0, 0);
    if (step === 'search') field.current?.focus();
    else if (step === 'draft' && draft?.own) title.current?.focus();
    else box?.querySelector('h2')?.focus();
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  const byHand = (more: Partial<Draft> = {}) => { setName((x) => x || (start?.title ?? '')); setDraft({ id: crypto.randomUUID(), title: '', ...more, own: true }); };
  const look = async (words: string) => {
    if (!words.trim()) { field.current?.focus(); return; }
    going.current?.abort();
    const c = (going.current = new AbortController());
    const late = setTimeout(() => c.abort('late'), 20_000);
    const link = linkIn(words);
    setFinds('busy');
    try {
      if (link) {
        const got = await fromLink(link, c.signal);
        setFinds(null);
        if ('show' in got) browse(got.show);
        else if (mine.some((e) => e.id === got.episode.id && !e.gone)) open(got.episode.id);
        else if (got.episode.title && got.episode.show) setDraft(got.episode);
        else byHand(got.episode);
      } else {
        const got = await findPodcasts(words.trim(), c.signal);
        setFinds(got.shows.length + got.episodes.length ? got : 'none');
      }
    } catch {
      if (c.signal.aborted && c.signal.reason !== 'late') return;
      // The link itself is good even when what is behind it could not be asked.
      if (link) { setFinds(null); byHand({ link }); toast('ما قدرنا نجيب اسمها من الرابط، اكتبه إنت.'); } else setFinds('fail');
    } finally {
      clearTimeout(late);
    }
  };
  const open = (id: string) => { onClose(); go(pageOfEpisode(id)); };
  const pick = (f: FoundEpisode) => { if (mine.some((e) => e.id === f.id && !e.gone)) open(f.id); else setDraft({ ...f, show: f.show ?? show ?? undefined }); };
  const known = shows.find((s) => s.id === draft?.show?.id);
  const minutes = draft?.own ? toClock(length) || undefined : draft?.minutes;

  const add = (close: () => void) => {
    if (!draft) return;
    if (!draft.title.trim()) { setMissing(true); title.current?.focus(); return; }
    const typed = name.trim();
    const own: FoundShow | undefined = typed ? shows.find((s) => fold(s.title) === fold(typed)) ?? { id: crypto.randomUUID(), title: typed } : undefined;
    const full: FoundEpisode = { ...draft, title: draft.title.trim(), minutes, show: draft.own ? own : draft.show };
    const minute = toClock(at, minutes) ?? 0;
    const undo = addEpisode(full, (e) => (state === 'done' ? hear(e, when === 'today' ? today : when === 'before' ? addDays(today, -1) : undefined) : state === 'now' ? (minute ? reached(e, minute, today) : { ...e, state }) : { ...e, state }));
    toast(state === 'done' ? `سمعت «${full.title}»` : `انضافت «${full.title}»`, undo);
    knock();
    close();
  };

  return (
    <Sheet title="حلقة جديدة" onClose={onClose} footer={draft ? (close) => <button className="btn" onClick={() => add(close)}>ضيف الحلقة</button> : undefined}>
      {draft ? (
        <>
          {!found && <Back onClick={() => { setDraft(null); setMissing(false); }}>{show ? show.title : 'رجوع للبحث'}</Back>}
          {draft.own ? (
            <form onSubmit={(e) => { e.preventDefault(); e.currentTarget.closest('dialog')?.querySelector<HTMLButtonElement>('.sheet-in > footer .btn')?.click(); }} className="by-hand">
              <Field label="اسم الحلقة"><input ref={title} className="input" value={draft.title} maxLength={300} aria-invalid={missing || undefined} aria-describedby={missing ? 'no-title' : undefined} enterKeyHint="done" onChange={(e) => { setDraft({ ...draft, title: e.target.value }); setMissing(false); }} /></Field>
              {missing && <p id="no-title" className="late" role="alert">اكتب اسم الحلقة أول.</p>}
              <Field label="من أي برنامج؟ (إذا بدك)"><input className="input" list="my-shows" value={name} maxLength={200} enterKeyHint="done" onChange={(e) => setName(e.target.value)} /></Field>
              <datalist id="my-shows">{shows.map((s) => <option key={s.id} value={s.title} />)}</datalist>
              <Field label="كم دقيقة؟ (إذا بدك)"><input className="input few" inputMode="decimal" value={length} maxLength={8} placeholder={num('1:20')} enterKeyHint="done" onChange={(e) => setLength(e.target.value)} /></Field>
              <button hidden />
            </form>
          ) : (
            <div className="found-one">
              {known ? <Cover show={known} /> : <FoundCover show={draft.show} />}
              <div><strong dir="auto">{draft.title}</strong><small>{[draft.show?.title, minutes && fmtLength(minutes)].filter(Boolean).join('، ')}</small></div>
            </div>
          )}
          <Field label="شو وضعها؟" group><Choice label="شو وضعها؟" value={state} options={STATES} onChange={setState} /></Field>
          {state === 'done' && <Field label="إيمتى سمعتها؟" group><Choice label="إيمتى سمعتها؟" value={when} options={[['today', 'اليوم'], ['before', 'مبارح'], ['ago', 'من زمان']]} onChange={setWhen} />{when === 'ago' && <p className="muted">بتنكتب مع يلي سمعتها، وما بتنحسب من هالأسبوع.</p>}</Field>}
          {state === 'now' && <Field label={`وين وقفت؟${minutes ? ` (مدتها ${clock(minutes)})` : ''}`}><input className="input few" inputMode="decimal" value={at} maxLength={8} placeholder={num('0:45')} enterKeyHint="done" onChange={(e) => setAt(e.target.value)} /></Field>}
        </>
      ) : show ? (
        <>
          <Back onClick={() => browse(null)}>رجوع للبحث</Back>
          <div className="found-one">
            {shows.some((s) => s.id === show.id) ? <Cover show={shows.find((s) => s.id === show.id)} /> : <FoundCover show={show} />}
            <div><strong dir="auto">{show.title}</strong><small>{show.by}</small>
              {!shows.some((s) => s.id === show.id) && <button type="button" className="btn small quiet" onClick={() => toast(`«${show.title}» صار من برامجك`, addShow(show))}><Plus aria-hidden />ضيفه لبرامجي</button>}
            </div>
          </div>
          <Feed show={show.id} mine={mine} onPick={pick} />
        </>
      ) : (
        <>
          <form className="hunt" role="search" onSubmit={(e: FormEvent) => { e.preventDefault(); void look(q); }}>
            <input
              ref={field} className="input" value={q} maxLength={2000} enterKeyHint="search" autoComplete="off" placeholder="اسمها، أو برنامجها، أو رابطها" aria-label="اسم الحلقة أو البرنامج، أو رابطها"
              onChange={(e) => setQ(e.target.value)}
              // A link says all there is to say, so nobody has to press for it.
              onPaste={(e) => { const t = e.clipboardData.getData('text'); if (linkIn(t)) { e.preventDefault(); setQ(t); void look(t); } }}
            />
            <button className="btn" disabled={finds === 'busy'}>دوّر</button>
          </form>
          <div role="status">
            {finds === 'busy' && <p className="muted">عم ندوّر…</p>}
            {finds === 'none' && <p className="muted"><SearchX aria-hidden /> ما لقيناها. جرّب كلمة من اسمها، أو الصق رابطها.</p>}
            {finds === 'fail' && <p className="muted">ما وصلنا للكتالوج. تأكد من النت وجرّب كمان مرة، أو اكتبها بإيدك.</p>}
          </div>
          {finds && typeof finds === 'object' ? (
            <>
              {finds.shows.length > 0 && <Field label="برامج" group><ul className="shows few">{finds.shows.map((s) => <li key={s.id}><button type="button" onClick={() => browse(s)}><FoundCover show={s} /><strong dir="auto">{s.title}</strong></button></li>)}</ul></Field>}
              {finds.episodes.length > 0 && <Field label="حلقات" group><ul className="card">{finds.episodes.map((f) => <FoundRow key={f.id} f={f} mine={mine} named onPick={pick} />)}</ul></Field>}
              <p className="muted">من كتالوج Apple. بينبعت له الكلام يلي بتكتبه هون بس.</p>
            </>
          ) : !finds && shows.some((s) => fromApple(s.id)) && (
            <Field label="أو من برامجك" group><ul className="shows few">{shows.filter((s) => fromApple(s.id)).map((s) => <li key={s.id}><button type="button" onClick={() => browse(s)}><Cover show={s} /><strong dir="auto">{s.title}</strong></button></li>)}</ul></Field>
          )}
          <button type="button" className="link small" onClick={() => byHand({ title: linkIn(q) ? '' : q.trim() })}>اكتبها بإيدك</button>
        </>
      )}
    </Sheet>
  );
}
const Back = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => <button type="button" className="link small step-back" onClick={onClick}><ArrowRight aria-hidden />{children}</button>;

/* ---------- one show ---------- */

const useBack = () => { const go = useNavigate(); const from: unknown = useLocation().state; return () => (from === 'list' ? go(-1) : go('/podcasts', { replace: true })); };
const Lost = ({ what, back }: { what: string; back: string }) => <><Head title="بودكاست" back="/podcasts" /><Empty title={what}><Link className="link" to="/podcasts">{back}</Link></Empty></>;

/** The heading of a page here: the way back, the name to be written over, and the bin. */
function Title({ value, label, onSave, onDrop, drop }: { value: string; label: string; onSave: (t: string) => void; onDrop: () => void; drop: string }) {
  const wide = useMedia(WIDE);
  const back = useBack();
  return (
    <Top>
      {wide && <nav className="crumbs"><Link to="/podcasts">بودكاست</Link></nav>}
      <div className="top-line">
        {!wide && <button className="icon-btn" onClick={back} aria-label="رجاع للبودكاست"><ChevronRight /></button>}
        <h1 className="sr">{value}</h1>
        <AutoText className="page-title" value={value} required maxLength={300} aria-label={label} onSave={onSave} />
        <button className="icon-btn" aria-label={drop} title={drop} onClick={() => { onDrop(); back(); }}><Trash2 /></button>
      </div>
    </Top>
  );
}

export function ShowPage() {
  const { id = '' } = useParams();
  const today = useToday();
  const { shows, episodes: list, ready } = useLive();
  const every = usePodcasts((s) => s.episodes);
  useCovers();
  const s = shows.find((x) => x.id === id);
  if (!ready) return <Head title="بودكاست" />;
  if (!s) return <Lost what="هالبرنامج مو موجود." back="رجاع للبودكاست" />;
  const its = list.filter((e) => e.showId === id);
  const heard = heardOnes(its);
  const open = its.filter((e) => e.state !== 'done').sort((a, b) => Number(b.state === 'now') - Number(a.state === 'now') || a.order - b.order);
  const minutes = readBetween(heard, '0000-01-01', '9999-12-31');
  const apple = fromApple(id);
  return (
    <div className="book show" style={colour(s)}>
      <Title value={s.title} label="اسم البرنامج" drop="احذف البرنامج وحلقاته" onSave={(title) => setShow(id, { title })} onDrop={() => side.undoable(its.length ? 'انحذف البرنامج مع حلقاته' : 'انحذف البرنامج', () => setShow(id, { gone: today }))} />
      <div className="project-page">
        <section>
          <div className="card show-head">
            <PicturePick has={!!s.cover} onChange={(cover?: Photo) => setShow(id, { cover, art: undefined })}><Cover show={s} /></PicturePick>
            <div>
              {s.by && <p className="muted" dir="auto">{s.by}</p>}
              <p>{heard.length ? <>سمعت منه <b>{episodes(heard.length)}</b>{minutes > 0 && `، ${heardFor(minutes)}`}.</> : 'لسا ما سمعت منه شي.'}</p>
              {apple && <button className="switch" role="switch" aria-checked={!s.quiet} onClick={() => setShow(id, { quiet: s.quiet ? undefined : true })}><span>فرجيني الجديد منه</span><i aria-hidden /></button>}
            </div>
          </div>
          {open.length > 0 && <section className="group"><h2>لسا ما خلّصتها</h2><ul className="card">{open.map((e) => <Waiting key={e.id} e={e} show={s} />)}</ul></section>}
          {apple && <section className="group"><h2>حلقاته</h2><Feed show={id} mine={every} onPick={(found) => openSheet({ type: 'new-episode', found: { ...found, show: { id, title: s.title } } })} /></section>}
          {!apple && <button className="btn quiet more" onClick={() => openSheet({ type: 'new-episode', show: id })}><Plus aria-hidden />ضيف حلقة منه</button>}
        </section>
        <aside>
          {heard.length > 0 ? <section><h2>يلي سمعتها منه</h2><ul className="card">{heard.map((e) => <Heard key={e.id} e={e} alone />)}</ul></section> : <p className="muted">الحلقات يلي بتسمعها منه بتتجمّع هون.</p>}
        </aside>
      </div>
    </div>
  );
}

/* ---------- one episode ---------- */

/** What was said and is worth going back to, each at its minute. */
function Moments({ e }: { e: Episode }) {
  const list = [...(e.lines ?? [])].sort((a, b) => (a.at ?? 1e6) - (b.at ?? 1e6));
  const [text, setText] = useState('');
  const [at, setAt] = useState('');
  const keep = (next: Moment[]) => setEpisode(e.id, { lines: next.length ? next : undefined });
  const add = (x: FormEvent) => {
    x.preventDefault();
    if (!text.trim()) return;
    keep([...list, { id: crypto.randomUUID(), text: text.trim(), at: toClock(at, e.minutes) || undefined }]);
    setText('');
    setAt('');
  };
  return (
    <section className="group lines-group">
      <h2>لحظات عجبتني {list.length > 0 && <span>{num(list.length)}</span>}</h2>
      {list.length > 0 && <ul className="book-lines">{list.map((m) => (
        <li key={m.id}>
          <AutoText value={m.text} required aria-label="اللحظة" onSave={(t) => keep(list.map((x) => (x.id === m.id ? { ...x, text: t } : x)))} />
          <footer>
            {m.at && (e.link ? <a className="at" href={linkAt(e.link, m.at)} target="_blank" rel="noopener noreferrer" aria-label={`اسمعها عند ${clock(m.at)}`}><Play aria-hidden />{clock(m.at)}</a> : <span>عند {clock(m.at)}</span>)}
            <button className="icon-btn" aria-label={`احذف اللحظة: ${m.text.slice(0, 40)}`} onClick={() => side.undoable('انحذفت اللحظة', () => keep(list.filter((x) => x.id !== m.id)))}><Trash2 /></button>
          </footer>
        </li>
      ))}</ul>}
      <form className="card new-line" onSubmit={add}>
        <textarea className="auto" rows={1} maxLength={3000} value={text} placeholder="فكرة أو جملة ما بدك تنساها…" aria-label="لحظة جديدة" onChange={(x) => setText(x.target.value)} onKeyDown={(x) => { if (x.key === 'Enter' && x.ctrlKey) add(x); }} />
        {text.trim() && <div><label>عند الدقيقة <input className="input few" inputMode="decimal" value={at} maxLength={8} placeholder={minuteOf(e) && e.state === 'now' ? clock(minuteOf(e)) : ''} onChange={(x) => setAt(x.target.value)} /></label><button className="btn small">ضيفها</button></div>}
      </form>
    </section>
  );
}

export function EpisodePage() {
  const { id = '' } = useParams();
  const today = useToday();
  const { shows, episodes: list, ready } = useLive();
  const [bad, setBad] = useState(false);
  useCovers();
  const e = list.find((x) => x.id === id);
  if (!ready) return <Head title="بودكاست" />;
  if (!e) return <Lost what="هالحلقة مو موجودة." back="رجاع للبودكاست" />;
  const show = shows.find((s) => s.id === e.showId);
  const set = (c: Partial<Episode>) => setEpisode(id, c);
  const at = minuteOf(e);
  const move = (state: Episode['state']) => {
    if (state === e.state) return;
    if (state === 'done') finish(e, today);
    else side.undoable(`«${e.title}»: ${STATES.find(([s]) => s === state)![1]}`, () => reopenIt(id, state));
  };
  return (
    <div className="book episode" style={colour(show)}>
      <Title value={e.title} label="اسم الحلقة" drop="احذف الحلقة" onSave={(title) => set({ title })} onDrop={() => side.undoable('انحذفت الحلقة', () => set({ gone: today }))} />
      <div className="project-page">
        <section>
          <div className="card show-head">
            {show ? <Link to={pageOfShow(show.id)} aria-label={show.title}><Cover show={show} /></Link> : <Cover title={e.title} />}
            <div>
              {show && <Link className="link" to={pageOfShow(show.id)} dir="auto">{show.title}</Link>}
              {e.minutes && <p className="muted">{fmtLength(e.minutes)}</p>}
            </div>
            <div className="episode-state">
              {e.link && <OpenIt e={e} className="btn">{e.state === 'now' && at > 0 ? 'كمّلها' : 'اسمعها'} بـ {placeOf(e.link)}</OpenIt>}
              <Choice label="شو وضعها؟" value={e.state} options={STATES} onChange={move} />
              {e.state === 'now' && <Scrub key={at} e={e} />}
              {e.state === 'next' && at > 0 && <Progress ratio={e.minutes ? at / e.minutes : 0} color="var(--c)" label={`وقفت عند ${clock(at)}`} />}
              {e.state === 'done' && <StarPick value={e.stars} onChange={(stars) => set({ stars })} />}
            </div>
          </div>
          <Moments e={e} />
          <Field label="شو ضل براسك منها؟"><AutoText className="notes thoughts" value={e.thoughts ?? ''} placeholder="فكرة، رأي، سؤال…" onSave={(t) => set({ thoughts: t || undefined })} /></Field>
        </section>
        <aside>
          <Field label="البرنامج">
            <select className="input" value={e.showId ?? ''} onChange={(x) => set({ showId: x.target.value || undefined })}><option value="">بلا برنامج</option>{shows.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</select>
          </Field>
          <div className="fields">
            <Field label="كم مدتها؟"><Length key={e.minutes ?? 0} value={e.minutes} onSave={(minutes) => set({ minutes })} /></Field>
            {e.state === 'done' && <Field label="إيمتى سمعتها؟"><input className="input" type="date" max={today} value={e.heard ?? ''} onChange={(x) => hearIt(id, x.target.value || undefined)} /></Field>}
          </div>
          <Field label="رابطها">
            <input key={e.link} className="input" type="url" dir="ltr" inputMode="url" defaultValue={e.link ?? ''} placeholder="https://" aria-invalid={bad || undefined} aria-describedby={bad ? 'bad-link' : undefined}
              onBlur={(x) => { const v = x.target.value.trim(); const link = linkIn(v); setBad(!!v && !link); if (link || !v) set({ link }); }} />
          </Field>
          {bad && <p id="bad-link" className="late" role="alert">الرابط لازم يبلّش بـ https.</p>}
        </aside>
      </div>
    </div>
  );
}

/** How long it is, written as the player says it. */
function Length({ value, onSave }: { value?: number; onSave: (min?: number) => void }) {
  const [text, setText] = useState(value ? clock(value) : '');
  return <input className="input" inputMode="decimal" value={text} placeholder={num('1:20')} maxLength={8} onChange={(e) => setText(e.target.value)} onBlur={() => { const min = toClock(text) || undefined; if (min !== value) onSave(min); }} />;
}
