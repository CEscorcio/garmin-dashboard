import { useCalc } from '../data/store';
import { fN, show } from '../lib/format';
import { ChartBox, Card, Key, Tile, V } from '../components/ui';
import { ConsistencyHeatmap } from '../components/widgets';
import { AcwrChart, LoadSafetyChart, MonotonyChart, PmcChart, RampChart, SportMixChart } from '../charts/load';
import { BAD, BLUE, C, FG, MUTED, OK, WARN } from '../charts/common';
import { Gauge } from './parts';

const sign = (v: number | null | undefined) => (v != null && v > 0 ? '+' : '');

/** FTP and run threshold chips at the top of the Training tabs. */
export function ThresholdChips() {
  const t = useCalc((c) => c.thresholds);
  const p = useCalc((c) => c.src.profile[0]);
  return (
    <div className="gp-chips gp-tab-chips">
      <span className="gp-chip">FTP <b><V>{show(t?.ftp_w)}</V></b> W</span>
      <span className="gp-chip">Run threshold <b><V>{show(Number(p?.run_lthr_bpm))}</V></b> bpm · <b><V>{t?.run_threshold_pace || null}</V></b> /km</span>
    </div>
  );
}

export function LoadPage() {
  const l7 = useCalc((c) => c.last7);
  const L = useCalc((c) => c.latest);
  const pmc = useCalc((c) => c.pmc);
  const safety = useCalc((c) => c.loadSafety);
  const m = (k: string) => l7?.find((x) => x.metric === k);
  const maxOf = (k: 'ctl' | 'atl') => (pmc?.length ? Math.max(...pmc.map((r) => r[k])) : null);
  const delta = (k: string) => {
    const r = m(k);
    const ch = r?.change_pct;
    return (
      <span className={'gp-sub gp-delta' + (ch != null && ch > 0 ? ' up' : ch != null && ch < 0 ? ' down' : '')}>
        <span className="gp-arrow" /><V>{ch == null ? null : fN(Math.abs(ch))}</V>% vs 4-week average
      </span>
    );
  };
  return (
    <>
      <ThresholdChips />
      <h2 className="gp-section" id="h-last7">Last 7 days</h2>
      <div className="gp-tiles" id="ov-last7">
        <Tile label="Run + ride distance" big={show(m('distance')?.value)} unit="km" after={delta('distance')} />
        <Tile label="Time" big={show(m('time')?.value)} unit="h" after={delta('time')} />
        <Tile label="Sessions" big={show(m('sessions')?.value)} after={delta('sessions')} />
        <Tile label="Training load" big={show(m('load')?.value)} after={delta('load')} />
      </div>

      <div className="gp-tiles" id="tl-gauges">
        <div className="gp-tile" id="ov-ctl">
          <span className="gp-label">Fitness (CTL)</span>
          <Gauge frac={L && maxOf('ctl') ? L.ctl / maxOf('ctl')! : null} color={C[0]} value={show(L?.ctl)} />
          <span className="gp-sub">42-day chronic load</span>
        </div>
        <div className="gp-tile" id="ov-atl">
          <span className="gp-label">Fatigue (ATL)</span>
          <Gauge frac={L && maxOf('atl') ? L.atl / maxOf('atl')! : null} color={C[1]} value={show(L?.atl)} />
          <span className="gp-sub">7-day acute load</span>
        </div>
        <Tile label="Ramp rate" big={L ? sign(L.ramp) + fN(L.ramp) : null} sub="Change in fitness over 7 days" />
        <Tile label="7-day load" big={show(L?.week_load)} sub="Training load over the last 7 days" />
      </div>

      <Card id="card-pmc90" title="Fitness, fatigue and form" range="c-pmc90" rangeKind="daily"
        note="CTL is a 42-day and ATL a 7-day exponentially weighted average of daily training load; TSB (form) is CTL minus ATL."
        legend={<><Key color={C[0]}>CTL (fitness)</Key><Key color={C[1]}>ATL (fatigue)</Key><Key color={C[2]} kind="dashed">TSB (form)</Key><Key color={MUTED} kind="bar">Daily load</Key></>}>
        <ChartBox className="gp-chart tall">{() => <PmcChart />}</ChartBox>
      </Card>

      <div className="gp-grid">
        <Card id="card-acwr" title="Acute:chronic workload ratio" range="c-acwr" rangeKind="daily"
          note="7-day load ÷ average weekly load over 28 days. 0.8–1.3 optimal; above 1.5 highest injury risk; below 0.8 recovery or detraining."
          legend={<><Key color={FG}>ACWR</Key><Key color={BLUE} kind="bar" style={{ opacity: 0.35 }}>Recovery 0–0.8</Key><Key color={OK} kind="bar" style={{ opacity: 0.35 }}>Optimal 0.8–1.3</Key>
            <Key color={WARN} kind="bar" style={{ opacity: 0.35 }}>Caution 1.3–1.5</Key><Key color={BAD} kind="bar" style={{ opacity: 0.35 }}>Risk 1.5+</Key></>}>
          <ChartBox>{() => <AcwrChart />}</ChartBox>
        </Card>
        <Card id="card-loadsafety" title="Week-to-week load" range="c-loadsafety" rangeKind="weekly"
          note={<>Load per Monday-to-Sunday week. Red bars rose more than 10% on the week before. <span className="gp-inline-stat">Weeks above +10% in the last 12 months: <b><V>{show(safety?.weeks_over_10)}</V></b> of <b><V>{show(safety?.weeks)}</V></b></span></>}
          legend={<><Key color={MUTED} kind="bar">Weekly load</Key><Key color={BAD} kind="bar">Up more than 10%</Key><Key color={C[1]}>Change vs week before</Key></>}>
          <ChartBox>{() => <LoadSafetyChart />}</ChartBox>
        </Card>
      </div>

      <div className="gp-grid">
        <Card id="card-ramp" title="Ramp rate" range="c-ramp" rangeKind="daily" note="Fitness (CTL) change vs 7 days earlier. Above about +8 a week is aggressive.">
          <ChartBox style={{ minHeight: 200 }}>{() => <RampChart />}</ChartBox>
        </Card>
        <Card id="card-mono" title="Monotony and load" range="c-mono" rangeKind="daily"
          note="Rolling 7 days. Monotony is mean daily load over its standard deviation; the bars are weekly load times monotony."
          legend={<><Key color={MUTED} kind="bar">7-day load × monotony</Key><Key color={C[1]}>Monotony</Key><Key color="var(--cds-chart-status-critical)" kind="dashed">Monotony limit 2.0</Key></>}>
          <ChartBox>{() => <MonotonyChart />}</ChartBox>
        </Card>
      </div>

      <Card id="card-sportmix" title="Training by sport" range="c-sportmix" rangeKind="monthly"
        note="Hours per month across every activity Garmin recorded, swims and other sessions included."
        legend={<><Key color={C[0]} kind="bar">Run</Key><Key color={C[2]} kind="bar">Bike</Key><Key color={C[1]} kind="bar">Swim</Key><Key color={C[3]} kind="bar">Other</Key></>}>
        <ChartBox>{() => <SportMixChart />}</ChartBox>
      </Card>

      <Card id="card-consistency" title="Consistency" range="c-consistency" rangeKind="weekly" note="One square per day, shaded by total training time across all sports.">
        <ChartBox className="gp-heat-wrap" style={{ minHeight: 150 }}>{() => <ConsistencyHeatmap />}</ChartBox>
        <div className="gp-heat-key" id="heat-key">
          <span>Rest</span><i style={{ background: 'transparent', opacity: 1, border: '1px solid var(--color-border-line)' }} />
          {[0.3, 0.55, 0.8, 1].map((o) => <i key={o} style={{ background: 'var(--color-ok)', opacity: o }} />)}
          <span>90+ min</span>
        </div>
      </Card>
    </>
  );
}

