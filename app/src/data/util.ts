/** Number from a CSV cell: NaN when empty. */
export const num = (v: unknown): number => (v === '' || v == null ? NaN : Number(v));
/** Number from a CSV cell: null when empty. */
export const numOrNull = (v: unknown): number | null => (v === '' || v == null ? null : Number(v));
export const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Days since 1970-01-01 (UTC) for a YYYY-MM-DD… string. */
export const dayN = (s: unknown): number => Math.floor(Date.parse(String(s).slice(0, 10) + 'T00:00:00Z') / 86400000);
/** YYYY-MM-DD for a day number. */
export const isoDay = (d: number): string => new Date(d * 86400000).toISOString().slice(0, 10);
/** Monday of the week that holds a day number. */
export const mondayOf = (d: number): number => d - ((d + 3) % 7);
export const date10 = (s: unknown): string => String(s).slice(0, 10);

export const r1 = (v: number): number => Math.round(v * 10) / 10;
export const r2 = (v: number): number => Math.round(v * 100) / 100;

export const mean = (xs: number[]): number => (xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : NaN);
export const sd = (xs: number[]): number => {
  const m = mean(xs);
  return xs.length ? Math.sqrt(xs.reduce((s, v) => s + (v - m) ** 2, 0) / xs.length) : NaN;
};

/** "m:ss" for a number of seconds. */
export const paceText = (s: number): string => {
  const v = Math.round(s);
  return Math.floor(v / 60) + ':' + String(v % 60).padStart(2, '0');
};
/** Seconds for an "m:ss" pace. */
export const paceSec = (t: unknown): number => {
  const [m, s] = String(t).split(':').map(Number);
  return m * 60 + s;
};
/** "HH:MM" for minutes after midnight (wraps round the clock). */
export const clockText = (min: number): string => {
  const x = ((Math.round(min) % 1440) + 1440) % 1440;
  return String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0');
};
/** Minutes after midnight for "HH:MM". */
export const hmMin = (t: string): number => +t.slice(0, 2) * 60 + +t.slice(3, 5);

export const byDate = <T extends { date?: unknown }>(a: T, b: T): number => (String(a.date) < String(b.date) ? -1 : 1);
