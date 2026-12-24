import { CalendarDays, CalendarRange, Flame, Folder, Grid3x3, Inbox, Plus, Search as SearchIcon, Settings as Gear, StickyNote, Target } from 'lucide-react';
import { useEffect } from 'react';
import { HashRouter, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { fmtTime, num, toMinutes, todayISO } from './lib/dates';
import { inbox, itemsOn } from './lib/plan';
import { useStore, useUi } from './store';
import { Toast, useMedia, WIDE } from './ui';
import { Capture } from './quick-add';
import { Search } from './search';
import { Today } from './views/today';
import { Month, Week, Year } from './views/calendar';
import { Goals, ProjectPage, Projects, Tasks } from './views/plan';
import { Habits } from './views/habits';
import { SyncMark } from './views/account';
import { Settings } from './views/settings';
import { Setup } from './views/setup';
import { Sheets } from './views/sheets';

const capture = () => useUi.setState({ capture: {} });
const search = () => useUi.setState({ search: true });

function Rail() {
  const waiting = useStore((s) => inbox(s.items).length);
  return (
    <nav className="rail" aria-label="القائمة">
      <strong className="brand">روزنامة</strong>
      <button className="btn add" onClick={capture}><Plus aria-hidden />ضيف<kbd>N</kbd></button>
      <div>
        <NavLink to="/" end><StickyNote aria-hidden />اليوم</NavLink>
        <NavLink to="/week"><CalendarDays aria-hidden />الأسبوع</NavLink>
        <NavLink to="/month"><Grid3x3 aria-hidden />الشهر</NavLink>
        <NavLink to="/year"><CalendarRange aria-hidden />السنة</NavLink>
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

function Tabs() {
  const { pathname } = useLocation();
  const on = (...p: string[]) => (p.some((x) => pathname.startsWith(x)) ? 'active' : '');
  return (
    <nav className="tabs" aria-label="القائمة">
      <NavLink to="/" end className={on('/day') || undefined}><StickyNote aria-hidden />اليوم</NavLink>
      <NavLink to="/week" className={on('/week', '/month', '/year')}><CalendarDays aria-hidden />الروزنامة</NavLink>
      <button className="tab-add" onClick={capture} aria-label="ضيف شي جديد"><Plus aria-hidden /></button>
      <NavLink to="/tasks" className={on('/tasks', '/projects', '/goals')}><Target aria-hidden />الخطة</NavLink>
      <NavLink to="/habits"><Flame aria-hidden />العادات</NavLink>
    </nav>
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
  return (
    <div className="shell">
      {wide ? <Rail /> : (
        <header className="topbar"><strong className="brand">روزنامة</strong>
          <button className="icon-btn" onClick={search} aria-label="دوّر"><SearchIcon /></button>
          <NavLink className="icon-btn" to="/settings" aria-label="الإعدادات"><Gear /><SyncMark /></NavLink>
        </header>
      )}
      <main className="page"><Outlet /></main>
      {!wide && <Tabs />}
      <Sheets /><Capture /><Search />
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

/** shortcut: only while the app is open; real push needs a server. */
function useReminders() {
  const on = useStore((s) => s.settings.remind);
  useEffect(() => {
    if (!on || !('Notification' in window)) return;
    const told = new Set<string>();
    const check = async () => {
      const d = new Date();
      const now = d.getHours() * 60 + d.getMinutes();
      const today = todayISO();
      for (const i of itemsOn(useStore.getState().items, today)) {
        const key = `${today}${i.id}${i.time}`;
        if (!i.time || told.has(key) || i.doneOn || i.doneDays?.includes(today)) continue;
        const wait = toMinutes(i.time) - now;
        if (wait < 0 || wait > 10) continue;
        told.add(key);
        const reg = await navigator.serviceWorker?.getRegistration();
        const body = wait ? `الساعة ${fmtTime(i.time)}، بعد ${num(wait)} دقايق` : 'هلأ';
        if (reg) await reg.showNotification(i.title, { body, tag: key, icon: 'icon-192.png' });
        else new Notification(i.title, { body, tag: key });
      }
    };
    void check();
    const t = setInterval(() => void check(), 30_000);
    return () => clearInterval(t);
  }, [on]);
}

export function App() {
  const theme = useStore((s) => s.settings.theme);
  const digits = useStore((s) => s.settings.digits);
  const night = useMedia('(prefers-color-scheme: dark)');
  useEffect(() => {
    const dark = theme === 'dark' || (theme === 'auto' && night);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#1a0f20' : '#e3eac8');
  }, [theme, night]);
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
