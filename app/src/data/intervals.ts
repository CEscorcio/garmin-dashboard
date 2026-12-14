// Live sync with intervals.icu when the app opens.
// The API key is typed once in the app and kept only on this device (localStorage); it is never
// part of the site. The fetched data is cached on the device too and merged over the CSV files
// from GitHub with the same rules as scripts/update_from_intervals.py (the daily GitHub Action).
import type { CsvRow, Sources } from './csv';

const BASE = 'https://intervals.icu/api/v1/athlete/0';
const KEY_STORE = 'icu-api-key';
const CACHE_STORE = 'icu-cache';
const ASKED_STORE = 'icu-asked';

// ---------- the key, on this device only ----------
export const getKey = (): string => { try { return localStorage.getItem(KEY_STORE) || ''; } catch { return ''; } };
export const setKey = (k: string | null): void => {
  try { if (k) localStorage.setItem(KEY_STORE, k.trim()); else { localStorage.removeItem(KEY_STORE); localStorage.removeItem(CACHE_STORE); } } catch { /* storage unavailable */ }
};
/** True the first time the app opens without a key, so it can ask for one once. */
export const firstAsk = (): boolean => {
  try { if (localStorage.getItem(ASKED_STORE)) return false; localStorage.setItem(ASKED_STORE, '1'); return true; } catch { return false; }
};

// ---------- what we keep from the API ----------
type Json = Record<string, unknown>;
export interface IcuData { at: string; wellness: Json[]; activities: Json[]; ftp: number | null }

export const readCache = (): IcuData | null => { try { return JSON.parse(localStorage.getItem(CACHE_STORE) || 'null'); } catch { return null; } };
const writeCache = (d: IcuData) => { try { localStorage.setItem(CACHE_STORE, JSON.stringify(d)); } catch { /* full or unavailable */ } };

const W_KEYS = ['id', 'weight', 'bodyFat', 'restingHR', 'spO2', 'respiration', 'BodyBatteryMax', 'bodyBatteryMax', 'BodyBatteryMin', 'bodyBatteryMin', 'stressAvg', 'avgStress',
  'steps', 'sleepSecs', 'sleepScore', 'deepSleepSecs', 'remSleepSecs', 'lightSleepSecs', 'awakeSecs', 'hrv'];
const A_KEYS = ['id', 'external_id', 'start_date_local', 'type', 'name', 'moving_time', 'elapsed_time', 'icu_training_load', 'training_load', 'distance', 'average_heartrate',
  'total_elevation_gain', 'icu_average_watts', 'average_watts', 'average_speed', 'icu_hr_zone_times'];
const slim = (o: Json, keys: string[]) => Object.fromEntries(keys.filter((k) => o[k] != null).map((k) => [k, o[k]]));

export class SyncError extends Error {}

async function get(key: string, path: string, signal: AbortSignal): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(BASE + path, { headers: { Authorization: 'Basic ' + btoa('API_KEY:' + key), Accept: 'application/json' }, signal });
  } catch (e) {
    if (signal.aborted) throw new SyncError('intervals.icu took too long to answer.');
    throw new SyncError('Could not reach intervals.icu. Check your connection.');
  }
  if (res.status === 401 || res.status === 403) throw new SyncError('intervals.icu did not accept the API key.');
  if (!res.ok) throw new SyncError(`intervals.icu answered ${res.status}.`);
  return res.json();
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (s: string, n: number) => isoDay(new Date(Date.parse(s + 'T00:00:00Z') + n * 864e5));

/** Fetches wellness from two days before the last night in the files, activities for the last 21 days, and FTP. */
export async function fetchIntervals(key: string, src: Sources, timeoutMs = 15000): Promise<IcuData> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const today = isoDay(new Date());
    const lastSleep = src.sleep.map((r) => String(r.date)).sort().at(-1) ?? addDays(today, -14);
    const oldest = addDays(lastSleep, -2);
    const aOldest = oldest < addDays(today, -21) ? oldest : addDays(today, -21);
    const [w, a, ath] = await Promise.all([
      get(key, `/wellness?oldest=${oldest}&newest=${today}`, ctl.signal),
      get(key, `/activities?oldest=${aOldest}&newest=${today}`, ctl.signal),
      get(key, '', ctl.signal).catch(() => null),
    ]);
    const sports = ((ath as Json | null)?.sportSettings as Json[] | undefined) ?? [];
    const ride = sports.find((s) => ((s.types as string[] | undefined) ?? []).includes('Ride') && s.ftp);
    const data: IcuData = {
      at: new Date().toISOString(),
      wellness: (w as Json[]).map((x) => slim(x, W_KEYS)),
      activities: (a as Json[]).map((x) => slim(x, A_KEYS)),
      ftp: ride ? Math.round(Number(ride.ftp)) : null,
    };
    writeCache(data);
    return data;
  } finally {
    clearTimeout(timer);
  }
}

// ---------- merging over the CSV rows ----------
const n = (v: unknown, nd?: number): string | null => {
  if (v == null || v === '') return null;
  const x = Number(v);
  if (!Number.isFinite(x)) return null;
  return nd === 0 ? String(Math.round(x)) : nd ? String(Math.round(x * 10 ** nd) / 10 ** nd) : String(x);
};
const pick = (o: Json, ...keys: string[]): unknown => { for (const k of keys) if (o[k] != null && o[k] !== '') return o[k]; return null; };

/** Sets the given columns on the row for that date (adding the row if needed); empty values never overwrite. */
function upsert(rows: CsvRow[], date: string, values: Record<string, string | null>): CsvRow[] {
  const cols = rows[0] ? Object.keys(rows[0]) : ['date', ...Object.keys(values)];
  const i = rows.findIndex((r) => String(r.date).slice(0, 10) === date);
  const row: CsvRow = i >= 0 ? { ...rows[i] } : Object.fromEntries(cols.map((c) => [c, null]));
  row.date = date;
  let changed = false;
  for (const [c, v] of Object.entries(values)) if (v != null && c in row) { row[c] = v; changed = true; }
  if (i >= 0) { const out = rows.slice(); out[i] = row; return out; }
  if (!changed) return rows;
  return [...rows, row].sort((a, b) => (String(a.date) < String(b.date) ? -1 : 1));
}

const SPORT: Record<string, [string, string]> = {
  Run: ['run', 'outdoor'], TrailRun: ['run', 'outdoor'], VirtualRun: ['run', 'indoor'], Treadmill: ['run', 'indoor'],
  Ride: ['bike', 'outdoor'], GravelRide: ['bike', 'outdoor'], MountainBikeRide: ['bike', 'outdoor'], VirtualRide: ['bike', 'indoor'],
};
const GTYPE: Record<string, string> = { Run: 'running', TrailRun: 'trail_running', VirtualRun: 'treadmill_running', Ride: 'cycling', VirtualRide: 'indoor_cycling', Swim: 'lap_swimming', WeightTraining: 'strength_training', Walk: 'walking' };

/**
 * The CSV data with intervals.icu on top. Loads are put on Garmin's scale with the factor the daily
 * Action keeps in data/intervals_state.json. Activities already in the files are skipped.
 */
export function mergeIntervals(src: Sources, d: IcuData, factor: number): Sources {
  let { health, body_battery, health_long, sleep, hrv, activities, all_sessions, run_history, daily_load, profile } = src;

  for (const w of d.wellness) {
    const date = String(w.id);
    const secs = Number(pick(w, 'sleepSecs')) || 0, score = pick(w, 'sleepScore'), rhr = pick(w, 'restingHR');
    const bbHi = n(pick(w, 'BodyBatteryMax', 'bodyBatteryMax'), 0), bbLo = n(pick(w, 'BodyBatteryMin', 'bodyBatteryMin'), 0);
    health = upsert(health, date, { weight_kg: n(pick(w, 'weight'), 1), body_fat_pct: n(pick(w, 'bodyFat'), 1), rhr_bpm: n(rhr, 0), spo2_pct: n(pick(w, 'spO2'), 0), respiration_brpm: n(pick(w, 'respiration'), 1) });
    body_battery = upsert(body_battery, date, { bb_high: bbHi, bb_low: bbLo, stress_pct: n(pick(w, 'stressAvg', 'avgStress'), 0), steps: n(pick(w, 'steps'), 0) });
    health_long = upsert(health_long, date, { bb_high: bbHi, bb_low: bbLo, rhr_bpm: n(rhr, 0), sleep_score: n(score, 0), sleep_h: secs ? n(secs / 3600, 2) : null });
    if (secs || score) {
      const h = (k: string) => { const s = Number(pick(w, k)); return s ? n(s / 3600, 2) : null; };
      sleep = upsert(sleep, date, { deep_h: h('deepSleepSecs'), rem_h: h('remSleepSecs'), light_h: h('lightSleepSecs'), awake_h: h('awakeSecs'), score: n(score, 0), total_h: secs ? n(secs / 3600, 2) : null });
    }
    // HRV in the files comes from Whoop; intervals.icu only fills nights that have none.
    if (pick(w, 'hrv') && !hrv.some((r) => String(r.date).slice(0, 10) === date)) hrv = upsert(hrv, date, { hrv_ms: n(w.hrv, 0), source: 'intervals.icu' });
  }

  const hhmm = (s: string) => (s.length >= 16 ? s.slice(11, 16) : '');
  const seen = new Set<string>([
    ...activities.map((r) => String(r.activity_id)),
    ...activities.map((r) => `${String(r.date).slice(0, 10)}|${r.start_time ?? ''}|${r.sport}`),
  ]);
  const cols = activities[0] ? Object.keys(activities[0]) : [];
  const addLoad = new Map<string, number>();
  const newActs: CsvRow[] = [], newSess: CsvRow[] = [];
  for (const a of [...d.activities].sort((x, y) => String(x.start_date_local ?? '').localeCompare(String(y.start_date_local ?? '')))) {
    const start = String(a.start_date_local ?? ''), date = start.slice(0, 10), st = hhmm(start);
    const t = String(a.type ?? 'Other');
    const [sport, kind] = SPORT[t] ?? [t.includes('Swim') ? 'swim' : 'other', 'outdoor'];
    const ext = String(a.external_id ?? '').split('.')[0];
    const id = ext || String(a.id);
    if (seen.has(id) || seen.has(String(a.id)) || seen.has(`${date}|${st}|${sport}`)) continue;
    seen.add(id);
    const secs = Number(pick(a, 'moving_time', 'elapsed_time')) || 0, mins = Math.round(secs / 60);
    // A session Garmin already exported (same day, same length) is not counted twice.
    if (all_sessions.some((r) => String(r.date).slice(0, 10) === date && Math.abs((Number(r.minutes) || 0) - mins) <= 1)) continue;
    const raw = pick(a, 'icu_training_load', 'training_load');
    const load = raw == null ? null : Math.round(Number(raw) * factor);
    newSess.push({ date, sport: sport === 'run' ? 'Run' : sport === 'bike' ? 'Bike' : sport === 'swim' ? 'Swim' : 'Other', activity: GTYPE[t] ?? t.toLowerCase(), minutes: String(mins), load: load == null ? null : String(load) });
    if (load != null) addLoad.set(date, (addLoad.get(date) ?? 0) + load);
    if (sport !== 'run' && sport !== 'bike') continue;
    const spd = Number(pick(a, 'average_speed')) || 0;
    const zones = (a.icu_hr_zone_times as number[] | undefined) ?? [];
    const row: CsvRow = Object.fromEntries(cols.map((c) => [c, null]));
    Object.assign(row, {
      activity_id: id, date, sport, type: kind, name: String(a.name ?? t), duration_min: String(mins), distance_km: n((Number(pick(a, 'distance')) || 0) / 1000, 2),
      avg_hr: n(pick(a, 'average_heartrate'), 0), elevation_m: n(pick(a, 'total_elevation_gain'), 0), load: load == null ? null : String(load), start_time: st,
      avg_power_w: sport === 'bike' ? n(pick(a, 'icu_average_watts', 'average_watts'), 0) : null,
      avg_speed_kmh: spd && sport === 'bike' ? n(spd * 3.6, 1) : null,
      avg_pace: spd && sport === 'run' ? `${Math.floor(Math.round(1000 / spd) / 60)}:${String(Math.round(1000 / spd) % 60).padStart(2, '0')}` : null,
    });
    zones.slice(0, 5).forEach((z, i) => { row[`z${i + 1}_min`] = String(Math.round(z / 60)); });
    newActs.push(row);
    if (sport === 'run') {
      const prev = run_history.find((r) => String(r.date).slice(0, 10) === date);
      const add = (k: string, v: number) => String((Number(prev?.[k]) || 0) + v);
      run_history = upsert(run_history, date, {
        run_km: n((Number(prev?.run_km) || 0) + (Number(row.distance_km) || 0), 2),
        ...Object.fromEntries([1, 2, 3, 4, 5].map((i) => [`z${i}_min`, add(`z${i}_min`, Number(row[`z${i}_min`]) || 0)])),
      });
    }
  }
  if (newActs.length) activities = [...activities, ...newActs];
  if (newSess.length) all_sessions = [...all_sessions, ...newSess];
  for (const [date, v] of addLoad) {
    const prev = daily_load.find((r) => String(r.date).slice(0, 10) === date);
    daily_load = upsert(daily_load, date, { load: String((Number(prev?.load) || 0) + v) });
  }
  if (profile[0]) profile = [{ ...profile[0], ...(d.ftp ? { ftp_intervals: String(d.ftp) } : {}), exported_at: d.at > String(profile[0].exported_at ?? '') ? d.at : profile[0].exported_at }];
  return { ...src, health, body_battery, health_long, sleep, hrv, activities, all_sessions, run_history, daily_load, profile };
}
