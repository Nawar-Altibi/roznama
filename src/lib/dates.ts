import type { ISO, Settings } from '../types';

export const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
export const DAYS_SHORT = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
export const MONTHS = [
  'كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران',
  'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول',
];

const pad = (n: number) => String(n).padStart(2, '0');

export const toISO = (d: Date): ISO => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Noon, so adding days never trips over a daylight-saving change. */
export const toDate = (iso: ISO): Date => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};
export const todayISO = (): ISO => toISO(new Date());

export const addDays = (iso: ISO, n: number): ISO => {
  const d = toDate(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
};
export const daysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();
/** Same day n months away, clamped to the end of a shorter month. */
export const addMonths = (iso: ISO, n: number): ISO => {
  const d = toDate(iso);
  const first = new Date(d.getFullYear(), d.getMonth() + n, 1, 12);
  first.setDate(Math.min(d.getDate(), daysInMonth(first.getFullYear(), first.getMonth())));
  return toISO(first);
};
export const diffDays = (a: ISO, b: ISO): number =>
  Math.round((toDate(b).getTime() - toDate(a).getTime()) / 86_400_000);

export const weekday = (iso: ISO) => toDate(iso).getDay();
export const yearOf = (iso: ISO) => Number(iso.slice(0, 4));
export const monthOf = (iso: ISO) => Number(iso.slice(5, 7)) - 1;
export const dayOf = (iso: ISO) => Number(iso.slice(8, 10));

export const startOfWeek = (iso: ISO, weekStart: number): ISO =>
  addDays(iso, -((weekday(iso) - weekStart + 7) % 7));
export const weekDays = (iso: ISO, weekStart: number): ISO[] => {
  const s = startOfWeek(iso, weekStart);
  return Array.from({ length: 7 }, (_, i) => addDays(s, i));
};
export const monthDays = (year: number, month: number): ISO[] =>
  Array.from({ length: daysInMonth(year, month) }, (_, i) => `${year}-${pad(month + 1)}-${pad(i + 1)}`);
/** Whole weeks covering a month, for a calendar grid. */
export const monthGrid = (year: number, month: number, weekStart: number): ISO[] => {
  const days = monthDays(year, month);
  const start = startOfWeek(days[0], weekStart);
  const cells = Math.ceil((diffDays(start, days.at(-1)!) + 1) / 7) * 7;
  return Array.from({ length: cells }, (_, i) => addDays(start, i));
};

/** How much of a year has gone by on a given day, 0 to 1. */
export const yearElapsed = (year: number, today: ISO): number => {
  if (yearOf(today) < year) return 0;
  if (yearOf(today) > year) return 1;
  return (diffDays(`${year}-01-01`, today) + 1) / (diffDays(`${year}-01-01`, `${year}-12-31`) + 1);
};

export const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export const fromMinutes = (m: number) => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;

/* ---------- words ---------- */

let digits: Settings['digits'] = 'arab';
export const setDigits = (d: Settings['digits']) => { digits = d; };
/** Digits in the script the user picked. */
export const num = (v: number | string): string =>
  digits === 'latn' ? String(v) : String(v).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]).replace('.', '٫');

export const fmtTime = (t: string): string => {
  const [h, m] = t.split(':').map(Number);
  return `${num(h % 12 || 12)}${m ? `:${num(pad(m))}` : ''} ${h < 12 ? 'ص' : 'م'}`;
};
export const fmtDay = (iso: ISO, withYear = false) =>
  `${num(dayOf(iso))} ${MONTHS[monthOf(iso)]}${withYear ? ` ${num(yearOf(iso))}` : ''}`;
export const fmtFull = (iso: ISO) => `${DAYS[weekday(iso)]} ${fmtDay(iso)}`;
/** Today, tomorrow, a weekday if it is close, otherwise the date. */
export const fmtNear = (iso: ISO, today: ISO): string => {
  const n = diffDays(today, iso);
  if (n === 0) return 'اليوم';
  if (n === 1) return 'بكرا';
  if (n === -1) return 'مبارح';
  if (n > 1 && n < 7) return DAYS[weekday(iso)];
  return fmtDay(iso, yearOf(iso) !== yearOf(today));
};
export const fmtRange = (a: ISO, b: ISO) =>
  monthOf(a) === monthOf(b)
    ? `${num(dayOf(a))} – ${fmtDay(b)}`
    : `${fmtDay(a)} – ${fmtDay(b)}`;
export const fmtLength = (min: number): string => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return count(m, 'دقيقة', 'دقيقتين', 'دقايق');
  const hours = count(h, 'ساعة', 'ساعتين', 'ساعات');
  return m ? `${hours} و${num(m)} د` : hours;
};

const hijriFmt = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', {
  day: 'numeric', month: 'long', year: 'numeric',
});
export const fmtHijri = (iso: ISO): string => {
  const p = Object.fromEntries(hijriFmt.formatToParts(toDate(iso)).map((x) => [x.type, x.value]));
  return `${num(p.day)} ${p.month} ${num(p.year)}`;
};

/** Arabic counting: one thing, two things, 3–10 things, 11+ thing. The «one» of a single thing is not said after a number. */
export function count(n: number, one: string, two: string, few: string): string {
  if (n === 1) return one;
  if (n === 2) return two;
  return `${num(n)} ${n % 100 >= 3 && n % 100 <= 10 ? few : one.replace(/ (وحدة|واحد)(?= |$)/, '')}`;
}
