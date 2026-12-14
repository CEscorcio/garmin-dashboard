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
export type Sources = Record<SourceId, CsvRow[]>;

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
  return Object.fromEntries(entries) as Sources;
}
