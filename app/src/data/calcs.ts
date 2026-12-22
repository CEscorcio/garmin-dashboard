// Every figure the dashboard shows, computed from the raw CSV rows.
// The formulas are the same as in the previous version of the app.
import { median } from 'd3-array';
import type { CsvRow, Sources, ZonePlan } from './csv';
import {
  byDate, clockText, date10, dayN, fin, hmMin, isoDay, mean, mondayOf, num, numOrNull, paceSec, paceText, r1, r2, sd,
} from './util';

export type Sport = 'run' | 'bike';
export type Status = 'green' | 'amber' | 'red';

// ---------- Training load ----------

export interface PmcRow { date: string; load: number; ctl: number; atl: number; tsb: number; acwr: number; week_load: number; monotony: number; strain: number }
/** CTL (42-day) and ATL (7-day) load averages, TSB = CTL − ATL, ACWR and 7-day Foster monotony. */
export function pmc(daily: CsvRow[]): PmcRow[] {
  const days = daily.map((r) => ({ date: date10(r.date), load: num(r.load) || 0 })).sort(byDate);
  const first = days.slice(0, 28);
  let ctl = first.reduce((s, d) => s + d.load, 0) / Math.max(1, first.length);
  let atl = ctl;
  return days.map((d, i) => {
    const tsb = ctl - atl;
    ctl += (d.load - ctl) / 42;
    atl += (d.load - atl) / 7;
    const week = days.slice(Math.max(0, i - 6), i + 1).map((x) => x.load);
    const sum = week.reduce((s, v) => s + v, 0);
    const m = sum / week.length;
    const dev = Math.sqrt(week.reduce((s, v) => s + (v - m) ** 2, 0) / week.length);
    const monotony = dev > 0 ? m / dev : 0;
    const month = days.slice(Math.max(0, i - 27), i + 1);
    const chronicWeek = month.reduce((s, x) => s + x.load, 0) / (month.length / 7);
    return {
      date: d.date, load: d.load, ctl: r1(ctl), atl: r1(atl), tsb: r1(tsb), acwr: chronicWeek > 0 ? r2(sum / chronicWeek) : 0,
      week_load: Math.round(sum), monotony: r2(monotony), strain: Math.round(sum * monotony),
    };
  });
}

export interface Latest { date: string; ctl: number; atl: number; tsb: number; acwr: number; ramp: number; week_load: number; monotony: number; strain: number }
export function latest(p: PmcRow[]): Latest | null {
  const last = p[p.length - 1];
  if (!last) return null;
  const before = p[Math.max(0, p.length - 8)];
  return {
    date: last.date, ctl: Math.round(last.ctl), atl: Math.round(last.atl), tsb: Math.round(last.tsb), acwr: last.acwr,
    ramp: r1(last.ctl - before.ctl), week_load: last.week_load, monotony: last.monotony, strain: last.strain,
  };
}

export interface RampRow { date: string; ctl: number; ramp: number }
export const ramp = (p: PmcRow[]): RampRow[] =>
  p.flatMap((r, i) => (i >= 7 ? [{ date: r.date, ctl: r.ctl, ramp: r1(r.ctl - p[i - 7].ctl) }] : []));

export interface WeeklyLoad { week: string; load: number; prev_load: number | null; change_pct: number | null; over_10: boolean }
export function weeklyLoad(daily: CsvRow[]): WeeklyLoad[] {
  const w = new Map<number, number>();
  daily.forEach((r) => { const ws = mondayOf(dayN(r.date)); w.set(ws, (w.get(ws) || 0) + (num(r.load) || 0)); });
  const rows = [...w.entries()].sort((a, b) => a[0] - b[0]);
  return rows.map(([ws, load], i) => {
    const prev = i ? rows[i - 1][1] : null;
    const ch = prev ? Math.round((load / prev - 1) * 100) : null;
    return { week: isoDay(ws), load: Math.round(load), prev_load: prev == null ? null : Math.round(prev), change_pct: ch, over_10: ch != null && ch > 10 };
  });
}

export function loadSafety(w: WeeklyLoad[]): { weeks: number; weeks_over_10: number } {
  const rows = w.slice(1, -1).slice(-52);
  return { weeks: rows.length, weeks_over_10: rows.filter((r) => r.over_10).length };
}

export interface Last7 { metric: 'distance' | 'time' | 'sessions' | 'load'; value: number; avg_4wk: number; change_pct: number | null }
/** Last 7 days vs the 28-day weekly average. Time, sessions and load count every sport. */
export function last7(acts: CsvRow[], all: CsvRow[]): Last7[] {
  const end = Math.max(...all.map((a) => dayN(a.date)));
  const sum = (rows: CsvRow[], n: number, f: (a: CsvRow) => number) => rows.filter((a) => end - dayN(a.date) < n).reduce((s, a) => s + f(a), 0);
  const M: [Last7['metric'], (n: number) => number, number][] = [
    ['distance', (n) => sum(acts, n, (a) => num(a.distance_km) || 0), 1],
    ['time', (n) => sum(all, n, (a) => (num(a.minutes) || 0) / 60), 1],
    ['sessions', (n) => sum(all, n, () => 1), 0],
    ['load', (n) => sum(all, n, (a) => num(a.load) || 0), 0],
  ];
  const rd = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;
  return M.map(([metric, f, d]) => {
    const v = f(7), avg = f(28) / 4;
    return { metric, value: rd(v, d), avg_4wk: r1(avg), change_pct: avg > 0 ? Math.round((v / avg - 1) * 100) : null };
  });
}

export interface SportMonth { month: string; run_h: number; bike_h: number; swim_h: number; other_h: number; total_h: number; load: number }
export function sportmix(all: CsvRow[]): SportMonth[] {
  const m = new Map<string, { run: number; bike: number; swim: number; other: number; load: number }>();
  all.forEach((a) => {
    const k = String(a.date).slice(0, 7);
    const x = m.get(k) || { run: 0, bike: 0, swim: 0, other: 0, load: 0 };
    const key = ({ Run: 'run', Bike: 'bike', Swim: 'swim' } as const)[a.sport as 'Run' | 'Bike' | 'Swim'] || 'other';
    x[key] += num(a.minutes) || 0;
    x.load += num(a.load) || 0;
    m.set(k, x);
  });
  const h = (v: number) => Math.round(v / 6) / 10;
  return [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([month, x]) => ({
    month, run_h: h(x.run), bike_h: h(x.bike), swim_h: h(x.swim), other_h: h(x.other), total_h: h(x.run + x.bike + x.swim + x.other), load: Math.round(x.load),
  }));
}

export interface DayMinutes { date: string; minutes: number }
export function consistency(all: CsvRow[]): DayMinutes[] {
  const m = new Map<string, number>();
  all.forEach((a) => { const k = date10(a.date); m.set(k, (m.get(k) || 0) + (num(a.minutes) || 0)); });
  const keys = [...m.keys()].sort();
  if (!keys.length) return [];
  const out: DayMinutes[] = [];
  for (let d = dayN(keys[0]); d <= dayN(keys[keys.length - 1]); d++) out.push({ date: isoDay(d), minutes: m.get(isoDay(d)) || 0 });
  return out;
}

// ---------- Run and bike ----------

export interface SportSummary {
  sport: Sport; count: number; prev_count: number; distance_km: number; distance_change_pct: number | null; time_h: number; load: number;
  avg_hr: number; avg_pace: string; avg_speed_kmh: number; avg_power_w: number; elevation_m: number;
}
export function sportSummary(acts: CsvRow[]): SportSummary[] {
  const xs = acts.map((a) => ({ sport: a.sport, d: dayN(a.date), dist: num(a.distance_km) || 0, min: num(a.duration_min) || 0, hr: num(a.avg_hr) || 0, load: num(a.load) || 0, power: num(a.avg_power_w) || 0, elev: num(a.elevation_m) || 0 }));
  type X = (typeof xs)[number];
  const end = Math.max(...xs.map((a) => a.d));
  const sum = (l: X[], k: 'dist' | 'min' | 'load' | 'elev') => l.reduce((s, a) => s + a[k], 0);
  const byTime = (l: X[], k: 'hr' | 'power') => { const m = sum(l, 'min'); return m ? l.reduce((s, a) => s + a[k] * a.min, 0) / m : 0; };
  return (['run', 'bike'] as const).map((sport) => {
    const cur = xs.filter((a) => a.sport === sport && end - a.d < 28);
    const prev = xs.filter((a) => a.sport === sport && end - a.d >= 28 && end - a.d < 56);
    const dist = sum(cur, 'dist'), mins = sum(cur, 'min'), pdist = sum(prev, 'dist');
    const pace = dist ? Math.round((mins * 60) / dist) : 0;
    return {
      sport, count: cur.length, prev_count: prev.length, distance_km: r1(dist), distance_change_pct: pdist ? Math.round((dist / pdist - 1) * 100) : null,
      time_h: r1(mins / 60), load: Math.round(sum(cur, 'load')), avg_hr: Math.round(byTime(cur, 'hr')), avg_pace: pace ? paceText(pace) : '',
      avg_speed_kmh: mins ? r1(dist / (mins / 60)) : 0, avg_power_w: Math.round(byTime(cur.filter((a) => a.power > 0), 'power')), elevation_m: Math.round(sum(cur, 'elev')),
    };
  });
}

export interface WeekVolume { sport: Sport; week: string; distance_km: number; time_h: number; load: number; count: number }
export function weekly(acts: CsvRow[]): WeekVolume[] {
  const days = acts.map((a) => dayN(a.date));
  const end = Math.max(...days), first = Math.min(...days);
  const lastMonday = mondayOf(end);
  const nWeeks = Math.round((lastMonday - mondayOf(first)) / 7);
  const out: WeekVolume[] = [];
  for (const sport of ['run', 'bike'] as const) {
    for (let k = nWeeks; k >= 0; k--) {
      const ws = lastMonday - 7 * k;
      const xs = acts.filter((a) => a.sport === sport && dayN(a.date) >= ws && dayN(a.date) < ws + 7);
      const sum = (f: string) => xs.reduce((s, a) => s + (num(a[f]) || 0), 0);
      out.push({ sport, week: isoDay(ws), distance_km: r1(sum('distance_km')), time_h: Math.round(sum('duration_min') / 6) / 10, load: Math.round(sum('load')), count: xs.length });
    }
  }
  return out;
}

export interface RunDay { date: string; km: number; km_7d: number }
export function runMileage(hist: CsvRow[]): RunDay[] {
  const rows = hist.slice().sort(byDate).map((r) => ({ date: date10(r.date), km: num(r.run_km) || 0 }));
  return rows.map((r, i) => ({ ...r, km_7d: r1(rows.slice(Math.max(0, i - 6), i + 1).reduce((s, x) => s + x.km, 0)) }));
}

export interface ZoneWeek { week: string; easy_min: number; mid_min: number; max_min: number; total_min: number; easy_pct: number; mid_pct: number; max_pct: number }
export function runZoneWeeks(hist: CsvRow[]): ZoneWeek[] {
  const weeks = new Map<number, { easy: number; mid: number; max: number }>();
  hist.forEach((r) => {
    const ws = mondayOf(dayN(r.date));
    const z = [1, 2, 3, 4, 5].map((i) => num(r['z' + i + '_min']) || 0);
    const w = weeks.get(ws) || { easy: 0, mid: 0, max: 0 };
    w.easy += z[0] + z[1]; w.mid += z[2] + z[3]; w.max += z[4];
    weeks.set(ws, w);
  });
  return [...weeks.entries()].sort((a, b) => a[0] - b[0]).map(([ws, w]) => {
    const total = w.easy + w.mid + w.max;
    const pct = (v: number) => (total ? Math.round((v / total) * 1000) / 10 : 0);
    return { week: isoDay(ws), easy_min: w.easy, mid_min: w.mid, max_min: w.max, total_min: total, easy_pct: pct(w.easy), mid_pct: pct(w.mid), max_pct: pct(w.max) };
  });
}

export interface EffWeek { week: string; runs: number; ef: number; avg_hr: number; avg_pace: string }
/** Easy runs (Aerobic base or Recovery, ≥3 km, with HR): metres per minute ÷ average HR, per week. */
export function efficiency(acts: CsvRow[]): EffWeek[] {
  const weeks = new Map<number, { n: number; ef: number; hrMin: number; m: number; min: number }>();
  acts.forEach((a) => {
    if (a.sport !== 'run' || !['Aerobic base', 'Recovery'].includes(String(a.training_effect))) return;
    const hr = num(a.avg_hr), km = num(a.distance_km), min = num(a.duration_min);
    if (!(hr > 0 && km >= 3 && min > 0)) return;
    const ws = mondayOf(dayN(a.date));
    const w = weeks.get(ws) || { n: 0, ef: 0, hrMin: 0, m: 0, min: 0 };
    w.n += 1; w.ef += (km * 1000) / min / hr; w.hrMin += hr * min; w.m += km * 1000; w.min += min;
    weeks.set(ws, w);
  });
  return [...weeks.entries()].sort((a, b) => a[0] - b[0]).map(([ws, w]) => ({
    week: isoDay(ws), runs: w.n, ef: r2(w.ef / w.n), avg_hr: Math.round(w.hrMin / w.min), avg_pace: paceText((w.min * 60) / (w.m / 1000)),
  }));
}

const BEST = [['1 km', '1k', 1], ['5 km', '5k', 5], ['10 km', '10k', 10], ['Half marathon', 'half', 21.0975]] as const;
export type BestKey = (typeof BEST)[number][1];
export type BestMonth = { month: string } & Partial<Record<`pace_${BestKey}_s`, number | null>>;
export function bestEfforts(acts: CsvRow[]): BestMonth[] {
  const m = new Map<string, Partial<Record<BestKey, number>>>();
  acts.forEach((a) => {
    if (a.sport !== 'run') return;
    const k = String(a.date).slice(0, 7);
    const x = m.get(k) || {};
    BEST.forEach(([, d]) => { const v = num(a['best_' + d + '_s']); if (v > 0 && (x[d] == null || v < x[d]!)) x[d] = v; });
    m.set(k, x);
  });
  return [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([month, x]) => {
    const r: BestMonth = { month };
    BEST.forEach(([, d, km]) => { r[`pace_${d}_s`] = x[d] ? Math.round(x[d]! / km) : null; });
    return r;
  });
}

export interface BestAll { distance: string; time: string; pace: string; date: string; name: string }
export function bestAll(acts: CsvRow[]): BestAll[] {
  const fmt = (s: number) => { const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = Math.round(s % 60); return (hh ? hh + ':' + String(mm).padStart(2, '0') : String(mm)) + ':' + String(ss).padStart(2, '0'); };
  return BEST.flatMap(([distance, k, km]) => {
    let b: { v: number; a: CsvRow } | null = null;
    acts.forEach((a) => { const v = num(a['best_' + k + '_s']); if (a.sport === 'run' && v > 0 && (!b || v < b.v)) b = { v, a }; });
    if (!b) return [];
    const { v, a } = b as { v: number; a: CsvRow };
    return [{ distance, time: fmt(v), pace: paceText(v / km), date: date10(a.date), name: a.name || '' }];
  });
}

export interface PowerPoint { duration: string; seconds: number; recent_w: number | null; previous_w: number | null }
export function powerCurve(acts: CsvRow[]): PowerPoint[] {
  const end = Math.max(...acts.map((a) => dayN(a.date)));
  const P = [['5s', 5, '5 s'], ['30s', 30, '30 s'], ['1m', 60, '1 min'], ['5m', 300, '5 min'], ['10m', 600, '10 min'], ['20m', 1200, '20 min'], ['60m', 3600, '60 min']] as const;
  const best = (lo: number, hi: number, k: string) => {
    let b: number | null = null;
    acts.forEach((a) => { const age = end - dayN(a.date), v = num(a['pw_' + k]); if (a.sport === 'bike' && age >= lo && age < hi && v > 0 && (b == null || v > b)) b = v; });
    return b;
  };
  return P.map(([k, s, label]) => ({ duration: label, seconds: s, recent_w: best(0, 90, k), previous_w: best(90, 180, k) }));
}

export interface FtpMonth { month: string; best_20m_w: number; ftp_w: number }
export function ftpTrend(acts: CsvRow[]): FtpMonth[] {
  const m = new Map<string, number>();
  acts.forEach((a) => { const v = num(a.pw_20m); if (a.sport !== 'bike' || !(v > 0)) return; const k = String(a.date).slice(0, 7); if (!m.has(k) || v > m.get(k)!) m.set(k, v); });
  return [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([month, v]) => ({ month, best_20m_w: v, ftp_w: Math.round(v * 0.95) }));
}

export interface Thresholds { ftp_w: number | null; ftp_from_intervals: boolean; best_20m_w: number | null; run_lthr_bpm: number; run_threshold_pace: string }
/** FTP from intervals.icu if set, else 95% of best 20-min power (90 days). Run threshold pace: linear fit of pace vs HR. */
export function thresholds(acts: CsvRow[], profile: CsvRow[]): Thresholds {
  const end = Math.max(...acts.map((a) => dayN(a.date)));
  const recent = acts.filter((a) => end - dayN(a.date) < 90);
  const best20 = Math.max(0, ...recent.filter((a) => a.sport === 'bike').map((a) => num(a.pw_20m) || 0));
  const lthr = num(profile[0]?.run_lthr_bpm) || 168;
  const pts = recent.filter((a) => a.sport === 'run' && num(a.avg_hr) > 0 && a.avg_pace).map((a) => [num(a.avg_hr), paceSec(a.avg_pace)] as const);
  let pace: number | null = null;
  if (pts.length >= 5) {
    const n = pts.length, mx = pts.reduce((s, p) => s + p[0], 0) / n, my = pts.reduce((s, p) => s + p[1], 0) / n;
    const b = pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / pts.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
    pace = Math.round(my + b * (lthr - mx));
  }
  const icu = num(profile[0]?.ftp_intervals);
  return {
    ftp_w: icu > 0 ? icu : best20 ? Math.round(best20 * 0.95) : null, ftp_from_intervals: icu > 0, best_20m_w: best20 || null,
    run_lthr_bpm: lthr, run_threshold_pace: pace ? paceText(pace) : '',
  };
}

export type ZoneSource = 'plan' | 'settings' | 'estimate';
export interface RunZones { plan: ZonePlan; source: ZoneSource; paceFrom: 'plan' | 'runs' | null }
/**
 * Heart-rate and pace zones for whoever's data this is.
 * LT2 heart rate: the owner's zone plan if there is one; else the threshold heart rate set on the watch or in
 * intervals.icu; else estimated from the hardest 30–110 minute runs of the last year (average HR adjusted for
 * length: a 40-minute effort runs about 1% above threshold, a 90-minute one about 2% below).
 * LT1 = 89% of LT2. Five zones by % of LT2: <85, 85–89, 90–94, 95–99, ≥100.
 * Paces: the plan's, else set from the threshold pace of the fastest runs of the last 6 months (see below).
 */
export function runZones(acts: CsvRow[], profile: CsvRow[], cfg: CsvRow[], plan: ZonePlan | undefined, best: BestAll[]): RunZones | null {
  const runs = acts.filter((a) => a.sport === 'run' && num(a.avg_hr) > 0);
  const watch = cfg.filter((z) => z.sport === 'run').map((z) => [num(z.low), numOrNull(z.high) ?? num(profile[0]?.run_max_hr) ?? 0] as [number, number]);
  const watchZones = watch.length === 5 && watch.every(([lo]) => Number.isFinite(lo)) ? watch : [];
  if (plan) return { plan: { ...plan, hr: { ...plan.hr, garmin: plan.hr.garmin?.length ? plan.hr.garmin : watchZones } }, source: 'plan', paceFrom: 'plan' };
  if (!runs.length) return null;
  const end = Math.max(...runs.map((a) => dayN(a.date)));
  let lt2 = num(profile[0]?.run_lthr_bpm), source: ZoneSource = 'settings';
  if (!(lt2 > 0)) {
    const est = runs.filter((a) => end - dayN(a.date) < 365 && num(a.duration_min) >= 30 && num(a.duration_min) <= 110)
      .map((a) => num(a.avg_hr) * (1 + (num(a.duration_min) - 60) * 0.0006)).sort((x, y) => y - x).slice(0, 3);
    if (!est.length) return null;
    lt2 = Math.round(mean(est)); source = 'estimate';
  }
  const max = num(profile[0]?.run_max_hr) > lt2 ? num(profile[0]?.run_max_hr) : Math.round(lt2 * 1.1);
  const rest = num(profile[0]?.rest_hr) || 0;
  const lt1 = Math.round(lt2 * 0.89);
  const at = (p: number) => Math.round((lt2 * p) / 100);
  const hrZones: [number, number][] = [[Math.max(100, rest), at(85) - 1], [at(85), lt1], [lt1 + 1, at(94)], [at(94) + 1, lt2 - 1], [lt2, max]];
  // Threshold pace from the fastest runs: each run of 5 km or more in the last 6 months becomes an equivalent
  // one-hour pace (Riegel: pace × (60 / minutes)^0.06), and the best two are averaged. Interval sessions are never
  // picked, because their average pace includes the recoveries. Zone edges then sit at the same ratios to it as the
  // owner's race-based zones: 128%, 118% (LT1), 107% and 100% of the threshold pace in seconds per km.
  const eq = runs.filter((a) => end - dayN(a.date) < 182 && num(a.distance_km) >= 5 && num(a.duration_min) >= 15 && a.avg_pace)
    .map((a) => paceSec(a.avg_pace) * (60 / num(a.duration_min)) ** 0.06).filter((v) => v > 150 && v < 600).sort((x, y) => x - y);
  const pace = eq.length >= 2 ? (() => {
    const T = Math.round(mean(eq.slice(0, 2)));
    const t = (sec: number) => paceText(sec);
    const b = [Math.round(T * 1.28), Math.round(T * 1.18), Math.round(T * 1.07), T]; // Z1|Z2, Z2|Z3 (LT1), Z3|Z4, Z4|Z5 (LT2)
    const slow = Math.ceil((b[0] + 45) / 20) * 20, fast = Math.floor((T - 25) / 20) * 20;
    return {
      lt1: t(b[1] - 1), lt2: t(T),
      zones: [[t(slow), t(b[0] + 1)], [t(b[0]), t(b[1])], [t(b[1] - 1), t(b[2])], [t(b[2] - 1), t(T + 1)], [t(T), t(fast)]] as [string, string][],
      races: best.filter((r) => r.distance === 'Half marathon' || r.distance === '10 km').map((r) => [(r.distance === '10 km' ? '10 km ' : 'Half ') + r.pace, r.pace] as [string, string]),
    };
  })() : null;
  return {
    plan: { hr: { max, rest, lt1, lt2, garmin: watchZones, proposed: hrZones }, pace: pace ?? { lt1: '', lt2: '', zones: [], races: [] } },
    source, paceFrom: pace ? 'runs' : null,
  };
}

export interface Zone { sport: Sport; zone: string; name: string; low: number; high: number | null; unit: string; pct_low: number | null; pct_high: number | null }
export function zonesLive(cfg: CsvRow[], t: Thresholds): Zone[] {
  const run: Zone[] = cfg.filter((z) => z.sport === 'run').map((z) => ({
    sport: 'run', zone: String(z.zone), name: String(z.name), low: num(z.low), high: numOrNull(z.high), unit: String(z.unit || 'bpm'), pct_low: numOrNull(z.pct_low), pct_high: numOrNull(z.pct_high),
  }));
  const ftp = t.ftp_w;
  if (!ftp) return run;
  const P = [['Active recovery', 0, 55], ['Endurance', 56, 75], ['Tempo', 76, 90], ['Threshold', 91, 105], ['VO2 max', 106, 120], ['Anaerobic', 121, 150], ['Neuromuscular', 151, null]] as const;
  const lows = P.map(([, lo]) => Math.round((ftp * lo) / 100));
  return [...run, ...P.map(([name, lo, hi], i): Zone => ({ sport: 'bike', zone: 'Z' + (i + 1), name, low: lows[i], high: i + 1 < P.length ? lows[i + 1] - 1 : null, unit: 'W', pct_low: lo, pct_high: hi }))];
}

// ---------- Calendar ----------

export type Intensity = 'Recovery' | 'Easy' | 'Moderate' | 'Hard' | 'Very hard' | 'Unknown';
export interface CalSession {
  activity_id: string; date: string; sport: string; type: string; name: string; duration_min: number; distance_km: number; avg_hr: number;
  avg_pace: string; avg_power_w: number | null; load: number; z_pct: number[]; intensity_score: number; intensity: Intensity;
}
export function calendarSessions(acts: CsvRow[]): CalSession[] {
  const classes: [number, Intensity][] = [[1.15, 'Recovery'], [1.6, 'Easy'], [2.0, 'Moderate'], [2.5, 'Hard'], [Infinity, 'Very hard']];
  return acts.map((a) => {
    const z = [1, 2, 3, 4, 5].map((i) => num(a['z' + i + '_min']) || 0);
    const t = z.reduce((s, v) => s + v, 0);
    const score = t ? z.reduce((s, v, i) => s + v * (i + 1), 0) / t : 0;
    return {
      activity_id: String(a.activity_id), date: date10(a.date), sport: String(a.sport), type: String(a.type || ''), name: String(a.name || ''),
      duration_min: num(a.duration_min), distance_km: num(a.distance_km), avg_hr: num(a.avg_hr), avg_pace: String(a.avg_pace || ''),
      avg_power_w: num(a.avg_power_w) || null, load: num(a.load), z_pct: z.map((v) => (t ? Math.round((v / t) * 1000) / 10 : 0)),
      intensity_score: r2(score), intensity: t ? classes.find(([lim]) => score < lim)![1] : 'Unknown',
    };
  });
}

export interface CalWeek {
  week: string; iso_week: number; sessions: number; time_min: number; distance_km: number; elevation_m: number; load: number;
  run_min: number; run_km: number; run_load: number; bike_min: number; bike_km: number; bike_load: number;
  ctl: number | null; atl: number | null; tsb: number | null; ramp: number | null;
}
export function calendarWeeks(acts: CsvRow[], p: PmcRow[]): CalWeek[] {
  const isoWeek = (ws: number) => { const thu = ws + 3; const y = new Date(thu * 86400000).getUTCFullYear(); return Math.floor((thu - Date.UTC(y, 0, 1) / 86400000) / 7) + 1; };
  const all = [...acts.map((a) => dayN(a.date)), ...p.map((x) => dayN(x.date))];
  const first = mondayOf(Math.min(...all)), last = mondayOf(Math.max(...all));
  const pmcBy = new Map(p.map((x) => [dayN(x.date), x]));
  const atEnd = (ws: number) => { for (let d = ws + 6; d >= ws; d--) if (pmcBy.has(d)) return pmcBy.get(d)!; return null; };
  const sum = (l: CsvRow[], k: string) => l.reduce((s, a) => s + (num(a[k]) || 0), 0);
  const out: CalWeek[] = [];
  for (let ws = first; ws <= last; ws += 7) {
    const xs = acts.filter((a) => { const d = dayN(a.date); return d >= ws && d < ws + 7; });
    const run = xs.filter((a) => a.sport === 'run'), bike = xs.filter((a) => a.sport === 'bike');
    const e = atEnd(ws), pe = atEnd(ws - 7);
    out.push({
      week: isoDay(ws), iso_week: isoWeek(ws), sessions: xs.length, time_min: Math.round(sum(xs, 'duration_min')), distance_km: r1(sum(xs, 'distance_km')),
      elevation_m: Math.round(sum(xs, 'elevation_m')), load: Math.round(sum(xs, 'load')),
      run_min: Math.round(sum(run, 'duration_min')), run_km: r1(sum(run, 'distance_km')), run_load: Math.round(sum(run, 'load')),
      bike_min: Math.round(sum(bike, 'duration_min')), bike_km: r1(sum(bike, 'distance_km')), bike_load: Math.round(sum(bike, 'load')),
      ctl: e ? Math.round(e.ctl) : null, atl: e ? Math.round(e.atl) : null, tsb: e ? Math.round(e.tsb) : null, ramp: e && pe ? r1(e.ctl - pe.ctl) : null,
    });
  }
  return out;
}

export interface CalDay { date: string; sleep_h: number | null; sleep_score: number | null; rhr: number | null; bb_high: number | null; bb_low: number | null; weight_kg: number | null }
export function calendarDays(hl: CsvRow[], health: CsvRow[]): CalDay[] {
  const weights = new Map(health.filter((r) => r.weight_kg != null).map((r) => [date10(r.date), Number(r.weight_kg)]));
  return hl.map((r) => {
    const d = date10(r.date);
    return { date: d, sleep_h: numOrNull(r.sleep_h), sleep_score: numOrNull(r.sleep_score), rhr: numOrNull(r.rhr_bpm), bb_high: numOrNull(r.bb_high), bb_low: numOrNull(r.bb_low), weight_kg: weights.get(d) ?? null };
  });
}

export interface CalMonth { month: string; sessions: number; time_h: number; distance_km: number; run_km: number; bike_km: number; load: number }
export function calendarMonths(acts: CsvRow[]): CalMonth[] {
  const m = new Map<string, { sessions: number; min: number; distance_km: number; run_km: number; bike_km: number; load: number }>();
  acts.forEach((a) => {
    const k = String(a.date).slice(0, 7);
    const x = m.get(k) || { sessions: 0, min: 0, distance_km: 0, run_km: 0, bike_km: 0, load: 0 };
    const km = num(a.distance_km) || 0;
    x.sessions += 1; x.min += num(a.duration_min) || 0; x.distance_km += km; x.load += num(a.load) || 0;
    if (a.sport === 'run') x.run_km += km; else if (a.sport === 'bike') x.bike_km += km;
    m.set(k, x);
  });
  return [...m.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([month, x]) => ({
    month, sessions: x.sessions, time_h: r1(x.min / 60), distance_km: r1(x.distance_km), run_km: r1(x.run_km), bike_km: r1(x.bike_km), load: Math.round(x.load),
  }));
}

export interface RecordRow { record: string; value_text: string; date: string; name: string }
export function records(acts: CsvRow[]): RecordRow[] {
  const top = (rows: CsvRow[], f: (a: CsvRow) => number) => rows.reduce<CsvRow | null>((b, a) => (f(a) > (b ? f(b) : -Infinity) ? a : b), null);
  const out: RecordRow[] = [];
  const add = (record: string, a: CsvRow | null, text: (a: CsvRow) => string) => { if (a) out.push({ record, value_text: text(a), date: date10(a.date), name: a.name || '' }); };
  const runs = acts.filter((a) => a.sport === 'run'), rides = acts.filter((a) => a.sport === 'bike');
  add('Longest run', top(runs, (a) => num(a.distance_km)), (a) => num(a.distance_km).toFixed(1) + ' km');
  add('Longest ride', top(rides, (a) => num(a.distance_km)), (a) => num(a.distance_km).toFixed(1) + ' km');
  const dur = (m: number) => Math.floor(m / 60) + 'h' + String(Math.round(m % 60)).padStart(2, '0') + 'm';
  add('Longest session', top(acts, (a) => num(a.duration_min)), (a) => dur(num(a.duration_min)));
  add('Highest load', top(acts, (a) => num(a.load)), (a) => String(Math.round(num(a.load))));
  (['run', 'bike'] as const).forEach((sport) => {
    const w = new Map<number, number>();
    acts.filter((a) => a.sport === sport).forEach((a) => { const ws = mondayOf(dayN(a.date)); w.set(ws, (w.get(ws) || 0) + (num(a.distance_km) || 0)); });
    let best: [number, number] | null = null;
    w.forEach((km, ws) => { if (!best || km > best[1]) best = [ws, km]; });
    if (best) {
      const [ws, km] = best as [number, number];
      out.push({ record: sport === 'run' ? 'Biggest running week' : 'Biggest cycling week', value_text: km.toFixed(1) + ' km', date: isoDay(ws), name: 'Week of ' + isoDay(ws) });
    }
  });
  return out;
}

// ---------- Health ----------

export interface HealthLatest { weight_kg: number; weight_change_kg: number; rhr_7d: number; rhr_90d: number }
export function healthLatest(health: CsvRow[]): HealthLatest | null {
  const rows = health.slice().sort(byDate);
  const weigh = rows.filter((r) => fin(num(r.weight_kg)));
  const last = weigh[weigh.length - 1];
  if (!last || !rows.length) return null;
  const base = weigh.find((r) => dayN(r.date) >= dayN(last.date) - 30)!;
  const end = dayN(rows[rows.length - 1].date);
  const avg = (xs: CsvRow[], k: string) => mean(xs.map((r) => num(r[k])).filter(Number.isFinite));
  return {
    weight_kg: num(last.weight_kg), weight_change_kg: r1(num(last.weight_kg) - num(base.weight_kg)),
    rhr_7d: r1(avg(rows.filter((r) => end - dayN(r.date) < 7), 'rhr_bpm')), rhr_90d: r1(avg(rows, 'rhr_bpm')),
  };
}

export interface RhrRow { date: string; rhr: number; rhr_7d: number | null }
export function healthRolling(health: CsvRow[]): RhrRow[] {
  const rows = health.slice().sort(byDate);
  return rows.map((r, i) => {
    const v = rows.slice(Math.max(0, i - 6), i + 1).map((x) => num(x.rhr_bpm)).filter(Number.isFinite);
    return { date: date10(r.date), rhr: num(r.rhr_bpm), rhr_7d: v.length ? r1(mean(v)) : null };
  });
}

export interface LongRow {
  date: string; bb_high: number | null; bb_low: number | null; rhr: number | null; sleep: number | null;
  bb_high_7d: number | null; bb_low_7d: number | null; rhr_7d: number | null; rhr_base: number | null; rhr_lo: number | null; rhr_hi: number | null;
  sleep_30d: number | null; sleep_lo: number | null; sleep_hi: number | null;
}
/** Daily Body Battery, resting HR and sleep score with 7-day averages and a 30-day normal range (mean ± 1 SD). */
export function healthLongStats(hl: CsvRow[]): LongRow[] {
  const rows = hl.slice().sort(byDate).map((r) => ({ date: date10(r.date), bb_high: numOrNull(r.bb_high), bb_low: numOrNull(r.bb_low), rhr: numOrNull(r.rhr_bpm), sleep: numOrNull(r.sleep_score) }));
  const rr = (v: number) => (fin(v) ? r1(v) : null);
  const stat = (i: number, k: 'bb_high' | 'bb_low' | 'rhr' | 'sleep', n: number): [number, number] => {
    const win = rows.slice(Math.max(0, i - n + 1), i + 1).map((x) => x[k]).filter((v): v is number => v != null);
    return win.length ? [mean(win), sd(win)] : [NaN, NaN];
  };
  return rows.map((r, i) => {
    const [bh] = stat(i, 'bb_high', 7), [bl] = stat(i, 'bb_low', 7), [r7] = stat(i, 'rhr', 7);
    const [rb, rs] = stat(i, 'rhr', 30), [s30, ss] = stat(i, 'sleep', 30);
    return { ...r, bb_high_7d: rr(bh), bb_low_7d: rr(bl), rhr_7d: rr(r7), rhr_base: rr(rb), rhr_lo: rr(rb - rs), rhr_hi: rr(rb + rs), sleep_30d: rr(s30), sleep_lo: rr(s30 - ss), sleep_hi: rr(s30 + ss) };
  });
}

export interface Resp { date: string; brpm: number }
export const respiration = (health: CsvRow[]): Resp[] =>
  health.map((r) => ({ date: date10(r.date), brpm: num(r.respiration_brpm) })).filter((r) => fin(r.brpm)).sort(byDate);

export interface HrvRow { date: string; hrv: number; base: number | null; avg7: number; lt: number; lo: number; hi: number; cv7: number | null; hrv_s: number | null; status: Status | null }
/** Nightly HRV vs the mean of the previous 7 readings (needs 3): 100 at or above it, 0 at ≤75% of it. */
export function hrvDaily(hrv: CsvRow[]): HrvRow[] {
  const rows = hrv.filter((r) => num(r.hrv_ms) > 0).map((r) => ({ date: date10(r.date), hrv: num(r.hrv_ms) })).sort(byDate);
  return rows.map((r, i) => {
    const prev = rows.slice(Math.max(0, i - 7), i).map((p) => p.hrv);
    const base = prev.length >= 3 ? Math.round(mean(prev)) : null;
    const hrv_s = base ? Math.round(Math.max(0, Math.min(100, (100 * (r.hrv / base - 0.75)) / 0.25))) : null;
    const w7 = rows.slice(Math.max(0, i - 6), i + 1).map((p) => p.hrv), w60 = rows.slice(Math.max(0, i - 59), i + 1).map((p) => p.hrv);
    const m = mean(w60), dev = w60.length > 1 ? sampleSd(w60) : 0;
    return {
      ...r, base, avg7: Math.round(mean(w7)), lt: Math.round(m), lo: Math.round(m - dev), hi: Math.round(m + dev),
      cv7: w7.length > 2 ? Math.round((1000 * sampleSd(w7)) / mean(w7)) / 10 : null, hrv_s, status: statusOf(hrv_s),
    };
  });
}
/** Sample standard deviation (n − 1), as d3.deviation. */
function sampleSd(xs: number[]): number {
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, v) => s + (v - m) ** 2, 0) / (xs.length - 1));
}
const statusOf = (v: number | null): Status | null => (v == null ? null : v >= 67 ? 'green' : v >= 34 ? 'amber' : 'red');

export function hrvToday(d: HrvRow[]): (HrvRow & { lo: number; hi: number }) | null {
  if (!d.length) return null;
  const v = d.map((r) => r.hrv), m = mean(v), s = v.length > 1 ? sampleSd(v) : 0;
  return { ...d[d.length - 1], lo: Math.round(m - s), hi: Math.round(m + s) };
}

export interface Readiness {
  date: string; recovery_pct: number | null; status: Status | null; signals: number; sleep_s: number | null; hrv_s: number | null; bb_s: number | null;
  rhr_s: number | null; acwr_s: number | null; sleep: number | null; bb_high: number | null; rhr: number | null; acwr: number | null;
}
/** Mean of up to five 0–100 signals: sleep score, Body Battery peak, HRV, resting HR vs baseline, workload ratio. */
export function recoveryDaily(long: LongRow[], p: PmcRow[], hrv: HrvRow[]): Readiness[] {
  const acwr = new Map(p.map((x) => [x.date, x.acwr]));
  const hv = new Map(hrv.map((h) => [h.date, h.hrv_s]));
  const clamp = (v: number) => Math.max(0, Math.min(100, v));
  return long.map((s) => {
    const rd = fin(s.rhr) && fin(s.rhr_base) ? s.rhr - s.rhr_base : null;
    const a = acwr.get(s.date) ?? null;
    const sc = {
      sleep_s: fin(s.sleep) ? clamp(s.sleep) : null,
      hrv_s: hv.get(s.date) ?? null,
      bb_s: fin(s.bb_high) ? clamp(s.bb_high) : null,
      rhr_s: fin(rd) ? Math.round(clamp((100 * (5 - rd)) / 6)) : null,
      acwr_s: fin(a) && a > 0 ? Math.round(clamp(a < 0.8 ? (100 * (a - 0.5)) / 0.3 : a > 1.3 ? (100 * (1.7 - a)) / 0.4 : 100)) : null,
    };
    const sig = Object.values(sc).filter((v): v is number => v != null);
    const pct = sig.length ? Math.round(mean(sig)) : null;
    return { date: s.date, recovery_pct: pct, status: statusOf(pct), signals: sig.length, ...sc, sleep: s.sleep, bb_high: s.bb_high, rhr: s.rhr, acwr: a };
  });
}

export interface WhyRow {
  key: string; label: string; value: number; unit: string; digits: number; score: number | null;
  /** Usual range: middle half of the previous 30 days (fixed 0.8–1.3 for the load ratio). */
  lo: number | null; hi: number | null; min: number; max: number; better: 'up' | 'down' | 'band'; effect: 'raises' | 'lowers' | 'neutral';
}
export interface ReadinessWhy { date: string; pct: number; status: Status | null; signals: number; rows: WhyRow[]; last14: { date: string; pct: number | null }[] }
/** What moved today's Readiness: each of its signals against your usual range, and the last 14 days. */
export function readinessWhy(rec: Readiness[], long: LongRow[], hrv: HrvRow[], p: PmcRow[]): ReadinessWhy | null {
  const today = rec.filter((r) => r.recovery_pct != null).at(-1);
  if (!today) return null;
  const d = today.date, from = isoDay(dayN(d) - 30);
  const prior = <T extends { date: string }>(xs: T[]) => xs.filter((x) => x.date >= from && x.date < d);
  const q = (xs: number[], f: number) => { const s = [...xs].sort((a, b) => a - b), i = (s.length - 1) * f, lo = Math.floor(i); return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo); };
  const rows: WhyRow[] = [];
  const add = (key: string, label: string, value: number | null | undefined, hist: (number | null | undefined)[], unit: string, digits: number, better: 'up' | 'down', score: number | null) => {
    if (value == null || !fin(value)) return;
    const h = hist.filter((v): v is number => v != null && fin(v));
    const lo = h.length >= 5 ? q(h, 0.25) : null, hi = h.length >= 5 ? q(h, 0.75) : null;
    const all = [...h, value], span = Math.max(...all) - Math.min(...all) || Math.abs(value) * 0.1 || 1;
    const effect = lo == null || hi == null ? 'neutral' : better === 'up' ? (value > hi ? 'raises' : value < lo ? 'lowers' : 'neutral') : value < lo ? 'raises' : value > hi ? 'lowers' : 'neutral';
    rows.push({ key, label, value, unit, digits, score, lo, hi, min: Math.min(...all) - span * 0.12, max: Math.max(...all) + span * 0.12, better, effect });
  };
  const hv = hrv.find((h) => h.date === d), ls = long.find((l) => l.date === d), pm = p.find((x) => x.date === d);
  add('hrv', 'Heart rate variability', hv?.hrv, prior(hrv).map((h) => h.hrv), 'ms', 0, 'up', today.hrv_s);
  add('rhr', 'Resting heart rate', ls?.rhr, prior(long).map((l) => l.rhr), 'bpm', 0, 'down', today.rhr_s);
  add('sleep', 'Sleep score', ls?.sleep, prior(long).map((l) => l.sleep), '', 0, 'up', today.sleep_s);
  add('bb', 'Body Battery peak', ls?.bb_high, prior(long).map((l) => l.bb_high), '', 0, 'up', today.bb_s);
  if (pm && fin(pm.acwr) && pm.acwr > 0) {
    const a = pm.acwr;
    rows.push({ key: 'acwr', label: 'Load ratio', value: a, unit: '', digits: 2, score: today.acwr_s, lo: 0.8, hi: 1.3, min: 0.4, max: Math.max(2, a + 0.1), better: 'band', effect: a < 0.8 || a > 1.3 ? 'lowers' : 'raises' });
  }
  const byD = new Map(rec.map((r) => [r.date, r.recovery_pct]));
  const last14 = Array.from({ length: 14 }, (_, i) => { const k = isoDay(dayN(d) - 13 + i); return { date: k, pct: byD.get(k) ?? null }; });
  return { date: d, pct: today.recovery_pct as number, status: today.status, signals: today.signals, rows, last14 };
}

export type Plan = 'quality' | 'easy' | 'recovery' | 'rest';
export interface TrainingToday { plan: Plan; te_lo: number; te_hi: number }
/** Readiness <34% → rest; TSB <−25 → recovery; readiness <67% or TSB <−10 → easy; else quality. */
export function trainingToday(r: Readiness | null, l: Latest | null): TrainingToday | null {
  if (!r || r.recovery_pct == null) return null;
  const tsb = l ? l.tsb : null;
  const plan: Plan = r.recovery_pct < 34 ? 'rest' : tsb != null && tsb < -25 ? 'recovery' : r.recovery_pct < 67 || (tsb != null && tsb < -10) ? 'easy' : 'quality';
  const te = ({ rest: [0, 1], recovery: [1, 2], easy: [2, 3], quality: [3.5, 4.5] } as const)[plan];
  return { plan, te_lo: te[0], te_hi: te[1] };
}

export interface DayEvent { kind: 'sleep' | 'wake' | 'run' | 'bike' | 'other'; name: string; value: string; detail: string; t1: string; t2: string; t: number }
/** One day in time order: bedtime, sleep, wake-up and each activity by start time (newest first). */
function dayEvents(day: string, acts: CsvRow[], sleep: CsvRow[], bb: CsvRow[]): DayEvent[] {
  const on = (r: CsvRow) => date10(r.date) === day;
  const s = sleep.find(on), b = bb.find(on), out: DayEvent[] = [];
  const hm = (t: string | null) => (t ? hmMin(t) : 2000);
  if (s) {
    const h = (num(s.deep_h) || 0) + (num(s.rem_h) || 0) + (num(s.light_h) || 0) || num(s.total_h) || 0;
    if (s.bed_time) out.push({ kind: 'sleep', name: 'Bedtime', value: s.bed_time, detail: 'Fell asleep', t1: '', t2: '', t: -2 });
    out.push({ kind: 'sleep', name: 'Sleep', value: Math.floor(h) + ':' + String(Math.round((h % 1) * 60)).padStart(2, '0'), detail: 'Score ' + (s.score ?? '—'), t1: '', t2: '', t: -1 });
    if (s.wake_time) out.push({ kind: 'wake', name: 'Wake up', value: s.wake_time, detail: b ? 'Body Battery ' + b.bb_high : '', t1: num(s.awake_h) ? Math.round(num(s.awake_h) * 60) + ' min awake' : '', t2: '', t: hm(s.wake_time) });
  }
  acts.filter(on).forEach((a) => {
    const k = a.sport === 'run' || a.sport === 'bike' ? a.sport : 'other';
    out.push({
      kind: k, name: (a.type === 'indoor' ? 'Indoor ' : '') + (k === 'run' ? 'run' : k === 'bike' ? 'ride' : a.name || a.sport || ''),
      value: String(Math.round(num(a.load))), detail: 'Load' + (a.training_effect ? ' · ' + a.training_effect : ''),
      t1: a.start_time || '', t2: Math.round(num(a.duration_min)) + ' min · ' + a.distance_km + ' km', t: hm(a.start_time),
    });
  });
  return out.sort((x, y) => y.t - x.t);
}

export interface MyDay { date: string; events: DayEvent[] }
/** The latest day with data and the day before it, newest first. */
export function myDay(acts: CsvRow[], sleep: CsvRow[], l: Latest | null, bb: CsvRow[]): MyDay[] {
  if (!l) return [];
  return [0, 1].map((k) => { const date = isoDay(dayN(l.date) - k); return { date, events: dayEvents(date, acts, sleep, bb) }; });
}

// ---------- Sleep ----------

export interface LastNight { date: string; bed_time: string; wake_time: string; asleep_h: number }
export function lastNight(sleep: CsvRow[]): LastNight | null {
  const s = sleep[sleep.length - 1];
  if (!s) return null;
  return { date: date10(s.date), bed_time: s.bed_time || '', wake_time: s.wake_time || '', asleep_h: (num(s.deep_h) || 0) + (num(s.rem_h) || 0) + (num(s.light_h) || 0) || num(s.total_h) || 0 };
}

export interface SleepNight { date: string; deep: number; rem: number; light: number; awake: number; score: number }
export const sleepNights = (sleep: CsvRow[]): SleepNight[] =>
  sleep.map((r) => ({ date: date10(r.date), deep: num(r.deep_h) || 0, rem: num(r.rem_h) || 0, light: num(r.light_h) || 0, awake: num(r.awake_h) || 0, score: num(r.score) }));

export interface SleepTime { date: string; bed_time: string; wake_time: string; bed: number; wake: number; bed_7d: number; wake_7d: number }
/** Fell-asleep and wake times as minutes after 18:00, so nights across midnight stay in order, with 7-day averages. */
export function sleepTiming(sleep: CsvRow[]): SleepTime[] {
  const toMin = (t: string | null) => { if (!t) return null; const [hh, mm] = t.split(':').map(Number); return (hh * 60 + mm - 18 * 60 + 1440) % 1440; };
  const rows = sleep.slice().sort(byDate)
    .map((r) => ({ date: date10(r.date), bed_time: r.bed_time || '', wake_time: r.wake_time || '', bed: toMin(r.bed_time), wake: toMin(r.wake_time) }))
    .filter((r): r is typeof r & { bed: number; wake: number } => r.bed != null && r.wake != null && r.wake > r.bed);
  return rows.map((r, i) => {
    const win = rows.slice(Math.max(0, i - 6), i + 1);
    return { ...r, bed_7d: Math.round(mean(win.map((x) => x.bed))), wake_7d: Math.round(mean(win.map((x) => x.wake))) };
  });
}

export function bedtimeSpread(st: SleepTime[]): { spread_min: number; wake_spread_min: number; avg_bed: string } {
  const rows = st.slice(-30);
  return { spread_min: Math.round(sd(rows.map((r) => r.bed))), wake_spread_min: Math.round(sd(rows.map((r) => r.wake))), avg_bed: clockText(mean(rows.map((r) => r.bed)) + 18 * 60) };
}

export interface Consistency { date: string; consistency_pct: number }
/** How closely sleep and wake times match each of the previous four nights (100% minus total difference as a share of 3 h). */
export const sleepConsistency = (st: SleepTime[]): Consistency[] =>
  st.flatMap((r, i) => {
    const prev = st.slice(Math.max(0, i - 4), i);
    if (!prev.length) return [];
    const score = prev.reduce((s, p) => s + Math.max(0, 1 - (Math.abs(r.bed - p.bed) + Math.abs(r.wake - p.wake)) / 180), 0) / prev.length;
    return [{ date: r.date, consistency_pct: Math.round(score * 100) }];
  });

export interface BodyClock { date: string; bed: number; wake: number; usual_bed: number; usual_wake: number; usual_bed_time: string; usual_wake_time: string; shift_text: string; type: string }
/** Last night against the median sleep window of the last 30 nights. */
export function bodyClock(sleep: CsvRow[]): BodyClock | null {
  const rows = sleep.filter((r) => r.bed_time && r.wake_time).slice(-30);
  if (rows.length < 5) return null;
  const bed = (r: CsvRow) => { const b = hmMin(r.bed_time!); return b > 720 ? b - 1440 : b; };
  const last = rows[rows.length - 1];
  const ub = median(rows, bed)!, uw = median(rows, (r) => hmMin(r.wake_time!))!, mid = (ub + uw) / 2;
  const shift = Math.round(((bed(last) + hmMin(last.wake_time!)) / 2 - mid) / 6) / 10;
  return {
    date: date10(last.date), bed: bed(last), wake: hmMin(last.wake_time!), usual_bed: ub, usual_wake: uw, usual_bed_time: clockText(ub), usual_wake_time: clockText(uw),
    shift_text: Math.abs(shift) < 0.25 ? 'In line with your body clock' : Math.abs(shift) + ' h ' + (shift > 0 ? 'later' : 'earlier') + ' than your body clock',
    type: mid < 180 ? 'Morning type' : mid > 270 ? 'Evening type' : 'Intermediate type',
  };
}

// ---------- Daily values ----------

export interface DayMetrics {
  date: string; sleep_h?: number | null; sleep_score?: number | null; rhr?: number | null; bb_high?: number | null; bb_low?: number | null;
  bb_latest?: number | null; bb_charged?: number | null; stress?: number | null; steps?: number | null; steps_goal?: number | null; resp?: number | null;
}
export function dailyMetrics(hl: CsvRow[], bb: CsvRow[], resp: Resp[]): DayMetrics[] {
  const m = new Map<string, DayMetrics>();
  const at = (d: unknown) => { const k = date10(d); if (!m.has(k)) m.set(k, { date: k }); return m.get(k)!; };
  hl.forEach((r) => Object.assign(at(r.date), { sleep_h: numOrNull(r.sleep_h), sleep_score: numOrNull(r.sleep_score), rhr: numOrNull(r.rhr_bpm) }));
  bb.forEach((r) => Object.assign(at(r.date), { bb_high: numOrNull(r.bb_high), bb_low: numOrNull(r.bb_low), bb_latest: numOrNull(r.bb_latest), bb_charged: numOrNull(r.bb_charged), stress: numOrNull(r.stress_pct), steps: numOrNull(r.steps), steps_goal: numOrNull(r.steps_goal) }));
  resp.forEach((r) => { at(r.date).resp = r.brpm; });
  return [...m.values()].sort(byDate);
}

export type MetricKey = 'sleep_h' | 'rhr' | 'bb_high' | 'stress' | 'steps' | 'resp';
export interface TodayValue {
  metric: MetricKey; date?: string; value?: number; avg28?: number | null; delta?: number | null; trend?: 'up' | 'down' | 'flat' | null;
  score?: number | null; latest?: number | null; low?: number | null; charged?: number | null; goal?: number | null; pct?: number | null;
}
/** Latest value, previous 28-day average, difference and 7-day trend (stable within 3%). */
export function todayValues(dm: DayMetrics[]): Record<MetricKey, TodayValue> {
  const keys: MetricKey[] = ['sleep_h', 'rhr', 'bb_high', 'stress', 'steps', 'resp'];
  return Object.fromEntries(keys.map((k) => {
    const rows = dm.filter((r) => fin(r[k]));
    const last = rows[rows.length - 1];
    if (!last) return [k, { metric: k }];
    const L = dayN(last.date);
    const val = (r: DayMetrics) => r[k] as number;
    const avg = mean(rows.filter((r) => L - dayN(r.date) >= 1 && L - dayN(r.date) <= 28).map(val));
    const w7 = mean(rows.filter((r) => L - dayN(r.date) < 7).map(val));
    const scale = k === 'sleep_h' ? 60 : 1, dp = k === 'resp' ? 10 : 1;
    const delta = fin(avg) ? Math.round((val(last) - avg) * scale * dp) / dp : null;
    const ch = fin(avg) && avg ? (w7 - avg) / avg : null;
    const row: TodayValue = { metric: k, date: last.date, value: val(last), avg28: fin(avg) ? r1(avg) : null, delta, trend: ch == null ? null : Math.abs(ch) <= 0.03 ? 'flat' : ch > 0 ? 'up' : 'down' };
    if (k === 'sleep_h') row.score = last.sleep_score;
    if (k === 'bb_high') Object.assign(row, { latest: last.bb_latest, low: last.bb_low, charged: last.bb_charged });
    if (k === 'steps') Object.assign(row, { goal: last.steps_goal, pct: last.steps_goal ? Math.round((100 * val(last)) / last.steps_goal) : null });
    return [k, row];
  })) as Record<MetricKey, TodayValue>;
}

export interface Corr { metric: string; n: number; r: number }
/** Pearson correlation between nightly HRV and other measures on the same date (training load: the day before); needs 8. */
export function hrvCorr(hrv: CsvRow[], hl: CsvRow[], health: CsvRow[], sleep: CsvRow[], bb: CsvRow[], dl: CsvRow[], sc: Consistency[]): Corr[] {
  const H = new Map(hrv.map((r) => [date10(r.date), num(r.hrv_ms)]));
  const next = (s: string) => new Date(Date.parse(s) + 864e5).toISOString().slice(0, 10);
  const scRows: CsvRow[] = sc.map((x) => ({ date: x.date, consistency_pct: String(x.consistency_pct) }));
  const M: [string, CsvRow[], string, boolean?][] = [
    ['Resting heart rate', hl, 'rhr_bpm'], ['Respiratory rate', health, 'respiration_brpm'], ['Deep sleep', sleep, 'deep_h'], ['Time asleep', hl, 'sleep_h'],
    ['Sleep score', hl, 'sleep_score'], ['Sleep consistency', scRows, 'consistency_pct'], ['Body Battery peak', hl, 'bb_high'], ['Stress', bb, 'stress_pct'],
    ['Training load the day before', dl, 'load', true],
  ];
  return M.flatMap(([metric, rows, f, lag]) => {
    const key = (r: CsvRow) => (lag ? next(date10(r.date)) : date10(r.date));
    const p = rows.filter((r) => r[f] != null && H.has(key(r))).map((r) => [H.get(key(r))!, num(r[f])] as const);
    if (p.length < 8) return [];
    const mx = mean(p.map((q) => q[0])), my = mean(p.map((q) => q[1]));
    const c = p.reduce((s, q) => s + (q[0] - mx) * (q[1] - my), 0);
    const v = Math.sqrt(p.reduce((s, q) => s + (q[0] - mx) ** 2, 0) * p.reduce((s, q) => s + (q[1] - my) ** 2, 0));
    return v ? [{ metric, n: p.length, r: r2(c / v) }] : [];
  }).sort((a, b) => Math.abs(b.r) - Math.abs(a.r));
}

// ---------- All calculations, computed once on first use ----------

export function createCalcs(src: Sources) {
  const memo = new Map<string, unknown>();
  const m = <T,>(k: string, f: () => T): T => {
    if (!memo.has(k)) memo.set(k, f());
    return memo.get(k) as T;
  };
  const c = {
    src,
    get pmc() { return m('pmc', () => pmc(src.daily_load)); },
    get latest() { return m('latest', () => latest(c.pmc)); },
    get ramp() { return m('ramp', () => ramp(c.pmc)); },
    get weeklyLoad() { return m('weeklyLoad', () => weeklyLoad(src.daily_load)); },
    get loadSafety() { return m('loadSafety', () => loadSafety(c.weeklyLoad)); },
    get last7() { return m('last7', () => last7(src.activities, src.all_sessions)); },
    get sportmix() { return m('sportmix', () => sportmix(src.all_sessions)); },
    get consistency() { return m('consistency', () => consistency(src.all_sessions)); },
    get sportSummary() { return m('sportSummary', () => sportSummary(src.activities)); },
    get weekly() { return m('weekly', () => weekly(src.activities)); },
    get runMileage() { return m('runMileage', () => runMileage(src.run_history)); },
    get runZoneWeeks() { return m('runZoneWeeks', () => runZoneWeeks(src.run_history)); },
    get efficiency() { return m('efficiency', () => efficiency(src.activities)); },
    get bestEfforts() { return m('bestEfforts', () => bestEfforts(src.activities)); },
    get bestAll() { return m('bestAll', () => bestAll(src.activities)); },
    get powerCurve() { return m('powerCurve', () => powerCurve(src.activities)); },
    get ftpTrend() { return m('ftpTrend', () => ftpTrend(src.activities)); },
    get thresholds() { return m('thresholds', () => thresholds(src.activities, src.profile)); },
    get zones() { return m('zones', () => zonesLive(src.zone_config, c.thresholds)); },
    get runZones() { return m('runZones', () => runZones(src.activities, src.profile, src.zone_config, src.plan, c.bestAll)); },
    get calendarSessions() { return m('calendarSessions', () => calendarSessions(src.activities)); },
    get calendarWeeks() { return m('calendarWeeks', () => calendarWeeks(src.activities, c.pmc)); },
    get calendarDays() { return m('calendarDays', () => calendarDays(src.health_long, src.health)); },
    get calendarMonths() { return m('calendarMonths', () => calendarMonths(src.activities)); },
    get records() { return m('records', () => records(src.activities)); },
    get healthLatest() { return m('healthLatest', () => healthLatest(src.health)); },
    get healthRolling() { return m('healthRolling', () => healthRolling(src.health)); },
    get healthLong() { return m('healthLong', () => healthLongStats(src.health_long)); },
    get respiration() { return m('respiration', () => respiration(src.health)); },
    get hrvDaily() { return m('hrvDaily', () => hrvDaily(src.hrv)); },
    /** Where the latest HRV reading came from ("Whoop", "intervals.icu"…). */
    get hrvSource() { return m('hrvSource', () => src.hrv.at(-1)?.source || null); },
    get hrvToday() { return m('hrvToday', () => hrvToday(c.hrvDaily)); },
    get recoveryDaily() { return m('recoveryDaily', () => recoveryDaily(c.healthLong, c.pmc, c.hrvDaily)); },
    get readinessWhy() { return m('readinessWhy', () => readinessWhy(c.recoveryDaily, c.healthLong, c.hrvDaily, c.pmc)); },
    get recoveryToday() { return m('recoveryToday', () => c.recoveryDaily.filter((r) => r.recovery_pct != null).at(-1) ?? null); },
    get trainingToday() { return m('trainingToday', () => trainingToday(c.recoveryToday, c.latest)); },
    get myDay() { return m('myDay', () => myDay(src.activities, src.sleep, c.latest, src.body_battery)); },
    get lastNight() { return m('lastNight', () => lastNight(src.sleep)); },
    get sleepNights() { return m('sleepNights', () => sleepNights(src.sleep)); },
    get sleepTiming() { return m('sleepTiming', () => sleepTiming(src.sleep)); },
    get bedtimeSpread() { return m('bedtimeSpread', () => bedtimeSpread(c.sleepTiming)); },
    get sleepConsistency() { return m('sleepConsistency', () => sleepConsistency(c.sleepTiming)); },
    get bodyClock() { return m('bodyClock', () => bodyClock(src.sleep)); },
    get dailyMetrics() { return m('dailyMetrics', () => dailyMetrics(src.health_long, src.body_battery, c.respiration)); },
    get todayValues() { return m('todayValues', () => todayValues(c.dailyMetrics)); },
    get hrvCorr() { return m('hrvCorr', () => hrvCorr(src.hrv, src.health_long, src.health, src.sleep, src.body_battery, src.daily_load, c.sleepConsistency)); },
  };
  return c;
}
export type Calcs = ReturnType<typeof createCalcs>;
