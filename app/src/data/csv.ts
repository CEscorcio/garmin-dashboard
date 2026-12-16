/** One CSV row: column name → cell text, or null for an empty cell. */
export type CsvRow = Record<string, string | null>;

/** The raw files the app reads from /data. The daily GitHub Action keeps them fresh. */
export const FILES = {
  activities: 'data/activities.csv',
  all_sessions: 'data/all_sessions.csv',
  body_battery: 'data/body_battery.csv',
  daily_load: 'data/daily_load.csv',
  health: 'data/health.csv',
  health_long: 'data/health_long.csv',
  profile: 'data/profile.csv',
  run_history: 'data/run_history.csv',
  sleep: 'data/sleep.csv',
  hrv: 'data/hrv.csv',
  zone_config: 'data/zones.csv',
} as const;

export type SourceId = keyof typeof FILES;
/** The owner's training zones (data/zones_plan.json): heart rate and pace, set from race results. */
export interface ZonePlan {
  hr: { max: number; rest: number; lt1: number; lt2: number; garmin?: [number, number][]; proposed: [number, number][] };
  pace: { lt1: string; lt2: string; zones: [string, string][]; races: [string, string][] };
}
export type Sources = Record<SourceId, CsvRow[]> & { plan?: ZonePlan };
const parsePlan = (text: string | undefined): ZonePlan | undefined => { try { return text ? JSON.parse(text) : undefined; } catch { return undefined; } };

/** Columns of each file, for building data from intervals.icu alone. */
export const HEADERS: Record<SourceId, string[]> = {
  activities: ['activity_id', 'date', 'sport', 'type', 'name', 'duration_min', 'distance_km', 'avg_pace', 'avg_speed_kmh', 'avg_power_w', 'avg_hr', 'elevation_m', 'load', 'training_effect',
    'z1_min', 'z2_min', 'z3_min', 'z4_min', 'z5_min', 'p1_min', 'p2_min', 'p3_min', 'p4_min', 'p5_min', 'p6_min', 'p7_min', 'cadence_spm', 'stride_cm',
    'best_1k_s', 'best_5k_s', 'best_10k_s', 'best_half_s', 'pw_5s', 'pw_30s', 'pw_1m', 'pw_5m', 'pw_10m', 'pw_20m', 'pw_60m', 'start_time'],
  all_sessions: ['date', 'sport', 'activity', 'minutes', 'load'],
  body_battery: ['date', 'bb_high', 'bb_low', 'bb_latest', 'stress_pct', 'bb_charged', 'steps', 'steps_goal'],
  daily_load: ['date', 'load'],
  health: ['date', 'weight_kg', 'body_fat_pct', 'muscle_kg', 'bone_kg', 'water_pct', 'rhr_bpm', 'hrv_ms', 'spo2_pct', 'spo2_low_pct', 'respiration_brpm'],
  health_long: ['date', 'bb_high', 'bb_low', 'rhr_bpm', 'sleep_score', 'sleep_h'],
  profile: ['ftp_w', 'run_lthr_bpm', 'run_max_hr', 'run_threshold_pace', 'rest_hr', 'exported_at', 'ftp_intervals'],
  run_history: ['date', 'run_km', 'z1_min', 'z2_min', 'z3_min', 'z4_min', 'z5_min'],
  sleep: ['date', 'deep_h', 'rem_h', 'light_h', 'awake_h', 'score', 'bed_time', 'wake_time', 'total_h'],
  hrv: ['date', 'hrv_ms', 'source'],
  zone_config: ['sport', 'zone', 'name', 'low', 'high', 'unit', 'pct_low', 'pct_high'],
};
export const emptySources = (): Sources => Object.fromEntries(Object.keys(FILES).map((k) => [k, []])) as unknown as Sources;

/** Sources from a set of file texts keyed by file name (as in the encrypted vault). */
export function sourcesFromFiles(files: Record<string, string>): Sources {
  const src = Object.fromEntries((Object.entries(FILES) as [SourceId, string][]).map(([id, url]) => {
    const text = files[url.replace('data/', '')];
    return [id, text ? parseCSV(text) : []];
  })) as unknown as Sources;
  src.plan = parsePlan(files['zones_plan.json']);
  return src;
}

export function parseCSV(text: string): CsvRow[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false;
      } else field += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const header = rows.shift() ?? [];
  return rows
    .filter((r) => r.length > 1 || r[0] !== '')
    .map((r) => {
      const o: CsvRow = {};
      header.forEach((h, j) => { const v = r[j]; o[h] = v === '' || v == null ? null : v; });
      return o;
    });
}

export async function loadSources(): Promise<Sources> {
  const entries = await Promise.all(
    (Object.entries(FILES) as [SourceId, string][]).map(async ([id, url]) => {
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`${url}: ${res.status}`);
      return [id, parseCSV(await res.text())] as const;
    }),
  );
  const src = Object.fromEntries(entries) as unknown as Sources;
  try { const r = await fetch('data/zones_plan.json', { cache: 'no-cache' }); if (r.ok) src.plan = parsePlan(await r.text()); } catch { /* optional */ }
  return src;
}
