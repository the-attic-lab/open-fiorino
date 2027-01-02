import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import {
  capital,
  day,
  DayPipe,
  dayOfMonth,
  longMonth,
  moment,
  money,
  MoneyPipe,
  month,
  monthName,
  percent,
  PercentPipe,
  plain,
  plural,
  quantity,
  QuantityPipe,
  short,
  shortMonth,
  weekday,
  dayFormat,
  fileSize,
} from './format';

const nb = (s: string) => s.replace(/ /g, ' ');

describe('money', () => {
  it('groups thousands, uses a decimal comma and a real minus', () => {
    expect(nb(money(1234.5))).toBe('1 234,50 zł');
    expect(nb(money(-1234567.891))).toBe('−1 234 567,89 zł');
    expect(nb(money(0))).toBe('0,00 zł');
    expect(nb(money(999))).toBe('999,00 zł');
  });

  it('rounds to grosze before deciding the sign', () => {
    expect(nb(money(0.1 + 0.2))).toBe('0,30 zł');
    expect(nb(money(-0.004, { sign: true }))).toBe('0,00 zł');
    expect(nb(money(0.004, { sign: true }))).toBe('0,00 zł');
    expect(nb(money(-0.005))).toBe('−0,01 zł');
    expect(nb(money(0.005, { sign: true }))).toBe('+0,01 zł');
  });

  it('shows whole zloty, a plus sign and other currencies', () => {
    expect(nb(money(1234.5, { digits: 0 }))).toBe('1 235 zł');
    expect(nb(money(-0.4, { digits: 0, sign: true }))).toBe('0 zł');
    expect(nb(money(12, { sign: true, currency: 'EUR' }))).toBe('+12,00 EUR');
    expect(nb(money(-12, { sign: true, currency: 'USD' }))).toBe('−12,00 USD');
  });
});

describe('short', () => {
  it('shortens millions and tens of thousands', () => {
    expect(nb(short(2_500_000))).toBe('2,5 mln');
    expect(nb(short(-1_000_000))).toBe('−1 mln');
    expect(nb(short(120_000))).toBe('120 tys.');
    expect(nb(short(-12_340))).toBe('−12,3 tys.');
    expect(nb(short(9_999))).toBe('9 999');
    expect(short(-50)).toBe('−50');
  });

  it('shows no minus on values that round to zero', () => {
    expect(short(-0.4)).toBe('0');
    expect(short(-1e-13)).toBe('0');
    expect(short(0.1 + 0.2 - 0.3)).toBe('0');
    expect(short(-0.5)).toBe('−1');
  });
});

describe('percent', () => {
  it('rounds the share before the sign', () => {
    expect(percent(0.1234)).toBe('12,3%');
    expect(percent(0.1234, { digits: 2, sign: true })).toBe('+12,34%');
    expect(percent(-0.0004, { sign: true })).toBe('0,0%');
    expect(percent(-0.25)).toBe('−25,0%');
  });
});

describe('quantity', () => {
  it('keeps up to six decimals', () => {
    expect(nb(quantity(1234.1234567))).toBe('1 234,123457');
    expect(quantity(2)).toBe('2');
  });
});

describe('fileSize', () => {
  it('gives kilobytes, then megabytes with one decimal', () => {
    expect(nb(fileSize(820_400))).toBe('820 kB');
    expect(nb(fileSize(1_234_567))).toBe('1,2 MB');
    expect(nb(fileSize(12))).toBe('1 kB');
  });
});

describe('dates', () => {
  it('reads dates as calendar days, whatever the time zone', () => {
    expect(day('2026-03-29')).toBe('29\u00a0mar\u00a02026');
    expect(day('2026-10-25')).toBe('25\u00a0paź\u00a02026');
    expect(day('2028-02-29')).toBe('29\u00a0lut\u00a02028');
    expect(day('2026-12-31T23:30:00Z')).toBe('31\u00a0gru\u00a02026');
    expect(day('2027-01-01T00:30:00')).toBe('1\u00a0sty\u00a02027');
    expect(month('2026-12-31')).toBe('gru 2026');
  });

  it('names months from a month or a full date', () => {
    expect(longMonth('2026-11')).toBe('listopad 2026');
    expect(longMonth('2027-01-31')).toBe('styczeń 2027');
    expect(shortMonth('2026-01')).toBe('sty');
    expect(shortMonth('2026-10-25')).toBe('paź');
    expect(monthName('2026-12-01')).toBe('grudzień');
    expect(dayOfMonth('2026-12-27')).toBe('27 grudnia');
    expect(weekday('2026-12-22')).toBe('wtorek, 22 grudnia');
  });

  it('shows a moment with its time', () => {
    expect(moment('2026-12-22T13:05:00Z')).toMatch(/^2[12]\sgru\s2026,\s\d{2}:05$/);
  });
});

describe('text', () => {
  it('capitalises and strips Polish marks', () => {
    expect(capital('grudzień')).toBe('Grudzień');
    expect(capital('')).toBe('');
    expect(plain('ŻÓŁTA Łódź')).toBe('zolta lodz');
  });

  it('picks the Polish plural', () => {
    const p = (n: number) => nb(plural(n, 'investments.buyCount'));
    expect([0, 1, 2, 4, 5, 12, 14, 22, 112, 1_002].map(p)).toEqual([
      '0 zakupów',
      '1 zakup',
      '2 zakupy',
      '4 zakupy',
      '5 zakupów',
      '12 zakupów',
      '14 zakupów',
      '22 zakupy',
      '112 zakupów',
      '1 002 zakupy',
    ]);
  });
});

describe('pipes', () => {
  it('show a dash for missing values', () => {
    expect(new MoneyPipe().transform(null)).toBe('–');
    expect(new MoneyPipe().transform(undefined)).toBe('–');
    expect(new PercentPipe().transform(null)).toBe('–');
    expect(new PercentPipe().transform(undefined)).toBe('–');
    expect(new QuantityPipe().transform(null)).toBe('–');
    expect(new QuantityPipe().transform(undefined)).toBe('–');
    expect(new DayPipe().transform(null)).toBe('–');
    expect(new DayPipe().transform('')).toBe('–');
  });

  it('format values with their options', () => {
    expect(nb(new MoneyPipe().transform(0))).toBe('0,00 zł');
    expect(nb(new MoneyPipe().transform(5, 'sign', 'EUR', 0))).toBe('+5 EUR');
    expect(nb(new MoneyPipe().transform(5, ''))).toBe('5,00 zł');
    expect(new PercentPipe().transform(0.05, 'sign', 0)).toBe('+5%');
    expect(new PercentPipe().transform(0)).toBe('0,0%');
    expect(new QuantityPipe().transform(0.5)).toBe('0,5');
    expect(new DayPipe().transform('2026-12-22')).toBe('22\u00a0gru\u00a02026');
  });
});

@Component({
  imports: [MoneyPipe, PercentPipe, QuantityPipe, DayPipe],
  template: `{{ 1234.5 | money }}|{{ -2 | money: 'sign' : 'EUR' : 0 }}|{{ null | money }}|{{ 0.125 | pct }}|{{
      1.5 | qty
    }}|{{ '2026-12-22' | day }}|{{ null | day }}`,
})
class Host {}

describe('pipes in a template', () => {
  it('render values and dashes', () => {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    expect(nb(f.nativeElement.textContent)).toBe('1 234,50 zł|−2 EUR|–|12,5%|1,5|22 gru 2026|–');
  });
});

describe('the format of a day', () => {
  const at = (...languages: string[]) => {
    const f = dayFormat(languages);
    return f.day(new Date('2026-12-03T00:00:00Z'));
  };
  it('has Polish words when Polish is among the languages of the browser', () => {
    expect(at('pl-PL')).toBe('3\u00a0gru\u00a02026');
    expect(at('en-US', 'en', 'pl')).toBe('3\u00a0gru\u00a02026');
  });
  it('else digits in the order of the first language', () => {
    expect(at('en-GB', 'en')).toBe('03/12/2026');
    expect(at('en-US')).toBe('12/03/2026');
    expect(at('de-DE')).toBe('03.12.2026');
    expect(at('cs-CZ')).toBe('03.\u00a012.\u00a02026');
  });
  it('is Polish for a language nobody knows or none', () => {
    expect(at('x')).toBe('3\u00a0gru\u00a02026');
    expect(dayFormat(['pl']).moment(new Date('2026-12-03T10:05:00'))).toBe(
      '3\u00a0gru\u00a02026,\u00a010:05',
    );
  });
});
