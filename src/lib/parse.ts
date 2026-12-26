import type { ISO, Item, Repeat } from '../types';
import { addDays, addMonths, fromMinutes, startOfWeek, toISO, weekday, yearOf, daysInMonth } from './dates';

export interface Parsed {
  title: string;
  kind: Item['kind'];
  date?: ISO;
  week?: ISO;
  time?: string;
  minutes?: number;
  star?: boolean;
  priority?: 2 | 3;
  repeat?: Repeat;
  projectId?: string;
}

const MARK = /[\u064B-\u0652\u0640]/;
const stripMarks = (s: string) => s.replace(new RegExp(MARK, 'g'), '');
/** One spelling per letter and no marks: أحد، احد and أحَد all read the same. */
const fold = (s: string) =>
  stripMarks(s)
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ث/g, 'ت')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));

const WEEKDAYS: [RegExp, number][] = [
  [/^(?:ال)?احد$/, 0],
  [/^(?:ال)?ات?نين$/, 1],
  [/^(?:ال)?تلات(?:ا|اء|اا)?$/, 2],
  [/^(?:ال)?اربع(?:ا|اء)$/, 3],
  [/^(?:ال)?خميس$/, 4],
  [/^(?:ال)?جمعه$/, 5],
  [/^(?:ال)?سبت$/, 6],
];
const DAY = '(?:ال)?(?:احد|ات?نين|تلاتاء|تلاتا|اربعاء|اربعا|خميس|جمعه|سبت)';
const dayIndex = (w: string) => WEEKDAYS.find(([re]) => re.test(w))![1];

const HOURS: Record<string, number> = {
  وحده: 1, تنتين: 2, تلاته: 3, اربعه: 4, خمسه: 5, سته: 6, سبعه: 7, تمانيه: 8, تمانه: 8, تسعه: 9, عشره: 10, حدعش: 11, تنعش: 12,
};
const HOUR = `(\\d{1,2}|${Object.keys(HOURS).join('|')})`;
const PART = '(الصبح|صباحا|ص|الضهر|الظهر|ظهرا|العصر|المغرب|العشا|المسا|مساء|م|بالليل|الليل)';
const FRACTION = '(?:\\s*و\\s*(نص|ربع|تلت)|\\s+الا\\s+(ربع|تلت))';
const MINUTES: Record<string, number> = { نص: 30, ربع: 15, تلت: 20 };

const MONTHS_RE: [string, number][] = [
  ['كانون التاني', 1], ['شباط', 2], ['ادار', 3], ['اذار', 3], ['نيسان', 4], ['ايار', 5], ['حزيران', 6],
  ['تموز', 7], ['اب', 8], ['ايلول', 9], ['تشرين الاول', 10], ['تشرين التاني', 11], ['كانون الاول', 12],
];

const EVENT_WORDS = /(?:^|\s)(?:ال)?(?:اجتماع|موعد|محاضره|مقابله|دكتور|زياره|عزيمه|عرس|امتحان|فحص|دوام|جلسه|سهره|رحله)(?=\s|$)/;

const word = (body: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${body})(?![\\p{L}\\p{N}])`, 'u');

/** Reads "اجتماع مع الدكتور بكرا الساعة ٥ ونص" the way a person would. */
export function parseQuick(
  input: string,
  today: ISO,
  weekStart: number,
  projects: { id: string; title: string }[] = [],
): Parsed {
  let text = input;
  const out: Parsed = { title: '', kind: 'task' };

  /** Runs a pattern on the folded text; on a match, cuts that span from the title as it was typed. */
  const take = (re: RegExp, use: (m: RegExpMatchArray) => boolean | void) => {
    const m = fold(text).match(re);
    if (!m || use(m) === false) return;
    // Where each folded letter sits in the original, which may carry marks like a shadda.
    const at = text.split('').flatMap((c, i) => (MARK.test(c) ? [] : [i]));
    text = `${text.slice(0, at[m.index!])} ${text.slice(at[m.index! + m[0].length] ?? text.length)}`;
  };

  take(/(?:^|\s)#([^\s#]+)/u, (m) => {
    // Any word of the name will do: #التخرج finds "مشروع التخرج".
    const p = projects.find((x) => `_${fold(x.title).replace(/\s+/g, '_')}`.includes(`_${m[1]}`));
    if (!p) return false;
    out.projectId = p.id;
  });
  take(/(?:^|\s)!+(?=\s|$)|!+\s*$/, () => { out.star = true; });
  take(word('(?:ب)?(?:اولويه|اولويته|اولويتها)\\s+(عاليه|متوسطه|وسط|خفيفه|منخفضه|واطيه)'), (m) => {
    if (m[1] === 'عاليه') out.star = true;
    else out.priority = /^(متوسطه|وسط)$/.test(m[1]) ? 2 : 3;
  });

  /* repeats, before single days so "كل خميس" is not read as "this Thursday" */
  take(word(`كل\\s+(?:يوم\\s+)?(${DAY}(?:\\s+و\\s*${DAY})*)`), (m) => {
    const days = [...new Set(m[1].split(/\s+و\s*/).map((w) => dayIndex(w.trim())))].sort();
    out.repeat = { every: 'week', days };
    for (let i = 0; i < 7; i++) {
      const d = addDays(today, i);
      if (days.includes(weekday(d))) { out.date = d; break; }
    }
  });
  take(word('كل\\s+(يوم|اسبوع|شهر|سنه)|يوميا'), (m) => {
    const every = ({ يوم: 'day', اسبوع: 'week', شهر: 'month', سنه: 'year' } as const)[m[1] as 'يوم'] ?? 'day';
    out.repeat = { every };
    out.date = today;
  });

  /* length */
  take(word('(?:لمده|مده)\\s+(?:(\\d+)\\s*(دقيقه|دقايق|دقائق|ساعات|ساعه)|(ساعتين|ساعه ونص|ساعه و نص|نص ساعه|ربع ساعه|ساعه))'), (m) => {
    out.minutes = m[1]
      ? Number(m[1]) * (m[2].startsWith('د') ? 1 : 60)
      : m[3] === 'ساعتين' ? 120 : m[3] === 'نص ساعه' ? 30 : m[3] === 'ربع ساعه' ? 15 : m[3] === 'ساعه' ? 60 : 90;
  });

  /* time */
  const setTime = (h: number, min: number, part?: string) => {
    if (h > 23 || min > 59) return false;
    if (h <= 12) {
      const am = part && /^(الصبح|صباحا|ص)$/.test(part);
      const late = part && /الليل/.test(part) && (h === 12 || h < 5);
      if (am || late) h %= 12;
      else if (part) h = (h % 12) + 12;
      // No hint: 7 to 11 is a morning, anything else an afternoon.
      else if (h < 7 || h === 12) h = (h % 12) + 12;
    }
    out.time = fromMinutes(h * 60 + min);
  };
  const hour = (s: string) => HOURS[s] ?? Number(s);
  const fraction = (h: string, plus?: string, minus?: string, part?: string) => {
    const base = hour(h);
    if (minus) return setTime(base === 1 ? 12 : base - 1, 60 - MINUTES[minus], part);
    return setTime(base, plus ? MINUTES[plus] : 0, part);
  };
  const AT = '(?:عال|ع\\s*|علي\\s+)?(?:ال)?ساعه\\s+|عال\\s*';
  take(word(`(?:${AT})?(\\d{1,2}):(\\d{2})(?:\\s*${PART})?`), (m) => setTime(Number(m[1]), Number(m[2]), m[3]));
  if (!out.time) take(word(`(?:${AT})${HOUR}${FRACTION}?(?:\\s*${PART})?`), (m) => fraction(m[1], m[2], m[3], m[4]));
  if (!out.time) take(word(`(\\d{1,2})${FRACTION}?\\s*${PART}`), (m) => fraction(m[1], m[2], m[3], m[4]));

  /* day */
  if (!out.repeat || out.repeat.every !== 'week' || !out.repeat.days) {
    const near = (n: number) => () => { out.date = addDays(today, n); };
    const before = out.date;
    const step = (body: string, use: (m: RegExpMatchArray) => boolean | void) => {
      if (out.date === before && !out.week) take(word(body), use);
    };
    step('بعد\\s+(?:بكرا|بكره|غدا|غد)', near(2));
    step('بكرا|بكره|غدا', near(1));
    step('اليوم|الليله', near(0));
    step('بعد\\s+(?:(\\d+)\\s+(?:ايام|يوم)|يومين)', (m) => near(m[1] ? Number(m[1]) : 2)());
    step('بعد\\s+(اسبوعين|اسبوع)', (m) => near(m[1] === 'اسبوع' ? 7 : 14)());
    step('بعد\\s+(شهرين|شهر)', (m) => { out.date = addMonths(today, m[1] === 'شهر' ? 1 : 2); });
    step('ها?\\s?الاسبوع|هالاسبوع|هاد\\s+الاسبوع|هدا\\s+الاسبوع|هذا\\s+الاسبوع', () => { out.week = startOfWeek(today, weekStart); });
    step('الاسبوع\\s+(?:الجاي|القادم)', () => { out.week = addDays(startOfWeek(today, weekStart), 7); });
    const dated = (d: number, m: number, y?: number) => {
      if (m < 1 || m > 12 || d < 1) return false;
      const year = y ? (y < 100 ? 2000 + y : y) : yearOf(today);
      if (d > daysInMonth(year, m - 1)) return false;
      const make = (yy: number) => toISO(new Date(yy, m - 1, d, 12));
      out.date = !y && make(year) < today ? make(year + 1) : make(year);
    };
    step('(\\d{1,2})[/\\-](\\d{1,2})(?:[/\\-](\\d{4}|\\d{2}))?', (m) => dated(Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : undefined));
    step(`(\\d{1,2})\\s+(${MONTHS_RE.map(([n]) => n).join('|')})(?:\\s+(\\d{4}))?`, (m) =>
      dated(Number(m[1]), MONTHS_RE.find(([n]) => n === m[2])![1], m[3] ? Number(m[3]) : undefined));
    step(`(?:يوم\\s+)?(${DAY})(?:\\s+(?:الجاي|الجايه|القادم|القادمه))?`, (m) => {
      // A bare "احد" also means "someone"; only the day names with ال, or after يوم, count.
      if (!m[1].startsWith('ال') && !m[0].startsWith('يوم')) return false;
      const n = (dayIndex(m[1]) - weekday(today) + 7) % 7 || 7;
      out.date = addDays(today, n);
    });
  }

  if (out.time && !out.date && !out.week) out.date = today;
  if (out.time && EVENT_WORDS.test(fold(text))) out.kind = 'event';
  out.title = text.replace(/\s+/g, ' ').replace(/^[\s،,]+|[\s،,]+$/g, '');
  return out;
}
