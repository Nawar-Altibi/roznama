import { ArchiveRestore, BookOpen, Check, ChevronDown, ChevronRight, ImagePlus, Minus, Pencil, Plus, SearchCheck, Star, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import type { Book, Line, Photo } from '../types';
import { addBook, arrangeBooks, books as side, moveBook, reach, setAim, setBook, useBooks } from '../books';
import { doneIn, endOf, farIn, inPages, KEEP, lastRead, pageOf, readBetween, readingRun, readOn, toCount, onSpine } from '../lib/books';
import { addDays, count, fmtDay, fmtNear, num, startOfWeek, yearOf } from '../lib/dates';
import { inOrder } from '../lib/notes';
import { better, coverOf, coverUrl, findBooks, type Found } from '../lib/openlibrary';
import { takeIn } from '../photos';
import { Handle, Sorted, Sorter, SortHint, useGrip, type Grip } from '../sort';
import { openSheet, toast, useStore } from '../store';
import { AutoText, Choice, Empty, Field, Head, knock, Progress, Sheet, Top, useMedia, useToday, WIDE } from '../ui';
import { Photos, Picture } from './photos';

/* Books. What is being read comes first, with the page it is on. What was finished this year stands on the kitbiyya:
   the shelves let into the wall of a Damascus room. */

const pages = (n: number) => count(n, 'صفحة وحدة', 'صفحتين', 'صفحات');
const booksOf = (n: number) => count(n, 'كتاب واحد', 'كتابين', 'كتب');
const colour = (b: Pick<Book, 'color'>) => ({ '--c': `var(--a${b.color % 6})` }) as CSSProperties;
const STATES: [Book['state'], string][] = [['now', 'عم اقرأه'], ['next', 'بدي اقرأه'], ['done', 'خلصته'], ['left', 'وقّفته']];

/** Its own cover, or one drawn in its colour. */
function Cover({ book, className = '' }: { book: Pick<Book, 'title' | 'author' | 'cover' | 'color'>; className?: string }) {
  return (
    <span className={`cover ${className}`} style={colour(book)} aria-hidden>
      {book.cover ? <Picture photo={book.cover} /> : <span className="cover-drawn"><b>{book.title}</b>{book.author && <small>{book.author}</small>}</span>}
    </span>
  );
}

/* ---------- how far it is ---------- */

const finish = (b: Book) => {
  side.undoable(`خلصت «${b.title}»`, () => moveBook(b.id, 'done'));
  knock();
  openSheet({ type: 'book-done', id: b.id });
};

/** The page it is on, to be written over with the new one. Brief, it is only that. */
function Reach({ book, brief }: { book: Book; brief?: boolean }) {
  const today = useToday();
  const at = pageOf(book);
  const [text, setText] = useState<string | null>(null);
  const typed = text === null ? null : toCount(text);
  const field = useRef<HTMLInputElement>(null);
  const save = () => {
    setText(null);
    if (typed === null || typed === at) return;
    if (book.pages && typed >= book.pages) { finish(book); return; }
    const before = readOn(book, today);
    side.undoable(`صرت بصفحة ${num(typed)}${typed > at ? `، قريت ${pages(typed - at + before)} اليوم` : ''}`, () => reach(book.id, typed));
  };
  const far = farIn(book);
  const end = endOf(book, today);
  return (
    <div className="reach">
      {far !== null && <Progress ratio={far} color="var(--c)" label={`وصلت بـ «${book.title}»`} />}
      <form onSubmit={(e) => { e.preventDefault(); field.current?.blur(); }}>
        <label>
          <span>وصلت لصفحة</span>
          <input
            ref={field} className="input" inputMode="numeric" enterKeyHint="done" autoComplete="off" value={text ?? (at ? num(at) : '')} placeholder={num(0)} aria-label={`وصلت بـ «${book.title}» لصفحة`}
            onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setText(null); } }}
          />
          {book.pages && <span>من {num(book.pages)}</span>}
        </label>
        {/* the tap on it must not first save by leaving the field */}
        {text !== null && typed !== null && typed !== at
          ? <button className="btn small" onPointerDown={(e) => e.preventDefault()}>احفظ</button>
          : !brief && <button type="button" className="btn small quiet" onClick={() => finish(book)}><Check aria-hidden />خلصته</button>}
      </form>
      {end && !brief && <p className="muted">إذا ضليت هيك بتخلصه حوالي {fmtDay(end, yearOf(end) !== yearOf(today))}.</p>}
    </div>
  );
}

/* ---------- the shelf in the wall ---------- */

function Shelf({ year }: { year: number }) {
  const { books, aims } = useBooks();
  const today = useToday();
  const done = doneIn(books, year);
  const aim = aims[year] ?? 0;
  const strip = useRef<HTMLUListElement>(null);
  // The last one put on it is in sight.
  useEffect(() => { strip.current?.lastElementChild?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [done.length]);
  const left = Math.max(0, aim - done.length);
  return (
    <>
      <div className="niche">
        <ul ref={strip} aria-label={`خلصت بـ ${num(year)}`}>
          {done.map((b) => (
            <li key={b.id} className={b.finished === today ? 'just' : ''} style={{ ...colour(b), '--w': Math.min(46, Math.max(onSpine(b.title).length > 12 ? 33 : 25, 17 + (b.pages ?? 220) / 22)), '--h': 0.8 + ((b.title.length * 7) % 5) / 20 } as CSSProperties}>
              <Link to={`/books/${b.id}`} state="list" title={b.title} aria-label={b.title}><span dir="auto" className={onSpine(b.title).length > 12 ? 'long' : undefined}>{onSpine(b.title)}</span></Link>
            </li>
          ))}
          {left > 0 && <li className="to-come" aria-hidden style={{ '--n': Math.min(left, 60) } as CSSProperties} />}
        </ul>
      </div>
      <p className="shelf-say">
        <span>{done.length ? <>خلصت <b>{num(done.length)}</b>{aim > 0 && <> من {num(aim)}</>} هالسنة{aim > 0 && !left && '، وصلت لهدفك'}</> : aim > 0 ? <>هدفك <b>{num(aim)}</b> هالسنة</> : 'كل كتاب بتخلصه بيوقف عالرف.'}</span>
        <button className="btn small quiet" onClick={() => openSheet({ type: 'reading-aim' })}>{aim ? <><Pencil aria-hidden />الهدف</> : 'حط هدف للسنة'}</button>
      </p>
    </>
  );
}

export function AimSheet({ onClose }: { onClose: () => void }) {
  const year = yearOf(useToday());
  const aim = useBooks((s) => s.aims[year] ?? 0);
  const done = useBooks((s) => doneIn(s.books, year).length);
  const set = (n: number) => setAim(year, n || undefined);
  return (
    <Sheet title={`هدف القراءة بـ ${num(year)}`} onClose={onClose} footer={aim ? (close) => <button className="btn danger" onClick={() => close(() => side.undoable('انشال الهدف', () => set(0)))}>شيل الهدف</button> : undefined}>
      <Field label="كم كتاب ناوي تخلص هالسنة؟" group>
        <div className="stepper aim-step">
          <button className="icon-btn" aria-label="نقّص" disabled={aim <= 0} onClick={() => set(aim - 1)}><Minus /></button>
          <input className="input few" inputMode="numeric" enterKeyHint="done" aria-label="عدد الكتب" value={aim ? num(aim) : ''} placeholder={num(12)} onFocus={(e) => e.target.select()} onChange={(e) => set(Math.min(365, toCount(e.target.value) ?? 0))} />
          <button className="icon-btn" aria-label="زيد" disabled={aim >= 365} onClick={() => set(aim + 1)}><Plus /></button>
        </div>
      </Field>
      <p className="muted">{done ? `خلصت ${booksOf(done)} لهلأ.` : 'كتاب بالشهر يعني ١٢.'}</p>
    </Sheet>
  );
}

/* ---------- all of them ---------- */

const byLast = (a: Book, b: Book) => (lastRead(b) ?? '').localeCompare(lastRead(a) ?? '') || b.order - a.order;
const useNow = () => { const { books } = useBooks(); return books.filter((b) => !b.gone && b.state === 'now').sort(byLast); };
const newBook = (state: Book['state'] = 'now') => openSheet({ type: 'new-book', state });

export function BooksPage() {
  const { books, ready } = useBooks();
  const today = useToday();
  const wide = useMedia(WIDE);
  const weekStart = useStore((s) => s.settings.weekStart);
  const now = useNow();
  if (!ready) return <Head title="كتبي" />;
  const live = books.filter((b) => !b.gone);
  const next = inOrder(live.filter((b) => b.state === 'next'));
  const left = inOrder(live.filter((b) => b.state === 'left'));
  const done = live.filter((b) => b.state === 'done').sort((a, b) => (b.finished ?? '').localeCompare(a.finished ?? '') || b.order - a.order);
  const gone = books.filter((b) => b.gone).sort((a, b) => b.gone!.localeCompare(a.gone!));
  const years = [...new Set(done.map((b) => (b.finished ? yearOf(b.finished) : 0)))];
  const week = readBetween(live, startOfWeek(today, weekStart), today);
  const run = readingRun(live, today);
  const of = (id: string) => next.find((b) => b.id === id);
  return (
    <>
      <Top className="wall-books">
        <div className="top-line">
          <div><h1>كتبي</h1></div>
          {wide && <button className="btn quiet" onClick={() => newBook()}><Plus aria-hidden />ضيف كتاب</button>}
        </div>
        <Shelf year={yearOf(today)} />
      </Top>
      {!live.length ? (
        <Empty title="شو عم تقرأ هالفترة؟">
          ضيف الكتاب، وكل ما قريت اكتب الصفحة يلي وصلتلها.
          <button className="btn" onClick={() => newBook()}><Plus aria-hidden />ضيف كتاب</button>
        </Empty>
      ) : (
        <section className="group reading-group">
          <h2>عم اقرأ{week > 0 && <span>{pages(week)} هالأسبوع{run > 1 && `، و${count(run, 'يوم', 'يومين', 'أيام')} ورا بعض`}</span>}</h2>
          {now.length ? <ul className="reading">{now.map((b) => <Reading key={b.id} book={b} />)}</ul>
            : <p className="muted reading-none">{next.length ? 'ما في كتاب مفتوح. ابدأ بواحد من يلي ناويهن.' : 'ما في كتاب مفتوح هلق.'}</p>}
        </section>
      )}
      {live.length > 0 && (
        <section className="group">
          <h2>بدي اقرأها {next.length > 0 && <span>{num(next.length)}</span>}<button className="btn small quiet" onClick={() => newBook('next')}><Plus aria-hidden />كتاب</button></h2>
          {next.length ? (
            <Sorter lists={{ next: next.map((b) => b.id) }} onDrop={(_, __, ids) => arrangeBooks(ids)} lift={(id) => { const b = of(id); return b && <ul className="card"><BookRow book={b} /></ul>; }}>
              <ul className="card"><Sorted list="next">{(id) => { const b = of(id); return b && <MovingBook key={id} book={b} />; }}</Sorted></ul>
            </Sorter>
          ) : <p className="muted reading-none">سمعت عن كتاب وبدك ترجعله؟ ضيفه هون.</p>}
          {!wide && next.length > 1 && <SortHint what="أي كتاب" it="ه" />}
        </section>
      )}
      {years.map((y) => (
        <section key={y} className="group">
          <h2>خلصتها {y ? `بـ ${num(y)}` : 'من قبل'} <span>{num(done.filter((b) => (b.finished ? yearOf(b.finished) : 0) === y).length)}</span></h2>
          <ul className="covers">{done.filter((b) => (b.finished ? yearOf(b.finished) : 0) === y).map((b) => (
            <li key={b.id}><Link to={`/books/${b.id}`} state="list"><Cover book={b} /><strong>{b.title}</strong>{b.stars ? <Stars value={b.stars} /> : null}</Link></li>
          ))}</ul>
        </section>
      ))}
      {left.length > 0 && <Folded title="وقّفتها" n={left.length}><ul className="card">{left.map((b) => <BookRow key={b.id} book={b} />)}</ul></Folded>}
      {gone.length > 0 && (
        <Folded title="المحذوفة" n={gone.length}>
          <ul className="card">{gone.map((b) => <li key={b.id} className="row"><span className="row-body"><span className="row-title">{b.title}</span></span><button className="btn small quiet" onClick={() => setBook(b.id, { gone: undefined })}><ArchiveRestore aria-hidden />رجّعه</button></li>)}</ul>
          <p className="muted">بتنمسح لحالها بعد {num(KEEP)} يوم من حذفها.</p>
        </Folded>
      )}
    </>
  );
}

export const Folded = ({ title, n, children }: { title: string; n: number; children: ReactNode }) => (
  <details className="group done-group"><summary><ChevronDown aria-hidden />{title} <span>{num(n)}</span></summary>{children}</details>
);

function Reading({ book, brief }: { book: Book; brief?: boolean }) {
  const last = lastRead(book);
  const today = useToday();
  return (
    <li className="card reading-one" style={colour(book)}>
      <Link to={`/books/${book.id}`} state="list" aria-label={book.title}><Cover book={book} /></Link>
      <div>
        <Link to={`/books/${book.id}`} state="list"><strong>{book.title}</strong>{!brief && <small>{[book.author, last && last !== today && `آخر مرة ${fmtNear(last, today)}`].filter(Boolean).join('، ')}</small>}</Link>
        <Reach key={pageOf(book)} book={book} brief={brief} />
      </div>
    </li>
  );
}

function BookRow({ book, grip }: { book: Book; grip?: Grip }) {
  const wide = useMedia(WIDE);
  return (
    <li ref={grip?.ref} className={`row book-row ${grip?.className ?? ''}`} style={{ ...colour(book), ...grip?.style }} {...grip?.on}>
      {wide && grip && <Handle grip={grip} label={book.title} />}
      <Link className="row-body" to={`/books/${book.id}`} state="list"><Cover book={book} /><span><span className="row-title">{book.title}</span>{(book.author || book.pages) && <span className="row-meta">{book.author && <span>{book.author}</span>}{book.pages && <span>{pages(book.pages)}</span>}</span>}</span></Link>
      <button className="btn small quiet" onClick={() => side.undoable(`«${book.title}» صار مع يلي عم تقرأهن`, () => moveBook(book.id, 'now'))}>{book.state === 'left' ? 'كمّله' : 'ابدأ فيه'}</button>
    </li>
  );
}
const MovingBook = ({ book }: { book: Book }) => <BookRow book={book} grip={useGrip(book.id)} />;

/** On the page of today: the page reached, without going to the books. */
export function ReadingNow() {
  const now = useNow();
  if (!now.length) return null;
  return (
    <section className="group">
      <h2><Link to="/books">عم اقرأ</Link></h2>
      <ul className="reading brief">{now.slice(0, 2).map((b) => <Reading key={b.id} book={b} brief />)}</ul>
    </section>
  );
}

/* ---------- stars ---------- */

export const Stars = ({ value }: { value: number }) => <span className="book-stars" role="img" aria-label={`${num(value)} من ${num(5)}`}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} className={n <= value ? 'on' : ''} aria-hidden />)}</span>;
export function StarPick({ value, onChange }: { value?: number; onChange: (n?: number) => void }) {
  return (
    <div className="book-stars pick" role="group" aria-label="كم نجمة؟">
      {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-pressed={n === value} aria-label={`${num(n)} من ${num(5)}`} onClick={() => onChange(n === value ? undefined : n)}><Star className={value && n <= value ? 'on' : ''} aria-hidden /></button>)}
    </div>
  );
}

export function DoneSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const b = useBooks((s) => s.books.find((x) => x.id === id && x.state === 'done'));
  const gone = !b;
  useEffect(() => { if (gone) onClose(); }, [gone]); // eslint-disable-line react-hooks/exhaustive-deps -- finishing it was taken back
  if (!b) return null;
  return (
    <Sheet title="خلصته!" onClose={onClose} footer={(close) => <button className="btn" onClick={() => close()}>تمام</button>}>
      <div className="done-book" style={colour(b)}><Cover book={b} /><div><strong>{b.title}</strong><p className="muted">صار عالرف مع كتب هالسنة.</p></div></div>
      <Field label="كيف كان؟" group><StarPick value={b.stars} onChange={(stars) => setBook(id, { stars })} /></Field>
      <Field label="شو ضل براسك منه؟"><AutoText className="notes" value={b.thoughts ?? ''} placeholder="كلمتين بيكفوا." onSave={(t) => setBook(id, { thoughts: t || undefined })} /></Field>
    </Sheet>
  );
}

/* ---------- finding its cover ---------- */

/** Asks a free catalogue for the cover, the author and the length, when it is pressed. */
function Finder({ words, onFound }: { words: string; onFound: (f: Found, cover?: Photo) => void }) {
  const [state, set] = useState<'idle' | 'busy' | 'none' | 'fail' | Found[]>('idle');
  const [taking, take] = useState('');
  const going = useRef<AbortController | null>(null);
  useEffect(() => () => going.current?.abort(), []);
  const look = async () => {
    going.current?.abort();
    const c = (going.current = new AbortController());
    const late = setTimeout(() => c.abort('late'), 15_000);
    set('busy');
    try {
      const found = await findBooks(words, c.signal);
      set(found.length ? found : 'none');
    } catch {
      if (!c.signal.aborted || c.signal.reason === 'late') set('fail');
    } finally {
      clearTimeout(late);
    }
  };
  const pick = async (f: Found) => {
    take(f.key);
    let cover: Photo | undefined;
    if (f.cover) {
      try { [cover] = await takeIn([await coverOf(f.cover)]); } catch { toast('ما قدرنا نجيب الغلاف، بس الباقي نكتب.'); }
    }
    take('');
    set('idle');
    onFound(f, cover);
  };
  return (
    <div className="finder">
      <button type="button" className="chip" disabled={!words.trim() || state === 'busy'} onClick={() => void look()}><SearchCheck aria-hidden />{state === 'busy' ? 'عم دوّر…' : 'دوّر على غلافه وصفحاته'}</button>
      <div role="status">
        {state === 'none' && <p className="muted">ما لقيناه، والكتب العربية هنيك قليلة. اكتبه بإيدك، وصوّر غلافه إذا بدك.</p>}
        {state === 'fail' && <p className="muted">ما وصلنا للموقع. تأكد من النت وجرّب كمان مرة.</p>}
      </div>
      {Array.isArray(state) && (
        <>
          <ul className="found">{state.map((f) => (
            <li key={f.key}><button type="button" disabled={!!taking} onClick={() => void pick(f)}>
              {f.cover ? <img src={coverUrl(f.cover, 'M')} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="no-cover"><BookOpen aria-hidden /></span>}
              <span><strong dir="auto">{f.title}</strong><small>{taking === f.key ? 'عم نجيبه…' : [f.author, f.pages && pages(f.pages)].filter(Boolean).join('، ')}</small></span>
            </button></li>
          ))}</ul>
          <p className="muted">من موقع Open Library. بينبعت له اسم الكتاب والكاتب بس.</p>
        </>
      )}
    </div>
  );
}

/** The cover itself: a tap changes it. */
export function PicturePick({ has, onChange, children }: { has: boolean; onChange: (cover?: Photo) => void; children: ReactNode }) {
  const pick = useRef<HTMLInputElement>(null);
  return (
    <div className="cover-pick">
      <button type="button" onClick={() => pick.current?.click()} aria-label={has ? 'غيّر الغلاف' : 'حط صورة الغلاف'}>{children}<i aria-hidden><ImagePlus /></i></button>
      {has && <button type="button" className="shot-x" aria-label="شيل صورة الغلاف" onClick={() => onChange(undefined)}><X /></button>}
      <input ref={pick} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void takeIn([f]).then(([p]) => p && onChange(p)); }} />
    </div>
  );
}

const CoverPick = ({ book, onChange }: { book: Pick<Book, 'title' | 'author' | 'cover' | 'color'>; onChange: (cover?: Photo) => void }) => <PicturePick has={!!book.cover} onChange={onChange}><Cover book={book} /></PicturePick>;

export function NewBookSheet({ state: first, onClose }: { state: Book['state']; onClose: () => void }) {
  const [b, set] = useState<{ title: string; author: string; pages: string; at: string; state: Book['state']; cover?: Photo }>({ title: '', author: '', pages: '', at: '', state: first });
  const [missing, setMissing] = useState(false);
  const color = useBooks((s) => s.books.length % 6);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => { field.current?.focus(); }, []);
  const add = (close: (then?: () => void) => void) => {
    if (!b.title.trim()) { setMissing(true); field.current?.focus(); return; }
    const all = toCount(b.pages) || undefined;
    const begin = b.state === 'now' ? toCount(b.at) || undefined : undefined;
    side.undoable(`انضاف «${b.title.trim()}»`, () => addBook({ title: b.title.trim(), author: b.author.trim() || undefined, pages: all, begin, state: b.state, cover: b.cover }));
    close();
  };
  let shut = (_?: () => void) => {};
  return (
    <Sheet title="كتاب جديد" onClose={onClose} footer={(close) => { shut = close; return <button className="btn" onClick={() => add(close)}>ضيف الكتاب</button>; }}>
      <form className="new-book" onSubmit={(e: FormEvent) => { e.preventDefault(); add(shut); }}>
        <CoverPick book={{ title: b.title.trim() || 'غلافه', author: b.author, cover: b.cover, color }} onChange={(cover) => set({ ...b, cover })} />
        <div>
          <Field label="اسم الكتاب"><input ref={field} className="input" value={b.title} maxLength={200} aria-invalid={missing || undefined} aria-describedby={missing ? 'no-title' : undefined} enterKeyHint="done" onChange={(e) => { set({ ...b, title: e.target.value }); setMissing(false); }} /></Field>
          {missing && <p id="no-title" className="late" role="alert">اكتب اسم الكتاب أول.</p>}
          <Field label="الكاتب (إذا بدك)"><input className="input" value={b.author} maxLength={120} enterKeyHint="done" onChange={(e) => set({ ...b, author: e.target.value })} /></Field>
        </div>
        <button hidden />
      </form>
      <Finder words={`${b.title} ${b.author}`.trim()} onFound={(f, cover) => set((x) => ({ ...x, title: better(x.title, f.title), author: better(x.author, f.author), pages: x.pages || (f.pages ? num(f.pages) : ''), cover: cover ?? x.cover }))} />
      <Field label="شو وضعه؟" group><Choice label="شو وضعه؟" value={b.state} options={STATES.slice(0, 3)} onChange={(state) => set({ ...b, state })} /></Field>
      <div className="fields">
        <Field label="كم صفحة؟"><input className="input" inputMode="numeric" value={b.pages} maxLength={6} onChange={(e) => set({ ...b, pages: e.target.value })} /></Field>
        {b.state === 'now' && <Field label="وين وصلت؟"><input className="input" inputMode="numeric" value={b.at} maxLength={6} placeholder="من الأول" onChange={(e) => set({ ...b, at: e.target.value })} /></Field>}
      </div>
    </Sheet>
  );
}

/* ---------- one of them ---------- */

/** The last thirty days, a bar for each day it was read. */
function Days({ book }: { book: Book }) {
  const today = useToday();
  const days = Array.from({ length: 30 }, (_, i) => addDays(today, i - 29));
  const read = days.map((d) => readOn(book, d));
  const most = Math.max(...read);
  const n = read.filter(Boolean).length;
  if (n < 2) return null;
  return (
    <figure className="read-days">
      <div role="img" aria-label={`قريت منه ${count(n, 'يوم', 'يومين', 'أيام')} من آخر ٣٠ يوم`}>{days.map((d, i) => <i key={d} title={read[i] ? `${fmtDay(d)}: ${pages(read[i])}` : fmtDay(d)} style={{ '--p': read[i] / most } as CSSProperties} className={read[i] ? 'on' : ''} />)}</div>
      <figcaption className="muted">آخر ٣٠ يوم: {pages(read.reduce((a, b) => a + b))} بـ {count(n, 'يوم', 'يومين', 'أيام')}، وأكتر يوم {pages(most)}.</figcaption>
    </figure>
  );
}

function Lines({ book }: { book: Book }) {
  const lines = book.lines ?? [];
  const [text, setText] = useState('');
  const [page, setPage] = useState('');
  const keep = (next: Line[]) => setBook(book.id, { lines: next.length ? next : undefined });
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    keep([...lines, { id: crypto.randomUUID(), text: text.trim(), page: toCount(page) || undefined }]);
    setText('');
    setPage('');
  };
  return (
    <section className="group lines-group">
      <h2>سطور عجبتني {lines.length > 0 && <span>{num(lines.length)}</span>}</h2>
      {lines.length > 0 && <ul className="book-lines">{inPages(lines).map((l) => (
        <li key={l.id}>
          <AutoText value={l.text} required aria-label="السطر" onSave={(t) => keep(lines.map((x) => (x.id === l.id ? { ...x, text: t } : x)))} />
          <footer>{l.page && <span>صفحة {num(l.page)}</span>}<button className="icon-btn" aria-label={`احذف السطر: ${l.text.slice(0, 40)}`} onClick={() => side.undoable('انحذف السطر', () => keep(lines.filter((x) => x.id !== l.id)))}><Trash2 /></button></footer>
        </li>
      ))}</ul>}
      <form className="card new-line" onSubmit={add}>
        <textarea className="auto" rows={1} maxLength={3000} value={text} placeholder="اكتب السطر متل ما هو…" aria-label="سطر جديد" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && e.ctrlKey) add(e); }} />
        {text.trim() && <div><label>صفحة <input className="input few" inputMode="numeric" value={page} maxLength={6} onChange={(e) => setPage(e.target.value)} /></label><button className="btn small">ضيفه</button></div>}
      </form>
    </section>
  );
}

export function BookPage() {
  const { id = '' } = useParams();
  const go = useNavigate();
  const wide = useMedia(WIDE);
  const today = useToday();
  const from: unknown = useLocation().state;
  const { books, ready } = useBooks();
  const b = books.find((x) => x.id === id && !x.gone);
  if (!ready) return <Head title="كتبي" />;
  if (!b) return <><Head title="كتبي" back="/books" /><Empty title="هالكتاب مو موجود."><Link className="link" to="/books">رجاع لكتبي</Link></Empty></>;
  const set = (c: Partial<Book>) => setBook(id, c);
  const back = () => (from === 'list' ? go(-1) : go('/books', { replace: true }));
  const move = (state: Book['state']) => { if (state === 'done') finish(b); else side.undoable(`«${b.title}»: ${STATES.find(([s]) => s === state)![1]}`, () => moveBook(id, state)); };
  return (
    <div className="book" style={colour(b)}>
      <Top>
        {wide && <nav className="crumbs"><Link to="/books">كتبي</Link></nav>}
        <div className="top-line">
          {!wide && <button className="icon-btn" onClick={back} aria-label="رجاع لكتبي"><ChevronRight /></button>}
          <h1 className="sr">{b.title}</h1>
          <AutoText className="page-title" value={b.title} required maxLength={200} aria-label="اسم الكتاب" onSave={(title) => set({ title })} />
          <button className="icon-btn" aria-label="احذف الكتاب" title="احذفه" onClick={() => { side.undoable('انحذف الكتاب', () => set({ gone: today })); back(); }}><Trash2 /></button>
        </div>
      </Top>
      <div className="project-page">
        <section>
          <div className="card book-head">
            <CoverPick book={b} onChange={(cover) => set({ cover })} />
            <div>
              <Choice label="شو وضعه؟" value={b.state} options={STATES} onChange={move} />
              {b.state === 'now' && <Reach key={pageOf(b)} book={b} />}
              {b.state === 'done' && <StarPick value={b.stars} onChange={(stars) => set({ stars })} />}
              {b.state === 'done' && b.finished && <p className="muted">خلصته {fmtNear(b.finished, today)}.</p>}
              {(b.state === 'next' || b.state === 'left') && <p className="muted">{b.state === 'left' && pageOf(b) ? `وقّفت بصفحة ${num(pageOf(b))}${b.pages ? ` من ${num(b.pages)}` : ''}.` : b.pages ? pages(b.pages) : 'لسا ما بلّشت فيه.'}</p>}
            </div>
            <Days book={b} />
          </div>
          <Lines book={b} />
          <Field label="شو ضل براسك منه؟"><AutoText className="notes thoughts" value={b.thoughts ?? ''} placeholder="فكرة، رأي، سؤال…" onSave={(t) => set({ thoughts: t || undefined })} /></Field>
        </section>
        <aside>
          <Field label="الكاتب"><input className="input" value={b.author ?? ''} maxLength={120} onChange={(e) => set({ author: e.target.value || undefined })} /></Field>
          <div className="fields">
            <Field label="كم صفحة؟"><input className="input" inputMode="numeric" value={b.pages ? num(b.pages) : ''} onChange={(e) => set({ pages: toCount(e.target.value) || undefined })} /></Field>
            {b.state === 'done' && <Field label="إيمتى خلصته؟"><input className="input" type="date" max={today} value={b.finished ?? ''} onChange={(e) => set({ finished: e.target.value || undefined })} /></Field>}
          </div>
          {!b.cover && <Finder words={`${b.title} ${b.author ?? ''}`.trim()} onFound={(f, cover) => set({ cover: cover ?? b.cover, author: better(b.author ?? '', f.author) || undefined, pages: b.pages ?? f.pages })} />}
          <Field label="لون كعبه عالرف" group><div className="chips swatches">{[0, 1, 2, 3, 4, 5].map((c) => <button key={c} className="swatch" style={{ '--c': `var(--a${c})` } as CSSProperties} aria-label={`لون ${num(c + 1)}`} aria-pressed={b.color % 6 === c} onClick={() => set({ color: c })} />)}</div></Field>
          <Field label="صور منه" group><Photos value={b.photos} onChange={(photos) => set({ photos })} /></Field>
        </aside>
      </div>
    </div>
  );
}
