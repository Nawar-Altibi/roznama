import { X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { num } from '../lib/dates';
import { alarms, alertLabel, alertsOf, nextUp } from '../lib/remind';
import { onPhone } from '../native';
import type { PhoneStatus } from '../phone';
import { tryOne } from '../remind';
import { complete, useFeed } from '../google';
import { openSheet, toast, useStore } from '../store';
import type { Item } from '../types';
import { Choice, Field } from '../ui';

const phone = () => import('../phone');

/** Asks for leave to notify; true once it is given. */
async function allow(): Promise<boolean> {
  if (onPhone) {
    const { Phone: p } = await phone();
    if ((await p.askToNotify()).allowed) return true;
    return (await p.notifySettings()).allowed; // said no before, so Android will not ask again
  }
  if ('Notification' in window && (await Notification.requestPermission()) === 'granted') return true;
  toast('المتصفح مانع الإشعارات. اسمح فيها من إعدادات الموقع.');
  return false;
}

export function ReminderSettings() {
  const { remind, lead, morning } = useStore((s) => s.settings);
  const set = useStore((s) => s.setSettings);
  useFeed((s) => s.feed);
  const next = useStore((s) => nextUp(alarms(complete(s), new Date(), 7)));
  const [status, setStatus] = useState<PhoneStatus | null>(null);
  useEffect(() => {
    if (!onPhone) return;
    const look = () => { if (!document.hidden) void phone().then((m) => m.Phone.status()).then(setStatus); };
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [remind]);
  const on = remind && status?.allowed !== false;
  return (
    <section>
      <h2>التذكيرات</h2>
      <Field label="على هالجهاز" group>
        <Choice label="التذكيرات على هالجهاز" value={on ? 1 : 0} options={[[0, 'مطفية'], [1, 'شغّالة']]}
          onChange={(v) => { if (!v) set({ remind: false }); else void allow().then((ok) => { if (ok) set({ remind: true }); }); }} />
        <p className="muted">{onPhone ? 'بترنّ وروزنامة مسكّرة، وبلا إنترنت كمان.' : 'بهالمتصفح بيوصلوا بس وروزنامة مفتوحة. تطبيق الموبايل بيذكّرك وهو مسكّر.'}</p>
      </Field>
      {on && (
        <>
          <Field label="قبل الموعد" group>
            <Choice label="قبل الموعد" value={lead} onChange={(v) => set({ lead: v })} options={[[0, 'بوقته'], [10, `${num(10)} دقايق`], [30, 'نص ساعة'], [60, 'ساعة']]} />
          </Field>
          <Field label="ملخّص يومك الصبح" group>
            <div className="chips">
              <Choice label="ملخّص الصبح" value={morning ? 1 : 0} onChange={(v) => set({ morning: v ? '08:00' : '' })} options={[[0, 'لأ'], [1, 'إي']]} />
              {morning && <input className="input time" type="time" required value={morning} aria-label="ساعة الملخّص" onChange={(e) => { if (e.target.value) set({ morning: e.target.value }); }} />}
            </div>
          </Field>
          <p className="muted">العادات بترنّ بالساعة يلي بتحطّها لكل عادة. {next}</p>
          {status && !status.unrestricted && (
            <div className="confirm">
              <p>موبايلك ممكن ينيّم روزنامة ليوفّر بطارية، فيتأخر التذكير.</p>
              <div className="chips"><button className="btn" onClick={() => void phone().then((m) => m.Phone.askUnrestricted()).then(setStatus)}>خليها تشتغل عطول</button></div>
            </div>
          )}
          {onPhone && <button className="btn quiet" onClick={() => void tryOne().then(() => toast('رح يوصلك واحد بعد ٥ ثواني'))}>جرّب تذكير</button>}
        </>
      )}
    </section>
  );
}

/* ---------- one item's own reminders ---------- */

const HOUR = 60;
const DAY = 24 * HOUR;
const TIMED = [0, 5, 10, 15, 30, HOUR, 2 * HOUR, DAY, 2 * DAY, 7 * DAY];
const UNTIMED = [0, DAY / 2, DAY, 2 * DAY, 7 * DAY]; // from nine in the morning: that day, the evening before, …
const MOST = 4 * 7 * DAY;

/** When this one rings, as many times as wanted. Untouched, it follows the general setting. */
export function AlertPick({ item, onChange }: { item: Item; onChange: (alerts: number[] | undefined) => void }) {
  const { remind, lead } = useStore((s) => s.settings);
  const [custom, setCustom] = useState(false);
  const timed = !!item.time;
  const list = alertsOf(item, lead);
  const add = (min: number) => onChange([...new Set([...list, min])].sort((a, b) => a - b));
  const own = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const min = Number(f.get('n')) * Number(f.get('unit'));
    if (!Number.isInteger(min) || min < 1) return;
    if (min > MOST) { toast(`أبعد شي ${num(4)} أسابيع.`); return; }
    add(min);
    setCustom(false);
  };
  return (
    <Field label="التذكير" group>
      <div className="chips">
        {list.map((min) => (
          <span key={min} className="chip told">{alertLabel(min, timed)}{!item.alerts && <small>العادي</small>}
            <button type="button" aria-label={`شيل التذكير: ${alertLabel(min, timed)}`} onClick={() => onChange(list.filter((x) => x !== min))}><X /></button>
          </span>
        ))}
        {!list.length && <span className="muted">{item.google ? 'متل ما هو بـ Google. فيك تضيف من هون كمان:' : 'بلا تذكير.'}</span>}
        <select className="chip pick" aria-label="ضيف تذكير" value="" onChange={(e) => { if (e.target.value === 'own') setCustom(true); else add(Number(e.target.value)); }}>
          <option value="" disabled>+ ضيف تذكير</option>
          {(timed ? TIMED : UNTIMED).filter((m) => !list.includes(m)).map((m) => <option key={m} value={m}>{alertLabel(m, timed)}</option>)}
          <option value="own">وقت تاني…</option>
        </select>
        {item.alerts && timed && !item.google && <button type="button" className="link small" onClick={() => onChange(undefined)}>رجّعه للعادي</button>}
      </div>
      {custom && (
        <form className="chips" onSubmit={own}>
          <span className="muted">قبل</span>
          <input className="input few" name="n" type="number" inputMode="numeric" min={1} max={999} required autoFocus aria-label="كم" />
          <select className="input few" name="unit" aria-label="دقايق أو ساعات أو أيام" defaultValue={timed ? 1 : DAY}>
            {timed && <option value={1}>دقيقة</option>}{timed && <option value={HOUR}>ساعة</option>}<option value={DAY}>يوم</option><option value={7 * DAY}>أسبوع</option>
          </select>
          <button className="btn small">ضيف</button>
          <button type="button" className="btn small quiet" onClick={() => setCustom(false)}>لا</button>
        </form>
      )}
      {!remind && list.length > 0 && <p className="muted">التذكيرات مطفية على هالجهاز. <Link to="/settings" onClick={() => openSheet(null)}>شغّلها من الإعدادات</Link></p>}
    </Field>
  );
}
