import { Plus, Search as SearchIcon, Settings as Gear } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, type CSSProperties, type PointerEvent } from 'react';
import { HashRouter, Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { dayOf, num, todayISO } from './lib/dates';
import { inbox } from './lib/plan';
import { useReminders } from './remind';
import { GROUPS, SECTIONS, tabOf, useTabOver, useTabs, type Tab } from './sections';
import { openSheet, useStore, useUi } from './store';
import { useSwipe } from './swipe';
import { knock, Toast, useMedia, useToday, WIDE } from './ui';
import { Capture } from './quick-add';
import { Search } from './search';
import { AreaPage, Areas } from './views/areas';
import { Today } from './views/today';
import { BookPage, BooksPage } from './views/books';
import { Month, Week, Year } from './views/calendar';
import { Countdowns } from './views/countdowns';
import { Goals, ProjectPage, Projects, Tasks } from './views/plan';
import { EpisodePage, PodcastsPage, ShowPage } from './views/podcasts';
import { Habits } from './views/habits';
import { newNote, NotePage, Notes } from './views/notes';
import { SyncMark } from './views/account';
import { Viewer } from './views/photos';
import { Settings } from './views/settings';
import { Setup } from './views/setup';
import { AskDelete, Sheets } from './views/sheets';

/** What + and N add, by where they are pressed: what is added from a day, a project or a side of life belongs to it. */
function useAdd() {
  const go = useNavigate();
  const { pathname, state } = useLocation();
  const wide = useMedia(WIDE);
  return () => {
    const [, page, id] = pathname.split('/');
    if (page === 'notes') { newNote(go, id && (state ?? 'none')); return; }
    if (page === 'books') { openSheet({ type: 'new-book', state: 'now' }); return; }
    if (page === 'podcasts') { openSheet({ type: 'new-episode', show: id === 'show' ? decodeURIComponent(pathname.split('/')[3]) : undefined }); return; }
    useUi.setState({ capture: wide ? {} : page === 'projects' && id ? { projectId: id, hint: 'خطوة جديدة…' } : page === 'areas' && id ? { areaId: id } : page === '' ? { date: todayISO() } : page === 'day' ? { date: id } : {} });
  };
}
const search = () => useUi.setState({ search: true });
/** What the add button adds here, when that is not a task. */
const adds = (path: string) => (path.startsWith('/notes') ? ['ملاحظة', 'ملاحظة جديدة'] : path.startsWith('/books') ? ['كتاب', 'كتاب جديد'] : path.startsWith('/podcasts') ? ['حلقة', 'حلقة جديدة'] : ['ضيف', 'ضيف شي جديد']);

function Rail({ path }: { path: string }) {
  const add = useAdd();
  const waiting = useStore((s) => inbox(s.items).length);
  const today = useToday();
  const nav = useRef<HTMLElement>(null);
  const lit = useRef<HTMLElement>(null);
  const onDay = path === '/' || path.startsWith('/day');
  const hidden = useStore((s) => s.settings.hidden);
  const [calendar, ...rest] = GROUPS.map((g) => g.parts.filter((p) => !hidden?.[p.key]));
  const link = ({ key, to, name, Icon }: (typeof SECTIONS)[number]) => (
    <NavLink key={key} to={to}><Icon aria-hidden />{name}{key === 'tasks' && waiting > 0 && <span className="badge" aria-label={`${waiting} بدها ترتيب`}>{num(waiting)}</span>}</NavLink>
  );
  // The light behind the name of the open screen slides from one to the next.
  useLayoutEffect(() => {
    const at = nav.current!.querySelector<HTMLElement>('a.active');
    lit.current!.style.opacity = at ? '1' : '0';
    // The rows are as tall as the window lets them be, so it is set again when the window changes.
    const put = () => { if (at) lit.current!.style.transform = `translateY(${at.offsetTop}px)`; };
    put();
    addEventListener('resize', put);
    const id = requestAnimationFrame(() => { if (lit.current) lit.current.dataset.moves = ''; });
    return () => { cancelAnimationFrame(id); removeEventListener('resize', put); };
  }, [path, hidden]);
  return (
    <nav className="rail" aria-label="القائمة" ref={nav}>
      <i className="rail-at" aria-hidden ref={lit} />
      <strong className="brand"><img src="./icon.svg" alt="" width="32" height="32" />روزنامة</strong>
      <button className="btn add" onClick={add}><Plus aria-hidden />{adds(path)[0]}<kbd>N</kbd></button>
      <div>
        <NavLink to="/" end className={onDay ? 'active' : ''}><span className="rail-leaf" aria-hidden>{num(dayOf(today))}</span>اليوم</NavLink>
        {calendar.map(link)}
      </div>
      <div>{rest.flat().map(link)}</div>
      <div className="rail-end">
        <button onClick={search}><SearchIcon aria-hidden />دوّر<kbd>Ctrl K</kbd></button>
        <NavLink to="/settings"><Gear aria-hidden />الإعدادات<SyncMark /></NavLink>
      </div>
    </nav>
  );
}

/* ---------- the phone's own bars ---------- */

/** Every screen a finger can turn to, side by side: the parts of a tab, then the next tab. */
const stopsOf = (tabs: Tab[]) => tabs.flatMap(({ to, parts }, tab) => (parts.length ? parts.map((p) => p.to) : [to]).map((to) => ({ to, tab })));
/** The page of one project, one side of life, one book, one episode or one note is not among them, nor are the settings. */
const stopOf = (stops: { to: string }[], path: string) => (path === '/' || path.startsWith('/day') ? 0 : /^\/(projects|areas|books|podcasts|notes)\/./.test(path) ? -1 : stops.findIndex(({ to }) => to !== '/' && path.startsWith(to)));
const order = (at: number, of: number) => ({ '--at': at, '--of': of }) as CSSProperties;

/** The parts of one tab, always in reach, with search beside them. One part alone is only the name of the page. */
function Parts({ path }: { path: string }) {
  const { name, parts } = useTabOver(path);
  if (!parts.length || (parts.length === 1 && parts[0].key === 'notes')) return null;
  return (
    <div className="parts fillet">
      <nav aria-label={name} style={order(parts.findIndex((p) => path.startsWith(p.to)), parts.length)} data-one={parts.length === 1 || undefined}>
        <i aria-hidden />
        {parts.map((p) => <NavLink key={p.key} to={p.to} replace>{parts.length === 1 ? p.name : p.tab ?? p.name}</NavLink>)}
      </nav>
      <button className="icon-btn" onClick={search} aria-label="دوّر"><SearchIcon /></button>
    </div>
  );
}

/** The tabs and the add button, floating where the thumb is. */
function Dock({ path }: { path: string }) {
  const tabs = useTabs();
  const at = tabOf(tabs, path);
  const add = useAdd();
  return (
    <div className="dock">
      <nav aria-label="القائمة" style={order(at, tabs.length)} data-none={at < 0 || undefined}>
        <i aria-hidden />
        {tabs.map(({ to, name, Icon }, n) => (
          <Link key={n ? name : to} to={to} aria-current={n === at ? 'page' : undefined} onClick={() => { if (n === at) scrollTo({ top: 0, behavior: 'smooth' }); }}><Icon aria-hidden />{name}</Link>
        ))}
      </nav>
      <button onClick={add} aria-label={adds(path)[1]}><Plus aria-hidden /></button>
    </div>
  );
}

function Shell() {
  const wide = useMedia(WIDE);
  const started = useStore((s) => s.started);
  const { pathname } = useLocation();
  useKeys();
  useReminders();
  const go = useNavigate();
  const page = useRef<HTMLElement>(null);
  const stops = stopsOf(useTabs());
  const stop = stopOf(stops, pathname);
  useSwipe(page, { at: stop, of: stops.length, on: !wide && started, go: (n) => { knock(); go(stops[n].to, { replace: stops[n].tab === stops[stop].tab }); } });
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  const glaze = useRef<HTMLSpanElement>(null);
  if (!started) return <Navigate to="/setup" replace />;
  // The glaze shines where the pointer is.
  const shine = (e: PointerEvent) => {
    const g = glaze.current;
    if (!g || e.pointerType !== 'mouse') return;
    const box = g.getBoundingClientRect();
    const on = e.clientY < box.bottom + 60;
    g.style.opacity = on ? '1' : '0';
    if (on) { g.style.setProperty('--x', `${e.clientX - box.left}px`); g.style.setProperty('--y', `${e.clientY - box.top}px`); }
  };
  return (
    <div className="shell">
      {wide ? <Rail path={pathname} /> : <Parts path={pathname} />}
      {/* a new part of the app arrives; another day, month or year of the same part only changes */}
      <main className="page" ref={page} key={wide ? 'wide' : pathname.split('/')[1].replace('day', '')} onPointerMove={wide ? shine : undefined}>
        {wide && <div className="qashani" aria-hidden><span className="glaze" ref={glaze} /></div>}
        <Outlet />
      </main>
      {!wide && <Dock path={pathname} />}
      <Sheets /><Capture /><Search /><AskDelete /><Viewer />
    </div>
  );
}

/** Keys are read by position, so they work with the Arabic layout too. */
function useKeys() {
  const go = useNavigate();
  const add = useRef(() => {});
  add.current = useAdd();
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK') { e.preventDefault(); if (!document.querySelector('dialog[open]')) search(); return; }
      const t = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || t.closest('input, textarea, select, dialog')) return;
      const to = ({ KeyT: '/', KeyW: '/week', KeyM: '/month', KeyY: '/year' } as Record<string, string>)[e.code];
      const { hidden } = useStore.getState().settings;
      if (to && !SECTIONS.some((x) => x.to === to && hidden?.[x.key])) go(to);
      if (e.code === 'KeyN') { e.preventDefault(); add.current(); }
      if (e.code === 'Slash') { e.preventDefault(); search(); }
    };
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  }, [go]);
}

export function App() {
  const theme = useStore((s) => s.settings.theme);
  const digits = useStore((s) => s.settings.digits);
  const night = useMedia('(prefers-color-scheme: dark)');
  const wide = useMedia(WIDE);
  useEffect(() => {
    const dark = theme === 'dark' || (theme === 'auto' && night);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', wide ? (dark ? '#02171b' : '#e7eff0') : dark ? '#000e12' : '#00343d');
  }, [theme, night, wide]);
  return (
    <HashRouter key={digits}>
      <Routes>
        <Route path="/setup/:year?" element={<Setup />} />
        <Route element={<Shell />}>
          <Route index element={<Today />} />
          <Route path="/day/:date" element={<Today />} />
          <Route path="/week" element={<Week />} />
          <Route path="/month/:month?" element={<Month />} />
          <Route path="/year/:year?" element={<Year />} />
          <Route path="/countdowns" element={<Countdowns />} />
          <Route path="/tasks" element={<Tasks />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/projects/:id" element={<ProjectPage />} />
          <Route path="/goals/:at?" element={<Goals />} />
          <Route path="/areas" element={<Areas />} />
          <Route path="/areas/:id" element={<AreaPage />} />
          <Route path="/habits" element={<Habits />} />
          <Route path="/books" element={<BooksPage />} />
          <Route path="/books/:id" element={<BookPage />} />
          <Route path="/podcasts" element={<PodcastsPage />} />
          <Route path="/podcasts/show/:id" element={<ShowPage />} />
          <Route path="/podcasts/:id" element={<EpisodePage />} />
          <Route path="/notes" element={<Notes />} />
          <Route path="/notes/:id" element={<NotePage />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      <Toast />
    </HashRouter>
  );
}
