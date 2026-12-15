import { useCalc, useDataState } from '../data/store';
import { f0, fN, show } from '../lib/format';
import { ChartBox, Card, Key, Tile, V } from '../components/ui';
import { BodyBatteryChart, HeartChart, HrvChart, LongTermChart, WeekChart } from '../charts/wellness';
import { BAD, C, FG, OK, REF, WARN } from '../charts/common';
import { dateOf, signed, ValueCard } from './parts';

const READY_COL = { green: OK, amber: WARN, red: BAD } as const;
const sign = (v: number | null | undefined) => (v != null && v > 0 ? '+' : '');

export function HealthPage() {
  const hl = useCalc((c) => c.healthLatest);
  const hrv = useCalc((c) => c.hrvToday);
  const hrvSrc = useCalc((c) => c.hrvSource);
  const rec = useCalc((c) => c.recoveryDaily);
  const roll = useCalc((c) => c.healthRolling);
  const recByDate = new Map((rec ?? []).map((r) => [r.date, r.recovery_pct]));
  const statusByDate = new Map((rec ?? []).map((r) => [r.date, r.status]));
  const rhrByDate = new Map((roll ?? []).map((r) => [r.date, Number.isFinite(r.rhr) ? r.rhr : null]));
  return (
    <>
      <h2 className="gp-section" id="h-values">Your values</h2>
      <div className="gp-vgrid gp-vgrid-2" id="today-values">
        <ValueCard k="rhr" c={1} label="Resting heart rate" big={(v) => <>{fN(v.value!)} <span className="gp-sub">bpm</span></>}
          sub={(v) => <>{signed(v.delta)} bpm vs 4-week average</>} cap={dateOf} />
        <ValueCard k="steps" c={0} label="Steps" big={(v) => fN(v.value!)}
          sub={(v) => <>{show(v.pct)}% of your {show(v.goal)} goal</>} cap={(v) => <>{dateOf(v)} (until the last update)</>} />
      </div>
      <div className="gp-tiles" id="health-tiles">
        <Tile label="Resting heart rate" big={show(hl?.rhr_7d)} unit="bpm" sub={<>7-day average · 90-day <V>{show(hl?.rhr_90d)}</V></>} />
        <Tile label="Weight" big={show(hl?.weight_kg)} unit="kg" sub={<><V>{hl ? sign(hl.weight_change_kg) + fN(hl.weight_change_kg) : null}</V> kg in 30 days</>} />
        <Tile label="HRV" big={show(hrv?.hrv)} unit="ms" sub={<>Normal <V>{show(hrv?.lo)}</V>–<V>{show(hrv?.hi)}</V> ms{hrvSrc ? ' · ' + hrvSrc : ''}</>} />
      </div>

      <h2 className="gp-section" id="h-week">Weekly trends</h2>
      <p className="gp-note gp-week-note">The last 7 days of data; the latest day is highlighted.</p>
      <div className="gp-grid" id="week-trends">
        <Card className="gp-week-card" id="card-wk-rec" title="Readiness"
          note="Average of five signals scored 0–100: sleep score, Body Battery peak, HRV, resting heart rate and workload ratio. Green from 67%, amber from 34%.">
          <ChartBox style={{ minHeight: 230 }}>{() => <WeekChart values={recByDate} type="bar" max={100} label="Readiness" fmt={(v) => f0(v) + '%'}
            color={(d) => { const s = statusByDate.get(d); return s ? READY_COL[s] : C[0]; }} />}</ChartBox>
        </Card>
        <Card className="gp-week-card" id="card-wk-rhr" title="Resting heart rate" note="Daily resting heart rate, in beats per minute.">
          <ChartBox style={{ minHeight: 230 }}>{() => <WeekChart values={rhrByDate} type="line" pad={3} label="Resting heart rate" fmt={f0} />}</ChartBox>
        </Card>
      </div>

      <Card id="card-hrv" title="HRV trend"
        note={`Nightly HRV${hrvSrc ? ' (' + hrvSrc + ')' : ''}. Baseline: average of up to 60 nights; band: baseline ± 1 SD. Variation (right axis): 7-night coefficient of variation, higher is less stable.`}
        legend={<><Key color={OK} kind="bar">Nightly HRV</Key><Key color={C[0]}>7-night average</Key><Key color={REF}>Baseline</Key><Key color={C[0]} kind="bar" style={{ opacity: 0.35 }}>Normal range</Key><Key color={BAD}>Variation</Key></>}>
        <ChartBox style={{ minHeight: 240 }}>{() => <HrvChart />}</ChartBox>
      </Card>

      <Card id="card-hrv-corr" title="What moves with HRV" note="Measures that rose or fell together with your HRV. Moving together does not mean one causes the other.">
        <HrvCorr />
      </Card>

      <div className="gp-grid">
        <Card id="card-bb" title="Body Battery and stress" range="c-bb" rangeKind="daily" note="Daily Body Battery high and low, with the day’s average stress level (0–100)."
          legend={<><Key color={C[0]} kind="bar">Body Battery high</Key><Key color={C[4]} kind="bar">Body Battery low</Key><Key color={C[1]}>Average stress</Key></>}>
          <ChartBox>{() => <BodyBatteryChart />}</ChartBox>
        </Card>
        <Card id="card-heart" title="Resting heart rate" range="c-heart" rangeKind="daily"
          note="Daily readings and 7-day average. A rise of a few beats can mean fatigue, illness or poor sleep." legend={<Key color={C[1]}>Resting HR, 7-day (bpm)</Key>}>
          <ChartBox>{() => <HeartChart />}</ChartBox>
        </Card>
      </div>

      <Card id="card-longterm" title="Readiness trends" range="c-longterm" rangeKind="daily"
        note="Daily values with 7-day averages. Shaded bands are your normal range: the 30-day average ± 1 standard deviation."
        legend={<><Key color={OK}>Body Battery high</Key><Key color={WARN}>Body Battery low</Key><Key color={FG}>Resting HR, 7-day</Key><Key color={C[0]}>30-day baseline</Key>
          <Key color={OK} kind="bar" style={{ opacity: 0.35 }}>Normal range</Key><Key color={C[1]}>Sleep score</Key></>}>
        <ChartBox style={{ minHeight: 808 }}>{() => <LongTermChart />}</ChartBox>
      </Card>
    </>
  );
}

function HrvCorr() {
  const rows = useCalc((c) => c.hrvCorr);
  const loading = useDataState().status === 'loading';
  return (
    <div className={'gp-cor' + (loading ? ' dash-skeleton' : '')}>
      {rows && !rows.length && <p className="gp-note">Not enough nights with HRV yet.</p>}
      {rows?.map((x) => {
        const a = Math.abs(x.r), w = a >= 0.5 ? 'Strongly' : a >= 0.3 ? 'Clearly' : a >= 0.15 ? 'Slightly' : '';
        return (
          <div className={'gp-cor-row' + (x.r < 0 ? ' neg' : '')} key={x.metric}>
            <span className="gp-cor-name"><b>{x.metric}</b><small>{x.n} days together · r {x.r.toFixed(2)}</small></span>
            <span className={'gp-cor-tag' + (w ? '' : ' none')}>{w ? w + (x.r < 0 ? ' against it' : ' with it') : 'No clear link'}</span>
            <div className="gp-cor-bar"><i style={{ width: a * 50 + '%', [x.r < 0 ? 'right' : 'left']: '50%' }} /></div>
          </div>
        );
      })}
    </div>
  );
}
