import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createCalcs, type Calcs } from './calcs';
import { loadSources, type Sources } from './csv';
import { fetchIntervals, getKey, mergeIntervals, readCache, setKey, SyncError, type IcuData } from './intervals';

export type DataState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ok'; calcs: Calcs };

/** Where the live sync stands. */
export interface SyncState {
  phase: 'files' | 'syncing' | 'done';
  hasKey: boolean;
  /** When intervals.icu data was last fetched on this device. */
  at: string | null;
  error: string | null;
}
interface SyncApi extends SyncState {
  sync: () => Promise<void>;
  saveKey: (k: string) => Promise<void>;
  forgetKey: () => void;
}

const DataContext = createContext<DataState>({ status: 'loading' });
const SyncContext = createContext<SyncApi>({ phase: 'files', hasKey: false, at: null, error: null, sync: async () => {}, saveKey: async () => {}, forgetKey: () => {} });

/** The factor that puts intervals.icu load on Garmin's scale, kept by the daily Action. */
async function loadFactor(): Promise<number> {
  try {
    const r = await fetch('data/intervals_state.json', { cache: 'no-cache' });
    return r.ok ? Number((await r.json()).factor) || 1 : 1;
  } catch { return 1; }
}

export function DataProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DataState>({ status: 'loading' });
  const [sync, setSync] = useState<SyncState>(() => ({ phase: 'files', hasKey: !!getKey(), at: readCache()?.at ?? null, error: null }));
  const base = useRef<{ src: Sources; factor: number } | null>(null);

  const show = useCallback((icu: IcuData | null) => {
    if (!base.current) return;
    const { src, factor } = base.current;
    setState({ status: 'ok', calcs: createCalcs(icu ? mergeIntervals(src, icu, factor) : src) });
  }, []);

  const runSync = useCallback(async () => {
    const key = getKey();
    if (!base.current) return;
    if (!key) { setSync((s) => ({ ...s, phase: 'done', hasKey: false, error: null })); show(null); return; }
    setSync((s) => ({ ...s, phase: 'syncing', hasKey: true, error: null }));
    try {
      const icu = await fetchIntervals(key, base.current.src);
      show(icu);
      setSync((s) => ({ ...s, phase: 'done', at: icu.at, error: null }));
    } catch (e) {
      console.error(e);
      // Offline or refused: show the last data this device fetched.
      show(readCache());
      setSync((s) => ({ ...s, phase: 'done', error: e instanceof SyncError ? e.message : 'The sync with intervals.icu failed.' }));
    }
  }, [show]);

  useEffect(() => {
    let live = true;
    Promise.all([loadSources(), loadFactor()])
      .then(([src, factor]) => { if (!live) return; base.current = { src, factor }; return runSync(); })
      .catch((e: unknown) => {
        console.error(e);
        if (live) { setState({ status: 'error', message: String(e instanceof Error ? e.message : e) }); setSync((s) => ({ ...s, phase: 'done' })); }
      });
    return () => { live = false; };
  }, [runSync]);

  const api = useMemo<SyncApi>(() => ({
    ...sync,
    sync: runSync,
    saveKey: async (k: string) => { setKey(k); await runSync(); },
    forgetKey: () => { setKey(null); setSync((s) => ({ ...s, hasKey: false, at: null, error: null })); show(null); },
  }), [sync, runSync, show]);

  return (
    <DataContext.Provider value={state}>
      <SyncContext.Provider value={api}>{children}</SyncContext.Provider>
    </DataContext.Provider>
  );
}

export const useDataState = () => useContext(DataContext);
export const useSync = () => useContext(SyncContext);

/** All calculations, or null while the data is still loading or failed. */
export function useCalcs(): Calcs | null {
  const s = useContext(DataContext);
  return s.status === 'ok' ? s.calcs : null;
}

/** Picks one value from the calculations; null until the data is in. */
export function useCalc<T>(pick: (c: Calcs) => T): T | null {
  const c = useCalcs();
  return useMemo(() => (c ? pick(c) : null), [c]);
}
