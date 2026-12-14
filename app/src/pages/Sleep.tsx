import { useCalc } from '../data/store';
import { dayMs, f0, f1, fHM, fLong, fN, parseDay, show } from '../lib/format';
import { inRange, useRange } from '../lib/range';
import { ChartBox, Card, Key, Tile, V } from '../components/ui';
import { BodyClockDial } from '../components/widgets';
import { SleepConsChart, SleepStagesChart, SleepTimingChart, WeekChart } from '../charts/wellness';
import { C, FG, MUTED, OK, WARN } from '../charts/common';
import { dateOf, signed, ValueCard } from './parts';

const consBand = (v: number) => (v >= 80 ? 'opt' : v >= 70 ? 'suf' : 'poor');

export function SleepPage() {
  const ln = useCalc((c) => c.lastNight);
  const bc = useCalc((c) => c.bodyClock);
  const spread = useCalc((c) => c.bedtimeSpread);
  const longStats = useCalc((c) => c.healthLong);
  const resp = useCalc((c) => c.respiration);
  const sleepByDate = new Map((longStats ?? []).map((r) => [r.date, r.sleep]));
  const respByDate = new Map((resp ?? []).map((r) => [r.date, r.brpm]));
  return (
    <>
      <article className="gp-card gp-tn" id="card-lastnight">
        <div className="gp-card-head"><h2>Last night’s sleep</h2><span className="gp-md-date"><V>{ln ? fLong(parseDay(ln.date)) : null}</V></span></div>
        <div className="gp-tn-row">
          <div className="gp-tn-end"><span className="gp-tn-time"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" /></svg><V>{ln?.bed_time || null}</V></span><span className="gp-tn-k">Asleep</span></div>
          <div className="gp-tn-mid"><span><V>{ln ? fHM(ln.asleep_h) : null}</V></span></div>
          <div className="gp-tn-end"><span className="gp-tn-time"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18h18M6 18a6 6 0 0 1 12 0M12 4v3M4.9 8.9l2.1 2.1M19.1 8.9 17 11" /></svg><V>{ln?.wake_time || null}</V></span><span className="gp-tn-k gp-tn-wake">Awake</span></div>
        </div>
      </article>

      <article className="gp-card gp-clock" id="card-bodyclock">
        <div className="gp-card-head"><h2>Body clock</h2></div>
        <p className="gp-note">Last night against your usual sleep window (median of up to 30 nights).</p>
        <ChartBox className="gp-clock-dial">{() => <BodyClockDial />}</ChartBox>
        <div className="gp-legend gp-clock-legend">
          <Key color="#8f7bff">Last night</Key>
          <Key color="repeating-linear-gradient(90deg,#8f7bff 0 4px,transparent 4px 7px)">Your clock <V>{bc?.usual_bed_time ?? null}</V>–<V>{bc?.usual_wake_time ?? null}</V></Key>
        </div>
        <p className="gp-clock-shift"><V>{bc?.shift_text ?? null}</V></p>
        <span className="gp-sub"><V>{bc?.type ?? null}</V></span>
      </article>

      <h2 className="gp-section" id="h-sleep-last">Last night</h2>
      <div className="gp-vgrid gp-vgrid-2" id="sleep-values">
        <ValueCard k="sleep_h" c={3} label="Sleep" badge={(v) => <>score {show(v.score)}</>} big={(v) => fHM(v.value!)}
          sub={(v) => <>{signed(v.delta)} min vs 4-week average</>} cap={(v) => <>Night to {dateOf(v)}</>} />
        <ValueCard k="resp" c={5} label="Respiratory rate" big={(v) => <>{fN(v.value!)} <span className="gp-sub">brpm</span></>}
          sub={(v) => <>{signed(v.delta)} vs 4-week average</>} cap={(v) => <>Night to {dateOf(v)}</>} />
      </div>
      <div className="gp-tiles" id="sleep-tiles">
        <Tile label="Bedtime spread" big={spread ? '±' + f0(spread.spread_min) : null} unit="min" sub={<>Around <V>{spread?.avg_bed ?? null}</V>, last 30 nights</>} />
        <Tile label="Wake-up spread" big={spread ? '±' + f0(spread.wake_spread_min) : null} unit="min" sub="Last 30 nights" />
      </div>

      <h2 className="gp-section" id="h-sleep-week">Weekly trends</h2>
      <p className="gp-note gp-week-note">The last 7 days of data; the latest day is highlighted.</p>
      <div className="gp-grid" id="sleep-week">
        <Card className="gp-week-card" id="card-wk-sleep" title="Sleep performance" note="Garmin sleep score each night, out of 100.">
          <ChartBox style={{ minHeight: 230 }}>{() => <WeekChart values={sleepByDate} type="bar" max={100} label="Sleep score" fmt={f0} color={() => C[3]} />}</ChartBox>
        </Card>
        <Card className="gp-week-card" id="card-wk-resp" title="Respiratory rate" note="Average breaths per minute while asleep.">
          <ChartBox style={{ minHeight: 230 }}>{() => <WeekChart values={respByDate} type="line" pad={1} label="Respiratory rate" fmt={(v) => (Number.isInteger(v) ? f0(v) : f1(v))} />}</ChartBox>
        </Card>
      </div>

      <div className="gp-grid">
        <Card id="card-sleep" title="Sleep stages and score" range="c-sleep" rangeKind="daily"
          note="Hours of deep, REM and light sleep and time awake each night, with the sleep score on the right axis."
          legend={<><Key color={C[0]} kind="bar">Deep</Key><Key color={C[1]} kind="bar">REM</Key><Key color={C[2]} kind="bar">Light</Key><Key color={WARN} kind="bar">Awake</Key><Key color={C[3]}>Sleep score</Key></>}>
          <ChartBox>{() => <SleepStagesChart />}</ChartBox>
        </Card>
        <Card id="card-sleeptime" title="Sleep timing" range="c-sleeptime" rangeKind="daily"
          note="Each bar runs from falling asleep to waking. Dashed lines are your 7-day average bedtime and wake time."
          legend={<><Key color={C[1]} kind="bar">Asleep</Key><Key color={FG} kind="dashed">7-day average bedtime and wake time</Key></>}>
          <ChartBox>{() => <SleepTimingChart />}</ChartBox>
        </Card>
      </div>

      <SleepConsistencyCard />
    </>
  );
}

function SleepConsistencyCard() {
  const [range] = useRange('c-sleepcons');
  const rows = inRange(useCalc((c) => c.sleepConsistency) ?? [], (r) => dayMs(r.date), range);
  const n = (k: string) => rows.filter((r) => consBand(r.consistency_pct) === k).length;
  const avg = rows.length ? rows.reduce((s, r) => s + r.consistency_pct, 0) / rows.length : null;
  const weekly = range === '1D' || range === '1W' || range === '1M';
  const bands: [string, string, string][] = [['opt', OK, 'Optimal (80%+)'], ['suf', MUTED, 'Sufficient (70–79%)'], ['poor', WARN, 'Poor (below 70%)']];
  return (
    <Card id="card-sleepcons" title="Sleep consistency" range="c-sleepcons"
      note="How closely each night’s bedtime and wake time match the previous four nights: 100% if identical, 0% at 3 hours apart. 80%+ optimal, 70–79% sufficient, below 70% poor.">
      <div className="gp-cons-head"><span className="gp-label">Average</span><span className="gp-big"><V>{show(avg, f0)}</V><span className="gp-sub"> %</span></span></div>
      <ChartBox style={{ minHeight: 260 }}>{() => <SleepConsChart rows={rows} weekly={weekly} />}</ChartBox>
      <h3 className="gp-label gp-cons-title">Sleep consistency breakdown (nights)</h3>
      <div className="gp-cons-bar">{bands.map(([k, c]) => <span key={k} style={{ flex: n(k), background: c }} hidden={!n(k)} />)}</div>
      <ul className="gp-cons-key">
        {bands.map(([k, c, label]) => <li key={k}><i style={{ background: c }} /><b><V>{fN(n(k))}</V>×</b><span>{label}</span></li>)}
      </ul>
    </Card>
  );
}
