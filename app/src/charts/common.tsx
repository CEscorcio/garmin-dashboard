import type { ReactNode } from 'react';
import type { TooltipProps } from 'recharts';
import { utcDay, utcMonday, utcMonth, type CountableTimeInterval } from 'd3-time';
import { nice, ticks } from 'd3-array';
import { fDay, fMonthShort } from '../lib/format';

/** Series colours, from theme.css. */
export const C = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)', 'var(--chart-6)'];
export const OK = 'var(--color-ok)';
export const WARN = 'var(--color-warn)';
export const BAD = 'var(--color-bad)';
export const FG = 'var(--color-fg)';
export const MUTED = 'var(--cds-chart-muted)';
export const GRID = 'var(--cds-chart-grid)';
export const AXIS = 'var(--cds-chart-axis)';
export const REF = 'var(--cds-chart-reference)';
export const BLUE = '#4a9fd8';

export const H = 260;
export const MARGIN = { top: 10, right: 8, bottom: 0, left: 0 };
export const TICK = { fill: 'var(--color-fg-muted)', fontSize: 13, fontFamily: 'var(--font-anthropic-sans)' };
/** Props for every Y axis: no line, no tick marks, muted labels. */
export const yAxisProps = { axisLine: false, tickLine: false, tick: TICK, width: 46 } as const;
/** Props for every X axis: a base line, no tick marks. */
export const xAxisProps = { axisLine: { stroke: AXIS }, tickLine: false, tick: TICK, minTickGap: 14, interval: 'preserveStartEnd' } as const;
export const gridProps = { vertical: false, stroke: GRID } as const;

const DAY = 86400000;
/** Tick positions for a time axis from start to end (ms), about n of them. */
export function timeTicks(start: number, end: number, n = 6): number[] {
  const steps: [CountableTimeInterval, number][] = [[utcDay, 1], [utcDay, 2], [utcMonday, 7], [utcMonday, 14], [utcMonth, 30], [utcMonth, 61], [utcMonth, 91], [utcMonth, 182]];
  const span = (end - start) / DAY;
  const [iv, d] = steps.find(([, d]) => span / d <= n) ?? steps[steps.length - 1];
  const every = d === 2 ? utcDay.every(2) : d === 14 ? utcMonday.every(2) : d === 61 ? utcMonth.every(2) : d === 91 ? utcMonth.every(3) : d === 182 ? utcMonth.every(6) : iv;
  return (every ?? iv).range(new Date(start), new Date(end + 1)).map(Number);
}
/** Day label ("Dec 4") for short spans, month label for long ones. */
export const timeFmt = (start: number, end: number) => (end - start > 120 * DAY ? (v: number) => fMonthShort(new Date(v)) : (v: number) => fDay(new Date(v)));

/** Domain padded by half a day each side, so bars at the ends are not cut. */
export const padDomain = (xs: number[]): [number, number] => [Math.min(...xs) - DAY / 2, Math.max(...xs) + DAY / 2];

export type TipRow = [name: string, color: string, text: string];
/** Builds the tooltip body from the hovered row. */
export function tip<T>(build: (row: T) => { title: ReactNode; rows: TipRow[] }) {
  return function TipContent({ active, payload }: TooltipProps<number, string>) {
    if (!active || !payload?.length) return null;
    const { title, rows } = build(payload[0].payload as T);
    return (
      <div className="gp-tip gp-tip-rc">
        <div className="gp-tip-date">{title}</div>
        {rows.map(([name, color, text]) => (
          <div className="gp-tip-row" key={name}>
            <span className="gp-key"><i className="gp-dot" style={{ background: color }} />{name}</span><b>{text}</b>
          </div>
        ))}
      </div>
    );
  };
}
export const cursor = { stroke: AXIS, strokeWidth: 1 };
export const barCursor = { fill: 'var(--color-fg)', opacity: 0.06 };
/** Shown on dots when a line is hovered. */
export const activeDot = { r: 4, strokeWidth: 2, stroke: 'var(--color-panel)' };

/** A rounded axis from lo to hi: domain and about n round tick values, as d3's .nice() gives. */
export function niceAxis(lo: number, hi: number, n = 5): { domain: [number, number]; ticks: number[] } {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { domain: [0, 1], ticks: [0, 1] };
  if (lo === hi) { lo -= 1; hi += 1; }
  const [a, b] = nice(lo, hi, n);
  return { domain: [a, b], ticks: ticks(a, b, n) };
}

/**
 * X-axis props for a category axis of YYYY-MM-DD keys. Over about four months, one label per month
 * (every second month past ~9), placed on the first key of that month; shorter spans label days.
 */
export function dateAxis(keys: string[]): { ticks?: string[]; tickFormatter: (v: string) => string; interval?: number | 'preserveStartEnd' } {
  if (keys.length < 2 || dayMsOf(keys[keys.length - 1]) - dayMsOf(keys[0]) <= 120 * DAY) return { tickFormatter: (v) => fDay(new Date(dayMsOf(v))) };
  const firsts: string[] = [];
  let last = '';
  for (const k of keys) { const m = k.slice(0, 7); if (m !== last) { firsts.push(k); last = m; } }
  // A range that starts late in a month would put its label right next to the following one.
  if (firsts.length > 2 && +firsts[0].slice(8, 10) > 10) firsts.shift();
  const step = firsts.length > 9 ? 2 : 1;
  return { ticks: firsts.filter((_, i) => i % step === 0), tickFormatter: (v) => fMonthShort(new Date(dayMsOf(v))), interval: 0 };
}
const dayMsOf = (s: string) => Date.parse(s.slice(0, 10) + 'T00:00:00Z');
