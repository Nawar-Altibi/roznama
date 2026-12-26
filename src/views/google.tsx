import { CalendarSync, Hourglass, MapPin } from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';
import type { Item } from '../types';
import { fmtFull, fmtLength, fmtTime } from '../lib/dates';
import { askPhone, pickCalendar, saveItem, useFeed } from '../google';
import { onPhone } from '../native';
import { useStore } from '../store';
import { AreaPick, AutoText, Field, Sheet, useArea } from '../ui';
import { ago } from './account';
import { Photos } from './photos';
import { goalName } from './plan';
import { AlertPick } from './reminders';

/** Text from Google, with its links working. */
const Linked = ({ text }: { text: string }) => (
  <>{text.split(/(https?:\/\/[^\s<>"]+)/).map((t, i) => (i % 2 ? <a key={i} href={t} target="_blank" rel="noreferrer noopener" dir="ltr">{t}</a> : <Fragment key={i}>{t}</Fragment>))}</>
);

/** An event of Google's: its own part is read only, and what is added stays in Roznama. */
export function EventSheet({ item, onClose }: { item: Item; onClose: () => void }) {
  const { projects, goals } = useStore();
  const area = useArea(item);
  const set = (c: Partial<Item>) => saveItem(item, c);
  const { source } = item;
  return (
    <Sheet title="موعد من Google" onClose={onClose}>
      <div className="from-google">
        <p className="title">{item.title}</p>
        <p>{item.date && fmtFull(item.date)}{item.until && ` لـ ${fmtFull(item.until)}`}{item.time && `، ${fmtTime(item.time)}`}{item.minutes && !item.until ? `، ${fmtLength(item.minutes)}` : ''}</p>
        {source?.where && <p className="where"><MapPin aria-hidden /><span><Linked text={source.where} /></span></p>}
        {source?.details && <p className="details"><Linked text={source.details} /></p>}
        <p className="muted">{source?.calendar && <><i style={{ background: source.color }} />{source.calendar}. </>}بتعدّله أو بتحذفه من تقويم Google، ويلي بتضيفه تحت بيضل بروزنامة بس.</p>
      </div>
      <div className="chips"><button className="chip" aria-pressed={!!item.countdown} onClick={() => set({ countdown: !item.countdown || undefined })}><Hourglass aria-hidden />عدّ تنازلي</button></div>
      <AlertPick item={item} onChange={(alerts) => set({ alerts: alerts?.length ? alerts : undefined })} />
      <Field label="ملاحظات"><AutoText className="notes" value={item.notes ?? ''} placeholder="شي بدك تتذكره لهالموعد…" onSave={(notes) => set({ notes: notes || undefined })} /></Field>
      <Field label="صور" group><Photos value={item.photos} onChange={(photos) => set({ photos })} /></Field>
      <div className="fields">
        <Field label="المشروع">
          <select className="input" value={item.projectId ?? ''} onChange={(e) => set({ projectId: e.target.value || undefined })}>
            <option value="">بلا مشروع</option>{projects.filter((p) => p.status !== 'done' || p.id === item.projectId).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </Field>
        <Field label="الهدف">
          <select className="input" value={item.goalId ?? ''} onChange={(e) => set({ goalId: e.target.value || undefined })}>
            <option value="">بلا هدف</option>{goals.map((g) => <option key={g.id} value={g.id}>{goalName(g)}</option>)}
          </select>
        </Field>
      </div>
      <Field label="الجانب من حياتك" group><AreaPick value={item.areaId ?? area?.id} onChange={(areaId) => set({ areaId })} /></Field>
    </Sheet>
  );
}

/** Settings: turned on and chosen on the phone; everywhere else this only says how things stand. */
export function GoogleSettings() {
  const { feed, at, phone } = useFeed();
  const owner = useStore((s) => s.owner);
  const [refused, setRefused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, [at]);
  const live = !!feed && !feed.off;
  const names = live ? feed.calendars.map((c) => c.name).filter(Boolean).join('، ') : '';

  if (!onPhone) return (
    <section>
      <h2>تقويم Google</h2>
      {live
        ? <p className="muted">مواعيدك عم توصل من موبايلك{names && `: ${names}`}.{at ? ` آخر تغيير وصل ${ago(at, now)}.` : ''} بتختار التقاويم أو بتوقفها من تطبيق روزنامة هنيك.</p>
        : <p className="muted">لتطلع مواعيد Google هون، افتح تطبيق روزنامة على موبايلك الأندرويد، وشغّلها من الإعدادات.{!owner && ' وفوت بنفس الحساب عالجهازين.'}</p>}
    </section>
  );
  if (!phone) return null;
  if (phone === 'old') return (
    <section><h2>تقويم Google</h2><p className="muted">نسخة التطبيق على هالموبايل قديمة وما بتقرا التقويم. نزّل النسخة الجديدة لتطلع مواعيد Google هون.</p></section>
  );
  const turnOn = async () => {
    setBusy(true);
    await askPhone('calendarOn');
    setBusy(false);
    const p = useFeed.getState().phone;
    setRefused(p !== null && p !== 'old' && !p.allowed);
  };
  if (!phone.on) return (
    <section>
      <h2>تقويم Google</h2>
      <p className="muted">بتطلع مواعيد Google بروزنامة{owner ? '، وبتوصل للابتوبك عن طريق حسابك' : ''}. بتجي بس من Google لهون، وما منغيّر شي هنيك.</p>
      {refused && !phone.allowed && <p className="late" role="alert">الأندرويد ما سمح بقراءة التقويم. اسمح بـ«التقويم» من أذونات التطبيق.</p>}
      <div className="chips">
        {refused && !phone.allowed
          ? <button className="btn" onClick={() => void askPhone('appSettings')}>افتح أذونات التطبيق</button>
          : <button className="btn" disabled={busy} onClick={() => void turnOn()}><CalendarSync aria-hidden />طلّع مواعيد Google</button>}
      </div>
    </section>
  );
  return (
    <section>
      <h2>تقويم Google</h2>
      {phone.calendars.length ? (
        <Field label="أي تقاويم بدك تطلع؟" group>
          <div className="chips">
            {phone.calendars.map((c) => (
              <button key={c.id} className="chip" aria-pressed={c.on} onClick={() => void pickCalendar(c.id, !c.on)}><i style={{ background: c.color }} />{c.name}</button>
            ))}
          </div>
        </Field>
      ) : <p className="muted">ما لقينا تقويم Google على هالموبايل. افتح تطبيق تقويم Google وتأكد إنك فايت بحسابك.</p>}
      <p className="muted">{owner ? 'بتنحفظ نسخة منهم بحسابك ليطلعوا على لابتوبك.' : 'فوت بحسابك ليطلعوا على لابتوبك كمان.'} التذكير بيجي من Google، إلا إذا اخترت تذكير للموعد من هون.</p>
      <div className="chips"><button className="btn quiet" onClick={() => void askPhone('calendarOff')}>وقّفهم</button></div>
    </section>
  );
}
