import type { ReactNode } from 'react';
import type { SportSummary } from '../data/calcs';
import { useCalc } from '../data/store';
import { fDay, parseDay, show } from '../lib/format';
import { ChartBox, Card, Key, Tile, V } from '../components/ui';
import { BestChart, EfficiencyChart, FormChart, FtpChart, PowerCurveChart, RunIntensityChart, RunYearChart, TrendChart, WeeklyChart } from '../charts/sport';
import { BAD, C, MUTED, OK, WARN } from '../charts/common';
import { ActivityTable, ZoneList } from './parts';
import { HrZoneBands, PaceZoneBands } from '../components/ZoneBands';

const sign = (v: number | null | undefined) => (v != null && v > 0 ? '+' : '');
function useSummary(sport: 'run' | 'bike'): SportSummary | null {
  return useCalc((c) => c.sportSummary.find((s) => s.sport === sport) ?? null);
}

export function RunPage() {
  const s = useSummary('run');
  const t = useCalc((c) => c.thresholds);
  const p = useCalc((c) => c.src.profile[0]);
  const best = useCalc((c) => c.bestAll);
  // Zones for whoever's data this is: the owner's plan, or worked out from their own settings and runs.
  const rz = useCalc((c) => c.runZones);
  const hrNote = !rz ? '' : rz.source === 'plan'
    ? 'From your races: half marathons at 163–165 bpm and 10 km at 166–168 bpm put the threshold (LT2) near 166 bpm. LT1 is about 89% of it.'
    : rz.source === 'settings'
      ? `From the threshold heart rate on your watch or intervals.icu (${rz.plan.hr.lt2} bpm). LT1 is about 89% of it. Zones by % of threshold: below 85, 85–89, 90–94, 95–99, 100 and up.`
      : `Threshold (LT2) estimated at ${rz.plan.hr.lt2} bpm from your hardest 30–110 minute runs of the last year. LT1 is about 89% of it. Set your threshold heart rate in intervals.icu for a firmer figure.`;
  const paceNote = rz?.paceFrom === 'plan'
    ? 'Matched to the heart-rate zones above, from your half marathon (4:11/km) and 10 km (3:59/km). Pace holds on flat ground in mild weather; on hills or in heat, go by heart rate.'
    : `Threshold pace (LT2) ${rz?.plan.pace.lt2}/km, from your two fastest runs of 5 km or more in the last 6 months, each turned into an equivalent one-hour pace. Pace holds on flat ground in mild weather; on hills or in heat, go by heart rate.`;
  return (
    <>
      <h2 className="gp-section" id="h-run-28">Last 28 days, against the 28 before</h2>
      <div className="gp-tiles" id="run-tiles">
        <Tile label="Runs" big={show(s?.count)} sub={<><V>{show(s?.prev_count)}</V> in the previous 28 days</>} />
        <Tile label="Distance" big={show(s?.distance_km)} unit="km" sub={<><V>{s ? sign(s.distance_change_pct) + show(s.distance_change_pct) : null}</V>% vs previous 28 days</>} />
        <Tile label="Moving time" big={show(s?.time_h)} unit="h" sub={<>Training load <V>{show(s?.load)}</V></>} />
        <Tile label="Average pace" big={s?.avg_pace || null} unit="/km" sub="Total time over total distance" />
        <Tile label="Average heart rate" big={show(s?.avg_hr)} unit="bpm" sub="Weighted by run duration" />
        <Tile label="Elevation gain" big={show(s?.elevation_m)} unit="m" sub="Sum of all runs" />
      </div>

      <Card id="card-run-year" title="Running distance" range="c-run-year" rangeKind="daily" note="Bars are each day’s distance; the line is the rolling 7-day total."
        legend={<><Key color={C[0]} kind="bar">Daily distance</Key><Key color={C[0]}>Rolling 7-day total</Key></>}>
        <ChartBox>{() => <RunYearChart />}</ChartBox>
      </Card>

      <div className="gp-grid">
        <Card id="card-run-week" title="Weekly distance" range="c-run-week" rangeKind="weekly" note="Monday-to-Sunday weeks. The latest week is still in progress.">
          <ChartBox>{() => <WeeklyChart sport="run" id="c-run-week" />}</ChartBox>
        </Card>
        <Card id="card-run-intensity" title="Weekly intensity" range="c-run-intensity" rangeKind="weekly"
          note="Share of each week’s running time by heart-rate zone. A common target is about 80% easy (Z1–2)."
          legend={<><Key color={OK} kind="bar">Z1–2 easy</Key><Key color={WARN} kind="bar">Z3–4 moderate to hard</Key><Key color={BAD} kind="bar">Z5 maximum</Key></>}>
          <ChartBox>{() => <RunIntensityChart />}</ChartBox>
        </Card>
      </div>

      <div className="gp-grid">
        <Card id="card-run-trend" title="Pace and heart rate per run" range="c-run-trend" note="Every run in the selected period. Faster pace is higher on the chart."
          legend={<><Key color={C[0]}>Pace (min/km)</Key><Key color={C[1]}>Average heart rate</Key></>}>
          <ChartBox>{() => <TrendChart sport="run" id="c-run-trend" />}</ChartBox>
        </Card>
        <Card id="card-eff" title="Aerobic efficiency" range="c-eff" rangeKind="weekly"
          note="Easy runs only: metres per minute over average heart rate, per week. Higher means faster at the same heart rate."
          legend={<><Key color={C[0]}>Efficiency</Key><Key color={C[1]}>Average heart rate</Key></>}>
          <ChartBox>{() => <EfficiencyChart />}</ChartBox>
        </Card>
      </div>

      <div className="gp-grid">
        <Card id="card-best" title="Best efforts" range="c-best" rangeKind="monthly"
          note="Fastest split from any run in the last 12 months. The chart shows each month’s best as pace per km; faster is higher.">
          <div className="gp-table-wrap gp-best-table">
            <table className="gp-table gp-plain" id="t-best">
              <thead><tr><th>Distance</th><th className="num">Time</th><th className="num">Pace /km</th><th>Date</th><th>Activity</th></tr></thead>
              <tbody>
                {best?.map((r) => (
                  <tr key={r.distance}><td>{r.distance}</td><td className="num">{r.time}</td><td className="num">{r.pace}</td><td>{fDay(parseDay(r.date))}</td><td>{r.name}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="gp-legend"><Key color={C[0]}>1 km</Key><Key color={C[1]}>5 km</Key><Key color={C[2]}>10 km</Key><Key color={C[3]}>Half marathon</Key></div>
          <ChartBox>{() => <BestChart />}</ChartBox>
        </Card>
        <Card id="card-form" title="Running form" range="c-form" note="Average cadence and stride length for each run."
          legend={<><Key color={C[0]}>Cadence (spm)</Key><Key color={C[2]}>Stride length (cm)</Key></>}>
          <ChartBox>{() => <FormChart />}</ChartBox>
        </Card>
      </div>

      <div className="gp-tiles" id="run-zone-tiles">
        <Tile label="Threshold heart rate" big={show(Number(p?.run_lthr_bpm))} unit="bpm"
          sub={<>Max <V>{show(Number(p?.run_max_hr))}</V> · resting <V>{show(Number(p?.rest_hr))}</V></>} />
        <Tile label="Threshold pace" big={t?.run_threshold_pace || null} unit="/km" sub="Estimated from your runs in the last 90 days" />
      </div>
      <Card id="card-zones-run" title="Heart-rate zones" range="zl-run" note="As set on your Garmin from your running threshold heart rate, with your time in each zone over the selected period.">
        <ZoneList sport="run" />
      </Card>

      {rz && (
        <Card id="card-hr-plan" title="Your heart-rate zones" note={hrNote}>
          <HrZoneBands plan={rz.plan} />
        </Card>
      )}
      {rz?.paceFrom && (
        <Card id="card-pace-plan" title="Your pace zones" note={paceNote}>
          <PaceZoneBands plan={rz.plan} />
        </Card>
      )}

      <Card id="card-run-table" title="All runs" range="t-run" note="Selected period. Click a column heading to sort; click again to reverse.">
        <ActivityTable sport="run" />
      </Card>
    </>
  );
}

export function BikePage() {
  const s = useSummary('bike');
  const t = useCalc((c) => c.thresholds);
  const ftp: ReactNode = <V>{show(t?.ftp_w)}</V>;
  return (
    <>
      <h2 className="gp-section" id="h-bike-28">Last 28 days, against the 28 before · indoor and outdoor</h2>
      <div className="gp-tiles" id="bike-tiles">
        <Tile label="Rides" big={show(s?.count)} sub={<><V>{show(s?.prev_count)}</V> in the previous 28 days</>} />
        <Tile label="Distance" big={show(s?.distance_km)} unit="km" sub={<><V>{s ? sign(s.distance_change_pct) + show(s.distance_change_pct) : null}</V>% vs previous 28 days</>} />
        <Tile label="Moving time" big={show(s?.time_h)} unit="h" sub={<>Training load <V>{show(s?.load)}</V></>} />
        <Tile label="Average speed" big={show(s?.avg_speed_kmh)} unit="km/h" sub="Total distance over total time" />
        <Tile label="Average power" big={show(s?.avg_power_w)} unit="W" sub={<>FTP {ftp} W</>} />
        <Tile label="Elevation gain" big={show(s?.elevation_m)} unit="m" sub="Outdoor rides only" />
      </div>

      <Card id="card-bike-week" title="Weekly distance" range="c-bike-week" rangeKind="weekly" note="Monday-to-Sunday weeks. The latest week is still in progress.">
        <ChartBox>{() => <WeeklyChart sport="bike" id="c-bike-week" />}</ChartBox>
      </Card>

      <div className="gp-grid">
        <Card id="card-bike-trend" title="Power and speed per ride" range="c-bike-trend" note="Every ride in the selected period: average power on the left, speed on the right."
          legend={<><Key color={C[0]}>Average power (W)</Key><Key color={C[2]}>Average speed (km/h)</Key></>}>
          <ChartBox>{() => <TrendChart sport="bike" id="c-bike-trend" />}</ChartBox>
        </Card>
        <Card id="card-ftp" title="FTP trend" range="c-ftp" rangeKind="monthly" note="Estimated FTP each month: 95% of that month’s best 20-minute power."
          legend={<><Key color={C[0]}>Estimated FTP</Key><Key color={MUTED}>Best 20-min power</Key></>}>
          <ChartBox>{() => <FtpChart />}</ChartBox>
        </Card>
      </div>

      <Card id="card-pcurve" title="Power curve" note="Your best average power over each duration in the last 90 days, against the 90 days before."
        legend={<><Key color={C[0]}>Last 90 days</Key><Key color={MUTED} kind="dashed">Previous 90 days</Key></>}>
        <ChartBox>{() => <PowerCurveChart />}</ChartBox>
      </Card>

      <Card id="card-zones-power" title="Power zones" range="zl-bike"
        note={<>Percent of your estimated FTP (<b>{ftp}</b> W, 95% of your best 20-minute power in the last 90 days), in Garmin’s 7-zone model, with your time in each zone over the selected period.</>}>
        <ZoneList sport="bike" />
      </Card>

      <Card id="card-bike-table" title="All rides" range="t-bike" note="Selected period. Click a column heading to sort; click again to reverse.">
        <ActivityTable sport="bike" />
      </Card>
    </>
  );
}

