import {
  Bar, CartesianGrid, Cell, ComposedChart, LabelList, Line, ReferenceLine, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis,
} from 'recharts';
import { useCalc } from '../data/store';
import type { BestKey, Sport } from '../data/calcs';
import { num, paceSec, paceText } from '../data/util';
import { inRange, useRange } from '../lib/range';
import { dayMs, f0, f1, f2, fDay, fLong, fMin, fMonth, fMonthShort, parseDay } from '../lib/format';
import { activeDot, dateAxis, niceAxis, BAD, barCursor, C, cursor, gridProps, H, MARGIN, MUTED, OK, REF, tip, WARN, xAxisProps, yAxisProps } from './common';
import { Empty } from '../components/ui';

const monthTick = (v: string) => fMonthShort(parseDay(v + '-01'));
const lineProps = { isAnimationActive: false, activeDot } as const;

/** Running distance each day and the rolling 7-day total. */
export function RunYearChart() {
  const [range] = useRange('c-run-year');
  const rows = inRange(useCalc((c) => c.runMileage) ?? [], (r) => dayMs(r.date), range);
  return (
    <ResponsiveContainer width="100%" height={H}>
      <ComposedChart data={rows} margin={MARGIN} barCategoryGap="30%">
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="date" {...xAxisProps} {...dateAxis(rows.map((r) => r.date))} />
        <YAxis {...yAxisProps} width={52} tickFormatter={(v: number) => v + ' km'} />
        <Bar dataKey="km" fill={C[0]} fillOpacity={0.45} isAnimationActive={false} />
        <Line dataKey="km_7d" stroke={C[0]} strokeWidth={1.6} dot={false} {...lineProps} />
        <Tooltip cursor={cursor} content={tip<(typeof rows)[number]>((r) => ({
          title: fLong(parseDay(r.date)), rows: [['7-day total', C[0], f1(r.km_7d) + ' km'], ['That day', C[0], r.km > 0 ? f1(r.km) + ' km' : 'Rest']],
        }))} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** Distance per Monday-to-Sunday week; the week in progress is lighter. */
export function WeeklyChart({ sport, id }: { sport: Sport; id: string }) {
  const [range] = useRange(id);
  const rows = inRange((useCalc((c) => c.weekly) ?? []).filter((r) => r.sport === sport), (r) => dayMs(r.week), range, 28);
  return (
    <ResponsiveContainer width="100%" height={H}>
      <ComposedChart data={rows} margin={{ ...MARGIN, top: 18 }}>
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="week" {...xAxisProps} {...dateAxis(rows.map((r) => r.week))} />
        <YAxis {...yAxisProps} width={52} tickFormatter={(v: number) => v + ' km'} />
        <Bar dataKey="distance_km" fill={C[0]} radius={[4, 4, 0, 0]} maxBarSize={32} isAnimationActive={false}>
          {rows.map((r, i) => <Cell key={r.week} fill={C[0]} fillOpacity={i === rows.length - 1 ? 0.55 : 1} />)}
          {rows.length <= 14 && <LabelList dataKey="distance_km" position="top" className="gp-tick" formatter={(v: number) => (v > 0 ? f0(v) : '')} />}
        </Bar>
        <Tooltip cursor={barCursor} content={tip<(typeof rows)[number]>((r) => ({
          title: 'Week of ' + fDay(parseDay(r.week)),
          rows: [['Distance', C[0], f1(r.distance_km) + ' km'], ['Moving time', MUTED, f1(r.time_h) + ' h'], ['Sessions', MUTED, f0(r.count)], ['Load', MUTED, f0(r.load)]],
        }))} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** Share of each week's running time by heart-rate zone group. */
export function RunIntensityChart() {
  const [range] = useRange('c-run-intensity');
  const rows = inRange(useCalc((c) => c.runZoneWeeks) ?? [], (r) => dayMs(r.week), range, 28).filter((r) => r.total_min > 0);
  return (
    <ResponsiveContainer width="100%" height={H}>
      <ComposedChart data={rows} margin={MARGIN} barCategoryGap="18%">
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="week" {...xAxisProps} {...dateAxis(rows.map((r) => r.week))} />
        <YAxis {...yAxisProps} domain={[0, 100]} ticks={[0, 20, 40, 60, 80, 100]} tickFormatter={(v: number) => v + '%'} />
        <Bar dataKey="easy_pct" stackId="z" fill={OK} fillOpacity={0.75} isAnimationActive={false} />
        <Bar dataKey="mid_pct" stackId="z" fill={WARN} fillOpacity={0.75} isAnimationActive={false} />
        <Bar dataKey="max_pct" stackId="z" fill={BAD} fillOpacity={0.75} isAnimationActive={false} />
        <ReferenceLine y={80} stroke={REF} strokeDasharray="5 4" />
        <Tooltip cursor={barCursor} content={tip<(typeof rows)[number]>((r) => ({
          title: 'Week of ' + fDay(parseDay(r.week)),
          rows: [['Z1–2 easy', OK, `${f0(r.easy_pct)}% · ${fMin(r.easy_min)}`], ['Z3–4', WARN, `${f0(r.mid_pct)}% · ${fMin(r.mid_min)}`], ['Z5', BAD, `${f0(r.max_pct)}% · ${fMin(r.max_min)}`]],
        }))} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** Two values per session over time: pace and heart rate for runs, power and speed for rides. */
export function TrendChart({ sport, id }: { sport: Sport; id: string }) {
  const [range] = useRange(id);
  const run = sport === 'run';
  const acts = useCalc((c) => c.src.activities) ?? [];
  const all = acts.filter((a) => a.sport === sport).map((a) => ({
    date: String(a.date).slice(0, 10), name: a.name || '', a: run ? paceSec(a.avg_pace) : num(a.avg_power_w), b: run ? num(a.avg_hr) : num(a.avg_speed_kmh),
  })).filter((r) => Number.isFinite(r.a) && Number.isFinite(r.b)).sort((p, q) => (p.date < q.date ? -1 : 1));
  const rows = inRange(all, (r) => dayMs(r.date), range, 1).map((r, i) => ({ ...r, i }));
  if (!rows.length) return <Empty text={`No ${run ? 'runs' : 'rides'} in the selected period.`} />;
  const colB = run ? C[1] : C[2];
  const fa = run ? paceText : (v: number) => f0(v) + ' W';
  const fb = run ? (v: number) => f0(v) + ' bpm' : (v: number) => (Number.isInteger(v) ? f0(v) : f1(v)) + ' km/h';
  const pad = (lo: number, hi: number, p: number) => niceAxis(lo - p, hi + p);
  const ea = [Math.min(...rows.map((r) => r.a)), Math.max(...rows.map((r) => r.a))], eb = [Math.min(...rows.map((r) => r.b)), Math.max(...rows.map((r) => r.b))];
  return (
    <ResponsiveContainer width="100%" height={H}>
      <ComposedChart data={rows} margin={MARGIN}>
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="i" tickFormatter={(i: number) => (rows[i] ? fDay(parseDay(rows[i].date)) : '')} {...xAxisProps} />
        <YAxis yAxisId="L" {...yAxisProps} width={56} tickFormatter={fa} {...pad(ea[0], ea[1], run ? 15 : 10)} reversed={run} />
        <YAxis yAxisId="R" orientation="right" {...yAxisProps} width={62} tickFormatter={fb} {...pad(eb[0], eb[1], run ? 4 : 1)} />
        <Line yAxisId="L" dataKey="a" stroke={C[0]} strokeWidth={1.5} strokeOpacity={0.7} dot={{ r: 3, fill: C[0], stroke: 'none' }} {...lineProps} />
        <Line yAxisId="R" dataKey="b" stroke={colB} strokeWidth={1.5} strokeOpacity={0.7} dot={{ r: 3, fill: colB, stroke: 'none' }} {...lineProps} />
        <Tooltip cursor={cursor} content={tip<(typeof rows)[number]>((r) => ({
          title: fDay(parseDay(r.date)) + ' · ' + r.name,
          rows: [[run ? 'Pace' : 'Power', C[0], run ? paceText(r.a) + ' /km' : f0(r.a) + ' W'], [run ? 'Heart rate' : 'Speed', colB, fb(r.b)]],
        }))} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** Easy-run efficiency and heart rate per week. */
export function EfficiencyChart() {
  const [range] = useRange('c-eff');
  const rows = inRange(useCalc((c) => c.efficiency) ?? [], (r) => dayMs(r.week), range, 28);
  if (!rows.length) return <Empty text="Garmin has no data for this chart in the selected period." />;
  return (
    <ResponsiveContainer width="100%" height={H}>
      <ComposedChart data={rows} margin={MARGIN}>
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="week" {...xAxisProps} {...dateAxis(rows.map((r) => r.week))} />
        <YAxis yAxisId="L" {...yAxisProps} tickFormatter={f2} domain={['auto', 'auto']} />
        <YAxis yAxisId="R" orientation="right" {...yAxisProps} width={62} tickFormatter={(v: number) => f0(v) + ' bpm'} domain={['auto', 'auto']} />
        <Line yAxisId="L" dataKey="ef" stroke={C[0]} strokeWidth={2} dot={{ r: 2.5, fill: C[0], stroke: 'none' }} {...lineProps} />
        <Line yAxisId="R" dataKey="avg_hr" stroke={C[1]} strokeWidth={2} dot={{ r: 2.5, fill: C[1], stroke: 'none' }} {...lineProps} />
        <Tooltip cursor={cursor} content={tip<(typeof rows)[number]>((r) => ({
          title: 'Week of ' + fDay(parseDay(r.week)),
          rows: [['Efficiency', C[0], f2(r.ef)], ['Average heart rate', C[1], f0(r.avg_hr) + ' bpm'], ['Easy pace', MUTED, r.avg_pace + ' /km'], ['Easy runs', MUTED, f0(r.runs)]],
        }))} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

const BEST_LINES: [BestKey, string, string][] = [['1k', '1 km', C[0]], ['5k', '5 km', C[1]], ['10k', '10 km', C[2]], ['half', 'Half marathon', C[3]]];
/** Each month's best pace per distance; faster is higher. */
export function BestChart() {
  const [range] = useRange('c-best');
  const rows = inRange(useCalc((c) => c.bestEfforts) ?? [], (r) => dayMs(r.month + '-01'), range, 62);
  if (!rows.length) return <Empty text="Garmin has no data for this chart in the selected period." />;
  return (
    <ResponsiveContainer width="100%" height={H}>
      <ComposedChart data={rows} margin={MARGIN}>
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="month" tickFormatter={monthTick} {...xAxisProps} />
        <YAxis {...yAxisProps} reversed tickFormatter={paceText} domain={['auto', 'auto']} />
        {BEST_LINES.map(([k, , color]) => (
          <Line key={k} dataKey={`pace_${k}_s`} stroke={color} strokeWidth={2} dot={{ r: 2.5, fill: color, stroke: 'none' }} connectNulls {...lineProps} />
        ))}
        <Tooltip cursor={cursor} content={tip<(typeof rows)[number]>((r) => ({
          title: fMonth(parseDay(r.month + '-01')),
          rows: BEST_LINES.map(([k, name, color]): [string, string, string] => { const v = r[`pace_${k}_s`]; return [name, color, v ? paceText(v) + ' /km' : '—']; }),
        }))} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** Cadence and stride length per run. */
export function FormChart() {
  const [range] = useRange('c-form');
  const acts = useCalc((c) => c.src.activities) ?? [];
  const all = acts.filter((a) => a.sport === 'run' && num(a.cadence_spm) > 0)
    .map((a) => ({ date: String(a.date).slice(0, 10), cad: num(a.cadence_spm), stride: num(a.stride_cm) || null, name: a.name || '' }))
    .sort((p, q) => (p.date < q.date ? -1 : 1));
  const rows = inRange(all, (r) => dayMs(r.date), range, 1).map((r, i) => ({ ...r, i }));
  if (!rows.length) return <Empty text="Garmin has no data for this chart in the selected period." />;
  return (
    <ResponsiveContainer width="100%" height={H}>
      <ComposedChart data={rows} margin={MARGIN}>
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="i" tickFormatter={(i: number) => (rows[i] ? fDay(parseDay(rows[i].date)) : '')} {...xAxisProps} />
        <YAxis yAxisId="L" {...yAxisProps} width={62} tickFormatter={(v: number) => f0(v) + ' spm'} domain={['auto', 'auto']} />
        <YAxis yAxisId="R" orientation="right" {...yAxisProps} width={54} tickFormatter={(v: number) => f0(v) + ' cm'} domain={['auto', 'auto']} />
        <Line yAxisId="L" dataKey="cad" stroke={C[0]} strokeWidth={2} dot={{ r: 2.5, fill: C[0], stroke: 'none' }} {...lineProps} />
        <Line yAxisId="R" dataKey="stride" stroke={C[2]} strokeWidth={2} dot={{ r: 2.5, fill: C[2], stroke: 'none' }} connectNulls {...lineProps} />
        <Tooltip cursor={cursor} content={tip<(typeof rows)[number]>((r) => ({
          title: fLong(parseDay(r.date)),
          rows: [['Cadence', C[0], f0(r.cad) + ' spm'], ['Stride length', C[2], r.stride ? f0(r.stride) + ' cm' : '—'], ['Session', MUTED, r.name]],
        }))} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** Estimated FTP per month with the best 20-minute power behind it. */
export function FtpChart() {
  const [range] = useRange('c-ftp');
  const rows = inRange(useCalc((c) => c.ftpTrend) ?? [], (r) => dayMs(r.month + '-01'), range, 62);
  if (!rows.length) return <Empty text="Garmin has no data for this chart in the selected period." />;
  const w = (v: number) => f0(v) + ' W';
  return (
    <ResponsiveContainer width="100%" height={H}>
      <ComposedChart data={rows} margin={MARGIN}>
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="month" tickFormatter={monthTick} {...xAxisProps} />
        <YAxis {...yAxisProps} width={54} tickFormatter={w} domain={['auto', 'auto']} />
        <Line dataKey="ftp_w" stroke={C[0]} strokeWidth={2} dot={{ r: 2.5, fill: C[0], stroke: 'none' }} {...lineProps} />
        <Scatter dataKey="best_20m_w" fill={MUTED} isAnimationActive={false} />
        <Tooltip cursor={cursor} content={tip<(typeof rows)[number]>((r) => ({
          title: fMonth(parseDay(r.month + '-01')), rows: [['Estimated FTP', C[0], w(r.ftp_w)], ['Best 20-min power', MUTED, w(r.best_20m_w)]],
        }))} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** Best average power by duration, last 90 days vs the 90 before, on a log time axis. */
export function PowerCurveChart() {
  const rows = (useCalc((c) => c.powerCurve) ?? []).filter((r) => r.recent_w != null || r.previous_w != null);
  if (!rows.length) return <Empty text="No rides with power in the last 180 days." />;
  const w = (v: number | null) => (v == null ? '—' : f0(v) + ' W');
  const yA = niceAxis(0, Math.max(...rows.flatMap((r) => [r.recent_w ?? 0, r.previous_w ?? 0])) * 1.08);
  return (
    <ResponsiveContainer width="100%" height={H}>
      <ComposedChart data={rows} margin={{ ...MARGIN, top: 22, left: 8, right: 16 }}>
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="seconds" type="number" scale="log" domain={[5, 3600]} ticks={rows.map((r) => r.seconds)}
          tickFormatter={(s: number) => rows.find((r) => r.seconds === s)?.duration ?? ''} {...xAxisProps} interval={0} />
        <YAxis {...yAxisProps} width={54} tickFormatter={(v: number) => v + ' W'} domain={yA.domain} ticks={yA.ticks} />
        <Line dataKey="previous_w" stroke={MUTED} strokeWidth={2} strokeDasharray="5 4" dot={false} connectNulls {...lineProps} />
        <Line dataKey="recent_w" stroke={C[0]} strokeWidth={2} dot={{ r: 3.5, fill: C[0], stroke: 'none' }} connectNulls {...lineProps}>
          <LabelList dataKey="recent_w" position="top" offset={8} className="gp-end" formatter={(v: number | null) => (v == null ? '' : f0(v))} />
        </Line>
        <Tooltip cursor={cursor} content={tip<(typeof rows)[number]>((r) => ({
          title: 'Best ' + r.duration, rows: [['Last 90 days', C[0], w(r.recent_w)], ['Previous 90 days', MUTED, w(r.previous_w)]],
        }))} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
