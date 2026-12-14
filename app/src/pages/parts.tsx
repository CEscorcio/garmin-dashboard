import { useState, type ReactNode } from 'react';
import { PolarAngleAxis, RadialBar, RadialBarChart, ResponsiveContainer } from 'recharts';
import type { MetricKey, Sport, TodayValue } from '../data/calcs';
import type { CsvRow } from '../data/csv';
import { useCalc, useDataState } from '../data/store';
import { num, paceSec } from '../data/util';
import { dayMs, f0, f1, fDay, fDur, fLong, fN, parseDay, show } from '../lib/format';
import { inRange, useRange } from '../lib/range';
import { C } from '../charts/common';
import { Fail, V } from '../components/ui';
import { Spark } from '../components/widgets';

/** Small ring with the value in the middle, for the fitness and fatigue tiles. */
export function Gauge({ frac, color, value }: { frac: number | null; color: string; value: ReactNode }) {
  const v = frac == null ? 0 : Math.max(0.02, Math.min(1, frac)) * 100;
  return (
    <div className="gp-gauge">
      <div className="gp-ring" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <RadialBarChart data={[{ v }]} innerRadius="77%" outerRadius="93%" startAngle={90} endAngle={-270} margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
            <PolarAngleAxis type="number" domain={[0, 100]} tick={false} axisLine={false} />
            <RadialBar dataKey="v" cornerRadius={4} background={{ fill: 'var(--cds-chart-grid)' }} fill={color} isAnimationActive={false} />
          </RadialBarChart>
        </ResponsiveContainer>
      </div>
      <span className="gp-big"><V>{value}</V></span>
    </div>
  );
}

const TREND = { up: '↑ rising', down: '↓ falling', flat: '→ stable' } as const;
/** A value card: latest reading, change vs the 4-week average, and a 30-day sparkline. */
export function ValueCard({ k, c, label, badge, big, sub, cap }: {
  k: MetricKey; c: number; label: string; badge?: (v: TodayValue) => ReactNode; big: (v: TodayValue) => ReactNode; sub: (v: TodayValue) => ReactNode; cap: (v: TodayValue) => ReactNode;
}) {
  const v = useCalc((x) => x.todayValues[k]);
  const color = C[c % C.length];
  return (
    <article className="gp-card gp-vcard" style={{ ['--gp-c' as string]: color }}>
      <div className="gp-vhead">
        <span className="gp-vdot" style={{ background: color }} /><span className="gp-vlabel">{label}</span>
        {badge && v && <span className="gp-badge">{badge(v)}</span>}
        <span className="gp-trend">{v?.trend ? TREND[v.trend] : ''}</span>
      </div>
      <span className="gp-big"><V>{v && v.value != null ? big(v) : null}</V></span>
      <span className="gp-sub">{v ? sub(v) : <V>{null}</V>}</span>
      <span className="gp-cap">{v ? cap(v) : <V>{null}</V>}</span>
      <Spark k={k} c={c} />
    </article>
  );
}
export const signed = (v: number | null | undefined) => (v == null ? '—' : (v > 0 ? '+' : '') + fN(v));
export const dateOf = (v: TodayValue) => (v.date ? fLong(parseDay(v.date)) : '—');

const RUN_COLS: [string, string, (a: CsvRow) => string, boolean?][] = [
  ['date', 'Date', (a) => fDay(parseDay(String(a.date)))], ['name', 'Session', (a) => a.name || '—'], ['distance_km', 'Km', (a) => show(num(a.distance_km), f1), true],
  ['duration_min', 'Min', (a) => show(num(a.duration_min), f0), true], ['avg_pace', 'Pace /km', (a) => a.avg_pace || '—', true], ['avg_hr', 'Avg HR', (a) => show(num(a.avg_hr), f0), true],
  ['load', 'Load', (a) => show(num(a.load), f0), true], ['training_effect', 'Training effect', (a) => a.training_effect || '—'],
];
const BIKE_COLS: typeof RUN_COLS = [
  ['date', 'Date', (a) => fDay(parseDay(String(a.date)))], ['name', 'Session', (a) => a.name || '—'], ['type', 'Where', (a) => (a.type === 'indoor' ? 'Indoor' : 'Outdoor')],
  ['distance_km', 'Km', (a) => show(num(a.distance_km), f1), true], ['duration_min', 'Min', (a) => show(num(a.duration_min), f0), true],
  ['avg_speed_kmh', 'Km/h', (a) => show(num(a.avg_speed_kmh), f1), true], ['avg_power_w', 'Watts', (a) => show(num(a.avg_power_w), f0), true],
  ['avg_hr', 'Avg HR', (a) => show(num(a.avg_hr), f0), true], ['elevation_m', 'Elev m', (a) => show(num(a.elevation_m), f0), true], ['load', 'Load', (a) => show(num(a.load), f0), true],
];
const TEXT_COLS = new Set(['date', 'name', 'training_effect', 'type']);

/** Every run or ride in the period: searchable by name, sortable by any column. */
export function ActivityTable({ sport }: { sport: Sport }) {
  const id = 't-' + sport;
  const [range] = useRange(id);
  const acts = useCalc((c) => c.src.activities);
  const loading = useDataState().status === 'loading';
  const [sort, setSort] = useState({ key: 'date', dir: -1 });
  const [q, setQ] = useState('');
  const cols = sport === 'run' ? RUN_COLS : BIKE_COLS;
  const val = (a: CsvRow): string | number | null => {
    const v = a[sort.key];
    if (sort.key === 'avg_pace') return v ? paceSec(v) : null;
    if (TEXT_COLS.has(sort.key)) return String(v || '');
    return v == null ? null : Number(v);
  };
  const qq = q.trim().toLowerCase();
  const rows = inRange((acts ?? []).filter((a) => a.sport === sport), (a) => dayMs(String(a.date)), range, 1)
    .filter((a) => !qq || String(a.name || '').toLowerCase().includes(qq))
    .sort((p, r) => { const x = val(p), y = val(r); if (x == null) return 1; if (y == null) return -1; return (x < y ? -1 : x > y ? 1 : 0) * sort.dir; });
  const click = (key: string) => setSort((s) => (s.key === key ? { key, dir: -s.dir } : { key, dir: key === 'name' || key === 'avg_pace' ? 1 : -1 }));
  return (
    <>
      <input className="gp-search" type="search" placeholder={`Search ${sport === 'run' ? 'runs' : 'rides'} by name`} aria-label={`Search ${sport === 'run' ? 'runs' : 'rides'} by name`} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="gp-table-wrap">
        <table className={'gp-table' + (loading ? ' dash-skeleton' : '')} id={id}>
          <thead>
            <tr>
              {cols.map(([key, label, , n]) => (
                <th key={key} className={n ? 'num' : undefined} tabIndex={0} aria-sort={sort.key === key ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}
                  onClick={() => click(key)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); click(key); } }}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={String(a.activity_id)}>{cols.map(([key, , fmt, n]) => <td key={key} className={n ? 'num' : undefined}>{fmt(a)}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

const ZCOLORS = { run: ['#4a9fd8', '#0f9f86', '#2f9e44', '#d4920a', '#dc5129'], bike: ['#8a96a3', '#4a9fd8', '#0f9f86', '#2f9e44', '#d4920a', '#e2722a', '#dc5129'] };
/** Training zones with the time spent in each over the selected period. */
export function ZoneList({ sport }: { sport: Sport }) {
  const id = 'zl-' + sport;
  const [range] = useRange(id);
  const state = useDataState();
  const zones = (useCalc((c) => c.zones) ?? []).filter((z) => z.sport === sport);
  const acts = inRange((useCalc((c) => c.src.activities) ?? []).filter((a) => a.sport === sport), (a) => dayMs(String(a.date)), range, 1);
  if (state.status === 'loading') return <div className="gp-zlist dash-skeleton" id={id} />;
  if (state.status === 'error') return <div className="gp-zlist" id={id}><Fail /></div>;
  const col = sport === 'run' ? 'z' : 'p';
  const mins = zones.map((_, i) => acts.reduce((s, a) => s + (num(a[col + (i + 1) + '_min']) || 0), 0));
  const total = mins.reduce((s, v) => s + v, 0), maxM = Math.max(1, ...mins);
  const noun = sport === 'run' ? 'runs' : 'rides';
  return (
    <div className="gp-zlist" id={id}>
      {zones.map((z, i) => (
        <div className="gp-zrow" key={z.zone}>
          <span className="gp-zsw" style={{ background: ZCOLORS[sport][i] }} />
          <div className="gp-zname"><b>{z.zone} </b>{z.name}</div>
          <div className="gp-zrange">
            {z.high == null ? `${z.low}+ ${z.unit}` : `${z.low}–${z.high} ${z.unit}`}
            {z.pct_low != null && <span>{z.pct_high == null ? `  ·  >${z.pct_low - 1}%` : `  ·  ${z.pct_low}–${z.pct_high}%`}</span>}
          </div>
          <div className="gp-zbar"><span style={{ width: (mins[i] / maxM) * 100 + '%', background: ZCOLORS[sport][i] }} /></div>
          <div className="gp-ztime"><b>{mins[i] ? fDur(mins[i]) : '0m'}</b><span>{' · ' + (total ? f0((mins[i] / total) * 100) : 0) + '%'}</span></div>
        </div>
      ))}
      <div className="gp-ztotal">{total ? `${fDur(total)} in zones across ${acts.length} ${noun}` : `No ${noun} with zone data in this period`}</div>
    </div>
  );
}
