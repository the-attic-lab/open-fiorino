import { Pipe, type PipeTransform } from '@angular/core';
import { amountsHidden, MARK } from '../core/amounts';
import { type CountKey, locale, tr, type TextKey, wordFor } from '../core/i18n';

const NBSP = ' ';
const formats = new Map<string, Intl.NumberFormat>();
const number = (min: number, max: number) => {
  const key = `${locale()}-${min}-${max}`;
  let f = formats.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale(), {
      minimumFractionDigits: min,
      maximumFractionDigits: max,
      useGrouping: 'always',
    });
    formats.set(key, f);
  }
  return f;
};
const signed = (x: number, text: string, sign: boolean) => `${x < 0 ? '−' : sign && x > 0 ? '+' : ''}${text}`;
const unit = (currency: string) => (currency === 'PLN' ? tr('common.currency') : currency);

/** `1 234,50 zł`; whole zloty when `digits` is 0. While amounts are hidden `••• zł`, with its sign. */
export function money(x: number, { sign = false, digits = 2, currency = 'PLN' } = {}): string {
  const r = Number(x.toFixed(digits));
  const text = amountsHidden() ? MARK : number(digits, digits).format(Math.abs(r));
  return signed(r, text, sign) + NBSP + unit(currency);
}
/** A public amount that says nothing about the person, such as a quote: shown also while amounts are hidden. */
export function quote(x: number, { digits = 2, currency = 'PLN' } = {}): string {
  const r = Number(x.toFixed(digits));
  return signed(r, number(digits, digits).format(Math.abs(r)), false) + NBSP + unit(currency);
}
/** Short form for axes: `120 tys.`; `open` for public numbers such as quotes. */
export function short(x: number, open = false): string {
  if (amountsHidden() && !open) return signed(x, MARK, false);
  const a = Math.abs(x);
  if (a >= 1e6) return signed(x, tr('ui.millions', { value: number(0, 2).format(a / 1e6) }), false);
  if (a >= 1e4) return signed(x, tr('ui.thousands', { value: number(0, 1).format(a / 1e3) }), false);
  const r = Number(x.toFixed(0));
  return signed(r, number(0, 0).format(Math.abs(r)), false);
}
/** A note copied from a file, such as `OPEN BUY 10 @ 100.00` of a broker: its numbers hide with amounts. */
export const note = (text: string) => (amountsHidden() ? text.replace(/\d+(?:[.,\s]\d+)*/g, MARK) : text);
export function percent(x: number, { sign = false, digits = 1 } = {}): string {
  const r = Number((x * 100).toFixed(digits));
  return signed(r, number(digits, digits).format(Math.abs(r)), sign) + '%';
}
/** The axis of a public number such as a quote, shown also while amounts are hidden. */
export const shortQuote = (x: number) => short(x, true);
/** A number of shares or units: with a public price it gives the amount, so it hides with them. */
/** The size of a file, `820 kB` or `1,2 MB`, in the units of the language. */
export function fileSize(bytes: number): string {
  const mb = bytes >= 1_000_000;
  return new Intl.NumberFormat(locale(), {
    style: 'unit',
    unit: mb ? 'megabyte' : 'kilobyte',
    maximumFractionDigits: mb ? 1 : 0,
  })
    .format(Math.max(1, bytes / (mb ? 1_000_000 : 1_000)))
    .replace(/\s/g, NBSP);
}
export const quantity = (x: number) => (amountsHidden() ? MARK : number(0, 6).format(x));

/**
 * How a reader writes days: with words of the app's language when that language is among the languages of their
 * browser, else in digits in the order of its first language, because an English month would look odd in a
 * Polish sentence.
 */
export function dayFormat(languages: readonly string[], own = locale()) {
  const lang = own.split('-')[0];
  // English always writes days in words, as its region does.
  const same = lang === 'en' || languages.some((l) => l.split('-')[0]!.toLowerCase() === lang);
  const words = { day: 'numeric', month: 'short', year: 'numeric' } as const;
  const digits = { day: '2-digit', month: '2-digit', year: 'numeric' } as const;
  const make = (more: Intl.DateTimeFormatOptions) => {
    try {
      return new Intl.DateTimeFormat(same ? own : languages[0], {
        ...(same ? words : digits),
        ...more,
      });
    } catch {
      // A language the browser itself does not know.
      return new Intl.DateTimeFormat(own, { ...words, ...more });
    }
  };
  // A date is one word: it never breaks at the end of a line.
  const whole = (f: Intl.DateTimeFormat) => (d: Date) => f.format(d).replace(/\s/g, NBSP);
  return {
    day: whole(make({ timeZone: 'UTC' })),
    moment: whole(make({ hour: '2-digit', minute: '2-digit' })),
  };
}
/** Formats made once for each language of the texts. */
function perLocale<T>(make: () => T): () => T {
  const made = new Map<string, T>();
  return () => {
    const at = locale();
    if (!made.has(at)) made.set(at, make());
    return made.get(at)!;
  };
}
const READER = perLocale(() => dayFormat(navigator.languages));
const date = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale(), { ...o, timeZone: 'UTC' });
const MONTH = perLocale(() => date({ month: 'short', year: 'numeric' }));
const LONG_MONTH = perLocale(() => date({ month: 'long', year: 'numeric' }));
const utc = (iso: string) =>
  new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso.endsWith('Z') ? iso : `${iso}Z`);
/** The one way to show a day: `24 gru 2026`, or `24/12/2026` as the reader's browser says. Templates use `| day`. */
export const day = (iso: string) => READER().day(utc(iso));
export const month = (iso: string) => MONTH().format(utc(iso));
/** A moment in the reader's own time zone, like `22 gru 2026, 14:05`, e.g. when someone signed in. */
export const moment = (iso: string) => READER().moment(new Date(iso));
/** `listopad 2026` from `2026-11` or a full date. */
export const longMonth = (iso: string) => LONG_MONTH().format(utc(iso.length === 7 ? `${iso}-01` : iso));
const DAY_OF_MONTH = perLocale(() => date({ day: 'numeric', month: 'long' }));
const WEEKDAY = perLocale(() => date({ weekday: 'long', day: 'numeric', month: 'long' }));
/** `27 grudnia` */
export const dayOfMonth = (iso: string) => DAY_OF_MONTH().format(utc(iso));
/** `wtorek, 27 grudnia` */
export const weekday = (iso: string) => WEEKDAY().format(utc(iso));

/** `pn. wt. śr.` from the day a week starts on: 1 is Monday, 7 is Sunday. */
export const weekdays = (first: number) => {
  const short = date({ weekday: 'short' });
  // 5 January 2026 is a Monday.
  return Array.from({ length: 7 }, (_, i) => short.format(new Date(Date.UTC(2026, 0, 4 + first + i))));
};

export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Lower case without Polish marks, so "kredyty" finds "Kredyty" and "oszczedzanie" finds "Oszczędzanie". */
export const plain = (text: string) =>
  text
    .toLocaleLowerCase('pl')
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const months = (key: TextKey) => tr(key).split(' ');
/** January is 0, as in dates. */
export const shortMonths = () => months('ui.monthsShort');
/** `w styczniu`: the form after "in", with the preposition. */
export const inMonthNamed = (i: number) => tr('ui.monthsIn').split(', ')[i]!;
/** `do stycznia`: the form after "until". */
export const monthsOf = () => months('ui.monthsOf');
/** `sty` from `2026-01` or a full date, for axes. */
export const shortMonth = (iso: string) => shortMonths()[Number(iso.slice(5, 7)) - 1];
/** `31 gru` */
export const dayMonth = (iso: string) => `${Number(iso.slice(8, 10))} ${shortMonth(iso)}`;
/** `styczeń` from `2026-01` or a full date, without the year. */
export const monthName = (iso: string) => months('ui.monthsLong')[Number(iso.slice(5, 7)) - 1];

/** A number with the word that goes with it: plural(5, 'budget.transactionCount') -> `5 transakcji`. */
export const plural = (n: number, key: CountKey): string =>
  `${number(0, 0).format(n)}${NBSP}${wordFor(n, key)}`;

/** `2 lata i 3 miesiące` for a number of whole months; less than one is `0 miesięcy`. */
export function span(months: number): string {
  const y = Math.floor(months / 12);
  const m = months % 12;
  const parts = [y ? plural(y, 'common.yearCount') : '', m || !y ? plural(m, 'common.monthCount') : ''];
  return parts.filter(Boolean).join(tr('common.and'));
}

/** Impure: it follows `amountsHidden` also when its value stays the same. */
@Pipe({ name: 'money', pure: false })
export class MoneyPipe implements PipeTransform {
  transform(x: number | null | undefined, sign?: 'sign' | '', currency = 'PLN', digits = 2): string {
    return x === null || x === undefined ? '–' : money(x, { sign: sign === 'sign', currency, digits });
  }
}
@Pipe({ name: 'quote' })
export class QuotePipe implements PipeTransform {
  transform(x: number | null | undefined, currency = 'PLN', digits = 2): string {
    return x === null || x === undefined ? '–' : quote(x, { currency, digits });
  }
}
@Pipe({ name: 'pct' })
export class PercentPipe implements PipeTransform {
  transform(x: number | null | undefined, sign?: 'sign' | '', digits = 1): string {
    return x === null || x === undefined ? '–' : percent(x, { sign: sign === 'sign', digits });
  }
}
@Pipe({ name: 'qty', pure: false })
export class QuantityPipe implements PipeTransform {
  transform = (x: number | null | undefined) => (x === null || x === undefined ? '–' : quantity(x));
}
@Pipe({ name: 'note', pure: false })
export class NotePipe implements PipeTransform {
  transform = (text: string | null | undefined) => (text ? note(text) : text);
}
@Pipe({ name: 'day' })
export class DayPipe implements PipeTransform {
  transform = (iso: string | null | undefined) => (iso ? day(iso) : '–');
}
