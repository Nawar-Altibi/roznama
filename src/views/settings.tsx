import { Download, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { DAYS, num } from '../lib/dates';
import { downloadBackup, emptyData, readBackup, snapshot, toast, undoable, useStore } from '../store';
import { Choice, Field, Head } from '../ui';
import { AccountSection } from './account';
import { AreaList } from './setup';

export function Settings() {
  const s = useStore();
  const file = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const [wipe, setWipe] = useState(false);
  const load = async (f?: File) => {
    if (!f) return;
    const data = readBackup(await f.text());
    if (!data) { setError('هالملف مو نسخة احتياطية من روزنامة، أو إنه مضروب. ما تغيّر شي عندك.'); return; }
    setError('');
    undoable(`رجعت النسخة: ${num(data.items.length)} مهام ومواعيد`, () => s.replace(data));
  };
  const remind = async (on: boolean) => {
    if (on && (!('Notification' in window) || (await Notification.requestPermission()) !== 'granted')) {
      toast('المتصفح مانع الإشعارات. اسمح فيها من إعدادات الموقع.');
      return;
    }
    s.setSettings({ remind: on });
  };
  return (
    <div className="settings">
      <Head title="الإعدادات" />
      <AccountSection />
      <section>
        <Field label="المظهر" group><Choice label="المظهر" value={s.settings.theme} onChange={(theme) => s.setSettings({ theme })} options={[['auto', 'حسب الجهاز'], ['light', 'نهار'], ['dark', 'ليل']]} /></Field>
        <Field label="الأرقام" group><Choice label="الأرقام" value={s.settings.digits} onChange={(digits) => s.setSettings({ digits })} options={[['arab', '١٢٣'], ['latn', '123']]} /></Field>
        <Field label="أول يوم بالأسبوع" group><Choice label="أول يوم بالأسبوع" value={s.settings.weekStart} onChange={(weekStart) => s.setSettings({ weekStart })} options={[[6, DAYS[6]], [0, DAYS[0]], [1, DAYS[1]]]} /></Field>
        <Field label="تذكير قبل المواعيد بـ ١٠ دقايق" group>
          <Choice label="التذكير" value={s.settings.remind ? 1 : 0} onChange={(v) => void remind(!!v)} options={[[0, 'لأ'], [1, 'إي']]} />
          <p className="muted">بيوصلك التذكير طول ما روزنامة مفتوحة بالمتصفح أو كتطبيق.</p>
        </Field>
      </section>
      <section><h2>المجالات</h2><AreaList /></section>
      <section>
        <h2>بياناتك</h2>
        <p className="muted">{s.owner ? 'بياناتك بحسابك وعلى هالجهاز. ونزّل نسخة كل فترة، بترجّعك لورا إذا انحذف شي بالغلط.' : 'كل شي محفوظ بهالجهاز بس. نزّل نسخة كل فترة، وافتحها بجهاز تاني إذا بدك تنقلها.'}</p>
        <div className="chips">
          <button className="btn" onClick={downloadBackup}><Download aria-hidden />نزّل نسخة</button>
          <button className="btn quiet" onClick={() => file.current?.click()}><Upload aria-hidden />رجّع نسخة</button>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
        {error && <p className="late" role="alert">{error}</p>}
        {wipe ? (
          <div className="confirm"><p>رح ينمسح كل شي{s.owner ? '، من حسابك ومن كل أجهزتك' : ''}: {num(snapshot().items.length)} مهام ومواعيد، والأهداف والعادات والمشاريع. نزّل نسخة قبل.</p>
            <div className="chips"><button className="btn danger" onClick={() => { undoable('انمسح كل شي', () => s.replace({ ...emptyData(), settings: s.settings, started: true })); setWipe(false); }}>امسح كل شي</button><button className="btn quiet" onClick={() => setWipe(false)}>لا، خليهم</button></div>
          </div>
        ) : <button className="btn danger" onClick={() => setWipe(true)}>امسح كل البيانات</button>}
      </section>
      <section className="wide-only">
        <h2>اختصارات الكيبورد</h2>
        <dl className="keys">
          {[['N', 'ضيف شي جديد'], ['Ctrl K', 'دوّر'], ['T', 'اليوم'], ['W', 'الأسبوع'], ['M', 'الشهر'], ['Y', 'السنة'], ['Shift Enter', 'ضيف وكمّل كتابة'], ['Esc', 'سكّر']].map(([k, v]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{v}</dd></div>)}
        </dl>
        <p className="muted">بيشتغلوا والكيبورد عالعربي كمان.</p>
      </section>
    </div>
  );
}
