import { useState } from 'react';
import { Area, AreaChart, PolarAngleAxis, RadialBar, RadialBarChart, ResponsiveContainer, YAxis } from 'recharts';
import { utcMonday } from 'd3-time';
import type { DayMinutes, MetricKey } from '../data/calcs';
import { useCalc } from '../data/store';
import { fin } from '../data/util';
import { dayMs, f1, fDur, fLong, fMonthShort, parseDay } from '../lib/format';
import { inRange, useRange } from '../lib/range';
import { C } from '../charts/common';

/** A round progress ring drawn with Recharts' radial bar. */
export function Ring({ frac, color, label, thick = 11 }: { frac: number | null; color: string; label: string; thick?: number }) {
  const v = frac == null ? 0 : Math.max(0, Math.min(0.999, frac)) * 100;
  const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const outer = 96, inner = outer - thick;
  return (
    <div className="gp-wh-ring" role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <RadialBarChart data={[{ v }]} innerRadius={`${inner}%`} outerRadius={`${outer}%`} startAngle={90} endAngle={-270} margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
          <PolarAngleAxis type="number" domain={[0, 100]} tick={false} axisLine={false} />
          <RadialBar dataKey="v" cornerRadius={thick} background={{ fill: 'var(--wh-track)' }} fill={color}
            style={{ filter: v ? `drop-shadow(0 0 6px ${color})` : undefined }} isAnimationActive={!reduce} animationDuration={900} />
        </RadialBarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Training Effect 0–5 with today's target band. */
export function TeScale({ lo, hi }: { lo: number | null; hi: number | null }) {
  const W = 600, pad = 8, y = 12, h = 46;
  const x = (v: number) => pad + (v / 5) * (W - 2 * pad);
  return (
    <div className="gp-te">
      <svg viewBox={`0 0 ${W} ${h}`} width="100%" height={h} preserveAspectRatio="none" role="img"
        aria-label={lo != null ? `Target Training Effect ${lo} to ${hi} on a scale of 0 to 5` : 'No suggestion'}>
        <line x1={x(0)} x2={x(5)} y1={y} y2={y} stroke="var(--cds-chart-grid)" strokeWidth={8} strokeLinecap="round" />
        {[1, 2, 3, 4].map((k) => <line key={k} x1={x(k)} x2={x(k)} y1={y - 6} y2={y + 6} stroke="var(--cds-chart-axis)" />)}
        {lo != null && hi != null && <line x1={x(lo) + 4} x2={x(hi) - 4} y1={y} y2={y} stroke="var(--color-ok)" strokeWidth={10} strokeLinecap="round" />}
      </svg>
      <div className="gp-te-nums">{[0, 1, 2, 3, 4, 5].map((k) => <span key={k}>{k}</span>)}</div>
    </div>
  );
}

/** The last 30 days of one daily value as a small area line. */
export function Spark({ k, c }: { k: MetricKey; c: number }) {
  const dm = useCalc((x) => x.dailyMetrics) ?? [];
  const pts = dm.filter((r) => fin(r[k])).map((r) => ({ d: dayMs(r.date), v: r[k] as number }));
  if (!pts.length) return <div className="gp-spark" />;
  const end = pts[pts.length - 1].d;
  const rows = pts.filter((r) => r.d >= end - 29 * 86400000);
  const lo = Math.min(...rows.map((r) => r.v)), hi = Math.max(...rows.map((r) => r.v)), p = (hi - lo) * 0.15 || 1;
  const color = C[c % C.length];
  return (
    <div className="gp-spark" role="img" aria-label={`Last 30 days, from ${f1(lo)} to ${f1(hi)}`}>
      <ResponsiveContainer width="100%" height={44}>
        <AreaChart data={rows} margin={{ top: 3, right: 3, bottom: 0, left: 3 }}>
          <YAxis hide domain={[lo - p, hi + p]} />
          <Area dataKey="v" stroke={color} strokeWidth={2} fill={color} fillOpacity={0.1} isAnimationActive={false} dot={false} activeDot={false} baseValue={lo - p} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

const LEVEL_OP = [0, 0.3, 0.55, 0.8, 1];
const level = (m: number) => (m <= 0 ? 0 : m < 30 ? 1 : m < 60 ? 2 : m < 90 ? 3 : 4);
/** One square per day, a column per week, shaded by training time. */
export function ConsistencyHeatmap() {
  const [range] = useRange('c-consistency');
  const rows = inRange(useCalc((c) => c.consistency) ?? [], (r) => dayMs(r.date), range, 28);
  const [hover, setHover] = useState<{ r: DayMinutes; x: number; y: number } | null>(null);
  const [width, setWidth] = useState(800);
  if (!rows.length) return null;
  const first = utcMonday.floor(parseDay(rows[0].date)), last = parseDay(rows[rows.length - 1].date);
  const nW = utcMonday.count(first, last) + 1;
  const lab = 30, top = 16, gap = 3;
  const cell = Math.max(9, Math.min(18, Math.floor((Math.max(260, width) - lab) / nW) - gap));
  const W = lab + nW * (cell + gap), H = top + 7 * (cell + gap);
  const months: { x: number; t: string }[] = [];
  let lastM = -1, lastX = -Infinity;
  for (let w = 0; w < nW; w++) {
    const ws = utcMonday.offset(first, w), px = lab + w * (cell + gap);
    if (ws.getUTCMonth() === lastM) continue;
    lastM = ws.getUTCMonth();
    const t = fMonthShort(ws), tw = t.length * 7.5;
    if (px < lastX + 6 || px + tw > W) continue;
    months.push({ x: px, t });
    lastX = px + tw;
  }
  return (
    <div className="gp-heat" ref={(el) => { if (el && Math.abs(el.clientWidth - width) > 4) setWidth(el.clientWidth); }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ maxWidth: 'none' }} role="img" aria-label="Training time per day">
        {['Mon', '', 'Wed', '', 'Fri', '', 'Sun'].map((t, i) => t && <text key={t} className="gp-tick" x={0} y={top + i * (cell + gap) + cell / 2} dy="0.32em">{t}</text>)}
        {months.map((m) => <text key={m.x} className="gp-tick" x={m.x} y={10}>{m.t}</text>)}
        {rows.map((r) => {
          const d = parseDay(r.date);
          const wk = utcMonday.count(first, utcMonday.floor(d)), dow = (d.getUTCDay() + 6) % 7, lv = level(r.minutes);
          const x = lab + wk * (cell + gap), y = top + dow * (cell + gap);
          return (
            <rect key={r.date} x={x} y={y} width={cell} height={cell} rx={2}
              fill={lv ? 'var(--color-ok)' : 'transparent'} fillOpacity={LEVEL_OP[lv]} stroke="var(--color-border-line)" strokeWidth={lv ? 0 : 1}
              onPointerEnter={() => setHover({ r, x: x + cell + 8, y: y - 4 })} onPointerLeave={() => setHover(null)} />
          );
        })}
      </svg>
      {hover && (
        <div className="gp-tip" style={{ left: Math.min(hover.x, Math.max(0, W - 150)), top: Math.max(0, hover.y) }}>
          <div className="gp-tip-date">{fLong(parseDay(hover.r.date))}</div>
          <div>{hover.r.minutes ? fDur(hover.r.minutes) + ' of training' : 'Rest day'}</div>
        </div>
      )}
    </div>
  );
}

/** A 24-hour dial: last night's sleep against the usual window. */
export function BodyClockDial() {
  const r = useCalc((c) => c.bodyClock);
  const S = 290, c = S / 2, R = 96;
  const a = (min: number) => (min / 1440) * 2 * Math.PI;
  const pt = (r0: number, m: number) => [Math.sin(a(m)) * r0, -Math.cos(a(m)) * r0];
  const arc = (r0: number, b: number, w: number) => { const p = pt(r0, b), q = pt(r0, w); return `M${p}A${r0},${r0} 0 ${w - b > 720 ? 1 : 0} 1 ${q}`; };
  const label = r ? `Body clock: last night ${r.shift_text}. Usual sleep ${r.usual_bed_time} to ${r.usual_wake_time}.` : 'Body clock: not enough nights with sleep times';
  const moon = r ? pt((R - 12) * 0.78, r.bed) : [0, 0];
  return (
    <svg viewBox={`0 0 ${S} ${S}`} width="100%" height={S} role="img" aria-label={label}>
      <g transform={`translate(${c},${c})`}>
        <circle r={R + 22} fill="none" stroke="#2c3641" />
        <circle r={R - 22} fill="none" stroke="#1e262f" strokeWidth={14} />
        {([['00', 0], ['06', 360], ['12', 720], ['18', 1080]] as const).map(([t, m]) => {
          const x = Math.sin(a(m)), y = -Math.cos(a(m));
          return (
            <g key={t}>
              <line x1={x * (R + 16)} y1={y * (R + 16)} x2={x * (R + 22)} y2={y * (R + 22)} stroke="#6b7684" />
              <text className="gp-tick" x={x * (R + 34)} y={y * (R + 34)} textAnchor="middle" dy="0.35em">{t}</text>
            </g>
          );
        })}
        {r && (
          <>
            <path d={arc(R + 4, r.usual_bed, r.usual_wake)} fill="none" stroke="#8f7bff" strokeWidth={7} strokeDasharray="7 6" opacity={0.8} />
            <path d={arc(R - 12, r.bed, r.wake)} fill="none" stroke="#8f7bff" strokeWidth={9} strokeLinecap="round" />
            <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" transform={`translate(${moon[0] - 7},${moon[1] - 7}) scale(0.6)`} fill="#8f7bff" />
          </>
        )}
      </g>
    </svg>
  );
}
