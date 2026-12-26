import { ArrowLeft, ArrowRight, Plus, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useState, type CSSProperties, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { count, DAYS, num, todayISO, weekday, yearOf } from '../lib/dates';
import { toast, undoable, useStore } from '../store';
import { SignIn } from './account';
import { areaColor, AutoText, DayToggles, Field } from '../ui';

const IDEAS: Record<string, string[]> = {
  faith: ['ورد يومي من القرآن', 'أذكار الصبح والمسا'],
  health: ['مشي نص ساعة', 'نوم قبل ١٢'],
  work: ['ساعة شغل بلا موبايل'],
  study: ['ساعة دراسة'],
  people: ['اتصال بالأهل'],
  money: ['سجّل مصاريف اليوم'],
};

/** After mid-November people plan the year ahead, not the one ending. */
export const planYear = (iso = todayISO()) => yearOf(iso) + (iso.slice(5) >= '11-15' ? 1 : 0);

export function Setup() {
  const { year: param } = useParams();
  const year = param && /^\d{4}$/.test(param) ? Number(param) : planYear();
  const s = useStore();
  const go = useNavigate();
  const still = useReducedMotion();
  const [step, setStep] = useState(0);
  const [first] = useState(!s.started);
  const goals = s.goals.filter((g) => g.year === year && !g.month);
  const habits = s.habits.filter((h) => !h.archived);

  const finish = () => { useStore.setState({ started: true }); go(first ? '/' : `/year/${year}`, { replace: true }); };

  const pages = [
    {
      title: `سنة ${num(year)}، من أول ورقة`,
      body: (
        <>
          <p className="lead">خمس دقايق بترتّب فيهن سنتك: كلمة، كم هدف، وكم عادة صغيرة. كل شي بيتعدّل بعدين.</p>
          <Field label="لو بدك تلخّص هالسنة بكلمة أو جملة، شو بتكون؟">
            <AutoText className="focus" value={s.periods[`y:${year}`]?.focus ?? ''} placeholder="مثلاً: ثبات" maxLength={140} onSave={(focus) => s.setPeriod(`y:${year}`, { focus })} />
          </Field>
          {first && !s.owner && (
            <div className="setup-account">
              <p className="muted">مرتّب روزنامتك على جهاز تاني؟ فوت بنفس الحساب وبترجع كلها.</p>
              <SignIn quiet label="فوت بحساب Google" onDone={(found) => { toast(found ? 'رجعت بياناتك من حسابك' : 'صار إلك حساب، وكل شي بتكتبه بينحفظ فيه'); if (useStore.getState().started) go('/', { replace: true }); }} />
            </div>
          )}
        </>
      ),
    },
    {
      title: 'جوانب حياتك',
      body: (
        <>
          <p className="lead">كل هدف وعادة ومشروع إله جانب ولون، لتشوف وين عم يروح وقتك. عدّل الأسماء أو شيل يلي ما بيلزمك.</p>
          <AreaList />
        </>
      ),
    },
    {
      title: `شو بدك تحقق بـ ${num(year)}؟`,
      body: (
        <>
          <p className="lead">هدف أو هدفين بكل جانب بيكفّوا. اترك الجانب فاضي إذا مو أولوية هالسنة.</p>
          {s.areas.map((a) => (
            <div key={a.id} className="setup-area" style={{ '--c': areaColor(a) } as CSSProperties}>
              <h3 className="area-head">{a.name}</h3>
              <ul className="plain">{goals.filter((g) => g.areaId === a.id).map((g) => <li key={g.id}><span>{g.title}</span><button className="icon-btn" aria-label={`شيل ${g.title}`} onClick={() => s.remove('goals', g.id)}><X /></button></li>)}</ul>
              <AddLine label={`هدف: ${a.name}`} onAdd={(title) => s.add('goals', { title, year, areaId: a.id, measure: 'steps', steps: [] })} />
            </div>
          ))}
        </>
      ),
    },
    {
      title: 'عادات صغيرة بتوصّلك',
      body: (
        <>
          <p className="lead">ابدأ بتنتين أو تلاتة. الأحسن وحدة بتقدر تعملها بأسوأ يوم.</p>
          <div className="chips">
            {s.areas.flatMap((a) => (IDEAS[a.id] ?? []).map((t) => [a, t] as const)).filter(([, t]) => !habits.some((h) => h.title === t)).map(([a, t]) => (
              <button key={t} className="chip dot" style={{ '--c': areaColor(a) } as CSSProperties} onClick={() => s.add('habits', { title: t, areaId: a.id, days: [0, 1, 2, 3, 4, 5, 6], times: 1, start: todayISO() })}>{t}</button>
            ))}
          </div>
          <ul className="setup-habits">
            {habits.map((h) => (
              <li key={h.id}>
                <div><span>{h.title}</span><button className="icon-btn" aria-label={`شيل ${h.title}`} onClick={() => s.remove('habits', h.id)}><X /></button></div>
                <DayToggles value={h.days} onChange={(days) => { if (days.length) s.patch('habits', h.id, { days }); }} />
              </li>
            ))}
          </ul>
          <AddLine label="عادة من عندك" onAdd={(title) => s.add('habits', { title, days: [0, 1, 2, 3, 4, 5, 6], times: 1, start: todayISO() })} />
        </>
      ),
    },
    {
      title: 'السنة جاهزة',
      body: (
        <>
          <p className="lead">
            {goals.length || habits.length
              ? <>عندك {[goals.length && count(goals.length, 'هدف واحد', 'هدفين', 'أهداف'), habits.length && count(habits.length, 'عادة وحدة', 'عادتين', 'عادات')].filter(Boolean).join(' و')}. افتح كل هدف من صفحة الأهداف وحدّد كيف بتقيسه.</>
              : 'ما في مشكلة إذا تركتها فاضية، فيك ترجع لهون من صفحة السنة.'}
          </p>
          <p className="lead">الباقي بسيط: كل يوم إله ورقة. اكتب مهامك، علّم عاداتك، وآخر اليوم اقطع الورقة.</p>
        </>
      ),
    },
  ];
  const last = step === pages.length - 1;
  return (
    <main className="setup">
      <div className="setup-pad">
        <div className="binding"><i /><span>{num(year)}</span><i /></div>
        <div className="setup-stack">
          <AnimatePresence initial={false} mode="popLayout">
            <motion.section
              key={step} className="setup-leaf" aria-label={pages[step].title}
              initial={{ opacity: still ? 0 : 1 }} animate={{ opacity: 1 }} style={{ transformOrigin: '90% 0%' }}
              exit={still ? { opacity: 0, transition: { duration: 0.15 } } : { rotate: 7, y: 260, opacity: 0, zIndex: 3, transition: { duration: 0.42, ease: [0.5, 0, 0.9, 0.6] } }}
            >
              <h1>{pages[step].title}</h1>
              {pages[step].body}
            </motion.section>
          </AnimatePresence>
        </div>
        <footer className="setup-foot">
          {step > 0 ? <button className="btn quiet" onClick={() => setStep(step - 1)}><ArrowRight aria-hidden />رجوع</button> : <button className="btn quiet" onClick={finish}>{first ? 'بعدين' : 'سكّر'}</button>}
          <span className="muted" aria-live="polite">{num(step + 1)} من {num(pages.length)}</span>
          <button className="btn" onClick={() => (last ? finish() : setStep(step + 1))}>{last ? (first ? `ابدأ من ${DAYS[weekday(todayISO())]}` : 'خلص') : 'التالي'}{!last && <ArrowLeft aria-hidden />}</button>
        </footer>
      </div>
    </main>
  );
}

function AddLine({ label, onAdd }: { label: string; onAdd: (t: string) => void }) {
  const [t, set] = useState('');
  return (
    <form className="quick" onSubmit={(e: FormEvent) => { e.preventDefault(); if (t.trim()) { onAdd(t.trim()); set(''); } }}>
      <div className="quick-line"><Plus aria-hidden /><input value={t} maxLength={160} onChange={(e) => set(e.target.value)} onBlur={() => { if (t.trim()) { onAdd(t.trim()); set(''); } }} placeholder={`${label}…`} aria-label={label} /></div>
    </form>
  );
}

export function AreaList() {
  const { areas, patch, add, remove } = useStore();
  return (
    <>
      <ul className="area-list">
        {areas.map((a) => (
          <li key={a.id} style={{ '--c': areaColor(a) } as CSSProperties}>
            <button className="swatch" aria-label={`غيّر لون ${a.name}`} title="غيّر اللون" onClick={() => patch('areas', a.id, { color: (a.color + 1) % 6 })} />
            <AutoText value={a.name} required maxLength={40} aria-label="اسم الجانب" onSave={(name) => patch('areas', a.id, { name })} />
            <button className="icon-btn" aria-label={`شيل ${a.name}`} onClick={() => undoable(`انشال «${a.name}»`, () => remove('areas', a.id))}><X /></button>
          </li>
        ))}
      </ul>
      <AddLine label="جانب جديد" onAdd={(name) => add('areas', { name, color: areas.length % 6 } as never)} />
    </>
  );
}
