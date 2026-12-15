import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createCalcs, type Calcs } from './calcs';
import { loadSources, sourcesFromFiles, type Sources } from './csv';
import { fetchIntervals, friendSources, mergeIntervals, readCache, SyncError, type IcuData } from './intervals';
import { clearSetup, readSetup, saveSetup, type Setup } from './setup';
import { fetchVault, openVault, WrongPassword } from './vault';

export type DataState =
  | { status: 'setup'; error?: string }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ok'; calcs: Calcs };

/** Where the live sync stands. */
export interface SyncState {
  phase: 'files' | 'syncing' | 'done';
  /** When intervals.icu data was last fetched on this device. */
  at: string | null;
  error: string | null;
}
interface SyncApi extends SyncState {
  setup: Setup | null;
  owner: boolean;
  sync: () => Promise<void>;
  /** Saves the answers from the setup screen and loads the dashboard. */
  start: (s: Setup) => void;
  /** Forgets this device's settings and data, back to the setup screen. */
  signOut: () => void;
}

const DataContext = createContext<DataState>({ status: 'loading' });
const noop = async () => {};
const SyncContext = createContext<SyncApi>({ phase: 'files', at: null, error: null, setup: null, owner: false, sync: noop, start: () => {}, signOut: () => {} });

const factorOf = (json: string | undefined) => { try { return Number(JSON.parse(json || '{}').factor) || 1; } catch { return 1; } };
async function plainFactor(): Promise<number> {
  try { const r = await fetch('data/intervals_state.json', { cache: 'no-cache' }); return r.ok ? factorOf(await r.text()) : 1; } catch { return 1; }
}
const FRIEND_DAYS = 365;

export function DataProvider({ children }: { children: ReactNode }) {
  const [setup, setSetup] = useState<Setup | null>(readSetup);
  const [state, setState] = useState<DataState>(() => (readSetup() ? { status: 'loading' } : { status: 'setup' }));
  const [sync, setSync] = useState<SyncState>(() => ({ phase: 'files', at: readCache()?.at ?? null, error: null }));
  // The owner's files (decrypted), on top of which intervals.icu is merged; null for a friend.
  const base = useRef<{ src: Sources; factor: number } | null>(null);

  const show = useCallback((icu: IcuData | null) => {
    if (base.current) {
      const { src, factor } = base.current;
      setState({ status: 'ok', calcs: createCalcs(icu ? mergeIntervals(src, icu, factor) : src) });
    } else if (icu) {
      setState({ status: 'ok', calcs: createCalcs(friendSources(icu)) });
    } else {
      setState({ status: 'error', message: 'No data yet: connect to the internet once to sync with intervals.icu.' });
    }
  }, []);

  const runSync = useCallback(async (s: Setup) => {
    setSync((x) => ({ ...x, phase: 'syncing', error: null }));
    try {
      const icu = await fetchIntervals(s.key, base.current?.src ?? null, base.current ? 20000 : 30000, base.current ? undefined : FRIEND_DAYS);
      show(icu);
      setSync((x) => ({ ...x, phase: 'done', at: icu.at, error: null }));
    } catch (e) {
      console.error(e);
      // Offline or refused: show the last data this device fetched.
      show(readCache());
      setSync((x) => ({ ...x, phase: 'done', error: e instanceof SyncError ? e.message : 'The sync with intervals.icu failed.' }));
    }
  }, [show]);

  const load = useCallback(async (s: Setup) => {
    setState({ status: 'loading' });
    setSync((x) => ({ ...x, phase: 'files' }));
    base.current = null;
    try {
      if (s.owner) {
        const vault = await fetchVault();
        if (vault) {
          if (s.owner === 'plain') throw new WrongPassword('Your data is now encrypted: type your data password.');
          const files = await openVault(vault, s.owner);
          base.current = { src: sourcesFromFiles(files), factor: factorOf(files['intervals_state.json']) };
        } else {
          base.current = { src: await loadSources(), factor: await plainFactor() };
        }
      }
      await runSync(s);
    } catch (e) {
      console.error(e);
      if (e instanceof WrongPassword) { setState({ status: 'setup', error: e.message }); return; }
      setState({ status: 'error', message: String(e instanceof Error ? e.message : e) });
      setSync((x) => ({ ...x, phase: 'done' }));
    }
  }, [runSync]);

  useEffect(() => { if (setup) load(setup); /* first load only */ }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const api = useMemo<SyncApi>(() => ({
    ...sync, setup, owner: !!setup?.owner,
    sync: () => (setup ? runSync(setup) : noop()),
    start: (s: Setup) => { saveSetup(s); setSetup(s); load(s); },
    signOut: () => { clearSetup(); base.current = null; setSetup(null); setSync({ phase: 'files', at: null, error: null }); setState({ status: 'setup' }); },
  }), [sync, setup, runSync, load]);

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
