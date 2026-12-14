import { utcDay, utcMonth } from 'd3-time';
import type { CalDay, CalSession, CalWeek } from '../data/calcs';
import { useCalc, useDataState } from '../data/store';
import { f0, f1, f2, fCalDay, fDay, fDur, fIso, fMonth, fN, parseDay } from '../lib/format';
import { RANGE_DAYS, useParam, useRange } from '../lib/range';
import { Card, Fail, Icon, RangeButtons } from '../components/ui';

const INTENSITY: [string, string][] = [['Recovery', '#4a9fd8'], ['Easy', '#0f9f86'], ['Moderate', '#2f9e44'], ['Hard', '#d4920a'], ['Very hard', '#dc5129']];
const ICOL = Object.fromEntries(INTENSITY);
const tsbColor = (v: number) => (v < -30 ? 'var(--color-bad)' : v < -10 ? 'var(--color-warn)' : 'var(--color-ok)');

export function CalendarPage() {
  const months = useCalc((c) => c.calendarMonths) ?? [];
  const [want, setMonth] = useParam('cal_month');
  const month = months.some((m) => m.month === want) ? want! : '';
  const row = months.find((m) => m.month === month);
  return (
    <>
      <div className="gp-cal-bar">
        <RangeButtons id="cal" />
        <label className="gp-month">Month
          <select className="dash-select" id="cal-month" aria-label="Month" value={month} onChange={(e) => setMonth(e.target.value || null)}>
            <option value="">Latest weeks</option>
            {months.map((m) => <option key={m.month} value={m.month}>{fMonth(parseDay(m.month + '-01'))}</option>)}
          </select>
        </label>
        <span className="gp-cal-mtot" id="cal-mtot">
          {row && <><b>{fMonth(parseDay(row.month + '-01'))}</b> · {fN(row.sessions)} sessions · {fN(row.time_h)} h · {fN(row.distance_km)} km (run {fN(row.run_km)}, bike {fN(row.bike_km)}) · load {fN(row.load)}</>}
        </span>
        <div className="gp-ikey" id="cal-legend" role="img" aria-label="Intensity colours">
          {INTENSITY.map(([k, c]) => <span key={k} title={k}><i style={{ background: c }} />{k === 'Very hard' ? 'V. hard' : k}</span>)}
        </div>
      </div>
      <p className="gp-note">One row per week, newest first. Colour shows each session’s intensity from its heart-rate zones. Each day shows sleep, weight, resting heart rate and Body Battery.</p>
      <div className="gp-cal-wrap"><CalendarGrid month={month} /></div>

      <Card id="card-records" title="Records" note="Your biggest sessions and weeks in the last 12 months."><Records /></Card>
    </>
  );
}

function CalendarGrid({ month }: { month: string }) {
  const [range] = useRange('cal');
  const state = useDataState();
  const sessions = useCalc((c) => c.calendarSessions) ?? [];
  const weeks = useCalc((c) => c.calendarWeeks) ?? [];
  const days = useCalc((c) => c.calendarDays) ?? [];
  if (state.status === 'loading') return <div className="gp-cal dash-skeleton" id="cal" />;
  if (state.status === 'error') return <div className="gp-cal" id="cal"><Fail /></div>;
  const byDay = new Map<string, CalSession[]>();
  sessions.forEach((s) => byDay.set(s.date, [...(byDay.get(s.date) ?? []), s]));
  const info = new Map(days.map((d) => [d.date, d]));
  const today = fIso(new Date());
  let shown: CalWeek[];
  if (month) {
    const mStart = parseDay(month + '-01'), mEnd = utcDay.offset(utcMonth.offset(mStart, 1), -1);
    shown = weeks.filter((w) => { const ws = parseDay(w.week); return ws <= mEnd && utcDay.offset(ws, 6) >= mStart; });
  } else shown = weeks.slice(-Math.max(1, Math.ceil(RANGE_DAYS[range] / 7)));
  return (
    <div className="gp-cal" id="cal">
      {shown.slice().reverse().map((w) => {
        const ws = parseDay(w.week);
        return (
          <div className="gp-cal-week" id={'week-' + w.week} key={w.week}>
            <WeekSummary w={w} />
            {Array.from({ length: 7 }, (_, i) => {
              const d = utcDay.offset(ws, i), key = fIso(d);
              const list = (byDay.get(key) ?? []).slice().sort((a, b) => a.activity_id.localeCompare(b.activity_id));
              return <Day key={key} d={d} info={info.get(key)} sessions={list} today={key === today} out={!!month && key.slice(0, 7) !== month} />;
            })}
          </div>
        );
      })}
    </div>
  );
}

function WeekSummary({ w }: { w: CalWeek }) {
  const ws = parseDay(w.week);
  const val = (v: number | null, f: (v: number) => string) => (v == null || !Number.isFinite(v) ? '—' : f(v));
  const kv: [string, string, string?][] = [
    ['Total', fDur(w.time_min)], ['Load', f0(w.load)], ['Distance', f1(w.distance_km) + ' km'], ['Climb', f0(w.elevation_m) + ' m'],
    ['Fitness', val(w.ctl, f0)], ['Fatigue', val(w.atl, f0)], ['Form', val(w.tsb, f0), w.tsb != null ? tsbColor(w.tsb) : undefined],
    ['Ramp', val(w.ramp, (v) => (v > 0 ? '+' : '') + f1(v))],
  ];
  const sports: ['run' | 'bike', number, number, number][] = [['run', w.run_min, w.run_km, w.run_load], ['bike', w.bike_min, w.bike_km, w.bike_load]];
  return (
    <div className="gp-cal-sum">
      <div className="gp-cal-wkno"><b>Week {w.iso_week}</b><span>{fDay(ws)} – {fDay(utcDay.offset(ws, 6))}</span></div>
      <div className="gp-cal-kv">{kv.map(([k, v, c]) => <span key={k} style={{ display: 'contents' }}><span>{k}</span><b style={c ? { color: c } : undefined}>{v}</b></span>)}</div>
      {sports.filter(([, m]) => m).map(([sp, m, km, ld]) => (
        <div className="gp-cal-sport" key={sp}><Icon kind={sp} color="var(--color-fg-muted)" /><span>{fDur(m)}</span><span>{f1(km)} km</span><span>Load {f0(ld)}</span></div>
      ))}
      {!w.sessions && <div className="gp-cal-empty">No sessions</div>}
    </div>
  );
}

function Day({ d, info, sessions, today, out }: { d: Date; info?: CalDay; sessions: CalSession[]; today: boolean; out: boolean }) {
  return (
    <div className={'gp-cal-day' + (out ? ' out' : '')}>
      <div className={'gp-cal-date' + (today ? ' today' : '')}>{fCalDay(d) + (today ? ' · today' : '')}</div>
      <div className="gp-cal-stats">
        {info?.sleep_h != null && <div><Icon kind="moon" color="var(--color-fg-muted)" /><span>{fDur(info.sleep_h * 60)}</span>{info.sleep_score != null && <b>{f0(info.sleep_score)}</b>}</div>}
        {(info?.weight_kg != null || info?.rhr != null) && (
          <div>
            {info.weight_kg != null && <span className="muted">{f1(info.weight_kg)} kg</span>}
            {info.rhr != null && <><Icon kind="heart" color="var(--color-bad)" /><span>{f0(info.rhr)}</span></>}
          </div>
        )}
        {info?.bb_high != null && <div><Icon kind="bolt" color="var(--color-ok)" /><span>{f0(info.bb_high)}</span><span className="muted">/</span><span>{info.bb_low != null ? f0(info.bb_low) : '—'}</span></div>}
      </div>
      {sessions.map((s) => <Session key={s.activity_id} s={s} />)}
    </div>
  );
}

function Session({ s }: { s: CalSession }) {
  return (
    <div className="gp-wk" style={{ ['--ic' as string]: ICOL[s.intensity] || 'var(--cds-chart-muted)' }}>
      <div className="gp-wk-head">
        <span className="gp-wk-top"><Icon kind={s.sport === 'run' ? 'run' : 'bike'} /><span>{fDur(s.duration_min)}</span></span>
        <span>{(s.distance_km >= 10 ? f0(s.distance_km) : f1(s.distance_km)) + ' km'}</span>
      </div>
      <div className="gp-wk-body">
        {Number.isFinite(s.avg_hr) && s.avg_hr > 0 && <div className="gp-wk-hr">{f0(s.avg_hr)} bpm</div>}
        {s.sport === 'run' && s.avg_pace && <div>{s.avg_pace} /km</div>}
        {s.sport === 'bike' && s.avg_power_w && <div>{f0(s.avg_power_w)} W</div>}
        <div className="gp-wk-int">{s.intensity} · {f2(s.intensity_score)}</div>
        <div className="gp-wk-zones">{s.z_pct.map((p, i) => (p > 0 ? <span key={i} style={{ width: p + '%', background: INTENSITY[i][1] }} /> : null))}</div>
        <div className="gp-wk-name">{s.name}</div>
        <div className="gp-wk-tag">{[s.sport === 'bike' ? (s.type === 'indoor' ? 'Indoor' : 'Outdoor') : null, 'Load ' + f0(s.load)].filter(Boolean).join(' · ')}</div>
      </div>
    </div>
  );
}

function Records() {
  const state = useDataState();
  const rows = useCalc((c) => c.records);
  if (state.status === 'error') return <Fail />;
  return (
    <div className={'gp-records' + (state.status === 'loading' ? ' dash-skeleton' : '')} id="records">
      {rows?.map((r) => (
        <div className="gp-rec" key={r.record}>
          <div className="gp-rec-label">{r.record}</div>
          <div className="gp-rec-value">{r.value_text}</div>
          <div className="gp-rec-meta">{r.record.startsWith('Biggest') ? r.name : fDay(parseDay(r.date)) + ' · ' + r.name}</div>
        </div>
      ))}
    </div>
  );
}
