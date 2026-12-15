import type { CSSProperties, ReactNode } from 'react';
import type { Plan, Status } from '../data/calcs';
import { useCalc, useDataState } from '../data/store';
import { fHM, fLong, fWeekdayLong, parseDay, show } from '../lib/format';
import { Icon, V } from '../components/ui';
import { Ring, TeScale } from '../components/widgets';

const REC_VAR: Record<Status, string> = { green: 'var(--wh-green)', amber: 'var(--wh-amber)', red: 'var(--wh-red)' };
const REC_WORD: Record<Status, string> = { green: 'Well recovered', amber: 'Moderate', red: 'Not recovered' };
const zoneOf = (v: number) => (v > 1.5 ? 'Risk' : v > 1.3 ? 'Caution' : v >= 0.8 ? 'Optimal' : 'Recovery');
const ZONE_WORD: Record<string, string> = { Recovery: 'Low', Optimal: 'Optimal', Caution: 'Caution', Risk: 'High risk' };
const ZONE_VAR: Record<string, string> = { Recovery: 'var(--wh-strain)', Optimal: 'var(--wh-strain)', Caution: 'var(--wh-amber)', Risk: 'var(--wh-red)' };
const stressWord = (v: number) => (v <= 25 ? 'resting' : v <= 50 ? 'low' : v <= 75 ? 'medium' : 'high');
const stressVar = (v: number) => (v <= 25 ? 'var(--wh-calm)' : v <= 50 ? 'var(--wh-amber)' : v <= 75 ? 'var(--wh-orange)' : 'var(--wh-red)');
const sign = (v: number | null | undefined) => (v != null && v > 0 ? '+' : '');

export function TodayPage() {
  return (
    <>
      <ReadinessCard />
      <AdviceCard />
      <section className="gp-md" id="my-day" aria-labelledby="h-myday">
        <h2 className="gp-md-title" id="h-myday">My Day</h2>
        <MyDayCard />
      </section>
    </>
  );
}

function Dial({ id, cls = '', ring, num, unit, label, sub }: { id: string; cls?: string; ring: ReactNode; num: ReactNode; unit: ReactNode; label: string; sub: ReactNode }) {
  return (
    <div className={('gp-wh-dial ' + cls).trim()} id={id}>
      {ring}
      <div className="gp-wh-center"><span className="gp-wh-num"><V>{num}</V></span><span className="gp-wh-unit">{unit}</span></div>
      <span className="gp-wh-label">{label}</span>
      <span className="gp-wh-sub">{sub}</span>
    </div>
  );
}

function ReadinessCard() {
  const r = useCalc((c) => c.recoveryToday);
  const tv = useCalc((c) => c.todayValues);
  const hrv = useCalc((c) => c.hrvToday);
  const hrvSrc = useCalc((c) => c.hrvSource);
  const sleepH = tv?.sleep_h.value, bb = tv?.bb_high, st = tv?.stress;
  const zone = r?.acwr != null ? zoneOf(r.acwr) : null;
  const recColor = r?.status ? REC_VAR[r.status] : 'var(--wh-green)';
  const style = { '--wh-rec': r?.status ? REC_VAR[r.status] : undefined } as CSSProperties;
  return (
    <article className="gp-card gp-hero gp-wh" id="card-ready" style={style}>
      <div className="gp-wh-head"><h2>Readiness today</h2><span className="gp-wh-date"><V>{r ? fLong(parseDay(r.date)) : null}</V></span></div>
      <div className="gp-wh-dials">
        <Dial id="dial-sleep" num={show(r?.sleep)} unit="score" label="Sleep"
          ring={<Ring frac={r?.sleep != null ? r.sleep / 100 : null} color="var(--wh-sleep)" label={'Sleep score: ' + show(r?.sleep) + ' of 100'} />}
          sub={<><V>{sleepH != null ? fHM(sleepH) : null}</V> asleep</>} />
        <Dial id="dial-recovery" cls="gp-wh-main" num={<>{show(r?.recovery_pct)}<small>%</small></>} label="Readiness" sub="5 signals, 0–100"
          unit={<span className="gp-wh-status">{r?.status ? REC_WORD[r.status] : ''}</span>}
          ring={<Ring thick={13} frac={r?.recovery_pct != null ? r.recovery_pct / 100 : null} color={recColor} label={'Readiness: ' + show(r?.recovery_pct) + ' of 100'} />} />
        <Dial id="dial-strain" num={show(r?.acwr)} unit={zone ? ZONE_WORD[zone] : ''} label="Load ratio" sub="Acute:chronic, of 2.0"
          ring={<Ring frac={r?.acwr != null ? r.acwr / 2 : null} color={zone ? ZONE_VAR[zone] : 'var(--wh-strain)'} label={'Load ratio: ' + show(r?.acwr) + ' of 2.0'} />} />
      </div>
      <div className="gp-wh-dials gp-wh-dials-2">
        <Dial id="dial-bb" cls="gp-wh-small" num={show(bb?.value)} unit="peak" label="Body Battery"
          ring={<Ring frac={bb?.value != null ? bb.value / 100 : null} color="var(--wh-bb)" label={'Body Battery peak: ' + show(bb?.value) + ' of 100'} />}
          sub={<>Now {show(bb?.latest)} · low {show(bb?.low)} · charged +{show(bb?.charged)}</>} />
        <Dial id="dial-stress" cls="gp-wh-small" num={show(st?.value)} unit={st?.value != null ? stressWord(st.value) : ''} label="Stress"
          ring={<Ring frac={st?.value != null ? st.value / 100 : null} color={st?.value != null ? stressVar(st.value) : 'var(--wh-track)'} label={'Average stress: ' + show(st?.value) + ' of 100'} />}
          sub={<>Day avg · {sign(st?.delta)}{show(st?.delta)} vs 4-wk avg</>} />
        <Dial id="dial-hrv" cls="gp-wh-small" num={show(hrv?.hrv)} unit="ms" label="HRV"
          ring={<Ring frac={hrv ? hrv.hrv / 120 : null} color={hrv?.status ? REC_VAR[hrv.status] : 'var(--wh-green)'} label={'HRV: ' + show(hrv?.hrv) + ' ms'} />}
          sub={<>7-day avg {show(hrv?.base)} ms{hrvSrc ? ' · ' + hrvSrc : ''}</>} />
      </div>
    </article>
  );
}

const PLAN: Record<Plan, { pill: string; head: string; msg: string; session: string; te: string }> = {
  quality: { pill: 'Push', head: 'Ready for a hard session.', msg: 'Well recovered and fresh: a hard session fits today.', session: 'Quality session: intervals or tempo', te: 'Training Effect 3.5 to 4.5, improving to highly improving.' },
  easy: { pill: 'Easy', head: 'Keep it easy and aerobic today.', msg: 'Reasonably recovered: an easy or moderate aerobic session suits today.', session: 'Easy endurance session', te: 'Training Effect 2 to 3, maintaining.' },
  recovery: { pill: 'Recover', head: 'Keep today to an easy recovery session.', msg: 'Your body is ready, but fatigue from recent training is high: keep today easy.', session: 'Recovery run or easy spin', te: 'Training Effect 1 to 2, recovery.' },
  rest: { pill: 'Rest', head: 'A day for rest.', msg: 'Not recovered: rest or very light movement today.', session: 'Rest or very light movement', te: 'Training Effect up to 1, or a day off.' },
};

function AdviceCard() {
  const t = useCalc((c) => c.trainingToday);
  const loading = useDataState().status === 'loading';
  const p = t ? PLAN[t.plan] : null;
  return (
    <article className={'gp-card gp-wh gp-advice' + (t ? ' gp-adv-' + t.plan : '')} id="card-advice">
      <div className="gp-adv-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M3 12h4l2.5-6 4 12 2.5-6H21" /></svg></div>
      <div className="gp-adv-body">
        <div className="gp-adv-top"><span className="gp-adv-k">Today’s advice</span>{p && <span className="gp-adv-pill">{p.pill}</span>}</div>
        <p className={'gp-adv-head' + (loading ? ' dash-skeleton' : '')}>{p?.head ?? (loading ? '—' : 'No readiness score yet.')}</p>
        {p && <p className="gp-adv-msg">{p.msg}</p>}
        <div className="gp-adv-plan">
          <span className="gp-adv-k">Suggested session</span>
          <h3 className={'gp-train-name gp-adv-session' + (loading ? ' dash-skeleton' : '')}>{p?.session ?? '—'}</h3>
          {p && <p className="gp-adv-te">{p.te}</p>}
          <TeScale lo={t?.te_lo ?? null} hi={t?.te_hi ?? null} />
          <div className="gp-te-ends"><span>Light</span><span className="gp-te-goal"><i />Today’s target</span><span>Hard</span></div>
        </div>
      </div>
    </article>
  );
}

const MD_ICON = { sleep: 'moon', wake: 'sun', run: 'run', bike: 'bike', other: 'bolt' } as const;
function MyDayCard() {
  const days = useCalc((c) => c.myDay);
  const loading = useDataState().status === 'loading';
  // Named against the real date, so a day whose data is late is not called "Today".
  const now = new Date(), iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const today = iso(now), yesterday = iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const name = (date: string) => (date === today ? 'Today' : date === yesterday ? 'Yesterday' : fWeekdayLong(parseDay(date)));
  return (
    <article className="gp-card gp-md-card">
      <div className="gp-card-head"><h2>Activities</h2></div>
      <div className={'gp-md-days' + (loading ? ' dash-skeleton' : '')}>
        {days?.map((d) => (
          <section className="gp-md-day" key={d.date} aria-label={name(d.date) + ', ' + fLong(parseDay(d.date))}>
            <div className="gp-md-dayhead"><b>{name(d.date)}</b><span className="gp-md-date">{fLong(parseDay(d.date))}</span></div>
            <div className="gp-md-list">
              {!d.events.length && <p className="gp-note">Nothing recorded for this day.</p>}
              {d.events.map((r, i) => (
                <div className={'gp-md-row gp-md-' + r.kind} key={r.name + i}>
                  <span className="gp-md-badge"><Icon kind={MD_ICON[r.kind]} /><b>{r.value}</b></span>
                  <span className="gp-md-name"><b>{r.name}</b><small>{r.detail}</small></span>
                  <span className="gp-md-time"><span>{r.t1}</span><span>{r.t2}</span></span>
                  <i className="gp-md-bar" />
                </div>
              ))}
            </div>
          </section>
        ))}
        {!loading && days && !days.length && <p className="gp-note">Nothing recorded yet.</p>}
      </div>
    </article>
  );
}

