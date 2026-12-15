import { useEffect, useRef, useState } from 'react';
import { useCalc, useDataState, useSync } from './data/store';
import { checkKey } from './data/intervals';
import { legacyKey, type Setup } from './data/setup';
import { deriveKey, fetchVault, openVault } from './data/vault';
import { fStamp } from './lib/format';
import { V } from './components/ui';
import { TodayPage } from './pages/Today';
import { LoadPage } from './pages/Load';
import { RunPage, BikePage } from './pages/Sport';
import { CalendarPage } from './pages/Calendar';
import { SleepPage } from './pages/Sleep';
import { HealthPage } from './pages/Health';

const PAGES = ['today', 'training', 'run', 'bike', 'calendar', 'sleep', 'health'] as const;
type Page = (typeof PAGES)[number];
const TRAIN: Page[] = ['training', 'run', 'bike', 'calendar'];
const OLD: Record<string, Page> = { overview: 'today', recovery: 'health', 'training-load': 'training', zones: 'run' };
const fromHash = (): Page => { const h = location.hash.slice(1); const p = OLD[h] || h; return (PAGES as readonly string[]).includes(p) ? (p as Page) : 'today'; };

const TABS = [
  { id: 'today', label: 'Today', icon: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></> },
  { id: 'training', label: 'Training', icon: <path d="M3 12h4l2.5-6 4 12 2.5-6H21" /> },
  { id: 'sleep', label: 'Sleep', icon: <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" /> },
  { id: 'health', label: 'Health', icon: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /> },
] as const;
const SUBTABS: [Page, string][] = [['training', 'Load'], ['run', 'Run'], ['bike', 'Bike'], ['calendar', 'Calendar']];

export function App() {
  const [page, setPage] = useState<Page>(fromHash);
  const [panel, setPanel] = useState(false);
  const data = useDataState();
  const sync = useSync();
  const title = sync.setup?.name ? `${sync.setup.name}’s Recovery` : 'Garmin Recovery';
  useEffect(() => { document.title = title; }, [title]);
  const lastTrain = useRef<Page>(TRAIN.includes(page) ? page : 'training');
  const go = (p: Page) => {
    if (TRAIN.includes(p)) lastTrain.current = p;
    setPage(p);
    try { history.replaceState(null, '', '#' + p); } catch { location.hash = p; }
  };
  useEffect(() => {
    const on = () => setPage(fromHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const top = TRAIN.includes(page) ? 'training' : page;
  const exported = useCalc((c) => c.src.profile[0]?.exported_at ?? null);

  if (data.status === 'setup') return <SetupScreen error={data.error} />;
  if (data.status === 'loading') return <Splash syncing={sync.phase === 'syncing'} />;
  return (
    <div className="gp" id="gp">
      <header className="gp-head" id="gp-head">
        <div className="gp-title-row">
          <h1 className="gp-title" id="gp-title">{title}</h1>
          <button type="button" className="gp-load gp-load-ic" id="gp-load" aria-expanded={panel} aria-controls="gp-load-panel" aria-label="Update data" title="Update data"
            onClick={() => setPanel(!panel)}>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"><path d="M21 12a9 9 0 1 1-2.6-6.4M21 4v5h-5" /></svg>
          </button>
        </div>
        <p className="gp-updated" id="gp-updated">
          Updated <V>{exported ? fStamp(exported) : null}</V>
          {sync.phase === 'syncing' && <span className="gp-sync-state"> · syncing…</span>}
          {sync.error && <> · <button type="button" className="gp-sync-err" onClick={() => setPanel(true)}>sync failed</button></>}
        </p>
        {panel && <UpdatePanel onClose={() => { setPanel(false); document.getElementById('gp-load')?.focus(); }} />}
      </header>

      <div className="gp-sticky" id="gp-sticky">
        <div className="gp-tabs" role="tablist" aria-label="Dashboard pages">
          {TABS.map((t) => (
            <button key={t.id} className="gp-tab" role="tab" id={'tab-' + t.id} aria-selected={top === t.id}
              onClick={() => go(t.id === 'training' ? lastTrain.current : t.id)}>
              <svg className="gp-tab-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{t.icon}</svg>
              <span>{t.label}</span>
            </button>
          ))}
        </div>
        {top === 'training' && (
          <div className="gp-subtabs" id="gp-subtabs" role="group" aria-label="Training pages">
            {SUBTABS.map(([p, label]) => (
              <button key={p} type="button" className="gp-subtab" id={'sub-' + p} aria-pressed={page === p} onClick={() => go(p)}>{label}</button>
            ))}
          </div>
        )}
      </div>

      <main className="gp-page" id={page} role="tabpanel" aria-labelledby={top === 'training' ? 'sub-' + page : 'tab-' + page} key={page}>
        {page === 'today' && <TodayPage />}
        {page === 'training' && <LoadPage />}
        {page === 'run' && <RunPage />}
        {page === 'bike' && <BikePage />}
        {page === 'calendar' && <CalendarPage />}
        {page === 'sleep' && <SleepPage />}
        {page === 'health' && <HealthPage />}
      </main>
    </div>
  );
}

const MSG = 'Update the data in my Garmin Recovery dashboard.';

/** Full-screen loading while the files load and intervals.icu syncs. */
function Splash({ syncing }: { syncing: boolean }) {
  return (
    <div className="gp-splash" role="status" aria-live="polite">
      <div className="gp-splash-ring" aria-hidden="true" />
      <h1 className="gp-title">Garmin Recovery</h1>
      <p>{syncing ? 'Syncing with intervals.icu…' : 'Loading your data…'}</p>
    </div>
  );
}

/** intervals.icu key and sync, and the message that asks Claude for the full Garmin data. */
function UpdatePanel({ onClose }: { onClose: () => void }) {
  const sync = useSync();
  const [status, setStatus] = useState<'copied' | 'selected' | null>(null);
  const code = useRef<HTMLElement>(null);
  const copy = () => {
    const fallback = () => {
      if (!code.current) return;
      const r = document.createRange(); r.selectNodeContents(code.current);
      const sel = window.getSelection(); sel?.removeAllRanges(); sel?.addRange(r);
      setStatus('selected');
    };
    try { navigator.clipboard.writeText(MSG).then(() => setStatus('copied'), fallback); } catch { fallback(); }
  };
  const busy = sync.phase === 'syncing';
  return (
    <div className="gp-load-panel" id="gp-load-panel" role="region" aria-label="Update data">
      <div className="gp-load-text">
        <b>intervals.icu</b>
        <p>
          {sync.setup?.name ? sync.setup.name + '’s data syncs' : 'Your data syncs'} with intervals.icu each time the app opens.{' '}
          {busy ? 'Syncing now…' : sync.error ? sync.error : sync.at ? 'Last sync ' + fStamp(sync.at) + '.' : ''}
        </p>
        <div className="gp-load-row">
          <button type="button" className="gp-load" disabled={busy} onClick={() => sync.sync()}>{busy ? 'Syncing…' : 'Sync now'}</button>
          <button type="button" className="gp-link" onClick={sync.signOut}>Switch person</button>
        </div>
        {sync.owner && <>
        <b className="gp-load-sub">Full Garmin data</b>
        <p>With your PC on and the Claude desktop app open, send this to Claude in the chat where this dashboard was built. Claude reads your latest Garmin data and every tab updates.</p>
        <div className="gp-load-row">
          <code ref={code}>{MSG}</code>
          <button type="button" className="gp-link" onClick={copy}>Copy</button>
        </div>
        <span className="gp-load-status" aria-live="polite">
          {status === 'copied' && 'Copied. Paste it into your Claude chat.'}
          {status === 'selected' && 'Selected. Press Ctrl+C to copy, then paste it into your Claude chat.'}
        </span>
        </>}
      </div>
      <button type="button" className="gp-link" onClick={onClose}>Close</button>
    </div>
  );
}

/** Asked before the app starts: name, intervals.icu key and, on the owner's devices, the data password. */
function SetupScreen({ error }: { error?: string }) {
  const sync = useSync();
  const [name, setName] = useState(sync.setup?.name ?? '');
  const [key, setKey] = useState(sync.setup?.key ?? legacyKey());
  const [mine, setMine] = useState(!!error || !!sync.setup?.owner);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(error ?? '');
  const submit = async () => {
    setBusy(true); setMsg('');
    try {
      const athlete = await checkKey(key.trim());
      const s: Setup = { name: name.trim() || athlete.name || '', key: key.trim() };
      if (mine) {
        const vault = await fetchVault();
        if (vault) {
          const k = await deriveKey(password, vault);
          await openVault(vault, k); // throws WrongPassword
          s.owner = k;
        } else s.owner = 'plain';
      }
      sync.start(s);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };
  return (
    <div className="gp gp-setup-page">
      <form className="gp-card gp-setup" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <h1 className="gp-title">Garmin Recovery</h1>
        <p className="gp-note">Your training, sleep and recovery, from your Garmin through intervals.icu. What you type here stays on this device.</p>
        <label className="gp-field"><span>Your name</span>
          <input className="gp-search" value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" placeholder="e.g. João" />
        </label>
        <label className="gp-field"><span>intervals.icu API key</span>
          <input className="gp-search" type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" required placeholder="API key" />
          <small>On intervals.icu: Settings → Developer Settings → API key. Your Garmin account must be connected to intervals.icu.</small>
        </label>
        <label className="gp-check"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> This is my own dashboard (I have the data password)</label>
        {mine && (
          <label className="gp-field"><span>Data password</span>
            <input className="gp-search" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" placeholder="Data password" />
          </label>
        )}
        {msg && <p className="gp-setup-err" role="alert">{msg}</p>}
        <button type="submit" className="gp-load gp-setup-go" disabled={busy || !key.trim()}>{busy ? 'Checking…' : 'Start'}</button>
      </form>
    </div>
  );
}
