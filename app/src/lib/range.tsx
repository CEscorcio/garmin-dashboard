import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

export const RANGES = ['1D', '1W', '1M', '6M', '1Y'] as const;
export type Range = (typeof RANGES)[number];
export const RANGE_DAYS: Record<Range, number> = { '1D': 1, '1W': 7, '1M': 30, '6M': 182, '1Y': 365 };

/** Charts that open on something other than one month. */
const RANGE_DEFAULT: Record<string, Range> = {
  'c-longterm': '1W', 'c-run-year': '1Y', 'c-run-intensity': '1Y', 'c-pmc90': '6M', 'c-ramp': '6M', 'c-sportmix': '1Y', 'c-best': '1Y',
  'c-ftp': '1Y', 'c-eff': '6M', 'c-form': '6M', 'c-consistency': '1Y', 'c-loadsafety': '6M', 'c-sleepcons': '6M',
};

// Same storage key as the previous version, so chosen ranges carry over.
const STORE_KEY = 'garmin-dashboard-params';
type Params = Record<string, string>;
const readParams = (): Params => {
  try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; } catch { return {}; }
};
const pkey = (id: string) => 'range_' + id.replace(/-/g, '_');

interface Ctx { params: Params; set: (k: string, v: string | null) => void }
const ParamsContext = createContext<Ctx>({ params: {}, set: () => {} });

export function ParamsProvider({ children }: { children: ReactNode }) {
  const [params, setParams] = useState<Params>(readParams);
  const set = useCallback((k: string, v: string | null) => {
    setParams((p) => {
      const next = { ...p };
      if (v == null) delete next[k]; else next[k] = v;
      try { localStorage.setItem(STORE_KEY, JSON.stringify(next)); } catch { /* storage unavailable */ }
      return next;
    });
  }, []);
  return <ParamsContext.Provider value={{ params, set }}>{children}</ParamsContext.Provider>;
}

export function useParam(k: string): [string | undefined, (v: string | null) => void] {
  const { params, set } = useContext(ParamsContext);
  return [params[k], (v) => set(k, v)];
}

/** The time range picked for one chart, and a setter. */
export function useRange(id: string): [Range, (r: Range) => void] {
  const [v, set] = useParam(pkey(id));
  const r = v && v in RANGE_DAYS ? (v as Range) : RANGE_DEFAULT[id] || '1M';
  return [r, set];
}

/** Rows within the range, counted back from the newest row; never fewer than minDays. */
export function inRange<T>(rows: T[], dOf: (r: T) => number, range: Range, minDays = 7): T[] {
  if (!rows.length) return rows;
  let end = -Infinity;
  for (const r of rows) end = Math.max(end, dOf(r));
  const start = end - (Math.max(minDays, RANGE_DAYS[range]) - 1) * 86400000;
  return rows.filter((r) => dOf(r) >= start);
}
