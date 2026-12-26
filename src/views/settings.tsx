import { Download, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { DAYS, num } from '../lib/dates';
import { books } from '../books';
import { readBooks } from '../lib/books';
import { readNotes } from '../lib/notes';
import { live, readPodcasts } from '../lib/podcasts';
import { notes } from '../notes';
import { podcasts } from '../podcasts';
import { GROUPS, SECTIONS } from '../sections';
import { downloadBackup, emptyData, readBackup, snapshot, undoable, useStore } from '../store';
import { Choice, Field, Head } from '../ui';
import { AccountSection } from './account';
import { GoogleSettings } from './google';
import { ReminderSettings } from './reminders';
import { AreaList } from './setup';

/** What is in the menus. Turned off, a section leaves them and today's page at once, and keeps all that is in it. */
function Sections() {
  const hidden = useStore((s) => s.settings.hidden);
  const show = useStore((s) => s.show);
  const off = SECTIONS.filter((x) => hidden?.[x.key]);
  // As the phone's tabs have them, and the notes with the habits.
  const cards = [GROUPS[0].parts, GROUPS[1].parts, [...GROUPS[2].parts, ...GROUPS[3].parts]];
  return (
    <section className="sections">
      <h2>الأقسام</h2>
      <p className="muted">طفّي يلي ما بتستعمله، وبيختفي من القائمة ومن صفحة اليوم. كل شي جواته بيضل محفوظ، وبيرجع متل ما كان بس تشغّله.</p>
      {cards.map((parts) => (
        <ul key={parts[0].key} className="card">{parts.map(({ key, name, say, Icon }) => (
          <li key={key}><button className="switch" role="switch" aria-checked={!hidden?.[key]} aria-describedby={`say-${key}`} aria-label={name} onClick={() => show(key, !!hidden?.[key])}><Icon aria-hidden /><span>{name}<small id={`say-${key}`}>{say}</small></span><i aria-hidden /></button></li>
        ))}</ul>
      ))}
      <p className="muted" role="status">{hidden?.habits ? 'العادات مخفية، فتذكيراتها ما بترنّ. ' : ''}{off.length > 0 ? 'الأقسام المخفية بتضل تطلع بالبحث.' : 'صفحة اليوم موجودة دايماً.'}</p>
      {off.length > 1 && <button className="btn quiet" onClick={() => off.forEach((x) => show(x.key, true))}>رجّع كل الأقسام</button>}
    </section>
  );
}

export function Settings() {
  const s = useStore();
  const file = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const [wipe, setWipe] = useState(false);
  const load = async (f?: File) => {
    if (!f) return;
    const text = await f.text();
    const data = readBackup(text);
    if (!data) { setError('هالملف مو نسخة احتياطية من روزنامة، أو إنه مضروب. ما تغيّر شي عندك.'); return; }
    setError('');
    // None in a copy from before there were notes, books or podcasts; then those here stay.
    const file = JSON.parse(text);
    const [oldNotes, oldBooks, oldPods] = [readNotes(file.notes), readBooks(file.books), readPodcasts(file.podcasts)];
    const back: (() => void)[] = [];
    undoable(`رجعت النسخة: ${num(data.items.length)} مهام ومواعيد${oldNotes ? `، و${num(oldNotes.notes.length)} ملاحظات` : ''}${oldBooks?.books.length ? `، و${num(oldBooks.books.length)} كتب` : ''}${oldPods?.episodes.length ? `، و${num(oldPods.episodes.length)} حلقات` : ''}`, () => {
      s.replace(data);
      if (oldNotes) back.push(notes.changing(() => notes.set(oldNotes)));
      if (oldBooks) back.push(books.changing(() => books.set(oldBooks)));
      if (oldPods) back.push(podcasts.changing(() => podcasts.set(oldPods)));
    }, () => back.forEach((f) => f()));
  };
  const wipeAll = () => {
    const back: (() => void)[] = [];
    undoable('انمسح كل شي', () => {
      s.replace({ ...emptyData(), settings: s.settings, started: true });
      back.push(notes.changing(() => notes.set(notes.none)), books.changing(() => books.set(books.none)), podcasts.changing(() => podcasts.set(podcasts.none)));
    }, () => back.forEach((f) => f()));
    setWipe(false);
  };
  return (
    <div className="settings">
      <Head title="الإعدادات" back="/" />
      <AccountSection />
      <section>
        <Field label="المظهر" group><Choice label="المظهر" value={s.settings.theme} onChange={(theme) => s.setSettings({ theme })} options={[['auto', 'حسب الجهاز'], ['light', 'نهار'], ['dark', 'ليل']]} /></Field>
        <Field label="الأرقام" group><Choice label="الأرقام" value={s.settings.digits} onChange={(digits) => s.setSettings({ digits })} options={[['arab', '١٢٣'], ['latn', '123']]} /></Field>
        <Field label="أول يوم بالأسبوع" group><Choice label="أول يوم بالأسبوع" value={s.settings.weekStart} onChange={(weekStart) => s.setSettings({ weekStart })} options={[[6, DAYS[6]], [0, DAYS[0]], [1, DAYS[1]]]} /></Field>
      </section>
      <Sections />
      <ReminderSettings />
      <GoogleSettings />
      <section><h2>جوانب حياتي</h2><AreaList /></section>
      <section>
        <h2>بياناتك</h2>
        <p className="muted">{s.owner ? 'بياناتك بحسابك وعلى هالجهاز. ونزّل نسخة كل فترة، بترجّعك لورا إذا انحذف شي بالغلط. الصور مو بالملف: بتضل بحسابك، ويلي بتنشال بتنمسح منه بعد شهر.' : 'كل شي محفوظ بهالجهاز بس. نزّل نسخة كل فترة، وافتحها بجهاز تاني إذا بدك تنقلها. الصور مو بالملف.'}</p>
        <div className="chips">
          <button className="btn" onClick={() => void downloadBackup({ notes: notes.plain(notes.use.getState()), books: books.plain(books.use.getState()), podcasts: podcasts.plain(podcasts.use.getState()) })}><Download aria-hidden />نزّل نسخة</button>
          <button className="btn quiet" onClick={() => file.current?.click()}><Upload aria-hidden />رجّع نسخة</button>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
        {error && <p className="late" role="alert">{error}</p>}
        {wipe ? (
          <div className="confirm"><p>رح ينمسح كل شي{s.owner ? '، من حسابك ومن كل أجهزتك' : ''}: {num(snapshot().items.length)} مهام ومواعيد، و{num(notes.use.getState().notes.length)} ملاحظات، و{num(books.use.getState().books.length)} كتب، و{num(live(podcasts.use.getState()).episodes.length)} حلقات بودكاست، والأهداف والعادات والمشاريع. نزّل نسخة قبل.</p>
            <div className="chips"><button className="btn danger" onClick={wipeAll}>امسح كل شي</button><button className="btn quiet" onClick={() => setWipe(false)}>لا، خليهم</button></div>
          </div>
        ) : <button className="btn danger" onClick={() => setWipe(true)}>امسح كل البيانات</button>}
      </section>
      <section className="wide-only">
        <h2>اختصارات الكيبورد</h2>
        <dl className="keys">
          {[['N', 'ضيف شي جديد، أو ملاحظة أو كتاب أو حلقة إذا كنت عندن'], ['Ctrl K', 'دوّر'], ['T', 'اليوم'], ['W', 'الأسبوع'], ['M', 'الشهر'], ['Y', 'السنة'], ['Shift Enter', 'ضيف وكمّل كتابة'], ['Esc', 'سكّر']].map(([k, v]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{v}</dd></div>)}
        </dl>
        <p className="muted">بيشتغلوا والكيبورد عالعربي كمان.</p>
      </section>
    </div>
  );
}
