import { useEffect, useState } from 'react';
import { num } from '../lib/dates';
import { alarms, nextUp } from '../lib/remind';
import { onPhone } from '../native';
import type { PhoneStatus } from '../phone';
import { tryOne } from '../remind';
import { toast, useStore } from '../store';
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
  const next = useStore((s) => nextUp(alarms(s, new Date(), 7)));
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
