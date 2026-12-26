import { ChevronDown, ChevronRight, Flame, Folder, ListPlus, Target } from 'lucide-react';
import type { CSSProperties } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Area, Step } from '../types';
import { count } from '../lib/dates';
import { areaOf, goalSpan } from '../lib/plan';
import { openSheet, undoable, useStore } from '../store';
import { areaColor, AutoText, Empty, Field, Head, Row, StepList, Top, useHeld, useMedia, useToday, WIDE } from '../ui';
import { GoalRow, NewLine } from './plan';

/* The sides of a life: each has a page of its own, for what would make it better and what should not be forgotten. */

const things = (n: number) => count(n, 'شغلة وحدة', 'شغلتين', 'شغلات');

/** Everything that belongs to one side, by itself or through its project or goal. */
function useSide(area?: Area) {
  const s = useStore();
  const today = useToday();
  const mine = <T extends { areaId?: string; projectId?: string; goalId?: string }>(rows: T[]) => rows.filter((r) => area && areaOf(s, r) === area.id);
  return {
    goals: mine(s.goals).filter((g) => goalSpan(g)[1] >= today),
    habits: mine(s.habits).filter((h) => !h.archived).sort((a, b) => a.order - b.order),
    projects: mine(s.projects).filter((p) => p.status !== 'done'),
    tasks: mine(s.items).filter((i) => i.kind === 'task' && !i.google),
  };
}

export function Areas() {
  const { areas, add } = useStore();
  const go = useNavigate();
  return (
    <>
      <Head title="جوانب حياتي" />
      <ul className="cards areas">{areas.map((a) => <AreaCard key={a.id} a={a} />)}</ul>
      {!areas.length && <Empty title="ما في جوانب لسا.">الجانب هو قسم من حياتك بدك تكبّره: صحتك، شغلك، أهلك.</Empty>}
      <NewLine label="جانب جديد" onAdd={(name) => go(`/areas/${add('areas', { name, color: areas.length % 6 } as never)}`)} />
    </>
  );
}

function AreaCard({ a }: { a: Area }) {
  const { goals, habits, projects } = useSide(a);
  const open = (a.steps ?? []).filter((x) => !x.done);
  return (
    <li className="project area-card" style={{ '--c': areaColor(a) } as CSSProperties}>
      <Link to={`/areas/${a.id}`}>
        <strong>{a.name}</strong>
        <span className="row-meta">
          {goals.length > 0 && <span><Target aria-hidden />{count(goals.length, 'هدف واحد', 'هدفين', 'أهداف')}</span>}
          {habits.length > 0 && <span><Flame aria-hidden />{count(habits.length, 'عادة وحدة', 'عادتين', 'عادات')}</span>}
          {projects.length > 0 && <span><Folder aria-hidden />{count(projects.length, 'مشروع واحد', 'مشروعين', 'مشاريع')}</span>}
        </span>
      </Link>
      {open.length > 0
        ? <ul className="peek">{open.slice(0, 3).map((x) => <li key={x.id}>{x.title}</li>)}{open.length > 3 && <li className="muted">و{things(open.length - 3)} كمان</li>}</ul>
        : <p className="muted peek">اكتب شي بيطوّر هالجانب.</p>}
    </li>
  );
}

export function AreaPage() {
  const { id } = useParams();
  const s = useStore();
  const go = useNavigate();
  const today = useToday();
  const wide = useMedia(WIDE);
  const a = s.areas.find((x) => x.id === id);
  const { goals, habits, projects, tasks } = useSide(a);
  const open = useHeld(tasks).filter((i) => i.repeat || !i.doneOn).sort((x, y) => (x.date ?? '9').localeCompare(y.date ?? '9') || x.order - y.order);
  if (!a) return <><Head title="جوانب حياتي" back="/areas" /><Empty title="هالجانب مو موجود."><Link to="/areas">رجاع لجوانب حياتك</Link></Empty></>;
  const set = (c: Partial<Area>) => s.patch('areas', a.id, c);
  const steps = a.steps ?? [];
  const left = steps.filter((x) => !x.done);
  const done = steps.filter((x) => x.done);
  const keep = (next: Step[]) => set({ steps: next.length ? next : undefined });
  const toggle = (sid: string) => keep(steps.map((x) => (x.id === sid ? { ...x, done: !x.done } : x)));
  // It leaves the list and becomes a task of this side, opened to be given a day.
  const toTask = (x: Step) => {
    let task = '';
    undoable('صارت مهمة', () => {
      keep(steps.filter((y) => y.id !== x.id));
      task = s.add('items', { kind: 'task', title: x.title, areaId: a.id });
    });
    openSheet({ type: 'item', id: task });
  };
  return (
    <div className="area" style={{ '--c': areaColor(a) } as CSSProperties}>
      <h1 className="sr">{a.name}</h1>
      <Top>
        {wide && <nav className="crumbs"><Link to="/areas">جوانب حياتي</Link></nav>}
        <div className="top-line">
          {!wide && <Link className="icon-btn" to="/areas" aria-label="رجاع لجوانب حياتي"><ChevronRight /></Link>}
          <AutoText className="page-title" value={a.name} required maxLength={40} onSave={(name) => set({ name })} aria-label="اسم الجانب" />
        </div>
      </Top>
      <div className="project-page">
        <section>
          <div className="card area-steps">
            <h2>خطوات وشغلات</h2>
            {!steps.length && <p className="muted">شو بيطوّر هالجانب؟ وأي شي خطرلك وما بدك تنساه، اكتبه هون.</p>}
            <StepList
              label="شغلة" placeholder="خطوة، فكرة، شي ما بدك تنساه…" steps={left} color={areaColor(a)} isOn={() => false}
              onToggle={toggle} onChange={(next) => keep([...next, ...done])}
              actions={(x) => <button className="icon-btn" aria-label={`خليها مهمة: ${x.title}`} title="خليها مهمة" onClick={() => toTask(x)}><ListPlus /></button>}
            />
          </div>
          {done.length > 0 && (
            <details className="group done-group"><summary><ChevronDown aria-hidden />خلص <span>{things(done.length)}</span></summary>
              <div className="card area-steps"><StepList bare label="شغلة" steps={done} color={areaColor(a)} isOn={() => true} onToggle={toggle} onChange={(next) => keep([...left, ...next])} /></div>
            </details>
          )}
          <Field label="ملاحظات"><AutoText className="notes" value={a.notes ?? ''} placeholder="روابط، أفكار، شو تعلّمت…" onSave={(notes) => set({ notes: notes || undefined })} /></Field>
          {open.length > 0 && <section className="group"><h2>مهامه</h2><ul className="card">{open.map((i) => <Row key={i.id} item={i} on={i.repeat ? today : i.date ?? today} showDate={!i.repeat} />)}</ul></section>}
          {goals.length > 0 && <section className="group"><h2>أهدافه</h2><ul className="card">{goals.map((g) => <GoalRow key={g.id} g={g} />)}</ul></section>}
        </section>
        <aside>
          {projects.length > 0 && <Field label="مشاريعه" group><ul className="plain">{projects.map((p) => <li key={p.id}><Link to={`/projects/${p.id}`}><Folder aria-hidden />{p.title}</Link></li>)}</ul></Field>}
          {habits.length > 0 && <Field label="عاداته" group><ul className="plain">{habits.map((h) => <li key={h.id}><button className="link" onClick={() => openSheet({ type: 'habit', id: h.id })}><Flame aria-hidden />{h.title}</button></li>)}</ul></Field>}
          <Field label="لونه" group><div className="chips">{[0, 1, 2, 3, 4, 5].map((c) => <button key={c} className="swatch" style={{ '--c': areaColor({ ...a, color: c }) } as CSSProperties} aria-label={`لون ${c + 1}`} aria-pressed={a.color % 6 === c} onClick={() => set({ color: c })} />)}</div></Field>
          <button className="btn danger" onClick={() => undoable(`انشال «${a.name}»`, () => { s.remove('areas', a.id); go('/areas'); })}>شيل هالجانب</button>
        </aside>
      </div>
    </div>
  );
}
