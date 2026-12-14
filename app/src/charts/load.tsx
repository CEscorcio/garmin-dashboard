import {
  Area, Bar, CartesianGrid, Cell, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { useCalc } from '../data/store';
import { inRange, useRange } from '../lib/range';
import { dayMs, f0, f1, f2, fDay, fLong, fMonth, fMonthShort, fSigned, parseDay } from '../lib/format';
import {
  activeDot, AXIS, dateAxis, niceAxis, BAD, barCursor, BLUE, C, cursor, FG, gridProps, H, MARGIN, MUTED, OK, REF, tip, WARN, xAxisProps, yAxisProps,
} from './common';


/** Fitness (CTL), fatigue (ATL), form (TSB) and daily load. */
export function PmcChart() {
  const [range] = useRange('c-pmc90');
  const rows = inRange(useCalc((c) => c.pmc) ?? [], (r) => dayMs(r.date), range);
  const yL = niceAxis(0, Math.max(1, ...rows.map((r) => Math.max(r.load, r.ctl, r.atl))) * 1.05);
  const yR = niceAxis(Math.min(-10, ...rows.map((r) => r.tsb)), Math.max(10, ...rows.map((r) => r.tsb)));
  return (
    <ResponsiveContainer width="100%" height={320}>
      <ComposedChart data={rows} margin={MARGIN}>
        <defs>
          <linearGradient id="g-ctl" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={C[0]} stopOpacity={0.26} /><stop offset="1" stopColor={C[0]} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="date" {...xAxisProps} {...dateAxis(rows.map((r) => r.date))} />
        <YAxis yAxisId="L" {...yAxisProps} tickFormatter={f0} domain={yL.domain} ticks={yL.ticks} />
        <YAxis yAxisId="R" orientation="right" {...yAxisProps} tickFormatter={f0} domain={yR.domain} ticks={yR.ticks} />
        <ReferenceLine yAxisId="R" y={0} stroke={REF} strokeDasharray="3 4" />
        <Bar yAxisId="L" dataKey="load" fill={MUTED} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
        <Area yAxisId="L" dataKey="ctl" stroke={C[0]} strokeWidth={2} fill="url(#g-ctl)" activeDot={activeDot} isAnimationActive={false} />
        <Line yAxisId="L" dataKey="atl" stroke={C[1]} strokeWidth={2} dot={false} activeDot={activeDot} isAnimationActive={false} />
        <Line yAxisId="R" dataKey="tsb" stroke={C[2]} strokeWidth={2} strokeDasharray="5 4" dot={false} activeDot={activeDot} isAnimationActive={false} />
        <Tooltip cursor={cursor} content={tip<(typeof rows)[number]>((r) => ({
          title: fLong(parseDay(r.date)),
          rows: [['CTL', C[0], f1(r.ctl)], ['ATL', C[1], f1(r.atl)], ['TSB', C[2], f1(r.tsb)], ['Load', MUTED, f0(r.load)]],
        }))} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

const zoneOf = (v: number) => (v > 1.5 ? 'Risk' : v > 1.3 ? 'Caution' : v >= 0.8 ? 'Optimal' : 'Recovery');
const ZONE_COLOR: Record<string, string> = { Recovery: BLUE, Optimal: OK, Caution: WARN, Risk: BAD };

/** Acute:chronic workload ratio over coloured zones. */
export function AcwrChart() {
  const [range] = useRange('c-acwr');
  const rows = inRange(useCalc((c) => c.pmc) ?? [], (r) => dayMs(r.date), range);
  const top = Math.max(2, ...rows.map((r) => r.acwr));
  const last = rows[rows.length - 1];
  const bands: [number, number, string, string][] = [[0, 0.8, BLUE, 'Recovery'], [0.8, 1.3, OK, 'Optimal'], [1.3, 1.5, WARN, 'Caution'], [1.5, top, BAD, 'Risk']];
  return (
    <ResponsiveContainer width="100%" height={H}>
      <ComposedChart data={rows} margin={MARGIN}>
        <XAxis dataKey="date" {...xAxisProps} {...dateAxis(rows.map((r) => r.date))} />
        <YAxis {...yAxisProps} tickFormatter={f1} domain={niceAxis(0, top).domain} ticks={niceAxis(0, top).ticks} />
        {bands.map(([lo, hi, color, label]) => (
          <ReferenceArea key={label} y1={lo} y2={hi} fill={color} fillOpacity={0.13} stroke="none" ifOverflow="hidden"
            label={{ value: label, position: 'insideTopLeft', fill: color, fontSize: 13, fontWeight: 600 }} />
        ))}
        {bands.slice(0, 3).map(([, hi, color]) => <ReferenceLine key={hi} y={hi} stroke={color} strokeOpacity={0.5} />)}
        <Line dataKey="acwr" stroke={FG} strokeOpacity={0.85} strokeWidth={1.6} isAnimationActive={false} activeDot={activeDot}
          dot={(p: { cx?: number; cy?: number; index?: number }) => (p.index === rows.length - 1 && last
            ? <circle key="last" cx={p.cx} cy={p.cy} r={4} fill={ZONE_COLOR[zoneOf(last.acwr)]} stroke="var(--color-panel)" strokeWidth={2} />
            : <g key={p.index} />)} />
        <Tooltip cursor={cursor} content={tip<(typeof rows)[number]>((r) => ({ title: fLong(parseDay(r.date)), rows: [['ACWR', FG, f2(r.acwr) + ' · ' + zoneOf(r.acwr)]] }))} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** Weekly load, weeks up more than 10% in red, and the change on the week before. */
export function LoadSafetyChart() {
  const [range] = useRange('c-loadsafety');
  const rows = inRange(useCalc((c) => c.weeklyLoad) ?? [], (r) => dayMs(r.week), range, 28);
  const chs = rows.map((r) => r.change_pct).filter((v): v is number => v != null);
  const m = Math.min(200, Math.max(50, ...chs.map(Math.abs)));
  const data = rows.map((r) => ({ ...r, ch: r.change_pct == null ? null : Math.max(-m, Math.min(m, r.change_pct)) }));
  const fP = (v: number) => fSigned(v) + '%';
  const yL = niceAxis(0, Math.max(1, ...rows.map((r) => r.load)));
  const yR = niceAxis(-m, m);
  return (
    <ResponsiveContainer width="100%" height={H}>
      <ComposedChart data={data} margin={MARGIN}>
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="week" {...xAxisProps} {...dateAxis(data.map((r) => r.week))} />
        <YAxis yAxisId="L" {...yAxisProps} tickFormatter={f0} domain={yL.domain} ticks={yL.ticks} />
        <YAxis yAxisId="R" orientation="right" {...yAxisProps} width={52} tickFormatter={fP} domain={yR.domain} ticks={yR.ticks} />
        <ReferenceLine yAxisId="R" y={0} stroke={REF} strokeDasharray="3 4" />
        <Bar yAxisId="L" dataKey="load" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false}>
          {data.map((r) => <Cell key={r.week} fill={r.over_10 ? BAD : MUTED} fillOpacity={r.over_10 ? 0.85 : 1} />)}
        </Bar>
        <Line yAxisId="R" dataKey="ch" stroke={C[1]} strokeWidth={1.6} dot={{ r: 2.5, fill: C[1], stroke: 'none' }} activeDot={activeDot} connectNulls isAnimationActive={false} />
        <Tooltip cursor={barCursor} content={tip<(typeof data)[number]>((r) => ({
          title: 'Week of ' + fDay(parseDay(r.week)),
          rows: [['Load', MUTED, f0(r.load)], ['Change', C[1], r.change_pct == null ? '—' : fP(r.change_pct)]],
        }))} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** Change in fitness over 7 days, green when rising and blue when falling. */
export function RampChart() {
  const [range] = useRange('c-ramp');
  const rows = inRange(useCalc((c) => c.ramp) ?? [], (r) => dayMs(r.date), range);
  const mx = Math.max(2, ...rows.map((r) => Math.abs(r.ramp)));
  const yA = niceAxis(-mx, mx);
  const data = rows.map((r) => ({ ...r, up: Math.max(0, r.ramp), dn: Math.min(0, r.ramp) }));
  return (
    <ResponsiveContainer width="100%" height={200}>
      <ComposedChart data={data} margin={MARGIN}>
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="date" {...xAxisProps} {...dateAxis(data.map((r) => r.date))} />
        <YAxis {...yAxisProps} domain={yA.domain} ticks={yA.ticks} tickFormatter={(v: number) => fSigned(v)} />
        <Area dataKey="up" type="stepAfter" stroke={OK} strokeWidth={1.5} fill={OK} fillOpacity={0.22} isAnimationActive={false} activeDot={false} />
        <Area dataKey="dn" type="stepAfter" stroke={BLUE} strokeWidth={1.5} fill={BLUE} fillOpacity={0.22} isAnimationActive={false} activeDot={false} />
        <ReferenceLine y={0} stroke={AXIS} />
        <Tooltip cursor={cursor} content={tip<(typeof data)[number]>((r) => ({
          title: fLong(parseDay(r.date)), rows: [['Ramp', r.ramp < 0 ? BLUE : OK, fSigned(r.ramp, f1)], ['Fitness (CTL)', C[0], f1(r.ctl)]],
        }))} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** 7-day load × monotony as bars, monotony as a line with its 2.0 limit. */
export function MonotonyChart() {
  const [range] = useRange('c-mono');
  const rows = inRange(useCalc((c) => c.pmc) ?? [], (r) => dayMs(r.date), range);
  const yL = niceAxis(0, Math.max(1, ...rows.map((r) => r.strain)));
  const yR = niceAxis(0, Math.max(2.5, ...rows.map((r) => r.monotony)));
  return (
    <ResponsiveContainer width="100%" height={H}>
      <ComposedChart data={rows} margin={MARGIN}>
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="date" {...xAxisProps} {...dateAxis(rows.map((r) => r.date))} />
        <YAxis yAxisId="L" {...yAxisProps} tickFormatter={f0} domain={yL.domain} ticks={yL.ticks} />
        <YAxis yAxisId="R" orientation="right" {...yAxisProps} tickFormatter={f1} domain={yR.domain} ticks={yR.ticks} />
        <Bar yAxisId="L" dataKey="strain" fill={MUTED} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        <ReferenceLine yAxisId="R" y={2} stroke="var(--cds-chart-status-critical)" strokeDasharray="5 4" />
        <Line yAxisId="R" dataKey="monotony" stroke={C[1]} strokeWidth={2} dot={false} activeDot={activeDot} isAnimationActive={false} />
        <Tooltip cursor={cursor} content={tip<(typeof rows)[number]>((r) => ({
          title: fLong(parseDay(r.date)), rows: [['Monotony', C[1], f2(r.monotony)], ['Load × monotony', MUTED, f0(r.strain)], ['7-day load', MUTED, f0(r.week_load)]],
        }))} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

const SPORTS = [['run_h', C[0], 'Run'], ['bike_h', C[2], 'Bike'], ['swim_h', C[1], 'Swim'], ['other_h', C[3], 'Other']] as const;
/** Hours per month by sport. */
export function SportMixChart() {
  const [range] = useRange('c-sportmix');
  const rows = inRange(useCalc((c) => c.sportmix) ?? [], (r) => dayMs(r.month + '-01'), range, 62);
  return (
    <ResponsiveContainer width="100%" height={H}>
      <ComposedChart data={rows} margin={MARGIN}>
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="month" tickFormatter={(v: string) => fMonthShort(parseDay(v + '-01'))} {...xAxisProps} />
        <YAxis {...yAxisProps} tickFormatter={(v: number) => v + ' h'} />
        {SPORTS.map(([k, color], i) => (
          <Bar key={k} dataKey={k} stackId="h" fill={color} maxBarSize={40} isAnimationActive={false} radius={i === SPORTS.length - 1 ? [4, 4, 0, 0] : 0} />
        ))}
        <Tooltip cursor={barCursor} content={tip<(typeof rows)[number]>((r) => ({
          title: fMonth(parseDay(r.month + '-01')),
          rows: [...SPORTS.map(([k, color, name]): [string, string, string] => [name, color, f1(r[k]) + ' h']), ['Total', FG, f1(r.total_h) + ' h']],
        }))} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
