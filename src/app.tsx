import { CalendarDays, CalendarRange, Flame, Folder, Grid3x3, Hourglass, Inbox, Plus, Search as SearchIcon, Settings as Gear, StickyNote, Target } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, type CSSProperties, type PointerEvent } from 'react';
import { HashRouter, Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { dayOf, num, todayISO } from './lib/dates';
import { inbox } from './lib/plan';
import { useReminders } from './remind';
import { useStore, useUi } from './store';
import { Toast, useMedia, useToday, WIDE } from './ui';
import { Capture } from './quick-add';
import { Search } from './search';
import { Today } from './views/today';
import { Month, Week, Year } from './views/calendar';
import { Countdowns } from './views/countdowns';
import { Goals, ProjectPage, Projects, Tasks } from './views/plan';
import { Habits } from './views/habits';
import { SyncMark } from './views/account';
import { Viewer } from './views/photos';
import { Settings } from './views/settings';
import { Setup } from './views/setup';
import { AskDelete, Sheets } from './views/sheets';

const capture = () => useUi.setState({ capture: {} });
const search = () => useUi.setState({ search: true });

function Rail({ path }: { path: string }) {
  const waiting = useStore((s) => inbox(s.items).length);
  const today = useToday();
  const nav = useRef<HTMLElement>(null);
  const lit = useRef<HTMLElement>(null);
  const onDay = path === '/' || path.startsWith('/day');
  // The light behind the name of the open screen slides from one to the next.
  useLayoutEffect(() => {
    const at = nav.current!.querySelector<HTMLElement>('a.active');
    lit.current!.style.opacity = at ? '1' : '0';
    if (at) lit.current!.style.transform = `translateY(${at.offsetTop}px)`;
    const id = requestAnimationFrame(() => { if (lit.current) lit.current.dataset.moves = ''; });
    return () => cancelAnimationFrame(id);
  }, [path]);
  return (
    <nav className="rail" aria-label="القائمة" ref={nav}>
      <i className="rail-at" aria-hidden ref={lit} />
      <strong className="brand"><img src="./icon.svg" alt="" width="32" height="32" />روزنامة</strong>
      <button className="btn add" onClick={capture}><Plus aria-hidden />ضيف<kbd>N</kbd></button>
      <div>
        <NavLink to="/" end className={onDay ? 'active' : ''}><span className="rail-leaf" aria-hidden>{num(dayOf(today))}</span>اليوم</NavLink>
        <NavLink to="/week"><CalendarDays aria-hidden />الأسبوع</NavLink>
        <NavLink to="/month"><Grid3x3 aria-hidden />الشهر</NavLink>
        <NavLink to="/year"><CalendarRange aria-hidden />السنة</NavLink>
        <NavLink to="/countdowns"><Hourglass aria-hidden />العدّ التنازلي</NavLink>
      </div>
      <div>
        <NavLink to="/tasks"><Inbox aria-hidden />المهام{waiting > 0 && <span className="badge" aria-label={`${waiting} بدها ترتيب`}>{num(waiting)}</span>}</NavLink>
        <NavLink to="/projects"><Folder aria-hidden />المشاريع</NavLink>
        <NavLink to="/goals"><Target aria-hidden />الأهداف</NavLink>
        <NavLink to="/habits"><Flame aria-hidden />العادات</NavLink>
      </div>
      <div className="rail-end">
        <button onClick={search}><SearchIcon aria-hidden />دوّر<kbd>Ctrl K</kbd></button>
        <NavLink to="/settings"><Gear aria-hidden />الإعدادات<SyncMark /></NavLink>
      </div>
    </nav>
  );
}

/* ---------- the phone's own bars ---------- */

const TABS = [
  { to: '/', name: 'اليوم', Icon: StickyNote, at: ['/day'] },
  { to: '/week', name: 'الروزنامة', Icon: CalendarDays, at: ['/week', '/month', '/year', '/countdowns'], parts: [['/week', 'الأسبوع'], ['/month', 'الشهر'], ['/year', 'السنة'], ['/countdowns', 'العدّ']] },
  { to: '/tasks', name: 'الخطة', Icon: Target, at: ['/tasks', '/projects', '/goals'], parts: [['/tasks', 'المهام'], ['/projects', 'المشاريع'], ['/goals', 'الأهداف']] },
  { to: '/habits', name: 'العادات', Icon: Flame, at: ['/habits'] },
];
const tabOf = (path: string) => (path === '/' ? 0 : TABS.findIndex((t) => t.at.some((x) => path.startsWith(x))));
const order = (at: number, of: number) => ({ '--at': at, '--of': of }) as CSSProperties;

/** The parts of one tab, always in reach, with search beside them. */
function Parts({ path }: { path: string }) {
  const parts = TABS[tabOf(path)]?.parts;
  if (!parts) return null;
  return (
    <div className="parts fillet">
      <nav aria-label={TABS[tabOf(path)].name} style={order(parts.findIndex(([to]) => path.startsWith(to)), parts.length)}>
        <i aria-hidden />
        {parts.map(([to, name]) => <NavLink key={to} to={to} replace>{name}</NavLink>)}
      </nav>
      <button className="icon-btn" onClick={search} aria-label="دوّر"><SearchIcon /></button>
    </div>
  );
}

/** Four tabs and the add button, floating where the thumb is. */
function Dock({ path }: { path: string }) {
  const at = tabOf(path);
  // What is added from a day or a project belongs to it.
  const add = () => {
    const [, page, id] = path.split('/');
    useUi.setState({ capture: page === 'projects' && id ? { projectId: id, hint: 'خطوة جديدة…' } : page === '' ? { date: todayISO() } : page === 'day' ? { date: id } : {} });
  };
  return (
    <div className="dock">
      <nav aria-label="القائمة" style={order(at, TABS.length)} data-none={at < 0 || undefined}>
        <i aria-hidden />
        {TABS.map(({ to, name, Icon }, n) => (
          <Link key={to} to={to} aria-current={n === at ? 'page' : undefined} onClick={() => { if (n === at) scrollTo({ top: 0, behavior: 'smooth' }); }}><Icon aria-hidden />{name}</Link>
        ))}
      </nav>
      <button onClick={add} aria-label="ضيف شي جديد"><Plus aria-hidden /></button>
    </div>
  );
}

function Shell() {
  const wide = useMedia(WIDE);
  const started = useStore((s) => s.started);
  const { pathname } = useLocation();
  useKeys();
  useReminders();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  if (!started) return <Navigate to="/setup" replace />;
  // The glaze shines where the pointer is.
  const glaze = useRef<HTMLSpanElement>(null);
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
      <main className="page" key={wide ? 'wide' : pathname.split('/')[1].replace('day', '')} onPointerMove={wide ? shine : undefined}>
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
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK') { e.preventDefault(); if (!document.querySelector('dialog[open]')) search(); return; }
      const t = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || t.closest('input, textarea, select, dialog')) return;
      const to = ({ KeyT: '/', KeyW: '/week', KeyM: '/month', KeyY: '/year' } as Record<string, string>)[e.code];
      if (to) go(to);
      if (e.code === 'KeyN') { e.preventDefault(); capture(); }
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
          <Route path="/goals/:year?" element={<Goals />} />
          <Route path="/habits" element={<Habits />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      <Toast />
    </HashRouter>
  );
}
