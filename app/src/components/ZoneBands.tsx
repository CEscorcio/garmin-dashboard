// Training zones as rows of coloured bands on one scale, like the zone images made for the owner.
import { useEffect, useRef, useState } from 'react';
import type { ZonePlan } from '../data/csv';
import { paceSec, paceText } from '../data/util';

const COL = { Z1: '#97a3b8', Z2: '#4f86f7', Z3: '#2fa344', Z4: '#f09d00', Z5: '#e64642' } as const;
const LT_COL = ['#4f86f7', '#f09d00', '#e64642'];

interface Band { name: string; from: number; to: number; label: string; color: string }
interface Mark { at: number; label: string; kind: 'line' | 'arrow' }
interface Row { title: string; bands: Band[]; marks?: Mark[] }

/** Draws the rows on one axis from lo to hi (left to right), with ticks. */
function Bands({ rows, lo, hi, ticks, tick, caption, label }: { rows: Row[]; lo: number; hi: number; ticks: number[]; tick: (v: number) => string; caption: string; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth || 640));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const small = w < 520;
  const pad = small ? 14 : 6, rowH = 92, barH = 44, top = 8;
  const H = top + rows.length * rowH + 44;
  const x = (v: number) => pad + ((v - lo) / (hi - lo)) * (w - 2 * pad);
  // Every other tick on a narrow screen, so the labels do not touch.
  const shown = small ? ticks.filter((_, i) => i % 2 === 0) : ticks;
  return (
    <div className="gp-zb" ref={box}>
      <svg width="100%" height={H} viewBox={`0 0 ${w} ${H}`} role="img" aria-label={label}>
        {ticks.map((t) => <line key={t} x1={x(t)} x2={x(t)} y1={0} y2={H - 30} stroke="var(--cds-chart-grid)" strokeDasharray="4 4" />)}
        {rows.map((r, i) => {
          const y0 = top + i * rowH, by = y0 + 30;
          return (
            <g key={r.title}>
              <text className="gp-zb-title" x={pad} y={y0 + 14}>{r.title}</text>
              {r.bands.map((b) => {
                const a = x(b.from), bw = Math.max(0, x(b.to) - a);
                const name = bw > b.name.length * 9 + 6, range = bw > b.label.length * 7 + 8;
                return (
                  <g key={b.name}>
                    <rect x={a + 1.5} y={by} width={Math.max(0, bw - 3)} height={barH} rx={5} fill={b.color} />
                    {name && <text className="gp-zb-name" x={a + bw / 2} y={by + (range ? 20 : 27)} textAnchor="middle">{b.name}</text>}
                    {range && <text className="gp-zb-range" x={a + bw / 2} y={by + 36} textAnchor="middle">{b.label}</text>}
                  </g>
                );
              })}
              {r.marks?.map((m, k) => m.kind === 'line' ? (
                <g key={m.label}>
                  <line x1={x(m.at)} x2={x(m.at)} y1={by - 6} y2={by + barH + 6} stroke="var(--color-fg)" strokeWidth={2} />
                  <text className="gp-zb-mark" x={x(m.at)} y={by + barH + 20 + (k > 0 && Math.abs(x(m.at) - x(r.marks![k - 1].at)) < m.label.length * 7.5 ? 14 : 0)} textAnchor="middle">{m.label}</text>
                </g>
              ) : (
                <g key={m.label}>
                  <path d={`M${x(m.at) - 5},${by - 9}h10l-5,7z`} fill="var(--color-fg)" />
                  {!small && <text className="gp-zb-arrow" x={x(m.at)} y={by - 13 - (k % 2 && r.marks!.length > 1 && Math.abs(x(m.at) - x(r.marks![k - 1].at)) < m.label.length * 7 ? 15 : 0)}
                    textAnchor={k === 0 && r.marks!.length > 1 ? 'end' : k === r.marks!.length - 1 && r.marks!.length > 1 ? 'start' : 'middle'}>{m.label}</text>}
                </g>
              ))}
            </g>
          );
        })}
        {shown.map((t) => <text key={t} className="gp-tick" x={x(t)} y={H - 14} textAnchor={x(t) < 20 ? 'start' : x(t) > w - 20 ? 'end' : 'middle'}>{tick(t)}</text>)}
      </svg>
      {small && (
        <div className="gp-zb-list">
          {rows.map((r) => (
            <div key={r.title}>
              <b>{r.title}</b>
              {r.bands.map((b) => <span key={b.name}><i style={{ background: b.color }} />{b.name} {b.label}</span>)}
              {r.marks?.filter((m) => m.kind === 'arrow').map((m) => <span key={m.label}>▼ {m.label}</span>)}
            </div>
          ))}
        </div>
      )}
      <p className="gp-zb-cap">{caption}</p>
    </div>
  );
}

const Z = ['Z1', 'Z2', 'Z3', 'Z4', 'Z5'] as const;

/** Heart-rate zones: the watch's current ones (when known), the recommended ones and the LT1/LT2 system. */
export function HrZoneBands({ plan }: { plan: ZonePlan }) {
  const { hr } = plan;
  // Scale from 100 bpm (or lower, for low zones) to just past the highest zone edge.
  const top = Math.max(hr.max, ...(hr.garmin ?? []).map((z) => z[1]), ...hr.proposed.map((z) => z[1]));
  const lo = Math.min(100, Math.floor(Math.min(...hr.proposed.map((z) => z[0])) / 10) * 10), hi = Math.ceil((top + 1) / 10) * 10;
  const hrTicks: number[] = [];
  for (let t = lo; t <= hi; t += 10) hrTicks.push(t);
  const lab = (z: [number, number], i: number, n: number) => (i === 0 ? '≤' + z[1] : i === n - 1 ? z[0] + '–' + z[1] : z[0] + '–' + z[1]);
  const rows: Row[] = [
    ...(hr.garmin?.length === 5 ? [{ title: 'Your watch now', bands: hr.garmin.map((z, i) => ({ name: Z[i], from: Math.max(lo, z[0]), to: z[1] + 1, label: lab(z, i, 5), color: COL[Z[i]] })) }] : []),
    { title: `Recommended (LT2 = ${hr.lt2} bpm)`, bands: hr.proposed.map((z, i) => ({ name: Z[i], from: Math.max(lo, z[0]), to: z[1] + 1, label: i === 0 ? '<' + (z[1] + 1) : z[0] + '–' + z[1], color: COL[Z[i]] })) },
    {
      title: 'LT1 / LT2', marks: [{ at: hr.lt1, label: 'LT1 ' + hr.lt1, kind: 'line' }, { at: hr.lt2, label: 'LT2 ' + hr.lt2, kind: 'line' }],
      bands: [
        { name: 'Zone 1', from: lo, to: hr.lt1, label: '<' + hr.lt1, color: LT_COL[0] },
        { name: 'Zone 2', from: hr.lt1, to: hr.lt2, label: `${hr.lt1}–${hr.lt2}`, color: LT_COL[1] },
        { name: 'Zone 3', from: hr.lt2, to: hr.max + 1, label: '>' + hr.lt2, color: LT_COL[2] },
      ],
    },
  ];
  return <Bands rows={rows} lo={lo} hi={hi} ticks={hrTicks} tick={String}
    caption={`bpm · max HR ${hr.max}${hr.rest ? ' · resting ' + hr.rest : ''}`} label={`Heart-rate zones. Recommended: ${rows[rows.length - 2].bands.map((b) => b.name + ' ' + b.label).join(', ')}`} />;
}

/** Pace zones, faster to the right, with race paces marked. */
export function PaceZoneBands({ plan }: { plan: ZonePlan }) {
  const { pace } = plan;
  // Axis in negative seconds per km, so faster paces sit to the right.
  const s = (t: string) => -paceSec(t);
  const zs = pace.zones.map(([a, b]) => [s(a), s(b) + 1] as const);
  const lo = zs[0][0], hi = zs[4][1] - 1;
  const lab = (i: number) => (i === 0 ? '>' + pace.zones[1][0] : i === 4 ? '<' + pace.zones[4][0] : pace.zones[i][1] + '–' + pace.zones[i][0]);
  const rows: Row[] = [
    { title: `Pace zones (LT2 = ${pace.lt2}/km)`, marks: pace.races.map(([label, t]) => ({ at: s(t), label, kind: 'arrow' as const })),
      bands: zs.map(([a, b], i) => ({ name: Z[i], from: a, to: b, label: lab(i), color: COL[Z[i]] })) },
    {
      title: 'LT1 / LT2', marks: [{ at: s(pace.lt1), label: 'LT1 ' + pace.lt1, kind: 'line' }, { at: s(pace.lt2), label: 'LT2 ' + pace.lt2, kind: 'line' }],
      bands: [
        { name: 'Zone 1', from: lo, to: s(pace.lt1), label: '>' + pace.lt1, color: LT_COL[0] },
        { name: 'Zone 2', from: s(pace.lt1), to: s(pace.lt2), label: `${pace.lt2}–${pace.lt1}`, color: LT_COL[1] },
        { name: 'Zone 3', from: s(pace.lt2), to: hi, label: '<' + pace.lt2, color: LT_COL[2] },
      ],
    },
  ];
  const ticks: number[] = [];
  for (let t = lo; t <= hi; t += 20) ticks.push(t);
  return <Bands rows={rows} lo={lo} hi={hi} ticks={ticks} tick={(v) => paceText(-v)}
    caption="pace (min/km) · faster →" label={`Pace zones: ${rows[0].bands.map((b) => b.name + ' ' + b.label).join(', ')}`} />;
}
