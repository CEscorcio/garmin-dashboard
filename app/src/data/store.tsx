import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createCalcs, type Calcs } from './calcs';
import { loadSources } from './csv';

export type DataState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ok'; calcs: Calcs };

const DataContext = createContext<DataState>({ status: 'loading' });

export function DataProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DataState>({ status: 'loading' });
  useEffect(() => {
    let live = true;
    loadSources()
      .then((src) => { if (live) setState({ status: 'ok', calcs: createCalcs(src) }); })
      .catch((e: unknown) => { console.error(e); if (live) setState({ status: 'error', message: String(e instanceof Error ? e.message : e) }); });
    return () => { live = false; };
  }, []);
  return <DataContext.Provider value={state}>{children}</DataContext.Provider>;
}

export const useDataState = () => useContext(DataContext);

/** All calculations, or null while the CSV files are still loading or failed. */
export function useCalcs(): Calcs | null {
  const s = useContext(DataContext);
  return s.status === 'ok' ? s.calcs : null;
}

/** Picks one value from the calculations; null until the data is in. */
export function useCalc<T>(pick: (c: Calcs) => T): T | null {
  const c = useCalcs();
  return useMemo(() => (c ? pick(c) : null), [c]);
}
