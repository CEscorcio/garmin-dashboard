import { useState, type ReactNode } from 'react';
import { groups, mean as d3mean } from 'd3-array';
import { utcMonday, utcMonth } from 'd3-time';
import {
  Area, Bar, CartesianGrid, Cell, ComposedChart, LabelList, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis,
} from 'recharts';
import { useCalc } from '../data/store';
import { clockText, fin } from '../data/util';
import { inRange, useRange } from '../lib/range';
import { dayMs, f0, f1, f2, fDay, fDayNum, fDur, fIso, fLong, fMonthShort, fWeekday, parseDay } from '../lib/format';
import { activeDot, dateAxis, niceAxis, BAD, barCursor, C, cursor, FG, gridProps, H, MARGIN, MUTED, OK, REF, tip, WARN, xAxisProps, yAxisProps } from './common';
import { Empty } from '../components/ui';

const lineProps = { isAnimationActive: false, activeDot } as const;

/** Nightly HRV bars with 7-night average, baseline, normal band and 7-night variation. */
export function HrvChart() {
  const rows = (useCalc((c) => c.hrvDaily) ?? []).map((r) => ({ ...r, band: [r.lo, r.hi] as [number, number] }));
  if (!rows.length) return <Empty text="No HRV readings yet." />;
  const ms = (v: number) => f0(v) + ' ms';
  return (
    <ResponsiveContainer width="100%" height={240}>
      <ComposedChart data={rows} margin={MARGIN}>
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="date" {...xAxisProps} {...dateAxis(rows.map((r) => r.date))} />
        <YAxis yAxisId="L" {...yAxisProps} tickFormatter={f0} domain={[0, 'auto']} />
        <YAxis yAxisId="R" orientation="right" {...yAxisProps} tickFormatter={(v: number) => f0(v) + '%'} domain={[0, 'auto']} />
        <Area yAxisId="L" dataKey="band" type="monotone" stroke="none" fill={C[0]} fillOpacity={0.15} isAnimationActive={false} activeDot={false} />
        <Bar yAxisId="L" dataKey="hrv" fill={OK} fillOpacity={0.5} maxBarSize={18} isAnimationActive={false} />
        <Line yAxisId="L" dataKey="avg7" stroke={C[0]} strokeWidth={2} dot={false} {...lineProps} />
        <Line yAxisId="L" dataKey="lt" stroke={REF} strokeWidth={2} dot={false} {...lineProps} />
        <Line yAxisId="R" dataKey="cv7" stroke={BAD} strokeWidth={2} dot={false} connectNulls {...lineProps} />
        <Tooltip cursor={cursor} content={tip<(typeof rows)[number]>((r) => ({
          title: fLong(parseDay(r.date)),
          rows: [['HRV', OK, ms(r.hrv)], ['7-night average', C[0], ms(r.avg7)], ['Baseline', REF, ms(r.lt)], ['Normal range', C[0], `${r.lo}–${r.hi} ms`],
            ['Variation (CV, 7 nights)', BAD, r.cv7 == null ? '—' : f1(r.cv7) + '%']],
        }))} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** Body Battery high and low with the day's average stress. */
export function BodyBatteryChart() {
  const [range] = useRange('c-bb');
  const bb = useCalc((c) => c.src.body_battery) ?? [];
  const all = bb.map((r) => ({ date: String(r.date).slice(0, 10), hi: Number(r.bb_high), lo: Number(r.bb_low), stress: r.stress_pct == null ? null : Number(r.stress_pct) }));
  const rows = inRange(all, (r) => dayMs(r.date), range);
  return (
    <ResponsiveContainer width="100%" height={H}>
      <ComposedChart data={rows} margin={MARGIN} barGap={2} barCategoryGap="25%">
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="date" {...xAxisProps} {...dateAxis(rows.map((r) => r.date))} />
        <YAxis {...yAxisProps} domain={[0, 100]} tickFormatter={f0} />
        <Bar dataKey="hi" fill={C[0]} radius={[3, 3, 0, 0]} isAnimationActive={false} />
        <Bar dataKey="lo" fill={C[4]} radius={[3, 3, 0, 0]} isAnimationActive={false} />
        <Line dataKey="stress" stroke={C[1]} strokeWidth={2} dot={{ r: 3, fill: C[1], stroke: 'none' }} connectNulls {...lineProps} />
        <Tooltip cursor={barCursor} content={tip<(typeof rows)[number]>((r) => ({
          title: fLong(parseDay(r.date)), rows: [['High', C[0], f0(r.hi)], ['Low', C[4], f0(r.lo)], ['Stress', C[1], r.stress == null ? '—' : f0(r.stress)]],
        }))} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** Daily resting heart rate (faint dots) and its 7-day average. */
export function HeartChart() {
  const [range] = useRange('c-heart');
  const rows = inRange(useCalc((c) => c.healthRolling) ?? [], (r) => dayMs(r.date), range).map((r) => ({ ...r, rhr: fin(r.rhr) ? r.rhr : null }));
  const bpm = (v: number) => f0(v) + ' bpm';
  const vals = rows.flatMap((r) => [r.rhr, r.rhr_7d]).filter(fin);
  const y = niceAxis(Math.min(...vals) - 2, Math.max(...vals) + 2);
  return (
    <ResponsiveContainer width="100%" height={H}>
      <ComposedChart data={rows} margin={MARGIN}>
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="date" {...xAxisProps} {...dateAxis(rows.map((r) => r.date))} />
        <YAxis {...yAxisProps} width={62} tickFormatter={bpm} domain={y.domain} ticks={y.ticks} />
        <Scatter dataKey="rhr" fill={C[1]} fillOpacity={0.35} isAnimationActive={false} shape={(p: { cx?: number; cy?: number }) => <circle cx={p.cx} cy={p.cy} r={2} fill={C[1]} fillOpacity={0.35} />} />
        <Line dataKey="rhr_7d" stroke={C[1]} strokeWidth={2} dot={false} connectNulls {...lineProps} />
        <Tooltip cursor={cursor} content={tip<(typeof rows)[number]>((r) => ({
          title: fLong(parseDay(r.date)), rows: [['Resting HR', C[1], r.rhr == null ? '—' : bpm(r.rhr)], ['Resting HR, 7-day', C[1], r.rhr_7d == null ? '—' : f1(r.rhr_7d) + ' bpm']],
        }))} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** Four stacked panels sharing one time axis: Body Battery, resting HR, resting HR by night, sleep score. */
export function LongTermChart() {
  const [range] = useRange('c-longterm');
  // The panels share one hover line; only the panel under the pointer shows the values.
  const [hot, setHot] = useState('');
  const rows = inRange(useCalc((c) => c.healthLong) ?? [], (r) => dayMs(r.date), range).map((r) => ({
    ...r, rhr_band: fin(r.rhr_lo) && fin(r.rhr_hi) ? [r.rhr_lo, r.rhr_hi] : null, sleep_band: fin(r.sleep_lo) && fin(r.sleep_hi) ? [r.sleep_lo, r.sleep_hi] : null,
    above: fin(r.rhr) && fin(r.rhr_hi) && r.rhr > r.rhr_hi, below: fin(r.rhr) && fin(r.rhr_lo) && r.rhr < r.rhr_lo,
  }));
  if (!rows.length) return <Empty text="Garmin has no data for this chart in the selected period." />;
  const rv = rows.flatMap((r) => [r.rhr, r.rhr_lo, r.rhr_hi]).filter(fin);
  const rAx = rv.length ? niceAxis(Math.min(...rv) - 1, Math.max(...rv) + 1, 6) : niceAxis(40, 60);
  const rDom = rAx.domain;
  const sMin = Math.min(35, Math.min(...rows.map((r) => r.sleep).filter(fin), 42) - 2);
  const T = tip<(typeof rows)[number]>((r) => ({
    title: fLong(parseDay(r.date)),
    rows: [
      ['Body Battery high', OK, r.bb_high == null ? '—' : f0(r.bb_high)], ['Body Battery low', WARN, r.bb_low == null ? '—' : f0(r.bb_low)],
      ['Resting HR', BAD, r.rhr == null ? '—' : f0(r.rhr) + ' bpm'], ['7-day average', FG, r.rhr_7d == null ? '—' : f1(r.rhr_7d) + ' bpm'],
      ['Normal range', OK, fin(r.rhr_lo) ? `${f1(r.rhr_lo)}–${f1(r.rhr_hi!)} bpm` : '—'],
      ['Sleep score', C[1], r.sleep == null ? 'No data' : f0(r.sleep)], ['Sleep, 30-day', C[0], r.sleep_30d == null ? '—' : f1(r.sleep_30d)],
    ],
  }));
  const panel = (title: string, h: number, last: boolean, body: ReactNode, y: ReactNode) => (
    <div className="gp-lt-panel" onPointerEnter={() => setHot(title)}>
      <div className="gp-lt-title">{title}</div>
      <ResponsiveContainer width="100%" height={h + (last ? 26 : 0)}>
        <ComposedChart data={rows} margin={{ top: 4, right: 8, bottom: 0, left: 0 }} syncId="longterm">
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="date" {...xAxisProps} {...dateAxis(rows.map((r) => r.date))} hide={!last} />
          {y}
          {body}
          <Tooltip cursor={cursor} content={hot === title ? T : () => null} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
  return (
    <div className="gp-lt">
      {panel('Body Battery', 150, false, <>
        <Scatter dataKey="bb_high" fill={OK} fillOpacity={0.28} isAnimationActive={false} shape={dot(2.2, OK, 0.28)} />
        <Scatter dataKey="bb_low" fill={WARN} fillOpacity={0.28} isAnimationActive={false} shape={dot(2.2, WARN, 0.28)} />
        <Line dataKey="bb_high_7d" stroke={OK} strokeWidth={1.6} dot={false} connectNulls {...lineProps} />
        <Line dataKey="bb_low_7d" stroke={WARN} strokeWidth={1.6} dot={false} connectNulls {...lineProps} />
      </>, <YAxis {...yAxisProps} width={34} domain={[0, 100]} tickFormatter={f0} />)}
      {panel('Resting HR, 7-day average and 30-day baseline', 190, false, <>
        <Area dataKey="rhr_band" stroke="none" fill={OK} fillOpacity={0.28} isAnimationActive={false} activeDot={false} />
        <Bar dataKey="rhr" fill={BAD} fillOpacity={0.3} isAnimationActive={false} />
        <Line dataKey="rhr_base" stroke={C[0]} strokeWidth={1.6} dot={false} connectNulls {...lineProps} />
        <Line dataKey="rhr_7d" stroke={FG} strokeWidth={1.4} dot={false} connectNulls {...lineProps} />
      </>, <YAxis {...yAxisProps} width={34} domain={rDom} ticks={rAx.ticks} tickFormatter={f0} allowDataOverflow />)}
      {panel('Resting HR by night', 120, false, <>
        <Area dataKey="rhr_band" stroke="none" fill={OK} fillOpacity={0.22} isAnimationActive={false} activeDot={false} />
        <Line dataKey="rhr_base" stroke={OK} strokeWidth={1} strokeOpacity={0.6} dot={false} connectNulls {...lineProps} />
        <Scatter dataKey="rhr" isAnimationActive={false}>
          {rows.map((r) => <Cell key={r.date} fill={r.above ? WARN : r.below ? C[0] : OK} fillOpacity={0.8} stroke={FG} strokeOpacity={0.5} strokeWidth={0.6} />)}
        </Scatter>
      </>, <YAxis {...yAxisProps} width={34} domain={rDom} ticks={rAx.ticks} tickFormatter={f0} allowDataOverflow />)}
      {panel('Sleep score and 30-day average', 200, true, <>
        <ReferenceArea y1={80} y2={100} fill={OK} fillOpacity={0.12} stroke="none" label={{ value: 'Good', position: 'insideTopRight', fill: OK, fontSize: 13 }} />
        <ReferenceArea y1={40} y2={80} fill={WARN} fillOpacity={0.12} stroke="none" label={{ value: 'Average', position: 'insideTopRight', fill: WARN, fontSize: 13 }} />
        <ReferenceArea y1={sMin} y2={40} fill={BAD} fillOpacity={0.12} stroke="none" label={{ value: 'Bad', position: 'insideTopRight', fill: BAD, fontSize: 13 }} />
        <Area dataKey="sleep_band" stroke="none" fill={MUTED} fillOpacity={0.35} isAnimationActive={false} activeDot={false} />
        <Line dataKey="sleep" stroke={C[1]} strokeWidth={1} strokeOpacity={0.85} dot={false} {...lineProps} />
        <Line dataKey="sleep_30d" stroke={C[0]} strokeWidth={2.2} dot={false} connectNulls {...lineProps} />
      </>, <YAxis {...yAxisProps} width={34} domain={[sMin, 100]} ticks={[40, 50, 60, 70, 80, 90, 100]} tickFormatter={f0} />)}
    </div>
  );
}
const dot = (r: number, fill: string, op: number) => function Dot(p: { cx?: number; cy?: number }) {
  return p.cx == null || p.cy == null ? <g /> : <circle cx={p.cx} cy={p.cy} r={r} fill={fill} fillOpacity={op} />;
};

/** The last 7 days as bars or a line, with each value written above it and the latest day highlighted. */
export function WeekChart({ values, type, label, fmt, color, max, pad = 1 }: {
  values: Map<string, number | null>; type: 'bar' | 'line'; label: string; fmt: (v: number) => string;
  color?: (date: string) => string; max?: number; pad?: number;
}) {
  const end = useCalc((c) => c.healthLong.at(-1)?.date) ?? null;
  if (!end) return <Empty text="No data yet." />;
  const days = Array.from({ length: 7 }, (_, k) => fIso(new Date(dayMs(end) - (6 - k) * 86400000)));
  const rows = days.map((date) => { const v = values.get(date); return { date, v: v == null || !Number.isFinite(v) ? null : v }; });
  const vals = rows.map((r) => r.v).filter(fin);
  const lo = Math.min(...vals), hi = Math.max(...vals), p = Math.max((hi - lo) * 0.35, pad);
  const domain: [number, number] = type === 'bar' ? [0, max ?? (hi || 1)] : vals.length ? [lo - p, hi + p] : [0, 1];
  const col = (d: string) => (color ? color(d) : C[0]);
  const Tick = ({ x, y, payload }: { x?: number; y?: number; payload?: { value: string } }) => {
    const d = payload ? parseDay(payload.value) : new Date();
    const on = payload?.value === end;
    return (
      <g transform={`translate(${x},${y})`}>
        <text className={'gp-wk-day' + (on ? ' on' : '')} y={14} textAnchor="middle">{fWeekday(d)}</text>
        <text className={'gp-wk-day' + (on ? ' on' : '')} y={30} textAnchor="middle">{fDayNum(d)}</text>
      </g>
    );
  };
  return (
    <ResponsiveContainer width="100%" height={230}>
      <ComposedChart data={rows} margin={{ top: 30, right: 0, bottom: 4, left: 0 }} role="img"
        aria-label={label + ', last 7 days: ' + rows.map((r) => fWeekday(parseDay(r.date)) + ' ' + (r.v == null ? 'no data' : fmt(r.v))).join(', ')}>
        <CartesianGrid vertical={false} stroke="var(--cds-chart-grid)" />
        <ReferenceArea x1={end} x2={end} fill="var(--color-fg)" fillOpacity={0.06} stroke="none" radius={8} />
        <XAxis dataKey="date" axisLine={false} tickLine={false} tick={<Tick />} interval={0} height={40} />
        <YAxis hide domain={domain} />
        {type === 'bar' ? (
          <Bar dataKey="v" maxBarSize={26} radius={3} isAnimationActive={false}>
            {rows.map((r) => <Cell key={r.date} fill={col(r.date)} />)}
            <LabelList dataKey="v" position="top" offset={7} content={valueLabel(fmt, col, rows)} />
          </Bar>
        ) : (
          <>
            <Area dataKey="v" stroke="none" fill={C[0]} fillOpacity={0.08} baseValue={domain[0]} isAnimationActive={false} connectNulls />
            <Line dataKey="v" stroke={C[0]} strokeWidth={2.5} strokeOpacity={0.75} connectNulls isAnimationActive={false}
              dot={{ r: 5, fill: 'var(--color-panel)', stroke: C[0], strokeWidth: 2.5 }} activeDot={false}>
              <LabelList dataKey="v" position="top" offset={11} content={valueLabel(fmt, () => C[0], rows)} />
            </Line>
          </>
        )}
      </ComposedChart>
    </ResponsiveContainer>
  );
}
function valueLabel(fmt: (v: number) => string, col: (d: string) => string, rows: { date: string; v: number | null }[]) {
  return function Label(p: { x?: number | string; y?: number | string; width?: number | string; index?: number; value?: number | string | null }) {
    const r = p.index != null ? rows[p.index] : null;
    if (!r || r.v == null) return null;
    const x = Number(p.x) + (p.width ? Number(p.width) / 2 : 0);
    return <text className="gp-wk-val" x={x} y={Number(p.y) - 7} textAnchor="middle" style={{ fill: col(r.date) }}>{fmt(r.v)}</text>;
  };
}

// ---------- Sleep ----------

/** Hours of deep, REM and light sleep and time awake, with the score on the right axis. */
export function SleepStagesChart() {
  const [range] = useRange('c-sleep');
  const rows = inRange(useCalc((c) => c.sleepNights) ?? [], (r) => dayMs(r.date), range);
  const h = (v: number) => f2(v) + ' h';
  return (
    <ResponsiveContainer width="100%" height={H}>
      <ComposedChart data={rows} margin={MARGIN} barCategoryGap="30%">
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="date" {...xAxisProps} {...dateAxis(rows.map((r) => r.date))} />
        <YAxis yAxisId="L" {...yAxisProps} tickFormatter={(v: number) => v + 'h'} />
        <YAxis yAxisId="R" orientation="right" {...yAxisProps} domain={[40, 100]} ticks={[40, 60, 80, 100]} tickFormatter={f0} />
        <Bar yAxisId="L" dataKey="deep" stackId="s" fill={C[0]} isAnimationActive={false} />
        <Bar yAxisId="L" dataKey="rem" stackId="s" fill={C[1]} isAnimationActive={false} />
        <Bar yAxisId="L" dataKey="light" stackId="s" fill={C[2]} isAnimationActive={false} />
        <Bar yAxisId="L" dataKey="awake" stackId="s" fill={WARN} radius={[3, 3, 0, 0]} isAnimationActive={false} />
        <Line yAxisId="R" dataKey="score" stroke={C[3]} strokeWidth={2} dot={{ r: 3, fill: C[3], stroke: 'none' }} connectNulls {...lineProps} />
        <Tooltip cursor={barCursor} content={tip<(typeof rows)[number]>((r) => ({
          title: 'Night to ' + fDay(parseDay(r.date)),
          rows: [['Score', C[3], fin(r.score) ? f0(r.score) : '—'], ['Deep', C[0], h(r.deep)], ['REM', C[1], h(r.rem)], ['Light', C[2], h(r.light)], ['Awake', WARN, h(r.awake)]],
        }))} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** A bar from falling asleep to waking each night, with 7-day average bedtime and wake time. */
export function SleepTimingChart() {
  const [range] = useRange('c-sleeptime');
  const rows = inRange(useCalc((c) => c.sleepTiming) ?? [], (r) => dayMs(r.date), range).map((r) => ({ ...r, span: [r.bed, r.wake] as [number, number] }));
  if (!rows.length) return <Empty text="No nights with sleep times in the selected period." />;
  const lo = Math.min(...rows.map((r) => Math.min(r.bed, r.bed_7d))), hi = Math.max(...rows.map((r) => Math.max(r.wake, r.wake_7d)));
  const start = Math.floor((lo - 30) / 60) * 60, end = Math.ceil((hi + 30) / 60) * 60;
  const step = end - start > 720 ? 180 : 120;
  const ticks = Array.from({ length: Math.floor((end - start) / step) + 1 }, (_, i) => start + i * step);
  const clock = (v: number) => clockText(v + 18 * 60);
  return (
    <ResponsiveContainer width="100%" height={H}>
      <ComposedChart data={rows} margin={MARGIN} barCategoryGap="30%">
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="date" {...xAxisProps} {...dateAxis(rows.map((r) => r.date))} />
        <YAxis {...yAxisProps} reversed domain={[start, end]} ticks={ticks} tickFormatter={clock} />
        <Bar dataKey="span" fill={C[1]} fillOpacity={0.75} radius={3} maxBarSize={16} isAnimationActive={false} />
        <Line dataKey="bed_7d" stroke={FG} strokeOpacity={0.7} strokeWidth={1.4} strokeDasharray="5 4" dot={false} {...lineProps} />
        <Line dataKey="wake_7d" stroke={FG} strokeOpacity={0.7} strokeWidth={1.4} strokeDasharray="5 4" dot={false} {...lineProps} />
        <Tooltip cursor={barCursor} content={tip<(typeof rows)[number]>((r) => ({
          title: 'Night to ' + fDay(parseDay(r.date)),
          rows: [['Asleep', C[1], r.bed_time], ['Woke', C[1], r.wake_time], ['Time in bed', FG, fDur(r.wake - r.bed)], ['7-day bedtime', FG, clock(r.bed_7d)]],
        }))} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** Nightly consistency with weekly or monthly averages and their change. */
export function SleepConsChart({ rows, weekly }: { rows: { date: string; consistency_pct: number }[]; weekly: boolean }) {
  if (!rows.length) return <Empty text="No nights with sleep times in the selected period." />;
  const step = weekly ? utcMonday : utcMonth;
  const g = groups(rows, (r) => +step.floor(parseDay(r.date))).sort((a, b) => a[0] - b[0])
    .map(([k, rs]) => ({ start: k, end: +step.offset(new Date(k), 1), avg: d3mean(rs, (r) => r.consistency_pct)! }));
  const first = dayMs(rows[0].date), last = dayMs(rows[rows.length - 1].date) + 86400000;
  const data = rows.map((r) => ({ ...r, x: dayMs(r.date) + 43200000 }));
  return (
    <ResponsiveContainer width="100%" height={260}>
      <ComposedChart data={data} margin={{ top: 16, right: 4, bottom: 0, left: 0 }}>
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="x" type="number" domain={[first, last]} {...xAxisProps}
          ticks={g.map((x) => Math.max(x.start, first))} tickFormatter={(v: number) => (weekly ? fDay(new Date(v)) : fMonthShort(new Date(v)))} />
        <YAxis {...yAxisProps} domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(v: number) => v + '%'} />
        <Line dataKey="consistency_pct" stroke={MUTED} strokeWidth={1} strokeOpacity={0.7} dot={false} {...lineProps} />
        {g.map((x, i) => {
          const prev = g[i - 1];
          const ch = prev && prev.avg ? ((x.avg - prev.avg) / prev.avg) * 100 : null;
          const c = ch == null ? FG : ch >= 0 ? OK : WARN;
          const a = Math.max(x.start, first), b = Math.min(x.end, last);
          return (
            <ReferenceLine key={x.start} segment={[{ x: a, y: x.avg }, { x: b, y: x.avg }]} stroke={c} strokeWidth={3} strokeLinecap="round" ifOverflow="hidden"
              label={(p: { viewBox?: { x?: number; y?: number; width?: number } }) => {
                const vx = (p.viewBox?.x ?? 0) + 3, vy = p.viewBox?.y ?? 0, w = p.viewBox?.width ?? 0;
                if (w < 6) return <g />;
                return (
                  <g>
                    <text className="gp-wk-val" x={vx} y={vy - 8} style={{ fill: 'var(--color-fg)' }}>{f0(x.avg)}%</text>
                    {ch != null && w > 34 && <text className="gp-wk-val" x={vx} y={vy + 18} style={{ fill: c }}>{(ch >= 0 ? '+' : '−') + f0(Math.abs(ch))}%</text>}
                  </g>
                );
              }} />
          );
        })}
        <Tooltip cursor={cursor} content={tip<(typeof data)[number]>((r) => ({ title: 'Night to ' + fDay(parseDay(r.date)), rows: [['Consistency', OK, r.consistency_pct + '%']] }))} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
