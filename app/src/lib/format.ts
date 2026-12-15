import { utcFormat, utcParse, timeFormat } from 'd3-time-format';

const parseDayRaw = utcParse('%Y-%m-%d');
/** Date for a YYYY-MM-DD string (UTC midnight). */
export const parseDay = (s: string): Date => parseDayRaw(s.slice(0, 10)) ?? new Date(NaN);
/** Milliseconds for a YYYY-MM-DD string, for numeric chart axes. */
export const dayMs = (s: string): number => +parseDay(s);

export const fDay = utcFormat('%b %-d');
export const fLong = utcFormat('%b %-d, %Y');
export const fCalDay = utcFormat('%a %-d %b');
export const fMonth = utcFormat('%B %Y');
export const fWeekday = utcFormat('%a');
export const fWeekdayLong = utcFormat('%A');
export const fDayNum = utcFormat('%-d');
export const fIso = utcFormat('%Y-%m-%d');
/** "Jan" for most months, the year for January. */
export const fMonthShort = (d: Date): string => (d.getUTCMonth() === 0 ? utcFormat('%Y')(d) : utcFormat('%b')(d));
/** Local time stamp like "13 Dec, 22:56". */
export const fStamp = (v: string): string => { const d = new Date(v); return Number.isNaN(+d) ? v : timeFormat('%-d %b, %H:%M')(d); };

const nf0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nfN = new Intl.NumberFormat('en-US', { maximumFractionDigits: 10 });
// Negative numbers get a true minus sign (−), as in the previous version.
const minus = (s: string) => s.replace('-', '−');
export const f0 = (v: number): string => minus(nf0.format(v));
export const f1 = (v: number): string => minus(nf1.format(v));
export const f2 = (v: number): string => minus(v.toFixed(2));
/** Number as stored, with thousands separators. */
export const fN = (v: number): string => minus(nfN.format(v));
export const fSigned = (v: number, f: (v: number) => string = f0): string => (v > 0 ? '+' : '') + f(v);

/** "7h 32m" for hours. */
export const fHM = (h: number): string => { const m = Math.round(h * 60); return Math.floor(m / 60) + 'h ' + String(m % 60).padStart(2, '0') + 'm'; };
/** "1h05m" or "45m" for minutes. */
export const fDur = (m: number): string => { const v = Math.round(m); const hh = Math.floor(v / 60), mm = v % 60; return hh ? `${hh}h${String(mm).padStart(2, '0')}m` : `${mm}m`; };
/** "1 h 05 min" or "45 min" for minutes. */
export const fMin = (m: number): string => (m >= 60 ? Math.floor(m / 60) + ' h ' + String(Math.round(m % 60)).padStart(2, '0') + ' min' : Math.round(m) + ' min');

/** The value formatted, or an em dash when it is missing. */
export const show = (v: number | null | undefined, f: (v: number) => string = fN): string =>
  v == null || !Number.isFinite(v) ? '—' : f(v);
