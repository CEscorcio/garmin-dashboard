(() => {
  const C = dash.colors;
  const parseDay = d3.utcParse('%Y-%m-%d');
  const parseTime = d3.utcParse('%Y-%m-%dT%H:%M');
  const fDay = d3.utcFormat('%b %-d');
  const fLong = d3.utcFormat('%b %-d, %Y');
  const fHour = d3.utcFormat('%H:%M');
  const fDayHour = d3.utcFormat('%a %H:%M');
  const fN = d3.format(',');
  const f0 = d3.format(',.0f');
  const f1 = d3.format(',.1f');
  const f2 = d3.format('.2f');
  const RANGE_DAYS = { '1D': 1, '1W': 7, '1M': 30, '6M': 182, '1Y': 365 };
  const RANGE_DEFAULT = { 'c-longterm': '1Y', 'c-run-year': '1Y', 'c-run-intensity': '1Y', 'c-pmc90': '6M', 'c-ramp': '6M', 'c-sportmix': '1Y', 'c-best': '1Y', 'c-ftp': '1Y', 'c-eff': '6M', 'c-form': '6M', 'c-consistency': '1Y', 'c-loadsafety': '1Y', 'c-sleepcons': '6M' };
  const pkey = (id) => 'range_' + id.replace(/-/g, '_');
  const rangeOf = (id) => { const v = dash.params()[pkey(id)]; return RANGE_DAYS[v] ? v : (RANGE_DEFAULT[id] || '1M'); };
  let curChart = null;
  const rangeKey = () => rangeOf(curChart || '');
  const scoped = (id, fn) => { const prev = curChart; curChart = id; try { fn(); } finally { curChart = prev; } };
  function inRange(rows, dOf, minDays = 7) {
    if (!rows.length) return rows;
    const end = d3.max(rows, dOf);
    const start = d3.utcDay.offset(end, -(Math.max(minDays, RANGE_DAYS[rangeKey()]) - 1));
    return rows.filter((r) => dOf(r) >= start);
  }

  dash.calc('pmc', {
    title: 'Fitness, fatigue and form',
    description: 'Daily CTL (42-day) and ATL (7-day) load averages, TSB = CTL − ATL, ACWR = 7-day load ÷ average weekly load over 28 days, and 7-day Foster monotony.',
    inputs: ['daily_load'],
    fn: (daily_load) => {
      const days = daily_load
        .map((r) => ({ date: String(r.date).slice(0, 10), load: Number(r.load) || 0 }))
        .sort((a, b) => (a.date < b.date ? -1 : 1));
      const r1 = (v) => Math.round(v * 10) / 10;
      const r2 = (v) => Math.round(v * 100) / 100;
      const first = days.slice(0, 28);
      let ctl = first.reduce((s, d) => s + d.load, 0) / Math.max(1, first.length);
      let atl = ctl;
      return days.map((d, i) => {
        const tsb = ctl - atl;
        ctl += (d.load - ctl) / 42;
        atl += (d.load - atl) / 7;
        const week = days.slice(Math.max(0, i - 6), i + 1).map((x) => x.load);
        const sum = week.reduce((s, v) => s + v, 0);
        const mean = sum / week.length;
        const sd = Math.sqrt(week.reduce((s, v) => s + (v - mean) ** 2, 0) / week.length);
        const monotony = sd > 0 ? mean / sd : 0;
        const month = days.slice(Math.max(0, i - 27), i + 1);
        const chronicWeek = month.reduce((s, x) => s + x.load, 0) / (month.length / 7);
        return { date: d.date, load: d.load, ctl: r1(ctl), atl: r1(atl), tsb: r1(tsb), acwr: chronicWeek > 0 ? r2(sum / chronicWeek) : 0, week_load: Math.round(sum), monotony: r2(monotony), strain: Math.round(sum * monotony) };
      });
    },
  });

  dash.calc('latest', {
    title: 'Latest training values',
    description: 'The most recent day of fitness, fatigue, form, workload ratio and strain, and the change in fitness over 7 days.',
    inputs: ['pmc'],
    fn: (pmc) => {
      const last = pmc[pmc.length - 1];
      const before = pmc[Math.max(0, pmc.length - 8)];
      return [{
        date: last.date, ctl: Math.round(last.ctl), atl: Math.round(last.atl), tsb: Math.round(last.tsb), acwr: last.acwr,
        ramp: Math.round((last.ctl - before.ctl) * 10) / 10, week_load: last.week_load, monotony: last.monotony, strain: last.strain
      }];
    },
  });

  dash.calc('now', {
    title: 'Body Battery and last night',
    description: 'The latest day’s most recent Body Battery reading and its peak, and last night’s sleep score, hours asleep and share of deep plus REM sleep.',
    inputs: ['body_battery', 'sleep'],
    fn: (body_battery, sleep) => {
      const b = body_battery[body_battery.length - 1];
      const s = sleep[sleep.length - 1];
      const deep = Number(s.deep_h), rem = Number(s.rem_h), light = Number(s.light_h);
      const total = deep + rem + light;
      return [{ bb_date: b.date, body_battery: Number(b.bb_latest), bb_peak: Number(b.bb_high), sleep_date: s.date, sleep_score: Number(s.score), sleep_h: Math.round(total * 100) / 100, restorative_pct: Math.round(((deep + rem) / total) * 1000) / 10 }];
    },
  });

  dash.calc('sport_summary', {
    title: 'Run and ride totals, 28 days',
    description: 'Per sport over the last 28 days vs the 28 before: sessions, distance, time, load, pace or speed, HR, power and elevation.',
    inputs: ['activities'],
    fn: (activities) => {
      const day = (s) => Math.floor(Date.parse(String(s).slice(0, 10) + 'T00:00:00Z') / 86400000);
      const acts = activities.map((a) => ({ sport: a.sport, d: day(a.date), dist: Number(a.distance_km) || 0, min: Number(a.duration_min) || 0, hr: Number(a.avg_hr) || 0, load: Number(a.load) || 0, power: Number(a.avg_power_w) || 0, elev: Number(a.elevation_m) || 0 }));
      const end = Math.max(...acts.map((a) => a.d));
      const r1 = (v) => Math.round(v * 10) / 10;
      const sum = (xs, k) => xs.reduce((s, a) => s + a[k], 0);
      const byTime = (xs, k) => { const m = sum(xs, 'min'); return m ? xs.reduce((s, a) => s + a[k] * a.min, 0) / m : 0; };
      return ['run', 'bike'].map((sport) => {
        const cur = acts.filter((a) => a.sport === sport && end - a.d < 28);
        const prev = acts.filter((a) => a.sport === sport && end - a.d >= 28 && end - a.d < 56);
        const dist = sum(cur, 'dist'), mins = sum(cur, 'min'), pdist = sum(prev, 'dist');
        const pace = dist ? Math.round((mins * 60) / dist) : 0;
        return {
          sport, end_date: new Date(end * 86400000).toISOString().slice(0, 10), count: cur.length, prev_count: prev.length,
          distance_km: r1(dist), prev_distance_km: r1(pdist), distance_change_pct: pdist ? Math.round((dist / pdist - 1) * 100) : null,
          time_h: r1(mins / 60), load: Math.round(sum(cur, 'load')), avg_hr: Math.round(byTime(cur, 'hr')),
          avg_pace: pace ? Math.floor(pace / 60) + ':' + String(pace % 60).padStart(2, '0') : '',
          avg_speed_kmh: mins ? r1(dist / (mins / 60)) : 0, avg_power_w: Math.round(byTime(cur.filter((a) => a.power > 0), 'power')),
          elevation_m: Math.round(sum(cur, 'elev')),
        };
      });
    },
  });

  dash.calc('weekly', {
    title: 'Weekly volume by sport',
    description: 'Distance, moving time, training load and number of sessions per Monday-to-Sunday week, for every week in the data.',
    inputs: ['activities'],
    fn: (activities) => {
      const day = (s) => Math.floor(Date.parse(String(s).slice(0, 10) + 'T00:00:00Z') / 86400000);
      const iso = (d) => new Date(d * 86400000).toISOString().slice(0, 10);
      const end = Math.max(...activities.map((a) => day(a.date)));
      const lastMonday = end - ((end + 3) % 7);
      const first = Math.min(...activities.map((a) => day(a.date)));
      const nWeeks = Math.round((lastMonday - (first - ((first + 3) % 7))) / 7);
      const out = [];
      for (const sport of ['run', 'bike']) {
        for (let k = nWeeks; k >= 0; k--) {
          const ws = lastMonday - 7 * k;
          const xs = activities.filter((a) => a.sport === sport && day(a.date) >= ws && day(a.date) < ws + 7);
          const sum = (f) => xs.reduce((s, a) => s + (Number(a[f]) || 0), 0);
          out.push({ sport, week: iso(ws), distance_km: Math.round(sum('distance_km') * 10) / 10, time_h: Math.round(sum('duration_min') / 6) / 10, load: Math.round(sum('load')), count: xs.length });
        }
      }
      return out;
    },
  });

  dash.calc('health_latest', {
    title: 'Latest body and heart figures',
    description: 'Latest weigh-in and its 30-day change, FTP per kg, and 7- and 90-day averages of resting HR and HRV.',
    inputs: ['health', 'profile'],
    fn: (health, profile) => {
      const num = (v) => (v === '' || v == null ? NaN : Number(v));
      const day = (s) => Math.floor(Date.parse(String(s).slice(0, 10) + 'T00:00:00Z') / 86400000);
      const r1 = (v) => Math.round(v * 10) / 10;
      const rows = health.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
      const weigh = rows.filter((r) => Number.isFinite(num(r.weight_kg)));
      const last = weigh[weigh.length - 1];
      const base = weigh.find((r) => day(r.date) >= day(last.date) - 30);
      const end = day(rows[rows.length - 1].date);
      const last7 = rows.filter((r) => end - day(r.date) < 7);
      const avg = (xs, k) => { const v = xs.map((r) => num(r[k])).filter(Number.isFinite); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : NaN; };
      const ftp = num(profile[0] && profile[0].ftp_w);
      return [{
        date: last.date, weight_kg: num(last.weight_kg), weight_change_kg: r1(num(last.weight_kg) - num(base.weight_kg)),
        body_fat_pct: num(last.body_fat_pct), fat_change_pts: r1(num(last.body_fat_pct) - num(base.body_fat_pct)),
        muscle_kg: num(last.muscle_kg), bone_kg: num(last.bone_kg), water_pct: num(last.water_pct),
        w_per_kg: Math.round((ftp / num(last.weight_kg)) * 100) / 100,
        rhr_7d: r1(avg(last7, 'rhr_bpm')), hrv_7d: Math.round(avg(last7, 'hrv_ms')), rhr_90d: r1(avg(rows, 'rhr_bpm')), hrv_90d: Math.round(avg(rows, 'hrv_ms')),
      }];
    },
  });

  dash.calc('health_rolling', {
    title: 'Resting HR, 7-day average',
    description: 'Daily resting heart rate with its trailing 7-day average.',
    inputs: ['health'],
    fn: (health) => {
      const rows = health.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
      const r1 = (v) => Math.round(v * 10) / 10;
      return rows.map((r, i) => {
        const win = rows.slice(Math.max(0, i - 6), i + 1);
        const num = (v) => (v === '' || v == null ? NaN : Number(v));
        const avg = (k) => { const v = win.map((x) => num(x[k])).filter(Number.isFinite); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
        const a = avg('rhr_bpm'), b = avg('hrv_ms');
        return { date: r.date, rhr: num(r.rhr_bpm), hrv: num(r.hrv_ms), rhr_7d: a == null ? null : r1(a), hrv_7d: b == null ? null : r1(b) };
      });
    },
  });

  dash.calc('health_long_stats', {
    title: 'Readiness trends, 12 months',
    description: 'Daily Body Battery high/low, resting HR and sleep score, with 7-day averages and a 30-day normal range (mean ± 1 SD) for resting HR and sleep score.',
    inputs: ['health_long'],
    fn: (health_long) => {
      const num = (v) => (v === '' || v == null ? null : Number(v));
      const rows = health_long.slice().sort((a, b) => (a.date < b.date ? -1 : 1)).map((r) => ({
        date: String(r.date).slice(0, 10), bb_high: num(r.bb_high), bb_low: num(r.bb_low), rhr: num(r.rhr_bpm), sleep: num(r.sleep_score),
      }));
      const r1 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10) / 10);
      const stat = (i, k, n) => {
        const win = rows.slice(Math.max(0, i - n + 1), i + 1).map((x) => x[k]).filter((v) => v != null);
        if (!win.length) return [NaN, NaN];
        const m = win.reduce((s, v) => s + v, 0) / win.length;
        const sd = Math.sqrt(win.reduce((s, v) => s + (v - m) ** 2, 0) / win.length);
        return [m, sd];
      };
      return rows.map((r, i) => {
        const [bh] = stat(i, 'bb_high', 7), [bl] = stat(i, 'bb_low', 7), [r7] = stat(i, 'rhr', 7);
        const [rb, rs] = stat(i, 'rhr', 30), [s30, ss] = stat(i, 'sleep', 30);
        return { ...r, bb_high_7d: r1(bh), bb_low_7d: r1(bl), rhr_7d: r1(r7), rhr_base: r1(rb), rhr_lo: r1(rb - rs), rhr_hi: r1(rb + rs), sleep_30d: r1(s30), sleep_lo: r1(s30 - ss), sleep_hi: r1(s30 + ss) };
      });
    },
  });

  dash.calc('run_mileage', {
    title: 'Daily and 7-day running distance',
    description: 'Running distance per day over the last 12 months, with the rolling total of the last 7 days.',
    inputs: ['run_history'],
    fn: (run_history) => {
      const rows = run_history.slice().sort((a, b) => (a.date < b.date ? -1 : 1)).map((r) => ({ date: String(r.date).slice(0, 10), km: Number(r.run_km) || 0 }));
      return rows.map((r, i) => ({ date: r.date, km: r.km, km_7d: Math.round(rows.slice(Math.max(0, i - 6), i + 1).reduce((s, x) => s + x.km, 0) * 10) / 10 }));
    },
  });

  dash.calc('run_zone_weeks', {
    title: 'Weekly running time by intensity',
    description: 'Per Monday-to-Sunday week over the last 12 months: minutes of running in Z1–2, Z3–4 and Z5, and each group’s share of that week’s total.',
    inputs: ['run_history'],
    fn: (run_history) => {
      const day = (s) => Math.floor(Date.parse(String(s).slice(0, 10) + 'T00:00:00Z') / 86400000);
      const iso = (d) => new Date(d * 86400000).toISOString().slice(0, 10);
      const weeks = new Map();
      run_history.forEach((r) => {
        const d = day(r.date), ws = d - ((d + 3) % 7);
        const z = [1, 2, 3, 4, 5].map((i) => Number(r['z' + i + '_min']) || 0);
        const w = weeks.get(ws) || { easy: 0, mid: 0, max: 0 };
        w.easy += z[0] + z[1]; w.mid += z[2] + z[3]; w.max += z[4];
        weeks.set(ws, w);
      });
      return [...weeks.entries()].sort((a, b) => a[0] - b[0]).map(([ws, w]) => {
        const total = w.easy + w.mid + w.max;
        const pct = (v) => (total ? Math.round((v / total) * 1000) / 10 : 0);
        return { week: iso(ws), easy_min: w.easy, mid_min: w.mid, max_min: w.max, total_min: total, easy_pct: pct(w.easy), mid_pct: pct(w.mid), max_pct: pct(w.max) };
      });
    },
  });

  dash.calc('calendar_sessions', {
    title: 'Session intensity',
    description: 'Each run or ride with its time-weighted average HR zone (1–5), grouped Recovery <1.15, Easy <1.6, Moderate <2.0, Hard <2.5, else Very hard.',
    inputs: ['activities'],
    fn: (activities) => {
      const classes = [[1.15, 'Recovery'], [1.6, 'Easy'], [2.0, 'Moderate'], [2.5, 'Hard'], [Infinity, 'Very hard']];
      return activities.map((a) => {
        const z = [1, 2, 3, 4, 5].map((i) => Number(a['z' + i + '_min']) || 0);
        const t = z.reduce((s, v) => s + v, 0);
        const score = t ? z.reduce((s, v, i) => s + v * (i + 1), 0) / t : 0;
        const pct = z.map((v) => (t ? Math.round((v / t) * 1000) / 10 : 0));
        return {
          activity_id: String(a.activity_id), date: String(a.date).slice(0, 10), sport: a.sport, type: a.type, name: a.name,
          duration_min: Number(a.duration_min), distance_km: Number(a.distance_km), avg_hr: Number(a.avg_hr), avg_pace: a.avg_pace,
          avg_power_w: Number(a.avg_power_w) || null, load: Number(a.load), training_effect: a.training_effect,
          z1_pct: pct[0], z2_pct: pct[1], z3_pct: pct[2], z4_pct: pct[3], z5_pct: pct[4],
          intensity_score: Math.round(score * 100) / 100, intensity: t ? classes.find(([lim]) => score < lim)[1] : 'Unknown',
        };
      });
    },
  });

  dash.calc('calendar_weeks', {
    title: 'Weekly summary',
    description: 'Per Monday–Sunday week: time, distance and load by sport, elevation, and CTL, ATL and TSB on the last day, with the ramp from the week before.',
    inputs: ['activities', 'pmc'],
    fn: (activities, pmc) => {
      const day = (s) => Math.floor(Date.parse(String(s).slice(0, 10) + 'T00:00:00Z') / 86400000);
      const iso = (d) => new Date(d * 86400000).toISOString().slice(0, 10);
      const wk = (d) => d - ((d + 3) % 7);
      const isoWeek = (ws) => { const thu = ws + 3; const y = new Date(thu * 86400000).getUTCFullYear(); return Math.floor((thu - Date.UTC(y, 0, 1) / 86400000) / 7) + 1; };
      const all = [...activities.map((a) => day(a.date)), ...pmc.map((p) => day(p.date))];
      const first = wk(Math.min(...all)), last = wk(Math.max(...all));
      const pmcBy = new Map(pmc.map((p) => [day(p.date), p]));
      const atEnd = (ws) => { for (let d = ws + 6; d >= ws; d--) if (pmcBy.has(d)) return pmcBy.get(d); return null; };
      const r1 = (v) => Math.round(v * 10) / 10;
      const sum = (list, k) => list.reduce((s, a) => s + (Number(a[k]) || 0), 0);
      const out = [];
      for (let ws = first; ws <= last; ws += 7) {
        const xs = activities.filter((a) => { const d = day(a.date); return d >= ws && d < ws + 7; });
        const run = xs.filter((a) => a.sport === 'run'), bike = xs.filter((a) => a.sport === 'bike');
        const p = atEnd(ws), pp = atEnd(ws - 7);
        out.push({
          week: iso(ws), iso_week: isoWeek(ws), sessions: xs.length, time_min: Math.round(sum(xs, 'duration_min')), distance_km: r1(sum(xs, 'distance_km')),
          elevation_m: Math.round(sum(xs, 'elevation_m')), load: Math.round(sum(xs, 'load')),
          run_min: Math.round(sum(run, 'duration_min')), run_km: r1(sum(run, 'distance_km')), run_load: Math.round(sum(run, 'load')),
          bike_min: Math.round(sum(bike, 'duration_min')), bike_km: r1(sum(bike, 'distance_km')), bike_load: Math.round(sum(bike, 'load')),
          ctl: p ? Math.round(p.ctl) : null, atl: p ? Math.round(p.atl) : null, tsb: p ? Math.round(p.tsb) : null, ramp: p && pp ? r1(p.ctl - pp.ctl) : null,
        });
      }
      return out;
    },
  });

  dash.calc('calendar_days', {
    title: 'Daily sleep, weight, resting HR and Body Battery',
    description: 'Per day: hours slept and sleep score, resting heart rate, Body Battery high and low, and weight on days with a weigh-in.',
    inputs: ['health_long', 'health'],
    fn: (health_long, health) => {
      const weights = new Map(health.filter((r) => r.weight_kg !== '' && r.weight_kg != null).map((r) => [String(r.date).slice(0, 10), Number(r.weight_kg)]));
      return health_long.map((r) => {
        const d = String(r.date).slice(0, 10);
        const num = (v) => (v === '' || v == null ? null : Number(v));
        return { date: d, sleep_h: num(r.sleep_h), sleep_score: num(r.sleep_score), rhr: num(r.rhr_bpm), bb_high: num(r.bb_high), bb_low: num(r.bb_low), weight_kg: weights.has(d) ? weights.get(d) : null };
      });
    },
  });

  dash.calc('calendar_months', {
    title: 'Monthly totals',
    description: 'Per calendar month: number of runs and rides, total hours, distance (all, running and cycling) and training load.',
    inputs: ['activities'],
    fn: (activities) => {
      const r1 = (v) => Math.round(v * 10) / 10;
      const m = new Map();
      activities.forEach((a) => {
        const k = String(a.date).slice(0, 7);
        const x = m.get(k) || { month: k, sessions: 0, min: 0, distance_km: 0, run_km: 0, bike_km: 0, load: 0 };
        const km = Number(a.distance_km) || 0;
        x.sessions += 1; x.min += Number(a.duration_min) || 0; x.distance_km += km; x.load += Number(a.load) || 0;
        if (a.sport === 'run') x.run_km += km; else if (a.sport === 'bike') x.bike_km += km;
        m.set(k, x);
      });
      return [...m.values()].sort((a, b) => (a.month < b.month ? 1 : -1)).map((x) => ({
        month: x.month, sessions: x.sessions, time_h: r1(x.min / 60), distance_km: r1(x.distance_km), run_km: r1(x.run_km), bike_km: r1(x.bike_km), load: Math.round(x.load),
      }));
    },
  });

  dash.calc('ramp', {
    title: 'Ramp rate',
    description: 'Fitness (CTL) on each day minus fitness 7 days earlier.',
    inputs: ['pmc'],
    fn: (pmc) => pmc.map((r, i) => ({ date: r.date, ctl: r.ctl, ramp: i >= 7 ? Math.round((r.ctl - pmc[i - 7].ctl) * 10) / 10 : null })).filter((r) => r.ramp != null),
  });


  dash.calc('efficiency', {
    title: 'Aerobic efficiency',
    description: 'Easy runs (Aerobic base or Recovery, ≥3 km, with HR): metres per minute ÷ average HR, averaged per Monday–Sunday week, with that week’s easy pace and HR.',
    inputs: ['activities'],
    fn: (activities) => {
      const day = (s) => Math.floor(Date.parse(String(s).slice(0, 10) + 'T00:00:00Z') / 86400000);
      const iso = (d) => new Date(d * 86400000).toISOString().slice(0, 10);
      const weeks = new Map();
      activities.forEach((a) => {
        if (a.sport !== 'run' || !['Aerobic base', 'Recovery'].includes(a.training_effect)) return;
        const hr = Number(a.avg_hr), km = Number(a.distance_km), min = Number(a.duration_min);
        if (!(hr > 0 && km >= 3 && min > 0)) return;
        const d = day(a.date), ws = d - ((d + 3) % 7);
        const w = weeks.get(ws) || { n: 0, ef: 0, hrMin: 0, m: 0, min: 0 };
        w.n += 1; w.ef += (km * 1000 / min) / hr; w.hrMin += hr * min; w.m += km * 1000; w.min += min;
        weeks.set(ws, w);
      });
      return [...weeks.entries()].sort((a, b) => a[0] - b[0]).map(([ws, w]) => {
        const pace = Math.round((w.min * 60) / (w.m / 1000));
        return { week: iso(ws), runs: w.n, ef: Math.round((w.ef / w.n) * 100) / 100, avg_hr: Math.round(w.hrMin / w.min), pace_s: pace, avg_pace: Math.floor(pace / 60) + ':' + String(pace % 60).padStart(2, '0') };
      });
    },
  });

  dash.calc('best_efforts', {
    title: 'Best efforts by month',
    description: 'Fastest 1 km, 5 km, 10 km and half-marathon (21.1 km) split recorded in any run each month, from Garmin’s best-split data, with the pace per km.',
    inputs: ['activities'],
    fn: (activities) => {
      const D = { '1k': 1, '5k': 5, '10k': 10, half: 21.0975 };
      const m = new Map();
      activities.forEach((a) => {
        if (a.sport !== 'run') return;
        const k = String(a.date).slice(0, 7);
        const x = m.get(k) || {};
        Object.keys(D).forEach((d) => { const v = Number(a['best_' + d + '_s']); if (v > 0 && (x[d] == null || v < x[d])) x[d] = v; });
        m.set(k, x);
      });
      return [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([month, x]) => {
        const r = { month };
        Object.entries(D).forEach(([d, km]) => { r['best_' + d + '_s'] = x[d] ?? null; r['pace_' + d + '_s'] = x[d] ? Math.round(x[d] / km) : null; });
        return r;
      });
    },
  });


  dash.calc('power_curve', {
    title: 'Power curve, 90 days',
    description: 'Best average power over 5 s, 30 s, 1, 5, 10, 20 and 60 minutes across rides in the last 90 days of data, and in the 90 days before.',
    inputs: ['activities'],
    fn: (activities) => {
      const day = (s) => Math.floor(Date.parse(String(s).slice(0, 10) + 'T00:00:00Z') / 86400000);
      const end = Math.max(...activities.map((a) => day(a.date)));
      const P = [['5s', 5, '5 s'], ['30s', 30, '30 s'], ['1m', 60, '1 min'], ['5m', 300, '5 min'], ['10m', 600, '10 min'], ['20m', 1200, '20 min'], ['60m', 3600, '60 min']];
      const best = (lo, hi, k) => {
        let b = null;
        activities.forEach((a) => { const age = end - day(a.date), v = Number(a['pw_' + k]); if (a.sport === 'bike' && age >= lo && age < hi && v > 0 && (b == null || v > b)) b = v; });
        return b;
      };
      return P.map(([k, s, label]) => ({ duration: label, seconds: s, recent_w: best(0, 90, k), previous_w: best(90, 180, k) }));
    },
  });

  dash.calc('ftp_trend', {
    title: 'FTP by month',
    description: 'Best 20-minute average power in each month’s rides, and 95% of it as the estimated FTP.',
    inputs: ['activities'],
    fn: (activities) => {
      const m = new Map();
      activities.forEach((a) => { const v = Number(a.pw_20m); if (a.sport !== 'bike' || !(v > 0)) return; const k = String(a.date).slice(0, 7); if (!m.has(k) || v > m.get(k)) m.set(k, v); });
      return [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([month, v]) => ({ month, best_20m_w: v, ftp_w: Math.round(v * 0.95) }));
    },
  });

  dash.calc('sportmix', {
    title: 'Hours by sport per month',
    description: 'Total activity time per month split into running, cycling, swimming and other, from every session Garmin recorded.',
    inputs: ['all_sessions'],
    fn: (all_sessions) => {
      const m = new Map();
      all_sessions.forEach((a) => {
        const k = String(a.date).slice(0, 7);
        const x = m.get(k) || { run: 0, bike: 0, swim: 0, other: 0, load: 0 };
        const key = { Run: 'run', Bike: 'bike', Swim: 'swim' }[a.sport] || 'other';
        x[key] += Number(a.minutes) || 0; x.load += Number(a.load) || 0;
        m.set(k, x);
      });
      const h = (v) => Math.round(v / 6) / 10;
      return [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([month, x]) => ({ month, run_h: h(x.run), bike_h: h(x.bike), swim_h: h(x.swim), other_h: h(x.other), total_h: h(x.run + x.bike + x.swim + x.other), load: Math.round(x.load) }));
    },
  });

  dash.calc('sleep_timing', {
    title: 'Bedtime and wake time',
    description: 'Time you fell asleep and woke each night (as minutes after 18:00, so nights across midnight stay in order), with trailing 7-day averages.',
    inputs: ['sleep'],
    fn: (sleep) => {
      const toMin = (t) => { if (!t) return null; const [hh, mm] = String(t).split(':').map(Number); return (hh * 60 + mm - 18 * 60 + 1440) % 1440; };
      const rows = sleep.slice().sort((a, b) => (a.date < b.date ? -1 : 1))
        .map((r) => ({ date: String(r.date).slice(0, 10), bed_time: r.bed_time || '', wake_time: r.wake_time || '', bed: toMin(r.bed_time), wake: toMin(r.wake_time) }))
        .filter((r) => r.bed != null && r.wake != null && r.wake > r.bed);
      return rows.map((r, i) => {
        const win = rows.slice(Math.max(0, i - 6), i + 1);
        const avg = (k) => Math.round(win.reduce((s, x) => s + x[k], 0) / win.length);
        return { ...r, bed_7d: avg('bed'), wake_7d: avg('wake') };
      });
    },
  });

  dash.calc('last7', {
    title: 'Last 7 days vs 4-week average',
    description: 'Distance, time, sessions and load in the last 7 days vs the 28-day weekly average (28-day total ÷ 4). Time, sessions and load count every sport.',
    inputs: ['activities', 'all_sessions'],
    fn: (activities, all_sessions) => {
      const day = (s) => Math.floor(Date.parse(String(s).slice(0, 10) + 'T00:00:00Z') / 86400000);
      const end = Math.max(...all_sessions.map((a) => day(a.date)));
      const sum = (rows, n, f) => rows.filter((a) => end - day(a.date) < n).reduce((s, a) => s + f(a), 0);
      const M = [
        ['distance', (n) => sum(activities, n, (a) => Number(a.distance_km) || 0), 1],
        ['time', (n) => sum(all_sessions, n, (a) => (Number(a.minutes) || 0) / 60), 1],
        ['sessions', (n) => sum(all_sessions, n, () => 1), 0],
        ['load', (n) => sum(all_sessions, n, (a) => Number(a.load) || 0), 0],
      ];
      const r = (v, d) => Math.round(v * 10 ** d) / 10 ** d;
      return M.map(([metric, f, d]) => {
        const v = f(7), avg = f(28) / 4;
        return { metric, value: r(v, d), avg_4wk: r(avg, 1), change_pct: avg > 0 ? Math.round((v / avg - 1) * 100) : null };
      });
    },
  });

  dash.calc('consistency', {
    title: 'Training time per day',
    description: 'Total minutes of activity per day across every sport, for every day in the data.',
    inputs: ['all_sessions'],
    fn: (all_sessions) => {
      const m = new Map();
      all_sessions.forEach((a) => { const k = String(a.date).slice(0, 10); m.set(k, (m.get(k) || 0) + (Number(a.minutes) || 0)); });
      const keys = [...m.keys()].sort();
      const day = (s) => Math.floor(Date.parse(s + 'T00:00:00Z') / 86400000);
      const iso = (d) => new Date(d * 86400000).toISOString().slice(0, 10);
      const out = [];
      for (let d = day(keys[0]); d <= day(keys[keys.length - 1]); d++) out.push({ date: iso(d), minutes: m.get(iso(d)) || 0 });
      return out;
    },
  });

  dash.calc('records', {
    title: 'Records, last 12 months',
    description: 'Longest run and ride, longest session, highest single-session load, and biggest running and cycling weeks.',
    inputs: ['activities', 'all_sessions'],
    fn: (activities, all_sessions) => {
      const day = (s) => Math.floor(Date.parse(String(s).slice(0, 10) + 'T00:00:00Z') / 86400000);
      const iso = (d) => new Date(d * 86400000).toISOString().slice(0, 10);
      const top = (rows, f) => rows.reduce((b, a) => (f(a) > (b ? f(b) : -Infinity) ? a : b), null);
      const out = [];
      const add = (record, a, value_text) => { if (a) out.push({ record, value_text, date: String(a.date).slice(0, 10), name: a.name || '' }); };
      const runs = activities.filter((a) => a.sport === 'run'), rides = activities.filter((a) => a.sport === 'bike');
      const lr = top(runs, (a) => Number(a.distance_km)); add('Longest run', lr, lr && Number(lr.distance_km).toFixed(1) + ' km');
      const lb = top(rides, (a) => Number(a.distance_km)); add('Longest ride', lb, lb && Number(lb.distance_km).toFixed(1) + ' km');
      const dur = (m) => Math.floor(m / 60) + 'h' + String(Math.round(m % 60)).padStart(2, '0') + 'm';
      const ls = top(activities, (a) => Number(a.duration_min)); add('Longest session', ls, ls && dur(Number(ls.duration_min)));
      const hl = top(activities, (a) => Number(a.load)); add('Highest load', hl, hl && String(Math.round(Number(hl.load))));
      ['run', 'bike'].forEach((sport) => {
        const w = new Map();
        activities.filter((a) => a.sport === sport).forEach((a) => { const d = day(a.date), ws = d - ((d + 3) % 7); w.set(ws, (w.get(ws) || 0) + (Number(a.distance_km) || 0)); });
        let best = null; w.forEach((km, ws) => { if (!best || km > best[1]) best = [ws, km]; });
        if (best) out.push({ record: sport === 'run' ? 'Biggest running week' : 'Biggest cycling week', value_text: best[1].toFixed(1) + ' km', date: iso(best[0]), name: 'Week of ' + iso(best[0]) });
      });
      return out;
    },
  });

  dash.calc('best_all', {
    title: 'Best efforts, last 12 months',
    description: 'Fastest 1 km, 5 km, 10 km and half-marathon split from any run, with its pace, date and activity name.',
    inputs: ['activities'],
    fn: (activities) => {
      const D = [['1 km', '1k', 1], ['5 km', '5k', 5], ['10 km', '10k', 10], ['Half marathon', 'half', 21.0975]];
      const fmt = (s) => { const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = Math.round(s % 60); return (hh ? hh + ':' + String(mm).padStart(2, '0') : String(mm)) + ':' + String(ss).padStart(2, '0'); };
      return D.map(([distance, k, km]) => {
        let b = null;
        activities.forEach((a) => { const v = Number(a['best_' + k + '_s']); if (a.sport === 'run' && v > 0 && (!b || v < b.v)) b = { v, a }; });
        if (!b) return null;
        const p = Math.round(b.v / km);
        return { distance, time: fmt(b.v), seconds: b.v, pace: Math.floor(p / 60) + ':' + String(p % 60).padStart(2, '0'), date: String(b.a.date).slice(0, 10), name: b.a.name || '' };
      }).filter(Boolean);
    },
  });

  dash.calc('weekly_load', {
    title: 'Weekly training load',
    description: 'Training load summed per Monday-to-Sunday week, with the change in percent on the week before and whether it rose by more than 10%.',
    inputs: ['daily_load'],
    fn: (daily_load) => {
      const day = (s) => Math.floor(Date.parse(String(s).slice(0, 10) + 'T00:00:00Z') / 86400000);
      const iso = (d) => new Date(d * 86400000).toISOString().slice(0, 10);
      const w = new Map();
      daily_load.forEach((r) => { const d = day(r.date), ws = d - ((d + 3) % 7); w.set(ws, (w.get(ws) || 0) + (Number(r.load) || 0)); });
      const rows = [...w.entries()].sort((a, b) => a[0] - b[0]);
      return rows.map(([ws, load], i) => {
        const prev = i ? rows[i - 1][1] : null;
        const ch = prev ? Math.round((load / prev - 1) * 100) : null;
        return { week: iso(ws), load: Math.round(load), prev_load: prev == null ? null : Math.round(prev), change_pct: ch, over_10: ch != null && ch > 10 };
      });
    },
  });

  dash.calc('load_safety', {
    title: 'Weeks with load up more than 10%',
    description: 'Number of complete weeks in the last 12 months whose training load rose more than 10% on the week before, out of all complete weeks after the first.',
    inputs: ['weekly_load'],
    fn: (weekly_load) => {
      const rows = weekly_load.slice(1, -1).slice(-52);
      return [{ weeks: rows.length, weeks_over_10: rows.filter((r) => r.over_10).length }];
    },
  });

  dash.calc('bedtime_spread', {
    title: 'Bedtime consistency, last 30 nights',
    description: 'Standard deviation of the time you fell asleep and woke over the last 30 nights, and your average bedtime.',
    inputs: ['sleep_timing'],
    fn: (sleep_timing) => {
      const rows = sleep_timing.slice(-30);
      const sd = (k) => { const m = rows.reduce((s, r) => s + r[k], 0) / rows.length; return { m, sd: Math.sqrt(rows.reduce((s, r) => s + (r[k] - m) ** 2, 0) / rows.length) }; };
      const b = sd('bed'), w = sd('wake');
      const clock = (v) => { const t = ((Math.round(v) + 18 * 60) % 1440 + 1440) % 1440; return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };
      return [{ nights: rows.length, spread_min: Math.round(b.sd), wake_spread_min: Math.round(w.sd), avg_bed: clock(b.m), avg_wake: clock(w.m) }];
    },
  });

  dash.calc('hrv_daily', {
    title: 'HRV (Whoop)',
    description: 'Whoop HRV by wake-up date vs the mean of the previous 7 readings (needs 3): 100 at or above it, 0 at ≤75% of it. Also 7-night mean, 60-night baseline ± 1 SD and 7-night CV.',
    inputs: ['hrv'],
    fn: (hrv) => {
      const rows = hrv.filter((r) => Number(r.hrv_ms) > 0).map((r) => ({ date: String(r.date).slice(0, 10), hrv: Number(r.hrv_ms) })).sort((a, b) => (a.date < b.date ? -1 : 1));
      return rows.map((r, i) => {
        const prev = rows.slice(Math.max(0, i - 7), i).map((p) => p.hrv);
        const base = prev.length >= 3 ? Math.round(prev.reduce((a, b) => a + b, 0) / prev.length) : null;
        const hrv_s = base ? Math.round(Math.max(0, Math.min(100, (100 * (r.hrv / base - 0.75)) / 0.25))) : null;
        const w7 = rows.slice(Math.max(0, i - 6), i + 1).map((p) => p.hrv), w60 = rows.slice(Math.max(0, i - 59), i + 1).map((p) => p.hrv), m = d3.mean(w60), sd = d3.deviation(w60) || 0;
        return { ...r, base, avg7: Math.round(d3.mean(w7)), lt: Math.round(m), lo: Math.round(m - sd), hi: Math.round(m + sd), cv7: w7.length > 2 ? Math.round((1000 * d3.deviation(w7)) / d3.mean(w7)) / 10 : null, hrv_s, status: hrv_s == null ? null : hrv_s >= 67 ? 'green' : hrv_s >= 34 ? 'amber' : 'red' };
      });
    },
  });

  dash.calc('hrv_today', { title: 'HRV last night', description: 'The latest HRV reading with its 7-reading average, and your normal range: mean ± 1 SD of all readings.', inputs: ['hrv_daily'], fn: (d) => { const v = d.map((r) => r.hrv), m = d3.mean(v), s = d3.deviation(v) || 0; return d.length ? [{ ...d[d.length - 1], lo: Math.round(m - s), hi: Math.round(m + s) }] : []; } });

  dash.calc('recovery_daily', {
    title: 'Daily recovery score',
    description: 'Mean of up to five 0–100 signals: sleep score; Body Battery peak; Whoop HRV vs its 7-reading average; resting HR vs 30-day baseline (100 at ≥1 bpm below, 0 at ≥5 above); workload ratio (100 at 0.8–1.3, 0 at 0.5 and 1.7). Green ≥67%, amber ≥34%.',
    inputs: ['health_long_stats', 'pmc', 'hrv_daily'],
    fn: (health_long_stats, pmc, hrv_daily) => {
      const acwr = new Map(pmc.map((p) => [p.date, p.acwr]));
      const hv = new Map(hrv_daily.map((h) => [h.date, h.hrv_s]));
      const ok = (v) => v != null && Number.isFinite(v);
      const clamp = (v) => Math.max(0, Math.min(100, v));
      return health_long_stats.map((s) => {
        const rd = ok(s.rhr) && ok(s.rhr_base) ? s.rhr - s.rhr_base : null;
        const a = acwr.has(s.date) ? acwr.get(s.date) : null;
        const sc = {
          sleep_s: ok(s.sleep) ? clamp(s.sleep) : null,
          hrv_s: hv.get(String(s.date).slice(0, 10)) ?? null,
          bb_s: ok(s.bb_high) ? clamp(s.bb_high) : null,
          rhr_s: ok(rd) ? Math.round(clamp((100 * (5 - rd)) / 6)) : null,
          acwr_s: ok(a) && a > 0 ? Math.round(clamp(a < 0.8 ? (100 * (a - 0.5)) / 0.3 : a > 1.3 ? (100 * (1.7 - a)) / 0.4 : 100)) : null,
        };
        const sig = Object.values(sc).filter((v) => v != null);
        const pct = sig.length ? Math.round(sig.reduce((x, y) => x + y, 0) / sig.length) : null;
        const status = pct == null ? null : pct >= 67 ? 'green' : pct >= 34 ? 'amber' : 'red';
        return { date: s.date, recovery_pct: pct, status, signals: sig.length, ...sc, sleep: s.sleep, bb_high: s.bb_high, rhr: s.rhr, rhr_delta: ok(rd) ? Math.round(rd * 10) / 10 : null, acwr: a };
      });
    },
  });

  dash.calc('recovery_today', {
    title: 'Readiness today',
    description: 'The latest day of the daily recovery score, with its four signals.',
    inputs: ['recovery_daily'],
    fn: (recovery_daily) => recovery_daily.filter((r) => r.recovery_pct != null).slice(-1),
  });

  dash.calc('training_today', {
    title: 'Suggested training today',
    description: 'From readiness and form (TSB): readiness <34% → rest (TE ≤1); TSB <−25 → recovery (TE 1–2); readiness <67% or TSB <−10 → easy (TE 2–3); else quality (TE 3.5–4.5).',
    inputs: ['recovery_today', 'latest'],
    fn: (recovery_today, latest) => {
      const r = recovery_today[0], L = latest[0];
      if (!r) return [];
      const tsb = L ? L.tsb : null;
      const plan = r.recovery_pct < 34 ? 'rest' : tsb != null && tsb < -25 ? 'recovery' : r.recovery_pct < 67 || (tsb != null && tsb < -10) ? 'easy' : 'quality';
      const te = { rest: [0, 1], recovery: [1, 2], easy: [2, 3], quality: [3.5, 4.5] }[plan];
      return [{ date: r.date, plan, te_lo: te[0], te_hi: te[1], recovery_pct: r.recovery_pct, tsb }];
    },
  });

  dash.calc('my_day', {
    title: 'My day',
    description: 'Latest day in time order: bedtime, sleep, wake-up (with Body Battery) and each activity by start time.',
    inputs: ['activities', 'sleep', 'latest', 'body_battery'],
    fn: (A, S, L, B) => {
      const day = L[0] && String(L[0].date).slice(0, 10), on = (r) => String(r.date).slice(0, 10) === day;
      const s = S.find(on), b = B.find(on), r = [], hm = (t) => (t ? +t.slice(0, 2) * 60 + +t.slice(3, 5) : 2e3);
      if (s) {
        const h = ((+s.deep_h || 0) + (+s.rem_h || 0) + (+s.light_h || 0) || +s.total_h || 0);
        if (s.bed_time) r.push({ kind: 'sleep', name: 'Bedtime', value: s.bed_time, detail: 'Fell asleep', t: -2 });
        r.push({ kind: 'sleep', name: 'Sleep', value: Math.floor(h) + ':' + String(Math.round((h % 1) * 60)).padStart(2, '0'), detail: 'Score ' + s.score, t: -1 });
        if (s.wake_time) r.push({ kind: 'wake', name: 'Wake up', value: s.wake_time, detail: b ? 'Body Battery ' + b.bb_high : '', t1: s.awake_h ? Math.round(s.awake_h * 60) + ' min awake' : '', t: hm(s.wake_time) });
      }
      A.filter(on).forEach((a) => {
        const k = a.sport === 'run' || a.sport === 'bike' ? a.sport : 'other';
        r.push({ kind: k, name: (a.type === 'indoor' ? 'Indoor ' : '') + (k === 'run' ? 'run' : k === 'bike' ? 'ride' : a.name || a.sport), value: Math.round(a.load), detail: 'Load' + (a.training_effect ? ' · ' + a.training_effect : ''), t1: a.start_time || '', t2: Math.round(a.duration_min) + ' min · ' + a.distance_km + ' km', t: hm(a.start_time) });
      });
      return r.sort((x, y) => y.t - x.t);
    },
  });


  dash.calc('last_night', {
    title: 'Last night',
    description: 'The latest night from your sleep data: when you fell asleep and woke (local time), hours asleep (deep + REM + light) and sleep score.',
    inputs: ['sleep'],
    fn: (sleep) => {
      const s = sleep[sleep.length - 1];
      return s ? [{ date: s.date, bed_time: s.bed_time, wake_time: s.wake_time, asleep_h: ((+s.deep_h || 0) + (+s.rem_h || 0) + (+s.light_h || 0) || +s.total_h || 0), score: s.score }] : [];
    },
  });

  dash.calc('daily_metrics', {
    title: 'Daily wellness values',
    description: 'Per day: sleep hours and score, resting HR, Body Battery (high, low, latest, charged), stress, steps and goal, breathing rate.',
    inputs: ['health_long', 'body_battery', 'respiration'],
    fn: (health_long, body_battery, respiration) => {
      const num = (v) => (v === '' || v == null ? null : Number(v));
      const m = new Map();
      const at = (d) => { d = String(d).slice(0, 10); if (!m.has(d)) m.set(d, { date: d }); return m.get(d); };
      health_long.forEach((r) => Object.assign(at(r.date), { sleep_h: num(r.sleep_h), sleep_score: num(r.sleep_score), rhr: num(r.rhr_bpm) }));
      body_battery.forEach((r) => Object.assign(at(r.date), { bb_high: num(r.bb_high), bb_low: num(r.bb_low), bb_latest: num(r.bb_latest), bb_charged: num(r.bb_charged), stress: num(r.stress_pct), steps: num(r.steps), steps_goal: num(r.steps_goal) }));
      respiration.forEach((r) => { at(r.date).resp = r.brpm; });
      return [...m.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
    },
  });

  dash.calc('today_values', {
    title: 'Your values today',
    description: 'Sleep, resting HR, Body Battery peak, stress, steps and breathing rate: latest value, previous 28-day average, difference and 7-day trend (stable within 3%).',
    inputs: ['daily_metrics'],
    fn: (daily_metrics) => {
      const ok = (v) => v != null && Number.isFinite(v);
      const day = (s) => Math.floor(Date.parse(s + 'T00:00:00Z') / 86400000);
      return ['sleep_h', 'rhr', 'bb_high', 'stress', 'steps', 'resp'].map((k) => {
        const rows = daily_metrics.filter((r) => ok(r[k]));
        const last = rows[rows.length - 1];
        if (!last) return { metric: k };
        const L = day(last.date);
        const prev = rows.filter((r) => L - day(r.date) >= 1 && L - day(r.date) <= 28).map((r) => r[k]);
        const wk = rows.filter((r) => L - day(r.date) < 7).map((r) => r[k]);
        const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
        const avg = mean(prev), w7 = mean(wk);
        const scale = k === 'sleep_h' ? 60 : 1;
        const delta = avg == null ? null : Math.round((last[k] - avg) * scale * (k === 'resp' ? 10 : 1)) / (k === 'resp' ? 10 : 1);
        const ch = avg ? (w7 - avg) / avg : null;
        const trend = ch == null ? null : Math.abs(ch) <= 0.03 ? 'flat' : ch > 0 ? 'up' : 'down';
        const row = { metric: k, date: last.date, value: last[k], avg28: avg == null ? null : Math.round(avg * 10) / 10, delta, trend };
        if (k === 'sleep_h') row.score = last.sleep_score;
        if (k === 'bb_high') Object.assign(row, { latest: last.bb_latest, low: last.bb_low, charged: last.bb_charged });
        if (k === 'steps') Object.assign(row, { goal: last.steps_goal, pct: last.steps_goal ? Math.round((100 * last.steps) / last.steps_goal) : null });
        return row;
      });
    },
  });

  dash.calc('respiration', {
    title: 'Respiratory rate',
    description: 'Average breaths per minute while asleep, per day.',
    inputs: ['health'],
    fn: (health) => health
      .map((r) => ({ date: String(r.date).slice(0, 10), brpm: r.respiration_brpm === '' || r.respiration_brpm == null ? null : Number(r.respiration_brpm) }))
      .filter((r) => Number.isFinite(r.brpm))
      .sort((a, b) => (a.date < b.date ? -1 : 1)),
  });

  dash.calc('sleep_consistency', {
    title: 'Sleep consistency',
    description: 'Per night: how closely sleep and wake times match each of the previous four nights (100% minus total difference as a share of 3 h, min 0), averaged.',
    inputs: ['sleep_timing'],
    fn: (sleep_timing) => sleep_timing.map((r, i) => {
      const prev = sleep_timing.slice(Math.max(0, i - 4), i);
      if (!prev.length) return null;
      const score = prev.reduce((s, p) => s + Math.max(0, 1 - (Math.abs(r.bed - p.bed) + Math.abs(r.wake - p.wake)) / 180), 0) / prev.length;
      return { date: r.date, consistency_pct: Math.round(score * 100) };
    }).filter(Boolean),
  });

  dash.calc('hrv_corr', {
    title: 'What moves with HRV',
    description: 'Pearson correlation between nightly Whoop HRV and other measures on the same date (training load: the day before), over dates both have; needs 8.',
    inputs: ['hrv', 'health_long', 'health', 'sleep', 'body_battery', 'daily_load', 'sleep_consistency'],
    fn: (hrv, hl, he, sl, bb, dl, sc) => {
      const d = (r) => String(r.date).slice(0, 10), H = new Map(hrv.map((r) => [d(r), +r.hrv_ms]));
      const prev = (s) => new Date(Date.parse(s) - 864e5).toISOString().slice(0, 10);
      const M = [['Resting heart rate', hl, 'rhr_bpm'], ['Respiratory rate', he, 'respiration_brpm'], ['Deep sleep', sl, 'deep_h'], ['Time asleep', hl, 'sleep_h'],
        ['Sleep score', hl, 'sleep_score'], ['Sleep consistency', sc, 'consistency_pct'], ['Body Battery peak', hl, 'bb_high'], ['Stress', bb, 'stress_pct'], ['Training load the day before', dl, 'load', true]];
      return M.map(([name, rows, f, lag]) => {
        const p = rows.filter((r) => r[f] !== null && r[f] !== '' && H.has(lag ? d({ date: new Date(Date.parse(d(r)) + 864e5).toISOString() }) : d(r))).map((r) => [H.get(lag ? d({ date: new Date(Date.parse(d(r)) + 864e5).toISOString() }) : d(r)), +r[f]]);
        if (p.length < 8) return { metric: name, n: p.length, r: null };
        const mx = d3.mean(p, (q) => q[0]), my = d3.mean(p, (q) => q[1]);
        const c = d3.sum(p, (q) => (q[0] - mx) * (q[1] - my)), v = Math.sqrt(d3.sum(p, (q) => (q[0] - mx) ** 2) * d3.sum(p, (q) => (q[1] - my) ** 2));
        return { metric: name, n: p.length, r: v ? Math.round((c / v) * 100) / 100 : null };
      }).filter((x) => x.r !== null).sort((a, b) => Math.abs(b.r) - Math.abs(a.r));
    },
  });

  dash.calc('body_clock', {
    title: 'Body clock',
    description: 'Last night’s sleep window against your usual one: the median fall-asleep and wake times over the last 30 nights with times. Shift = difference between the two sleep midpoints. Type from the usual midpoint: before 03:00 morning, after 04:30 evening, else intermediate.',
    inputs: ['sleep'],
    fn: (sleep) => {
      const m = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5), rows = sleep.filter((r) => r.bed_time && r.wake_time).slice(-30);
      if (rows.length < 5) return [];
      const bed = (r) => { const b = m(r.bed_time); return b > 720 ? b - 1440 : b; }, last = rows[rows.length - 1];
      const ub = d3.median(rows, bed), uw = d3.median(rows, (r) => m(r.wake_time)), mid = (ub + uw) / 2;
      const shift = Math.round(((bed(last) + m(last.wake_time)) / 2 - mid) / 6) / 10, hm = (x) => { x = (Math.round(x) + 1440) % 1440; return String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0'); };
      return [{ date: last.date, bed: bed(last), wake: m(last.wake_time), usual_bed: ub, usual_wake: uw, usual_bed_time: hm(ub), usual_wake_time: hm(uw), shift_h: shift,
        shift_text: Math.abs(shift) < 0.25 ? 'In line with your body clock' : Math.abs(shift) + ' h ' + (shift > 0 ? 'later' : 'earlier') + ' than your body clock',
        type: mid < 180 ? 'Morning type' : mid > 270 ? 'Evening type' : 'Intermediate type', nights: rows.length }];
    },
  });

  dash.calc('thresholds', {
    title: 'FTP and threshold pace',
    description: 'FTP: 95% of best 20-min power in rides from the last 90 days. Run threshold pace: pace at threshold HR from a linear fit of pace vs average HR over runs from the last 90 days.',
    inputs: ['activities', 'profile'],
    fn: (activities, profile) => {
      const day = (s) => Math.floor(Date.parse(String(s).slice(0, 10) + 'T00:00:00Z') / 86400000);
      const end = Math.max(...activities.map((a) => day(a.date)));
      const recent = activities.filter((a) => end - day(a.date) < 90);
      const best20 = Math.max(0, ...recent.filter((a) => a.sport === 'bike').map((a) => Number(a.pw_20m) || 0));
      const lthr = Number(profile[0] && profile[0].run_lthr_bpm) || 168;
      const pts = recent.filter((a) => a.sport === 'run' && Number(a.avg_hr) > 0 && a.avg_pace).map((a) => { const [m, s] = String(a.avg_pace).split(':').map(Number); return [Number(a.avg_hr), m * 60 + s]; });
      let pace = null;
      if (pts.length >= 5) {
        const n = pts.length, mx = pts.reduce((s, p) => s + p[0], 0) / n, my = pts.reduce((s, p) => s + p[1], 0) / n;
        const b = pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / pts.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
        pace = Math.round(my + b * (lthr - mx));
      }
      return [{ ftp_w: +(profile[0] && profile[0].ftp_intervals) || (best20 ? Math.round(best20 * 0.95) : null), best_20m_w: best20 || null, run_lthr_bpm: lthr, run_threshold_pace_s: pace, run_threshold_pace: pace ? Math.floor(pace / 60) + ':' + String(pace % 60).padStart(2, '0') : '', runs_used: pts.length }];
    },
  });

  dash.calc('zones_live', {
    title: 'Training zones',
    description: 'Running HR zones from your Garmin; cycling power zones from estimated FTP: Z1 ≤55%, Z2 56–75%, Z3 76–90%, Z4 91–105%, Z5 106–120%, Z6 121–150%, Z7 >150%.',
    inputs: ['zone_config', 'thresholds'],
    fn: (zone_config, thresholds) => {
      const ftp = thresholds[0] && thresholds[0].ftp_w;
      const run = zone_config.filter((z) => z.sport === 'run');
      const P = [['Active recovery', 0, 55], ['Endurance', 56, 75], ['Tempo', 76, 90], ['Threshold', 91, 105], ['VO2 max', 106, 120], ['Anaerobic', 121, 150], ['Neuromuscular', 151, null]];
      const lows = P.map(([, lo]) => Math.round((ftp * lo) / 100));
      const bike = ftp ? P.map(([name, lo, hi], i) => ({ sport: 'bike', zone: 'Z' + (i + 1), name, low: lows[i], high: i + 1 < P.length ? lows[i + 1] - 1 : '', unit: 'W', pct_low: lo, pct_high: hi == null ? '' : hi })) : [];
      return [...run, ...bike];
    },
  });

  const FMT = { abs: (v) => fN(Math.abs(Number(v))), n: (v) => fN(Number(v)), date: (v) => fLong(parseDay(String(v).slice(0, 10))), text: (v) => String(v),
    hm: (v) => { const m = Math.round(Number(v) * 60); return Math.floor(m / 60) + 'h ' + String(m % 60).padStart(2, '0') + 'm'; },
    ts: (v) => { const d = new Date(String(v)); return Number.isNaN(+d) ? String(v) : d3.timeFormat('%-d %b, %H:%M')(d); } };
  function rowOf(el, d) {
    return (el.dataset.where ? findWhere(d.data || [], el.dataset.where) : (d.data || [])[Number(el.dataset.row)]) || {};
  }
  dash.draw('v', (el) => {
    const d = dash.data(el.dataset.source);
    if (d.status === 'ok') {
      const v = rowOf(el, d)[el.dataset.field];
      const bad = v == null || v === '' || (!['text', 'date', 'ts'].includes(el.dataset.fmt) && !Number.isFinite(Number(v)));
      el.textContent = bad ? '—' : FMT[el.dataset.fmt](v);
      el.classList.remove('dash-skeleton');
    } else {
      el.textContent = '—';
      if (d.status !== 'loading') el.classList.remove('dash-skeleton');
    }
  });
  dash.draw('sign', (el) => {
    const [src, field, where] = el.dataset.sign.split('|');
    const d = dash.data(src);
    const r = d.status === 'ok' ? (where ? findWhere(d.data || [], where) : (d.data || [])[0]) : null;
    el.textContent = r && Number(r[field]) > 0 ? '+' : '';
  });

  function findWhere(rows, where) {
    const pairs = where.split('&').map((p) => p.split('=').map(decodeURIComponent));
    return rows.find((r) => pairs.every(([k, v]) => String(r[k]) === v));
  }

  function chartState(el, ids) {
    const sts = ids.map((id) => dash.data(id).status);
    if (sts.every((s) => s === 'ok')) { el.classList.remove('dash-skeleton'); el.querySelector('.gp-fail')?.remove(); return true; }
    el.querySelector('svg')?.remove();
    const tip = el.querySelector('.gp-tip'); if (tip) tip.hidden = true;
    if (sts.some((s) => s === 'error' || s === 'missing' || s === 'declined')) {
      el.classList.remove('dash-skeleton');
      if (!el.querySelector('.gp-fail')) { const f = document.createElement('div'); f.className = 'gp-fail'; f.append(document.createElement('i'), 'Failed to load'); el.append(f); }
    } else { el.querySelector('.gp-fail')?.remove(); el.classList.add('dash-skeleton'); }
    return false;
  }

  function setup(el, h) {
    const w = Math.max(260, el.clientWidth);
    let svg = d3.select(el).select('svg');
    if (svg.empty()) svg = d3.select(el).insert('svg', ':first-child');
    svg.attr('width', '100%').attr('height', h).attr('viewBox', `0 0 ${w} ${h}`);
    svg.selectAll('*').remove();
    return { svg, w };
  }

  function textW(svg, strings, cls = 'gp-tick') {
    const t = svg.append('text').attr('class', cls);
    let m = 0;
    for (const s of strings) { t.text(s); m = Math.max(m, t.node().getComputedTextLength()); }
    t.remove();
    return m;
  }

  function yGrid(svg, y, ticks, x0, x1) {
    svg.append('g').selectAll('line').data(ticks).join('line')
      .attr('x1', x0).attr('x2', x1).attr('y1', (d) => y(d)).attr('y2', (d) => y(d))
      .style('stroke', 'var(--cds-chart-grid)');
  }
  function yLabels(svg, y, ticks, fmt, x, anchor) {
    svg.append('g').selectAll('text').data(ticks).join('text').attr('class', 'gp-tick')
      .attr('x', x).attr('y', (d) => y(d)).attr('dy', '0.32em').attr('text-anchor', anchor).text(fmt);
  }
  function xLabels(svg, items, xOf, fmt, yBase, x0, x1, w) {
    svg.append('line').attr('x1', x0).attr('x2', x1).attr('y1', yBase).attr('y2', yBase).style('stroke', 'var(--cds-chart-axis)');
    let last = -Infinity;
    const g = svg.append('g');
    items.forEach((t) => {
      const px = xOf(t), label = fmt(t), tw = textW(svg, [label]);
      if (px - tw / 2 < 0 || px + tw / 2 > w || px - tw / 2 < last + 10) return;
      g.append('text').attr('class', 'gp-tick').attr('x', px).attr('y', yBase + 16).attr('text-anchor', 'middle').text(label);
      last = px + tw / 2;
    });
  }
  function everyK(rows, innerW, labelW = 46) {
    const k = Math.max(1, Math.ceil((rows.length * labelW) / Math.max(1, innerW)));
    return rows.filter((_, i) => (rows.length - 1 - i) % k === 0);
  }

  function gradient(svg, id, color) {
    const lg = svg.append('defs').append('linearGradient').attr('id', id).attr('x1', 0).attr('x2', 0).attr('y1', 0).attr('y2', 1);
    [[0, .26], [.25, .16], [.5, .08], [.75, .03], [1, 0]].forEach(([o, a]) => lg.append('stop').attr('offset', o).attr('stop-opacity', a).style('stop-color', color));
    return `url(#${id})`;
  }

  function line(svg, rows, x, y, color, dashed) {
    const p = svg.append('path').datum(rows.filter((r) => y(r) != null))
      .attr('d', d3.line().x(x).y(y))
      .style('fill', 'none').style('stroke', color).attr('stroke-width', 2)
      .attr('stroke-linecap', dashed ? 'butt' : 'round').attr('stroke-linejoin', 'round');
    if (dashed) p.attr('stroke-dasharray', '5 4');
    return p;
  }

  function hover({ el, svg, rows, xOf, x0, x1, y0, y1, title, series }) {
    let tip = el.querySelector('.gp-tip');
    if (!tip) { tip = document.createElement('div'); tip.className = 'gp-tip'; tip.hidden = true; el.append(tip); }
    const g = svg.append('g').style('pointer-events', 'none');
    const rule = g.append('line').attr('y1', y0).attr('y2', y1).style('stroke', 'var(--cds-chart-axis)').attr('opacity', 0);
    const pts = series.filter((s) => s.y);
    const dots = g.selectAll('circle').data(pts).join('circle').attr('r', 4)
      .style('fill', (s) => s.color).style('stroke', 'var(--color-panel)').attr('stroke-width', 2).attr('opacity', 0);
    const xs = rows.map(xOf);
    svg.append('rect').attr('x', x0).attr('y', y0).attr('width', Math.max(0, x1 - x0)).attr('height', Math.max(0, y1 - y0))
      .style('fill', 'transparent')
      .on('pointermove', (ev) => {
        const [mx] = d3.pointer(ev, svg.node());
        const i = d3.minIndex(xs, (v) => Math.abs(v - mx));
        const r = rows[i], px = xs[i];
        rule.attr('x1', px).attr('x2', px).attr('opacity', 1);
        dots.attr('cx', px).attr('cy', (s) => s.y(r) ?? 0).attr('opacity', (s) => (s.y(r) == null ? 0 : 1));
        tip.replaceChildren();
        const h = document.createElement('div'); h.className = 'gp-tip-date'; h.textContent = title(r); tip.append(h);
        series.forEach((s) => {
          const row = document.createElement('div'); row.className = 'gp-tip-row';
          const k = document.createElement('span'); k.className = 'gp-key';
          const sw = document.createElement('i'); sw.className = 'gp-dot'; sw.style.background = s.color;
          k.append(sw, document.createTextNode(s.name));
          const v = document.createElement('b'); v.textContent = s.fmt(s.value(r));
          row.append(k, v); tip.append(row);
        });
        tip.hidden = false;
        const W = el.clientWidth, tw = tip.offsetWidth, th = tip.offsetHeight;
        let left = px + 14; if (left + tw > W) left = px - tw - 14;
        tip.style.left = Math.max(0, left) + 'px';
        tip.style.top = Math.max(0, y0 + 4) + 'px';
        void th;
      })
      .on('pointerleave', () => { rule.attr('opacity', 0); dots.attr('opacity', 0); tip.hidden = true; });
  }

  function ring(el, frac, color, ccw) {
    let svg = d3.select(el).select('svg');
    if (svg.empty()) svg = d3.select(el).append('svg').attr('viewBox', '0 0 88 88').attr('aria-hidden', 'true');
    svg.selectAll('*').remove();
    if (frac == null) return;
    const g = svg.append('g').attr('transform', 'translate(44,44)');
    const arc = d3.arc().innerRadius(34).outerRadius(41).cornerRadius(3.5).startAngle(0);
    g.append('path').attr('d', arc.endAngle(2 * Math.PI)()).style('fill', 'var(--cds-chart-grid)');
    const f = Math.max(0.02, Math.min(1, frac));
    g.append('path').attr('d', arc.endAngle((ccw ? -1 : 1) * 2 * Math.PI * f)()).style('fill', color);
  }

  const statusOf = { tsb: (v) => (v < -30 ? 'bad' : v < -10 ? 'warn' : 'ok'), acwr: (v) => (v > 1.5 ? 'bad' : v > 1.3 || v < 0.8 ? 'warn' : 'ok'), bb: (v) => (v < 25 ? 'bad' : v < 50 ? 'warn' : 'ok') };
  const statusColor = { ok: 'var(--color-ok)', warn: 'var(--color-warn)', bad: 'var(--color-bad)' };

  function drawPMC(el, days) {
    if (!chartState(el, ['pmc'])) return;
    const H = 320;
    const rows = inRange(dash.data('pmc').data.map((r) => ({ ...r, d: parseDay(r.date) })), (r) => r.d);
    const { svg, w } = setup(el, H);
    const y0 = 10, y1 = H - 26;
    const yL = d3.scaleLinear([0, d3.max(rows, (r) => Math.max(r.load, r.ctl, r.atl)) * 1.05 || 1], [y1, y0]).nice();
    const ext = d3.extent(rows, (r) => r.tsb);
    const yR = d3.scaleLinear([Math.min(-10, ext[0]), Math.max(10, ext[1])], [y1, y0]).nice();
    const lt = yL.ticks(5), rt = yR.ticks(5);
    const x0 = textW(svg, lt.map(f0)) + 10, x1 = w - textW(svg, rt.map(f0)) - 10;
    const x = d3.scaleUtc([d3.utcHour.offset(rows[0].d, -12), d3.utcHour.offset(rows[rows.length - 1].d, 12)], [x0, x1]);
    yGrid(svg, yL, lt, x0, x1);
    yLabels(svg, yL, lt, f0, x0 - 6, 'end');
    yLabels(svg, yR, rt, f0, x1 + 6, 'start');
    svg.append('line').attr('x1', x0).attr('x2', x1).attr('y1', yR(0)).attr('y2', yR(0)).style('stroke', 'var(--cds-chart-reference)').attr('stroke-dasharray', '3 4');
    const bw = Math.max(1.5, Math.min(24, ((x1 - x0) / rows.length) * 0.65));
    svg.append('g').selectAll('rect').data(rows.filter((r) => r.load > 0)).join('rect')
      .attr('x', (r) => x(r.d) - bw / 2).attr('width', bw).attr('y', (r) => yL(r.load)).attr('height', (r) => y1 - yL(r.load))
      .attr('rx', Math.min(4, bw / 2)).style('fill', 'var(--cds-chart-muted)');
    svg.append('path').datum(rows).attr('d', d3.area().x((r) => x(r.d)).y0(y1).y1((r) => yL(r.ctl)))
      .style('fill', gradient(svg, el.id + '-g', C[0]));
    line(svg, rows, (r) => x(r.d), (r) => yL(r.ctl), C[0]);
    line(svg, rows, (r) => x(r.d), (r) => yL(r.atl), C[1]);
    line(svg, rows, (r) => x(r.d), (r) => yR(r.tsb), C[2], true);
    xLabels(svg, x.ticks(Math.max(2, Math.floor((x1 - x0) / 90))), (t) => x(t), fDay, y1, x0, x1, w);
    hover({ el, svg, rows, xOf: (r) => x(r.d), x0, x1, y0, y1, title: (r) => fLong(r.d), series: [
      { name: 'CTL', color: C[0], value: (r) => r.ctl, y: (r) => yL(r.ctl), fmt: f1 },
      { name: 'ATL', color: C[1], value: (r) => r.atl, y: (r) => yL(r.atl), fmt: f1 },
      { name: 'TSB', color: C[2], value: (r) => r.tsb, y: (r) => yR(r.tsb), fmt: f1 },
      { name: 'Load', color: 'var(--cds-chart-muted)', value: (r) => r.load, fmt: f0 },
    ] });
  }

  function drawSleep(el) {
    if (!chartState(el, ['sleep'])) return;
    const H = 260;
    const raw = dash.data('sleep').data.map((r) => ({ date: String(r.date).slice(0, 10), deep: Number(r.deep_h), rem: Number(r.rem_h), light: Number(r.light_h), awake: Number(r.awake_h) || 0, score: Number(r.score) }));
    raw.forEach((r) => { r.d = parseDay(r.date); r.total = r.deep + r.rem + r.light + r.awake; });
    const rows = inRange(raw, (r) => r.d);
    const { svg, w } = setup(el, H);
    const y0 = 10, y1 = H - 26;
    const yL = d3.scaleLinear([0, d3.max(rows, (r) => r.total) || 1], [y1, y0]).nice();
    const yR = d3.scaleLinear([40, 100], [y1, y0]);
    const lt = yL.ticks(5), rt = yR.ticks(4);
    const x0 = textW(svg, lt.map((v) => v + 'h')) + 10, x1 = w - textW(svg, rt.map(f0)) - 10;
    const x = d3.scaleBand(rows.map((r) => r.date), [x0, x1]).padding(0.3);
    yGrid(svg, yL, lt, x0, x1);
    yLabels(svg, yL, lt, (v) => v + 'h', x0 - 6, 'end');
    yLabels(svg, yR, rt, f0, x1 + 6, 'start');
    const stack = [['deep', C[0]], ['rem', C[1]], ['light', C[2]], ['awake', 'var(--color-warn)']];
    const g = svg.append('g');
    rows.forEach((r) => {
      let base = 0;
      stack.forEach(([k, color], i) => {
        const top = base + r[k];
        g.append('rect').attr('x', x(r.date)).attr('width', x.bandwidth()).attr('y', yL(top)).attr('height', Math.max(0, yL(base) - yL(top) - (i < 3 && top > base ? 1 : 0)))
          .attr('rx', i === 3 || (i === 2 && !r.awake) ? Math.min(3, x.bandwidth() / 2) : 0).style('fill', color);
        base = top;
      });
    });
    const cx = (r) => x(r.date) + x.bandwidth() / 2;
    line(svg, rows, cx, (r) => yR(r.score), C[3]);
    svg.append('g').selectAll('circle').data(rows).join('circle').attr('cx', cx).attr('cy', (r) => yR(r.score)).attr('r', 3).style('fill', C[3]);
    xLabels(svg, everyK(rows, x1 - x0), cx, (r) => fDay(r.d), y1, x0, x1, w);
    hover({ el, svg, rows, xOf: cx, x0, x1, y0, y1, title: (r) => 'Night to ' + fDay(r.d), series: [
      { name: 'Score', color: C[3], value: (r) => r.score, y: (r) => yR(r.score), fmt: f0 },
      { name: 'Deep', color: C[0], value: (r) => r.deep, fmt: (v) => f2(v) + ' h' },
      { name: 'REM', color: C[1], value: (r) => r.rem, fmt: (v) => f2(v) + ' h' },
      { name: 'Light', color: C[2], value: (r) => r.light, fmt: (v) => f2(v) + ' h' },
      { name: 'Awake', color: 'var(--color-warn)', value: (r) => r.awake, fmt: (v) => f2(v) + ' h' },
    ] });
  }

  function drawBB(el) {
    if (!chartState(el, ['body_battery'])) return;
    const H = 260;
    const raw = dash.data('body_battery').data.map((r) => ({ date: String(r.date).slice(0, 10), hi: Number(r.bb_high), lo: Number(r.bb_low), stress: r.stress_pct === '' || r.stress_pct == null ? NaN : Number(r.stress_pct) }));
    raw.forEach((r) => { r.d = parseDay(r.date); });
    const rows = inRange(raw, (r) => r.d);
    const { svg, w } = setup(el, H);
    const y0 = 10, y1 = H - 26;
    const y = d3.scaleLinear([0, 100], [y1, y0]);
    const t = y.ticks(5);
    const x0 = textW(svg, t.map(f0)) + 10, x1 = w - 8;
    const x = d3.scaleBand(rows.map((r) => r.date), [x0, x1]).padding(0.25);
    const xi = d3.scaleBand(['hi', 'lo'], [0, x.bandwidth()]).padding(0.08);
    yGrid(svg, y, t, x0, x1);
    yLabels(svg, y, t, f0, x0 - 6, 'end');
    const g = svg.append('g');
    rows.forEach((r) => {
      [['hi', C[0]], ['lo', C[4]]].forEach(([k, color]) => {
        g.append('rect').attr('x', x(r.date) + xi(k)).attr('width', xi.bandwidth()).attr('y', y(r[k])).attr('height', y1 - y(r[k]))
          .attr('rx', Math.min(3, xi.bandwidth() / 2)).style('fill', color);
      });
    });
    const cx = (r) => x(r.date) + x.bandwidth() / 2;
    line(svg, rows.filter((r) => Number.isFinite(r.stress)), cx, (r) => y(r.stress), C[1]);
    svg.append('g').selectAll('circle').data(rows.filter((r) => Number.isFinite(r.stress))).join('circle').attr('cx', cx).attr('cy', (r) => y(r.stress)).attr('r', 3).style('fill', C[1]);
    xLabels(svg, everyK(rows, x1 - x0), cx, (r) => fDay(r.d), y1, x0, x1, w);
    hover({ el, svg, rows, xOf: cx, x0, x1, y0, y1, title: (r) => fLong(r.d), series: [
      { name: 'High', color: C[0], value: (r) => r.hi, fmt: f0 },
      { name: 'Low', color: C[4], value: (r) => r.lo, fmt: f0 },
      { name: 'Stress', color: C[1], value: (r) => r.stress, y: (r) => y(r.stress), fmt: f0 },
    ] });
  }

  function drawACWR(el) {
    if (!chartState(el, ['pmc'])) return;
    const H = 260;
    const rows = inRange(dash.data('pmc').data.map((r) => ({ ...r, d: parseDay(r.date) })), (r) => r.d);
    const { svg, w } = setup(el, H);
    const y0 = 10, y1 = H - 26;
    const y = d3.scaleLinear([0, Math.max(2, d3.max(rows, (r) => r.acwr))], [y1, y0]).nice();
    const t = y.ticks(5);
    const x0 = textW(svg, t.map(f1)) + 10, x1 = w - 8;
    const x = d3.scaleUtc(d3.extent(rows, (r) => r.d), [x0, x1]);
    const top = y.domain()[1];
    const BANDS = [[0, 0.8, '#4a9fd8', 'Recovery'], [0.8, 1.3, 'var(--color-ok)', 'Optimal'], [1.3, 1.5, 'var(--color-warn)', 'Caution'], [1.5, top, 'var(--color-bad)', 'Risk']];
    BANDS.forEach(([lo, hi, color, label]) => {
      svg.append('rect').attr('x', x0).attr('width', x1 - x0).attr('y', y(hi)).attr('height', y(lo) - y(hi)).style('fill', color).attr('opacity', 0.13);
      svg.append('line').attr('x1', x0).attr('x2', x1).attr('y1', y(hi)).attr('y2', y(hi)).style('stroke', color).attr('opacity', 0.5);
      if (y(lo) - y(hi) >= 14) svg.append('text').attr('class', 'gp-tick').attr('x', x0 + 6).attr('y', y(hi) + 12).style('fill', color).style('font-weight', 'var(--cds-font-weight-medium)').text(label);
    });
    yLabels(svg, y, t, f1, x0 - 6, 'end');
    line(svg, rows, (r) => x(r.d), (r) => y(r.acwr), 'var(--color-fg)').attr('stroke-width', 1.6).attr('opacity', 0.85);
    const zoneOf = (v) => (v > 1.5 ? 'Risk' : v > 1.3 ? 'Caution' : v >= 0.8 ? 'Optimal' : 'Recovery');
    const zoneColor = { Recovery: '#4a9fd8', Optimal: 'var(--color-ok)', Caution: 'var(--color-warn)', Risk: 'var(--color-bad)' };
    const last = rows[rows.length - 1];
    if (last) svg.append('circle').attr('cx', x(last.d)).attr('cy', y(last.acwr)).attr('r', 4).style('fill', zoneColor[zoneOf(last.acwr)]).style('stroke', 'var(--color-panel)').attr('stroke-width', 2);
    xLabels(svg, x.ticks(Math.max(2, Math.floor((x1 - x0) / 80))), (d) => x(d), fDay, y1, x0, x1, w);
    hover({ el, svg, rows, xOf: (r) => x(r.d), x0, x1, y0, y1, title: (r) => fLong(r.d), series: [
      { name: 'ACWR', color: 'var(--color-fg)', value: (r) => r.acwr, y: (r) => y(r.acwr), fmt: (v) => f2(v) + ' · ' + zoneOf(v) },
    ] });
  }

  function drawMono(el) {
    if (!chartState(el, ['pmc'])) return;
    const H = 260;
    const rows = inRange(dash.data('pmc').data.map((r) => ({ ...r, d: parseDay(r.date) })), (r) => r.d);
    const { svg, w } = setup(el, H);
    const y0 = 10, y1 = H - 26;
    const yL = d3.scaleLinear([0, d3.max(rows, (r) => r.strain) || 1], [y1, y0]).nice();
    const yR = d3.scaleLinear([0, Math.max(2.5, d3.max(rows, (r) => r.monotony))], [y1, y0]).nice();
    const lt = yL.ticks(5), rt = yR.ticks(5);
    const x0 = textW(svg, lt.map(f0)) + 10, x1 = w - textW(svg, rt.map(f1)) - 10;
    const x = d3.scaleUtc([d3.utcHour.offset(rows[0].d, -12), d3.utcHour.offset(rows[rows.length - 1].d, 12)], [x0, x1]);
    yGrid(svg, yL, lt, x0, x1);
    yLabels(svg, yL, lt, f0, x0 - 6, 'end');
    yLabels(svg, yR, rt, f1, x1 + 6, 'start');
    const bw = Math.max(1.5, ((x1 - x0) / rows.length) * 0.65);
    svg.append('g').selectAll('rect').data(rows.filter((r) => r.strain > 0)).join('rect')
      .attr('x', (r) => x(r.d) - bw / 2).attr('width', bw).attr('y', (r) => yL(r.strain)).attr('height', (r) => y1 - yL(r.strain))
      .attr('rx', Math.min(4, bw / 2)).style('fill', 'var(--cds-chart-muted)');
    svg.append('line').attr('x1', x0).attr('x2', x1).attr('y1', yR(2)).attr('y2', yR(2)).style('stroke', 'var(--cds-chart-status-critical)').attr('stroke-dasharray', '5 4');
    line(svg, rows, (r) => x(r.d), (r) => yR(r.monotony), C[1]);
    xLabels(svg, x.ticks(Math.max(2, Math.floor((x1 - x0) / 80))), (d) => x(d), fDay, y1, x0, x1, w);
    hover({ el, svg, rows, xOf: (r) => x(r.d), x0, x1, y0, y1, title: (r) => fLong(r.d), series: [
      { name: 'Monotony', color: C[1], value: (r) => r.monotony, y: (r) => yR(r.monotony), fmt: f2 },
      { name: 'Load × monotony', color: 'var(--cds-chart-muted)', value: (r) => r.strain, fmt: f0 },
      { name: '7-day load', color: 'var(--cds-chart-muted)', value: (r) => r.week_load, fmt: f0 },
    ] });
  }

  const fPace = (s) => { const v = Math.round(s); return Math.floor(v / 60) + ':' + String(v % 60).padStart(2, '0'); };
  const paceSec = (t) => { const [m, s] = String(t).split(':').map(Number); return m * 60 + s; };
  const fMin = (m) => (m >= 60 ? Math.floor(m / 60) + ' h ' + String(Math.round(m % 60)).padStart(2, '0') + ' min' : Math.round(m) + ' min');

  function drawWeekly(el, sport) {
    if (!chartState(el, ['weekly'])) return;
    const H = 260;
    const rows = inRange(dash.data('weekly').data.filter((r) => r.sport === sport).map((r) => ({ ...r, d: parseDay(r.week) })), (r) => r.d, 28);
    const { svg, w } = setup(el, H);
    const y0 = 18, y1 = H - 26;
    const y = d3.scaleLinear([0, d3.max(rows, (r) => r.distance_km) || 1], [y1, y0]).nice();
    const t = y.ticks(5);
    const x0 = textW(svg, t.map((v) => v + ' km')) + 10, x1 = w - 8;
    const x = d3.scaleBand(rows.map((r) => r.week), [x0, x1]).padding(0.3);
    yGrid(svg, y, t, x0, x1);
    yLabels(svg, y, t, (v) => v + ' km', x0 - 6, 'end');
    const bw = Math.min(32, x.bandwidth());
    const bx = (r) => x(r.week) + (x.bandwidth() - bw) / 2;
    svg.append('g').selectAll('rect').data(rows).join('rect')
      .attr('x', bx).attr('width', bw).attr('y', (r) => y(r.distance_km)).attr('height', (r) => y1 - y(r.distance_km))
      .attr('rx', Math.min(4, bw / 2)).style('fill', C[0]).attr('opacity', (r, i) => (i === rows.length - 1 ? 0.55 : 1));
    if (bw >= 26) {
      svg.append('g').selectAll('text').data(rows.filter((r) => r.distance_km > 0)).join('text').attr('class', 'gp-tick')
        .attr('x', (r) => bx(r) + bw / 2).attr('y', (r) => y(r.distance_km) - 5).attr('text-anchor', 'middle').text((r) => f0(r.distance_km));
    }
    const cx = (r) => x(r.week) + x.bandwidth() / 2;
    xLabels(svg, everyK(rows, x1 - x0), cx, (r) => fDay(r.d), y1, x0, x1, w);
    hover({ el, svg, rows, xOf: cx, x0, x1, y0, y1, title: (r) => 'Week of ' + fDay(r.d), series: [
      { name: 'Distance', color: C[0], value: (r) => r.distance_km, fmt: (v) => f1(v) + ' km' },
      { name: 'Moving time', color: 'var(--cds-chart-muted)', value: (r) => r.time_h, fmt: (v) => f1(v) + ' h' },
      { name: 'Sessions', color: 'var(--cds-chart-muted)', value: (r) => r.count, fmt: f0 },
      { name: 'Load', color: 'var(--cds-chart-muted)', value: (r) => r.load, fmt: f0 },
    ] });
  }

  function drawTrend(el, sport) {
    if (!chartState(el, ['activities'])) return;
    const H = 260;
    const run = sport === 'run';
    const rows = inRange(dash.data('activities').data.filter((a) => a.sport === sport).map((a) => ({
      d: parseDay(String(a.date).slice(0, 10)), name: a.name, a: run ? paceSec(a.avg_pace) : Number(a.avg_power_w), b: run ? Number(a.avg_hr) : Number(a.avg_speed_kmh),
    })).filter((r) => r.d && Number.isFinite(r.a) && Number.isFinite(r.b)).sort((p, q) => p.d - q.d), (r) => r.d, 1);
    if (!rows.length) { el.querySelector('svg')?.remove(); return; }
    const { svg, w } = setup(el, H);
    const y0 = 10, y1 = H - 26;
    const ea = d3.extent(rows, (r) => r.a), eb = d3.extent(rows, (r) => r.b);
    const padA = run ? 15 : 10, padB = run ? 4 : 1;
    const yL = d3.scaleLinear(run ? [ea[1] + padA, ea[0] - padA] : [ea[0] - padA, ea[1] + padA], [y1, y0]).nice();
    const yR = d3.scaleLinear([eb[0] - padB, eb[1] + padB], [y1, y0]).nice();
    const fa = run ? fPace : (v) => f0(v) + ' W';
    const fb = run ? (v) => f0(v) + ' bpm' : (v) => f0(v) + ' km/h';
    const lt = yL.ticks(5), rt = yR.ticks(5);
    const x0 = textW(svg, lt.map(fa)) + 10, x1 = w - textW(svg, rt.map(fb)) - 10;
    const x = d3.scaleUtc(d3.extent(rows, (r) => r.d), [x0 + 6, x1 - 6]);
    yGrid(svg, yL, lt, x0, x1);
    yLabels(svg, yL, lt, fa, x0 - 6, 'end');
    yLabels(svg, yR, rt, fb, x1 + 6, 'start');
    const colB = run ? C[1] : C[2];
    [[(r) => yL(r.a), C[0]], [(r) => yR(r.b), colB]].forEach(([yy, color]) => {
      line(svg, rows, (r) => x(r.d), yy, color).attr('stroke-width', 1.5).attr('opacity', 0.7);
      svg.append('g').selectAll('circle').data(rows).join('circle').attr('cx', (r) => x(r.d)).attr('cy', yy).attr('r', 3).style('fill', color);
    });
    xLabels(svg, x.ticks(Math.max(2, Math.floor((x1 - x0) / 80))), (d) => x(d), fDay, y1, x0, x1, w);
    hover({ el, svg, rows, xOf: (r) => x(r.d), x0, x1, y0, y1, title: (r) => fDay(r.d) + ' · ' + r.name, series: [
      { name: run ? 'Pace' : 'Power', color: C[0], value: (r) => r.a, y: (r) => yL(r.a), fmt: run ? (v) => fPace(v) + ' /km' : (v) => f0(v) + ' W' },
      { name: run ? 'Heart rate' : 'Speed', color: colB, value: (r) => r.b, y: (r) => yR(r.b), fmt: fb },
    ] });
  }

  const TABLE_COLS = {
    run: [['date', (v) => fDay(parseDay(String(v).slice(0, 10)))], ['name', String], ['distance_km', f1, 1], ['duration_min', f0, 1], ['avg_pace', String, 1], ['avg_hr', f0, 1], ['load', f0, 1], ['training_effect', String]],
    bike: [['date', (v) => fDay(parseDay(String(v).slice(0, 10)))], ['name', String], ['type', (v) => (v === 'indoor' ? 'Indoor' : 'Outdoor')], ['distance_km', f1, 1], ['duration_min', f0, 1], ['avg_speed_kmh', f1, 1], ['avg_power_w', f0, 1], ['avg_hr', f0, 1], ['elevation_m', f0, 1], ['load', f0, 1]],
  };
  const TABLE_STATE = { run: { key: 'date', dir: -1, q: '' }, bike: { key: 'date', dir: -1, q: '' } };
  ['run', 'bike'].forEach((sp) => {
    document.querySelectorAll(`#t-${sp} th`).forEach((th) => {
      const go = () => { const st = TABLE_STATE[sp]; if (st.key === th.dataset.field) st.dir = -st.dir; else { st.key = th.dataset.field; st.dir = th.dataset.field === 'name' || th.dataset.field === 'avg_pace' ? 1 : -1; } dash.draw('t-' + sp); };
      th.addEventListener('click', go);
      th.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    });
    document.querySelectorAll('#q-' + sp).forEach((q) => q.addEventListener('input', (e) => { TABLE_STATE[sp].q = e.target.value; dash.draw('t-' + sp); }));
  });
  function drawTable(sport) {
    const t = document.getElementById('t-' + sport); if (!t) return;
    const tb = t.tBodies[0];
    const d = dash.data('activities');
    if (d.status !== 'ok') { tb.replaceChildren(); t.classList.toggle('dash-skeleton', d.status === 'loading'); return; }
    t.classList.remove('dash-skeleton');
    const st = TABLE_STATE[sport];
    const q = st.q.trim().toLowerCase();
    const numeric = st.key !== 'date' && st.key !== 'name' && st.key !== 'training_effect' && st.key !== 'type';
    const val = (a) => (st.key === 'avg_pace' ? (a.avg_pace ? paceSec(a.avg_pace) : null) : numeric ? (a[st.key] === '' || a[st.key] == null ? null : Number(a[st.key])) : String(a[st.key] || ''));
    const rows = inRange(d.data.filter((a) => a.sport === sport), (a) => parseDay(String(a.date).slice(0, 10)), 1)
      .filter((a) => !q || String(a.name || '').toLowerCase().includes(q))
      .sort((p, r) => { const x = val(p), y = val(r); if (x == null) return 1; if (y == null) return -1; return (x < y ? -1 : x > y ? 1 : 0) * st.dir; });
    t.querySelectorAll('th').forEach((th) => th.setAttribute('aria-sort', th.dataset.field === st.key ? (st.dir > 0 ? 'ascending' : 'descending') : 'none'));
    tb.replaceChildren(...rows.map((a) => {
      const tr = document.createElement('tr');
      tr.dataset.key = String(a.activity_id);
      TABLE_COLS[sport].forEach(([f, fmt, num]) => {
        const td = document.createElement('td');
        const v = a[f];
        td.textContent = v === '' || v == null ? '—' : fmt(num && fmt !== String ? Number(v) : v);
        if (num) td.className = 'num';
        tr.append(td);
      });
      return tr;
    }));
  }

  function timeChart(el, ids, rows, series) {
    if (!chartState(el, ids)) return;
    series = series.filter((s) => s.tip || rows.some((r) => Number.isFinite(s.value(r))));
    el.querySelector('.gp-empty')?.remove();
    if (!rows.length || !series.some((s) => !s.tip)) {
      el.querySelector('svg')?.remove();
      el.append(node('div', 'gp-fail gp-empty', 'Garmin has no data for this chart in the selected period.'));
      return;
    }
    if (!series.some((s) => s.side === 'L' && !s.tip)) series = series.map((s) => ({ ...s, side: 'L' }));
    const H = 260;
    const { svg, w } = setup(el, H);
    const y0 = 10, y1 = H - 26;
    const side = (s) => series.filter((x) => x.side === s && !x.tip);
    const scale = (ss) => {
      const vals = rows.flatMap((r) => ss.map((s) => s.value(r))).filter(Number.isFinite);
      const e = d3.extent(vals); if (ss.some((s) => s.bars)) e[0] = 0; const p = (e[1] - e[0]) * 0.15 || 1;
      const sc = d3.scaleLinear([e[0] >= 0 ? Math.max(0, e[0] - p) : e[0] - p, e[1] + p], [y1, y0]).nice();
      if (ss.some((s) => s.invert)) sc.domain(sc.domain().slice().reverse());
      return sc;
    };
    const yL = scale(side('L')), yR = side('R').length ? scale(side('R')) : null;
    const lf = side('L')[0].axisFmt, rf = yR ? side('R')[0].axisFmt : null;
    const lt = yL.ticks(5), rt = yR ? yR.ticks(5) : [];
    const x0 = textW(svg, lt.map(lf)) + 10, x1 = w - (yR ? textW(svg, rt.map(rf)) + 10 : 8);
    const x = d3.scaleUtc(d3.extent(rows, (r) => r.d), [x0 + 4, x1 - 4]);
    yGrid(svg, yL, lt, x0, x1);
    yLabels(svg, yL, lt, lf, x0 - 6, 'end');
    if (yR) yLabels(svg, yR, rt, rf, x1 + 6, 'start');
    const yOf = (s) => (s.side === 'L' ? yL : yR);
    series.filter((s) => !s.tip).forEach((s) => {
      const pts = rows.filter((r) => Number.isFinite(s.value(r))), ys = yOf(s);
      if (s.band) svg.append('path').attr('d', d3.area().x((r) => x(r.d)).y0((r) => ys(s.band(r)[0])).y1((r) => ys(s.band(r)[1])).curve(d3.curveMonotoneX)(pts)).style('fill', s.color).attr('opacity', 0.15);
      if (s.bars) { const bw = Math.max(2, ((x1 - x0) / rows.length) * 0.7); svg.append('g').selectAll('rect').data(pts).join('rect').attr('x', (r) => x(r.d) - bw / 2).attr('width', bw).attr('y', (r) => ys(s.value(r))).attr('height', (r) => ys(0) - ys(s.value(r))).style('fill', s.color).attr('opacity', 0.5); }
      if (s.line !== false) line(svg, pts, (r) => x(r.d), (r) => yOf(s)(s.value(r)), s.color);
      if (s.dots) {
        svg.append('g').selectAll('circle').data(pts).join('circle').attr('cx', (r) => x(r.d)).attr('cy', (r) => yOf(s)(s.value(r)))
          .attr('r', s.faint ? 2 : 2.5).style('fill', s.color).attr('opacity', s.faint ? 0.35 : 1);
      }
    });
    xLabels(svg, x.ticks(Math.max(2, Math.floor((x1 - x0) / 80))), (d) => x(d), fDay, y1, x0, x1, w);
    hover({ el, svg, rows, xOf: (r) => x(r.d), x0, x1, y0, y1, title: (r) => fLong(r.d), series: series.filter((s) => !s.tipHide).map((s) => ({
      name: s.name, color: s.color, value: s.value,
      y: s.tip || (s.line === false && s.faint) ? undefined : (r) => (Number.isFinite(s.value(r)) ? yOf(s)(s.value(r)) : null),
      fmt: (v) => (s.tip ? s.fmt(v) : Number.isFinite(v) ? s.fmt(v) : '—'),
    })) });
  }

  function drawLongTerm(el) {
    if (!chartState(el, ['health_long_stats'])) return;
    const fin = (v) => v != null && Number.isFinite(v);
    const rows = inRange(dash.data('health_long_stats').data.map((r) => ({ ...r, d: parseDay(r.date) })), (r) => r.d);
    if (!rows.length) return;
    const PANELS = [
      { key: 'bb', title: 'Body Battery', h: 150 },
      { key: 'rhr', title: 'Resting HR, 7-day average and 30-day baseline', h: 190 },
      { key: 'dots', title: 'Resting HR by night', h: 120 },
      { key: 'sleep', title: 'Sleep score and 30-day average', h: 200 },
    ];
    const TITLE = 20, GAP = 14, AXIS = 26;
    const H = PANELS.reduce((s, p) => s + TITLE + p.h + GAP, 0) - GAP + AXIS;
    const { svg, w } = setup(el, H);
    let cursor = 0;
    PANELS.forEach((p) => { p.top = cursor + TITLE; p.bottom = p.top + p.h; cursor = p.bottom + GAP; });
    const [pb, pr, pd, ps] = PANELS;
    const yB = d3.scaleLinear([0, 100], [pb.bottom, pb.top]);
    const rVals = rows.flatMap((r) => [r.rhr, r.rhr_lo, r.rhr_hi]).filter(fin);
    const rExt = rVals.length ? d3.extent(rVals) : [40, 60];
    const yR = d3.scaleLinear([rExt[0] - 1, rExt[1] + 1], [pr.bottom, pr.top]).nice();
    const yD = d3.scaleLinear([rExt[0] - 1, rExt[1] + 1], [pd.bottom, pd.top]).nice();
    const yS = d3.scaleLinear([Math.min(35, (d3.min(rows.filter((r) => fin(r.sleep)), (r) => r.sleep) ?? 40) - 2), 100], [ps.bottom, ps.top]);
    const ticks = { bb: yB.ticks(5), rhr: yR.ticks(6), dots: yD.ticks(4), sleep: [40, 50, 60, 70, 80, 90, 100] };
    const x0 = textW(svg, Object.values(ticks).flat().map(f0)) + 10, x1 = w - 8;
    const x = d3.scaleUtc(d3.extent(rows, (r) => r.d), [x0, x1]);
    const step = (x1 - x0) / rows.length;
    const scales = { bb: yB, rhr: yR, dots: yD, sleep: yS };
    PANELS.forEach((p) => {
      svg.append('text').attr('class', 'gp-end').attr('x', x0).attr('y', p.top - 7).style('font-weight', 'var(--cds-font-weight-medium)').text(p.title);
      yGrid(svg, scales[p.key], ticks[p.key], x0, x1);
      yLabels(svg, scales[p.key], ticks[p.key], f0, x0 - 6, 'end');
    });
    const area = (y, lo, hi) => d3.area().defined((r) => fin(r[lo]) && fin(r[hi])).x((r) => x(r.d)).y0((r) => y(r[lo])).y1((r) => y(r[hi]));
    const thin = (y, k, color, wdt, op) => svg.append('path').datum(rows).attr('d', d3.line().defined((r) => fin(r[k])).x((r) => x(r.d)).y((r) => y(r[k])))
      .style('fill', 'none').style('stroke', color).attr('stroke-width', wdt).attr('stroke-linejoin', 'round').attr('stroke-linecap', 'round').attr('opacity', op ?? 1);

    [['bb_high', 'var(--color-ok)'], ['bb_low', 'var(--color-warn)']].forEach(([k, color]) => {
      svg.append('g').selectAll('circle').data(rows.filter((r) => fin(r[k]))).join('circle').attr('cx', (r) => x(r.d)).attr('cy', (r) => yB(r[k])).attr('r', 2.2).style('fill', color).attr('opacity', 0.28);
      thin(yB, k + '_7d', color, 1.6);
    });

    svg.append('path').datum(rows).attr('d', area(yR, 'rhr_lo', 'rhr_hi')).style('fill', 'var(--color-ok)').attr('opacity', 0.28);
    const bw = Math.max(0.6, step * 0.6);
    svg.append('g').selectAll('rect').data(rows.filter((r) => fin(r.rhr))).join('rect').attr('x', (r) => x(r.d) - bw / 2).attr('width', bw)
      .attr('y', (r) => yR(r.rhr)).attr('height', (r) => Math.max(0, pr.bottom - yR(r.rhr))).style('fill', 'var(--color-bad)').attr('opacity', 0.3);
    thin(yR, 'rhr_base', C[0], 1.6);
    thin(yR, 'rhr_7d', 'var(--color-fg)', 1.4);

    svg.append('path').datum(rows).attr('d', area(yD, 'rhr_lo', 'rhr_hi')).style('fill', 'var(--color-ok)').attr('opacity', 0.22);
    thin(yD, 'rhr_base', 'var(--color-ok)', 1, 0.6);
    const dotColor = (r) => (!fin(r.rhr_hi) ? 'var(--color-ok)' : null) || (r.rhr > r.rhr_hi ? 'var(--color-warn)' : r.rhr < r.rhr_lo ? C[0] : 'var(--color-ok)');
    svg.append('g').selectAll('circle').data(rows.filter((r) => fin(r.rhr))).join('circle').attr('cx', (r) => x(r.d)).attr('cy', (r) => yD(r.rhr)).attr('r', 3)
      .style('fill', dotColor).style('stroke', 'var(--color-fg)').attr('stroke-width', 0.6).attr('stroke-opacity', 0.5).attr('fill-opacity', 0.8);

    const yTop = yS.domain()[1], yBot = yS.domain()[0];
    [[80, yTop, 'var(--color-ok)', 'Good'], [40, 80, 'var(--color-warn)', 'Average'], [yBot, 40, 'var(--color-bad)', 'Bad']].forEach(([lo, hi, color, label]) => {
      if (hi <= lo) return;
      svg.append('rect').attr('x', x0).attr('width', x1 - x0).attr('y', yS(hi)).attr('height', yS(lo) - yS(hi)).style('fill', color).attr('opacity', 0.12);
      svg.append('text').attr('class', 'gp-tick').attr('x', x1 - 6).attr('y', yS(hi) + 13).attr('text-anchor', 'end').style('fill', color).text(label);
    });
    svg.append('path').datum(rows).attr('d', area(yS, 'sleep_lo', 'sleep_hi')).style('fill', 'var(--cds-chart-muted)').attr('opacity', 0.35);
    thin(yS, 'sleep', C[1], 1, 0.85);
    thin(yS, 'sleep_30d', C[0], 2.2);

    xLabels(svg, x.ticks(d3.utcMonth.every((x1 - x0) < 500 ? 2 : 1)), (d) => x(d), (d) => (d.getUTCMonth() === 0 ? d3.utcFormat('%Y')(d) : d3.utcFormat('%b')(d)), ps.bottom, x0, x1, w);

    hover({ el, svg, rows, xOf: (r) => x(r.d), x0, x1, y0: pb.top, y1: ps.bottom, title: (r) => fLong(r.d), series: [
      { name: 'Body Battery high', color: 'var(--color-ok)', value: (r) => r.bb_high, y: (r) => (fin(r.bb_high) ? yB(r.bb_high) : null), fmt: (v) => (fin(v) ? f0(v) : '—') },
      { name: 'Body Battery low', color: 'var(--color-warn)', value: (r) => r.bb_low, y: (r) => (fin(r.bb_low) ? yB(r.bb_low) : null), fmt: (v) => (fin(v) ? f0(v) : '—') },
      { name: 'Resting HR', color: 'var(--color-bad)', value: (r) => r.rhr, y: (r) => (fin(r.rhr) ? yD(r.rhr) : null), fmt: (v) => (fin(v) ? f0(v) + ' bpm' : '—') },
      { name: '7-day average', color: 'var(--color-fg)', value: (r) => r.rhr_7d, y: (r) => (fin(r.rhr_7d) ? yR(r.rhr_7d) : null), fmt: (v) => (fin(v) ? f1(v) + ' bpm' : '—') },
      { name: 'Normal range', color: 'var(--color-ok)', value: (r) => r, fmt: (r) => (fin(r.rhr_lo) ? `${f1(r.rhr_lo)}–${f1(r.rhr_hi)} bpm` : '—') },
      { name: 'Sleep score', color: C[1], value: (r) => r.sleep, y: (r) => (fin(r.sleep) ? yS(r.sleep) : null), fmt: (v) => (fin(v) ? f0(v) : 'No data') },
      { name: 'Sleep, 30-day', color: C[0], value: (r) => r.sleep_30d, y: (r) => (fin(r.sleep_30d) ? yS(r.sleep_30d) : null), fmt: (v) => (fin(v) ? f1(v) : '—') },
    ] });
  }

  function drawRunYear(el) {
    if (!chartState(el, ['run_mileage'])) return;
    const rows = inRange(dash.data('run_mileage').data.map((r) => ({ ...r, d: parseDay(r.date) })), (r) => r.d);
    if (!rows.length) return;
    const H = 260;
    const { svg, w } = setup(el, H);
    const y0 = 10, y1 = H - 26;
    const y = d3.scaleLinear([0, d3.max(rows, (r) => Math.max(r.km, r.km_7d)) || 1], [y1, y0]).nice();
    const t = y.ticks(5);
    const x0 = textW(svg, t.map((v) => v + ' km')) + 10, x1 = w - 8;
    const x = d3.scaleUtc([d3.utcHour.offset(rows[0].d, -12), d3.utcHour.offset(rows[rows.length - 1].d, 12)], [x0, x1]);
    yGrid(svg, y, t, x0, x1);
    yLabels(svg, y, t, (v) => v + ' km', x0 - 6, 'end');
    const bw = Math.max(0.8, ((x1 - x0) / rows.length) * 0.55);
    svg.append('g').selectAll('rect').data(rows.filter((r) => r.km > 0)).join('rect')
      .attr('x', (r) => x(r.d) - bw / 2).attr('width', bw).attr('y', (r) => y(r.km)).attr('height', (r) => y1 - y(r.km))
      .style('fill', C[0]).attr('opacity', 0.45);
    line(svg, rows, (r) => x(r.d), (r) => y(r.km_7d), C[0]).attr('stroke-width', 1.6);
    xLabels(svg, x.ticks(d3.utcMonth.every((x1 - x0) < 500 ? 2 : 1)), (d) => x(d), (d) => (d.getUTCMonth() === 0 ? d3.utcFormat('%Y')(d) : d3.utcFormat('%b')(d)), y1, x0, x1, w);
    hover({ el, svg, rows, xOf: (r) => x(r.d), x0, x1, y0, y1, title: (r) => fLong(r.d), series: [
      { name: '7-day total', color: C[0], value: (r) => r.km_7d, y: (r) => y(r.km_7d), fmt: (v) => f1(v) + ' km' },
      { name: 'That day', color: C[0], value: (r) => r.km, fmt: (v) => (v > 0 ? f1(v) + ' km' : 'Rest') },
    ] });
  }

  function drawRunIntensity(el) {
    if (!chartState(el, ['run_zone_weeks'])) return;
    const rows = inRange(dash.data('run_zone_weeks').data.map((r) => ({ ...r, d: parseDay(r.week) })), (r) => r.d, 28);
    if (!rows.length) return;
    const H = 260;
    const { svg, w } = setup(el, H);
    const y0 = 10, y1 = H - 26;
    const y = d3.scaleLinear([0, 100], [y1, y0]);
    const t = [0, 20, 40, 60, 80, 100];
    const x0 = textW(svg, t.map((v) => v + '%')) + 10, x1 = w - 8;
    const x = d3.scaleBand(rows.map((r) => r.week), [x0, x1]).padding(0.18);
    yGrid(svg, y, t, x0, x1);
    yLabels(svg, y, t, (v) => v + '%', x0 - 6, 'end');
    const parts = [['max_pct', 'var(--color-bad)'], ['mid_pct', 'var(--color-warn)'], ['easy_pct', 'var(--color-ok)']];
    const g = svg.append('g');
    rows.forEach((r) => {
      if (!r.total_min) return;
      let base = 0;
      parts.forEach(([k, color]) => {
        const top = base + r[k];
        if (r[k] > 0) g.append('rect').attr('x', x(r.week)).attr('width', x.bandwidth()).attr('y', y(top)).attr('height', Math.max(0, y(base) - y(top))).style('fill', color).attr('opacity', 0.75);
        base = top;
      });
    });
    svg.append('line').attr('x1', x0).attr('x2', x1).attr('y1', y(80)).attr('y2', y(80)).style('stroke', 'var(--cds-chart-reference)').attr('stroke-dasharray', '5 4');
    const cx = (r) => x(r.week) + x.bandwidth() / 2;
    let lastMonth = -1;
    const monthStarts = rows.filter((r) => { const m = r.d.getUTCMonth(); if (m === lastMonth) return false; lastMonth = m; return true; });
    const every = (x1 - x0) < 500 ? 2 : 1;
    xLabels(svg, monthStarts.filter((_, i) => i % every === 0), cx, (r) => (r.d.getUTCMonth() === 0 ? d3.utcFormat('%Y')(r.d) : d3.utcFormat('%b')(r.d)), y1, x0, x1, w);
    hover({ el, svg, rows, xOf: cx, x0, x1, y0, y1, title: (r) => 'Week of ' + fDay(r.d), series: [
      { name: 'Z1–2 easy', color: 'var(--color-ok)', value: (r) => r, fmt: (r) => `${f0(r.easy_pct)}% · ${fMin(r.easy_min)}` },
      { name: 'Z3–4', color: 'var(--color-warn)', value: (r) => r, fmt: (r) => `${f0(r.mid_pct)}% · ${fMin(r.mid_min)}` },
      { name: 'Z5', color: 'var(--color-bad)', value: (r) => r, fmt: (r) => `${f0(r.max_pct)}% · ${fMin(r.max_min)}` },
    ] });
  }

  const INTENSITY = [['Recovery', '#4a9fd8'], ['Easy', '#0f9f86'], ['Moderate', '#2f9e44'], ['Hard', '#d4920a'], ['Very hard', '#dc5129']];
  const ICOL = Object.fromEntries(INTENSITY);
  const ICONS = {
    run: '<circle cx="14" cy="4" r="2" fill="currentColor" stroke="none"/><path d="M6 21l3.5-5.5 3 2.5 1 3.5M9.5 15.5l1.5-6 3.5 2.5 3.5 1M11 9.5L8 10.5 6.5 13"/>',
    bike: '<circle cx="5.5" cy="17" r="3.5"/><circle cx="18.5" cy="17" r="3.5"/><path d="M5.5 17L9 10h6.5l3 7M9 10l3.5 7H5.5M14 6h2.5l-1 4"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" fill="currentColor" stroke="none"/>',
    heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill="currentColor" stroke="none"/>',
    bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z" fill="currentColor" stroke="none"/>',
    sun: '<path d="M3 18h18M6 18a6 6 0 0 1 12 0M12 4v3M4.9 8.9l2.1 2.1M19.1 8.9 17 11"/>',
  };
  function icon(kind, color) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'gp-ico'); s.setAttribute('aria-hidden', 'true');
    s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '2'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
    s.innerHTML = ICONS[kind];
    if (color) s.style.color = color;
    return s;
  }
  function node(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  const fDur = (m) => { const v = Math.round(m); const hh = Math.floor(v / 60), mm = v % 60; return hh ? `${hh}h${String(mm).padStart(2, '0')}m` : `${mm}m`; };
  const fIso = d3.utcFormat('%Y-%m-%d');
  const fCalDay = d3.utcFormat('%a %-d %b');


  function calSession(s) {
    const c = node('div', 'gp-wk');
    c.style.setProperty('--ic', ICOL[s.intensity] || 'var(--cds-chart-muted)');
    const head = node('div', 'gp-wk-head');
    const top = node('span', 'gp-wk-top'); top.append(icon(s.sport === 'run' ? 'run' : 'bike'), node('span', null, fDur(s.duration_min)));
    head.append(top, node('span', null, (s.distance_km >= 10 ? f0(s.distance_km) : f1(s.distance_km)) + ' km'));
    const body = node('div', 'gp-wk-body');
    if (Number.isFinite(s.avg_hr) && s.avg_hr > 0) body.append(node('div', 'gp-wk-hr', f0(s.avg_hr) + ' bpm'));
    if (s.sport === 'run' && s.avg_pace) body.append(node('div', null, s.avg_pace + ' /km'));
    if (s.sport === 'bike' && s.avg_power_w) body.append(node('div', null, f0(s.avg_power_w) + ' W'));
    body.append(node('div', 'gp-wk-int', `${s.intensity} · ${f2(s.intensity_score)}`));
    const zb = node('div', 'gp-wk-zones');
    [s.z1_pct, s.z2_pct, s.z3_pct, s.z4_pct, s.z5_pct].forEach((p, i) => { if (p > 0) { const seg = node('span'); seg.style.width = p + '%'; seg.style.background = INTENSITY[i][1]; zb.append(seg); } });
    body.append(zb, node('div', 'gp-wk-name', s.name));
    const tag = [s.sport === 'bike' ? (s.type === 'indoor' ? 'Indoor' : 'Outdoor') : null, 'Load ' + f0(s.load)].filter(Boolean).join(' · ');
    body.append(node('div', 'gp-wk-tag', tag));
    c.append(head, body);
    return c;
  }

  function calDay(d, info, sessions, isToday) {
    const cell = node('div', 'gp-cal-day');
    cell.append(node('div', 'gp-cal-date' + (isToday ? ' today' : ''), fCalDay(d) + (isToday ? ' · today' : '')));
    const st = node('div', 'gp-cal-stats');
    if (info) {
      if (info.sleep_h != null) { const a = node('div'); a.append(icon('moon', 'var(--color-fg-muted)'), node('span', null, fDur(info.sleep_h * 60))); if (info.sleep_score != null) a.append(node('b', null, f0(info.sleep_score))); st.append(a); }
      const b = node('div'); if (info.weight_kg != null) b.append(node('span', 'muted', f1(info.weight_kg) + ' kg'));
      if (info.rhr != null) b.append(icon('heart', 'var(--color-bad)'), node('span', null, f0(info.rhr)));
      if (b.childNodes.length) st.append(b);
      if (info.bb_high != null) { const c = node('div'); c.append(icon('bolt', 'var(--color-ok)'), node('span', null, f0(info.bb_high)), node('span', 'muted', '/'), node('span', null, f0(info.bb_low))); st.append(c); }
    }
    cell.append(st);
    sessions.forEach((s) => cell.append(calSession(s)));
    return cell;
  }

  function calWeek(w) {
    const box = node('div', 'gp-cal-sum');
    const ws = parseDay(w.week);
    const head = node('div', 'gp-cal-wkno'); head.append(node('b', null, 'Week ' + w.iso_week), node('span', null, fDay(ws) + ' – ' + fDay(d3.utcDay.offset(ws, 6))));
    const kv = node('div', 'gp-cal-kv');
    const val = (v, fmt) => (v == null || !Number.isFinite(v) ? '—' : fmt(v));
    [['Total', fDur(w.time_min)], ['Load', f0(w.load)], ['Distance', f1(w.distance_km) + ' km'], ['Climb', f0(w.elevation_m) + ' m'],
      ['Fitness', val(w.ctl, f0)], ['Fatigue', val(w.atl, f0)], ['Form', val(w.tsb, f0)], ['Ramp', val(w.ramp, (v) => (v > 0 ? '+' : '') + f1(v))]].forEach(([k, v]) => {
      const b = node('b', null, v);
      if (k === 'Form' && w.tsb != null) b.style.color = statusColor[statusOf.tsb(w.tsb)];
      kv.append(node('span', null, k), b);
    });
    box.append(head, kv);
    [['run', w.run_min, w.run_km, w.run_load], ['bike', w.bike_min, w.bike_km, w.bike_load]].forEach(([sp, m, km, ld]) => {
      if (!m) return;
      const r = node('div', 'gp-cal-sport');
      r.append(icon(sp, 'var(--color-fg-muted)'), node('span', null, fDur(m)), node('span', null, f1(km) + ' km'), node('span', null, 'Load ' + f0(ld)));
      box.append(r);
    });
    if (!w.sessions) box.append(node('div', 'gp-cal-empty', 'No sessions'));
    return box;
  }

  const fMonth = d3.utcFormat('%B %Y');
  function calMonth() {
    const md = dash.data('calendar_months');
    const months = md.status === 'ok' ? md.data : [];
    const want = dash.params().cal_month || '';
    return { months, month: months.some((m) => m.month === want) ? want : '' };
  }
  dash.draw('cal-month', (sel) => {
    const { months, month } = calMonth();
    sel.replaceChildren(new Option('Latest weeks', ''), ...months.map((m) => new Option(fMonth(parseDay(m.month + '-01')), m.month)));
    sel.value = month;
    sel.onchange = () => dash.setParams({ cal_month: sel.value || null });
  });
  dash.draw('cal-mtot', (el) => {
    const { months, month } = calMonth();
    const row = months.find((m) => m.month === month);
    el.replaceChildren();
    if (!row) return;
    const mk = (field) => { const s = node('span', null, fN(row[field])); s.dataset.source = 'calendar_months'; s.dataset.field = field; s.dataset.where = 'month=' + row.month; return s; };
    el.append(node('b', null, fMonth(parseDay(row.month + '-01'))), ' · ', mk('sessions'), ' sessions · ', mk('time_h'), ' h · ', mk('distance_km'), ' km (run ', mk('run_km'), ', bike ', mk('bike_km'), ') · load ', mk('load'));
  });

  function drawCalendar(root) {
    const { month } = calMonth();
    const ids = ['calendar_sessions', 'calendar_weeks', 'calendar_days'];
    const sts = ids.map((id) => dash.data(id).status);
    if (!sts.every((s) => s === 'ok')) {
      root.replaceChildren();
      if (sts.some((s) => s === 'error' || s === 'missing' || s === 'declined')) {
        root.classList.remove('dash-skeleton');
        const f = node('div', 'gp-fail'); f.append(node('i'), 'Failed to load'); root.append(f);
      } else root.classList.add('dash-skeleton');
      return;
    }
    root.classList.remove('dash-skeleton');
    const sessions = dash.data('calendar_sessions').data, weeks = dash.data('calendar_weeks').data, days = dash.data('calendar_days').data;
    const byDay = d3.group(sessions, (s) => s.date);
    const info = new Map(days.map((d) => [d.date, d]));
    const today = fIso(new Date());
    let shown;
    if (month) {
      const mStart = parseDay(month + '-01'), mEnd = d3.utcDay.offset(d3.utcMonth.offset(mStart, 1), -1);
      shown = weeks.filter((w) => { const ws = parseDay(w.week); return ws <= mEnd && d3.utcDay.offset(ws, 6) >= mStart; });
    } else {
      shown = weeks.slice(-Math.max(1, Math.ceil(RANGE_DAYS[rangeKey()] / 7)));
    }
    root.replaceChildren(...shown.reverse().map((w) => {
      const row = node('div', 'gp-cal-week'); row.id = 'week-' + w.week;
      row.append(calWeek(w));
      const ws = parseDay(w.week);
      for (let i = 0; i < 7; i++) {
        const d = d3.utcDay.offset(ws, i), key = fIso(d);
        const cell = calDay(d, info.get(key), (byDay.get(key) || []).slice().sort((a, b) => a.activity_id.localeCompare(b.activity_id)), key === today);
        if (month && key.slice(0, 7) !== month) cell.classList.add('out');
        row.append(cell);
      }
      return row;
    }));
  }

  const ZCOLORS = { run: INTENSITY.map((x) => x[1]), bike: ['#8a96a3', '#4a9fd8', '#0f9f86', '#2f9e44', '#d4920a', '#e2722a', '#dc5129'] };
  function drawZoneList(el, sport) {
    const zc = dash.data('zones_live'), ac = dash.data('activities');
    if (zc.status !== 'ok' || ac.status !== 'ok') {
      el.replaceChildren();
      const bad = [zc.status, ac.status].some((s) => s === 'error' || s === 'missing' || s === 'declined');
      el.classList.toggle('dash-skeleton', !bad);
      if (bad) { const f = node('div', 'gp-fail'); f.append(node('i'), 'Failed to load'); el.append(f); }
      return;
    }
    el.classList.remove('dash-skeleton');
    const zones = zc.data.filter((z) => z.sport === sport);
    const acts = inRange(ac.data.filter((a) => a.sport === sport), (a) => parseDay(String(a.date).slice(0, 10)), 1);
    const col = sport === 'run' ? 'z' : 'p';
    const mins = zones.map((_, i) => acts.reduce((s, a) => s + (Number(a[col + (i + 1) + '_min']) || 0), 0));
    const total = mins.reduce((s, v) => s + v, 0);
    const maxM = Math.max(1, ...mins);
    el.replaceChildren(...zones.map((z, i) => {
      const r = node('div', 'gp-zrow');
      const sw = node('span', 'gp-zsw'); sw.style.background = ZCOLORS[sport][i];
      const nm = node('div', 'gp-zname'); nm.append(node('b', null, z.zone + ' '), document.createTextNode(z.name));
      const rg = node('div', 'gp-zrange');
      rg.append(document.createTextNode(z.high === '' || z.high == null ? `${z.low}+ ${z.unit}` : `${z.low}–${z.high} ${z.unit}`));
      if (z.pct_low !== '' && z.pct_low != null) rg.append(node('span', null, z.pct_high === '' || z.pct_high == null ? `  ·  >${Number(z.pct_low) - 1}%` : `  ·  ${z.pct_low}–${z.pct_high}%`));
      const bar = node('div', 'gp-zbar'); const fill = node('span'); fill.style.width = (mins[i] / maxM) * 100 + '%'; fill.style.background = ZCOLORS[sport][i]; bar.append(fill);
      const tm = node('div', 'gp-ztime'); tm.append(node('b', null, mins[i] ? fDur(mins[i]) : '0m'), node('span', null, ' · ' + (total ? f0((mins[i] / total) * 100) : 0) + '%'));
      r.append(sw, nm, rg, bar, tm);
      return r;
    }), node('div', 'gp-ztotal', total ? `${fDur(total)} in zones across ${acts.length} ${sport === 'run' ? 'runs' : 'rides'}` : `No ${sport === 'run' ? 'runs' : 'rides'} with zone data in this period`));
  }

  function drawRamp(el) {
    if (!chartState(el, ['ramp'])) return;
    const rows = inRange(dash.data('ramp').data.map((r) => ({ ...r, d: parseDay(r.date) })), (r) => r.d);
    if (!rows.length) return;
    const H = 200;
    const { svg, w } = setup(el, H);
    const y0 = 10, y1 = H - 26;
    const ext = d3.extent(rows, (r) => r.ramp);
    const m = Math.max(Math.abs(ext[0]), Math.abs(ext[1]), 2);
    const y = d3.scaleLinear([-m, m], [y1, y0]).nice();
    const t = y.ticks(5);
    const fS = (v) => (v > 0 ? '+' : '') + f0(v);
    const x0 = textW(svg, t.map(fS)) + 10, x1 = w - 8;
    const x = d3.scaleUtc(d3.extent(rows, (r) => r.d), [x0, x1]);
    yGrid(svg, y, t, x0, x1);
    yLabels(svg, y, t, fS, x0 - 6, 'end');
    const defs = svg.append('defs');
    defs.append('clipPath').attr('id', el.id + '-up').append('rect').attr('x', x0).attr('y', y0).attr('width', x1 - x0).attr('height', Math.max(0, y(0) - y0));
    defs.append('clipPath').attr('id', el.id + '-dn').append('rect').attr('x', x0).attr('y', y(0)).attr('width', x1 - x0).attr('height', Math.max(0, y1 - y(0)));
    const area = d3.area().curve(d3.curveStepAfter).x((r) => x(r.d)).y0(y(0)).y1((r) => y(r.ramp));
    const ln = d3.line().curve(d3.curveStepAfter).x((r) => x(r.d)).y((r) => y(r.ramp));
    [['up', 'var(--color-ok)'], ['dn', '#4a9fd8']].forEach(([k, color]) => {
      const g = svg.append('g').attr('clip-path', `url(#${el.id}-${k})`);
      g.append('path').datum(rows).attr('d', area).style('fill', color).attr('opacity', 0.22);
      g.append('path').datum(rows).attr('d', ln).style('fill', 'none').style('stroke', color).attr('stroke-width', 1.5).attr('stroke-linejoin', 'round');
    });
    svg.append('line').attr('x1', x0).attr('x2', x1).attr('y1', y(0)).attr('y2', y(0)).style('stroke', 'var(--cds-chart-axis)');
    xLabels(svg, x.ticks(Math.max(2, Math.floor((x1 - x0) / 80))), (d) => x(d), fDay, y1, x0, x1, w);
    hover({ el, svg, rows, xOf: (r) => x(r.d), x0, x1, y0, y1, title: (r) => fLong(r.d), series: [
      { name: 'Ramp', color: 'var(--color-ok)', value: (r) => r.ramp, y: (r) => y(r.ramp), fmt: (v) => (v > 0 ? '+' : '') + f1(v) },
      { name: 'Fitness (CTL)', color: C[0], value: (r) => r.ctl, fmt: f1 },
    ] });
  }


  function syncReadiness() {
    const T = dash.data('training_today'), R = dash.data('recovery_today');
    const plan = T.status === 'ok' && T.data.length ? T.data[0].plan : null;
    const rec = R.status === 'ok' && R.data.length ? R.data[0].status : null;
    const COL = { green: 'var(--color-ok)', amber: 'var(--color-warn)', red: 'var(--color-bad)' };
    document.querySelectorAll('#gp [data-plan]').forEach((el) => { el.hidden = el.dataset.plan !== plan; });
    document.querySelectorAll('#gp [data-rec]').forEach((el) => { el.hidden = el.dataset.rec !== rec; });
    document.querySelectorAll('#gp .gp-hero').forEach((c) => c.style.setProperty('--gp-ready', rec ? COL[rec] : ''));
    document.querySelectorAll('#gp .gp-adv-head, #gp .gp-train-name').forEach((m) => m.classList.toggle('dash-skeleton', T.status === 'loading' || R.status === 'loading'));
    document.querySelectorAll('#gp .gp-advice').forEach((c) => ['quality', 'easy', 'recovery', 'rest'].forEach((p) => c.classList.toggle('gp-adv-' + p, p === plan)));
    document.querySelectorAll('#gp [data-c]:not(.gp-sw):not(.gp-spark)').forEach((el) => {
      const c = C[Number(el.dataset.c) % C.length];
      if (el.matches('i, .gp-vdot')) el.style.background = c; else el.style.setProperty('--gp-c', c);
    });
  }

  const WH_REC = { green: '--wh-green', amber: '--wh-amber', red: '--wh-red' };
  const whZone = (v) => (v > 1.5 ? 'Risk' : v > 1.3 ? 'Caution' : v >= 0.8 ? 'Optimal' : 'Recovery');
  const WH_ZONE = { Recovery: '--wh-strain', Optimal: '--wh-strain', Caution: '--wh-amber', Risk: '--wh-red' };
  const whSeen = new WeakSet();
  dash.draw('wh-ring', (el) => {
    const k = el.dataset.k;
    const tv = k === 'bb' || k === 'stress';
    const d = dash.data(k === 'hrv' ? 'hrv_today' : tv ? 'today_values' : 'recovery_today');
    const r = d.status !== 'ok' ? null : tv ? d.data.find((x) => x.metric === (k === 'bb' ? 'bb_high' : 'stress')) || null : d.data[0] || null;
    const val = !r ? null : k === 'sleep' ? r.sleep : k === 'recovery' ? r.recovery_pct : tv ? r.value : k === 'hrv' ? r.hrv : r.acwr;
    const frac = val == null || !Number.isFinite(Number(val)) ? 0 : Math.max(0, Math.min(1, k === 'strain' ? val / 2 : k === 'hrv' ? val / 120 : val / 100));
    const stressVar = (v) => (v <= 25 ? '--wh-calm' : v <= 50 ? '--wh-amber' : v <= 75 ? '--wh-orange' : '--wh-red');
    const color = !r ? 'var(--wh-track)' : k === 'sleep' ? 'var(--wh-sleep)' : k === 'recovery' ? `var(${WH_REC[r.status] || '--wh-green'})` : k === 'bb' ? 'var(--wh-bb)' : k === 'stress' ? `var(${stressVar(val)})` : k === 'hrv' ? `var(${WH_REC[r.status] || '--wh-green'})` : `var(${WH_ZONE[whZone(val)]})`;
    const size = 200, sw = k === 'recovery' ? 13 : 11, rad = size / 2 - sw / 2 - 4;
    let svg = d3.select(el).select('svg');
    if (svg.empty()) svg = d3.select(el).append('svg');
    svg.attr('viewBox', `0 0 ${size} ${size}`).attr('role', 'img')
      .attr('aria-label', { sleep: 'Sleep score', recovery: 'Readiness', strain: 'Load ratio', bb: 'Body Battery peak', stress: 'Average stress', hrv: 'HRV' }[k] + (val == null ? ': no data' : ': ' + val + (k === 'strain' ? ' of 2.0' : k === 'hrv' ? ' ms' : ' of 100')));
    svg.selectAll('*').remove();
    const g = svg.append('g').attr('transform', `translate(${size / 2},${size / 2})`);
    const arc = d3.arc().innerRadius(rad - sw / 2).outerRadius(rad + sw / 2).cornerRadius(sw / 2).startAngle(0);
    g.append('path').attr('d', arc.endAngle(2 * Math.PI)()).style('fill', 'var(--wh-track)');
    if (!r || frac <= 0) return;
    const end = 2 * Math.PI * Math.min(0.999, frac);
    const p = g.append('path').style('fill', color).style('filter', `drop-shadow(0 0 6px ${color})`);
    const animate = !whSeen.has(el) && window.matchMedia('(prefers-reduced-motion: no-preference)').matches;
    whSeen.add(el);
    if (animate) p.transition().duration(900).ease(d3.easeCubicOut).attrTween('d', () => (t) => arc.endAngle(end * t)());
    else p.attr('d', arc.endAngle(end)());
  });
  function syncRings() {
    const R = dash.data('recovery_today');
    const r = R.status === 'ok' && R.data.length ? R.data[0] : null;
    const zone = r && Number.isFinite(r.acwr) ? whZone(r.acwr) : null;
    document.querySelectorAll('#gp [data-zone]').forEach((el) => { el.hidden = el.dataset.zone !== zone; });
    document.querySelectorAll('#gp .gp-wh').forEach((c) => c.style.setProperty('--wh-rec', r && WH_REC[r.status] ? `var(${WH_REC[r.status]})` : ''));
  }


  dash.draw('te-scale', (el) => {
    const d = dash.data('training_today');
    const t = d.status === 'ok' && d.data.length ? d.data[0] : null;
    const h = 46;
    const { svg, w } = setup(el, h);
    svg.attr('role', 'img').attr('aria-label', t ? `Target Training Effect ${t.te_lo} to ${t.te_hi} on a scale of 0 to 5` : 'No suggestion');
    const pad = 8, x = d3.scaleLinear([0, 5], [pad, w - pad]), y = 12;
    svg.append('line').attr('x1', x(0)).attr('x2', x(5)).attr('y1', y).attr('y2', y).style('stroke', 'var(--cds-chart-grid)').style('stroke-width', 8).style('stroke-linecap', 'round');
    d3.range(1, 5).forEach((k) => svg.append('line').attr('x1', x(k)).attr('x2', x(k)).attr('y1', y - 6).attr('y2', y + 6).style('stroke', 'var(--cds-chart-axis)'));
    if (t) svg.append('line').attr('x1', x(t.te_lo) + 4).attr('x2', x(t.te_hi) - 4).attr('y1', y).attr('y2', y).style('stroke', 'var(--color-ok)').style('stroke-width', 10).style('stroke-linecap', 'round');
    d3.range(0, 6).forEach((k) => svg.append('text').attr('class', 'gp-tick').attr('x', x(k)).attr('y', h - 4).attr('text-anchor', k === 0 ? 'start' : k === 5 ? 'end' : 'middle').text(k));
  });

  const TREND = { up: '↑ rising', down: '↓ falling', flat: '→ stable' };
  dash.draw('trend', (el) => {
    const d = dash.data('today_values');
    const r = d.status === 'ok' ? d.data.find((x) => x.metric === el.dataset.k) : null;
    el.textContent = r && r.trend ? TREND[r.trend] : '';
  });
  dash.draw('stress-word', (el) => {
    const d = dash.data('today_values');
    const r = d.status === 'ok' ? d.data.find((x) => x.metric === 'stress') : null;
    const v = r ? r.value : null;
    el.textContent = v == null ? '' : v <= 25 ? 'resting' : v <= 50 ? 'low' : v <= 75 ? 'medium' : 'high';
  });
  dash.draw('spark', (el) => {
    const d = dash.data('daily_metrics');
    const k = el.dataset.k, color = C[Number(el.dataset.c) % C.length];
    const h = 44;
    const { svg, w } = setup(el, h);
    if (d.status !== 'ok') return;
    const rows = d.data.filter((r) => r[k] != null && Number.isFinite(r[k])).map((r) => ({ d: parseDay(r.date), v: r[k] }));
    if (!rows.length) return;
    const end = rows[rows.length - 1].d, start = d3.utcDay.offset(end, -29);
    const pts = rows.filter((r) => r.d >= start);
    const x = d3.scaleUtc([start, end], [3, w - 3]);
    const ext = d3.extent(pts, (r) => r.v), padv = (ext[1] - ext[0]) * 0.15 || 1;
    const y = d3.scaleLinear([ext[0] - padv, ext[1] + padv], [h - 3, 3]);
    svg.attr('role', 'img').attr('aria-label', 'Last 30 days, from ' + f1(d3.min(pts, (r) => r.v)) + ' to ' + f1(d3.max(pts, (r) => r.v)));
    svg.append('path').datum(pts).attr('d', d3.area().x((r) => x(r.d)).y0(h).y1((r) => y(r.v))).style('fill', color).style('opacity', 0.1);
    svg.append('path').datum(pts).attr('d', d3.line().x((r) => x(r.d)).y((r) => y(r.v))).style('fill', 'none').style('stroke', color).style('stroke-width', 2);
  });

  const fMonthShort = (d) => (d.getUTCMonth() === 0 ? d3.utcFormat('%Y')(d) : d3.utcFormat('%b')(d));
  function drawSportMix(el) {
    if (!chartState(el, ['sportmix'])) return;
    const rows = inRange(dash.data('sportmix').data.map((r) => ({ ...r, d: parseDay(r.month + '-01') })), (r) => r.d, 62);
    if (!rows.length) return;
    const H = 260;
    const { svg, w } = setup(el, H);
    const y0 = 10, y1 = H - 26;
    const K = [['run_h', C[0], 'Run'], ['bike_h', C[2], 'Bike'], ['swim_h', C[1], 'Swim'], ['other_h', C[3], 'Other']];
    const y = d3.scaleLinear([0, d3.max(rows, (r) => r.total_h) || 1], [y1, y0]).nice();
    const t = y.ticks(5);
    const x0 = textW(svg, t.map((v) => v + ' h')) + 10, x1 = w - 8;
    const x = d3.scaleBand(rows.map((r) => r.month), [x0, x1]).padding(0.25);
    yGrid(svg, y, t, x0, x1);
    yLabels(svg, y, t, (v) => v + ' h', x0 - 6, 'end');
    const bw = Math.min(40, x.bandwidth()), bx = (r) => x(r.month) + (x.bandwidth() - bw) / 2;
    rows.forEach((r) => {
      let base = 0;
      K.forEach(([k, color], i) => {
        const v = r[k] || 0;
        if (v > 0) svg.append('rect').attr('x', bx(r)).attr('width', bw).attr('y', y(base + v)).attr('height', Math.max(0, y(base) - y(base + v) - 1))
          .attr('rx', i === K.length - 1 || !K.slice(i + 1).some(([kk]) => r[kk] > 0) ? Math.min(4, bw / 2) : 0).style('fill', color);
        base += v;
      });
    });
    const cx = (r) => x(r.month) + x.bandwidth() / 2;
    xLabels(svg, everyK(rows, x1 - x0, 40), cx, (r) => fMonthShort(r.d), y1, x0, x1, w);
    hover({ el, svg, rows, xOf: cx, x0, x1, y0, y1, title: (r) => d3.utcFormat('%B %Y')(r.d), series: [
      ...K.map(([k, color, name]) => ({ name, color, value: (r) => r[k], fmt: (v) => f1(v) + ' h' })),
      { name: 'Total', color: 'var(--color-fg)', value: (r) => r.total_h, fmt: (v) => f1(v) + ' h' },
    ] });
  }

  function drawSleepTiming(el) {
    if (!chartState(el, ['sleep_timing'])) return;
    const rows = inRange(dash.data('sleep_timing').data.map((r) => ({ ...r, d: parseDay(r.date) })), (r) => r.d);
    if (!rows.length) return;
    const H = 260;
    const { svg, w } = setup(el, H);
    const y0 = 10, y1 = H - 26;
    const lo = d3.min(rows, (r) => Math.min(r.bed, r.bed_7d)), hi = d3.max(rows, (r) => Math.max(r.wake, r.wake_7d));
    const start = Math.floor((lo - 30) / 60) * 60, end = Math.ceil((hi + 30) / 60) * 60;
    const y = d3.scaleLinear([start, end], [y0, y1]);
    const ticks = d3.range(start, end + 1, end - start > 720 ? 180 : 120);
    const clock = (v) => { const m = (((v + 18 * 60) % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
    const x0 = textW(svg, ticks.map(clock)) + 10, x1 = w - 8;
    const x = d3.scaleBand(rows.map((r) => r.date), [x0, x1]).padding(0.3);
    yGrid(svg, y, ticks, x0, x1);
    yLabels(svg, y, ticks, clock, x0 - 6, 'end');
    const bw = Math.min(16, x.bandwidth()), bx = (r) => x(r.date) + (x.bandwidth() - bw) / 2;
    svg.append('g').selectAll('rect').data(rows).join('rect').attr('x', bx).attr('width', bw).attr('y', (r) => y(r.bed)).attr('height', (r) => Math.max(1, y(r.wake) - y(r.bed)))
      .attr('rx', Math.min(3, bw / 2)).style('fill', C[1]).attr('opacity', 0.75);
    const cx = (r) => x(r.date) + x.bandwidth() / 2;
    ['bed_7d', 'wake_7d'].forEach((k) => line(svg, rows, cx, (r) => y(r[k]), 'var(--color-fg)', true).attr('stroke-width', 1.4).attr('opacity', 0.7));
    xLabels(svg, everyK(rows, x1 - x0), cx, (r) => fDay(r.d), y1, x0, x1, w);
    hover({ el, svg, rows, xOf: cx, x0, x1, y0, y1, title: (r) => 'Night to ' + fDay(r.d), series: [
      { name: 'Asleep', color: C[1], value: (r) => r.bed_time, fmt: String },
      { name: 'Woke', color: C[1], value: (r) => r.wake_time, fmt: String },
      { name: 'Time in bed', color: 'var(--color-fg)', value: (r) => r.wake - r.bed, fmt: fDur },
      { name: '7-day bedtime', color: 'var(--color-fg)', value: (r) => clock(r.bed_7d), fmt: String },
    ] });
  }

  function drawPowerCurve(el) {
    if (!chartState(el, ['power_curve'])) return;
    const rows = dash.data('power_curve').data.filter((r) => r.recent_w != null || r.previous_w != null);
    if (!rows.length) { el.querySelector('svg')?.remove(); return; }
    const H = 260;
    const { svg, w } = setup(el, H);
    const y0 = 18, y1 = H - 26;
    const vals = rows.flatMap((r) => [r.recent_w, r.previous_w]).filter((v) => v != null);
    const y = d3.scaleLinear([0, d3.max(vals) * 1.08], [y1, y0]).nice();
    const t = y.ticks(5);
    const x0 = textW(svg, t.map((v) => v + ' W')) + 10, x1 = w - 8;
    const x = d3.scaleLog([5, 3600], [x0 + 16, x1 - 16]);
    yGrid(svg, y, t, x0, x1);
    yLabels(svg, y, t, (v) => v + ' W', x0 - 6, 'end');
    const px = (r) => x(r.seconds);
    line(svg, rows, px, (r) => (r.previous_w != null ? y(r.previous_w) : null), 'var(--cds-chart-muted)', true);
    line(svg, rows, px, (r) => (r.recent_w != null ? y(r.recent_w) : null), C[0]);
    svg.append('g').selectAll('circle').data(rows.filter((r) => r.recent_w != null)).join('circle').attr('cx', px).attr('cy', (r) => y(r.recent_w)).attr('r', 3.5).style('fill', C[0]);
    if (x1 - x0 > 380) svg.append('g').selectAll('text').data(rows.filter((r) => r.recent_w != null)).join('text').attr('class', 'gp-end')
      .attr('x', px).attr('y', (r) => y(r.recent_w) - 8).attr('text-anchor', 'middle').text((r) => f0(r.recent_w));
    xLabels(svg, rows, px, (r) => r.duration, y1, x0, x1, w);
    hover({ el, svg, rows, xOf: px, x0, x1, y0, y1, title: (r) => 'Best ' + r.duration, series: [
      { name: 'Last 90 days', color: C[0], value: (r) => r.recent_w, y: (r) => (r.recent_w != null ? y(r.recent_w) : null), fmt: (v) => (v == null ? '—' : f0(v) + ' W') },
      { name: 'Previous 90 days', color: 'var(--cds-chart-muted)', value: (r) => r.previous_w, y: (r) => (r.previous_w != null ? y(r.previous_w) : null), fmt: (v) => (v == null ? '—' : f0(v) + ' W') },
    ] });
  }

  function syncLast7() {
    const d = dash.data('last7');
    document.querySelectorAll('#ov-last7 [data-delta]').forEach((el) => {
      const r = d.status === 'ok' ? d.data.find((x) => x.metric === el.dataset.delta) : null;
      el.classList.toggle('up', !!r && r.change_pct > 0);
      el.classList.toggle('down', !!r && r.change_pct < 0);
    });
  }

  function drawConsistency(el) {
    if (!chartState(el, ['consistency'])) return;
    const all = dash.data('consistency').data.map((r) => ({ ...r, d: parseDay(r.date) }));
    const rows = inRange(all, (r) => r.d, 28);
    if (!rows.length) return;
    const first = d3.utcMonday.floor(rows[0].d), last = rows[rows.length - 1].d;
    const nW = d3.utcMonday.count(first, last) + 1;
    const lab = 30, top = 16, gap = 3;
    const cell = Math.max(9, Math.min(18, Math.floor((Math.max(260, el.clientWidth) - lab) / nW) - gap));
    const W = lab + nW * (cell + gap), H = top + 7 * (cell + gap);
    let svg = d3.select(el).select('svg');
    if (svg.empty()) svg = d3.select(el).insert('svg', ':first-child');
    svg.attr('width', W).attr('height', H).attr('viewBox', `0 0 ${W} ${H}`).style('max-width', 'none');
    svg.selectAll('*').remove();
    const level = (m) => (m <= 0 ? 0 : m < 30 ? 1 : m < 60 ? 2 : m < 90 ? 3 : 4);
    const OP = [0, 0.3, 0.55, 0.8, 1];
    ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'].forEach((t, i) => t && svg.append('text').attr('class', 'gp-tick').attr('x', 0).attr('y', top + i * (cell + gap) + cell / 2).attr('dy', '0.32em').text(t));
    let lastM = -1, lastX = -Infinity;
    for (let w = 0; w < nW; w++) {
      const ws = d3.utcDay.offset(first, w * 7), px = lab + w * (cell + gap), txt = fMonthShort(ws);
      if (ws.getUTCMonth() === lastM) continue;
      lastM = ws.getUTCMonth();
      const tw = textW(svg, [txt]);
      if (px < lastX + 6 || px + tw > W) continue;
      svg.append('text').attr('class', 'gp-tick').attr('x', px).attr('y', 10).text(txt);
      lastX = px + tw;
    }
    const g = svg.append('g');
    rows.forEach((r) => {
      const wk = d3.utcMonday.count(first, d3.utcMonday.floor(r.d)), dow = (r.d.getUTCDay() + 6) % 7, lv = level(r.minutes);
      const rect = g.append('rect').attr('x', lab + wk * (cell + gap)).attr('y', top + dow * (cell + gap)).attr('width', cell).attr('height', cell).attr('rx', 2)
        .style('fill', lv ? 'var(--color-ok)' : 'transparent').attr('fill-opacity', OP[lv]).style('stroke', 'var(--color-border-line)').attr('stroke-width', lv ? 0 : 1);
      rect.datum(r);
    });
    let tip = el.querySelector('.gp-tip');
    if (!tip) { tip = node('div', 'gp-tip'); tip.hidden = true; el.append(tip); }
    g.selectAll('rect').on('pointerenter', (ev, r) => {
      tip.replaceChildren(node('div', 'gp-tip-date', fLong(r.d)), node('div', null, r.minutes ? fDur(r.minutes) + ' of training' : 'Rest day'));
      tip.hidden = false;
      const b = ev.target.getBoundingClientRect(), p = el.getBoundingClientRect();
      tip.style.left = Math.max(0, Math.min(b.left - p.left + el.scrollLeft + 14, el.clientWidth - tip.offsetWidth)) + 'px';
      tip.style.top = Math.max(0, b.top - p.top - 4) + 'px';
    }).on('pointerleave', () => { tip.hidden = true; });
  }

  function drawRecords() {
    const el = document.getElementById('records'); if (!el) return;
    const d = dash.data('records');
    if (d.status !== 'ok') { el.replaceChildren(); el.classList.toggle('dash-skeleton', d.status === 'loading'); return; }
    el.classList.remove('dash-skeleton');
    el.replaceChildren(...d.data.map((r) => {
      const c = node('div', 'gp-rec');
      const v = node('div', 'gp-rec-value', r.value_text);
      v.dataset.source = 'records'; v.dataset.field = 'value_text'; v.dataset.where = 'record=' + encodeURIComponent(r.record);
      c.append(node('div', 'gp-rec-label', r.record), v, node('div', 'gp-rec-meta', r.record.startsWith('Biggest') ? r.name : fDay(parseDay(r.date)) + ' · ' + r.name));
      return c;
    }));
  }

  function drawBestTable() {
    const t = document.getElementById('t-best'); if (!t) return;
    const d = dash.data('best_all'), tb = t.tBodies[0];
    if (d.status !== 'ok') { tb.replaceChildren(); return; }
    tb.replaceChildren(...d.data.map((r) => {
      const tr = document.createElement('tr'); tr.dataset.key = r.distance;
      [[r.distance], [r.time, 1], [r.pace, 1], [fDay(parseDay(r.date))], [r.name]].forEach(([v, num]) => { const td = node('td', num ? 'num' : null, v); tr.append(td); });
      return tr;
    }));
  }

  function drawLoadSafety(el) {
    if (!chartState(el, ['weekly_load'])) return;
    const rows = inRange(dash.data('weekly_load').data.map((r) => ({ ...r, d: parseDay(r.week) })), (r) => r.d, 28);
    if (!rows.length) return;
    const H = 260;
    const { svg, w } = setup(el, H);
    const y0 = 10, y1 = H - 26;
    const yL = d3.scaleLinear([0, d3.max(rows, (r) => r.load) || 1], [y1, y0]).nice();
    const chs = rows.map((r) => r.change_pct).filter((v) => v != null);
    const m = Math.min(200, Math.max(50, ...chs.map(Math.abs)));
    const yR = d3.scaleLinear([-m, m], [y1, y0]).nice();
    const lt = yL.ticks(5), rt = yR.ticks(5);
    const fP = (v) => (v > 0 ? '+' : '') + f0(v) + '%';
    const x0 = textW(svg, lt.map(f0)) + 10, x1 = w - textW(svg, rt.map(fP)) - 10;
    const x = d3.scaleBand(rows.map((r) => r.week), [x0, x1]).padding(0.25);
    yGrid(svg, yL, lt, x0, x1);
    yLabels(svg, yL, lt, f0, x0 - 6, 'end');
    yLabels(svg, yR, rt, fP, x1 + 6, 'start');
    const bw = Math.min(28, x.bandwidth()), bx = (r) => x(r.week) + (x.bandwidth() - bw) / 2;
    svg.append('g').selectAll('rect').data(rows).join('rect').attr('x', bx).attr('width', bw).attr('y', (r) => yL(r.load)).attr('height', (r) => y1 - yL(r.load))
      .attr('rx', Math.min(4, bw / 2)).style('fill', (r) => (r.over_10 ? 'var(--color-bad)' : 'var(--cds-chart-muted)')).attr('opacity', (r) => (r.over_10 ? 0.85 : 1));
    const cx = (r) => x(r.week) + x.bandwidth() / 2;
    svg.append('line').attr('x1', x0).attr('x2', x1).attr('y1', yR(0)).attr('y2', yR(0)).style('stroke', 'var(--cds-chart-reference)').attr('stroke-dasharray', '3 4');
    const pts = rows.filter((r) => r.change_pct != null);
    const clampY = (v) => yR(Math.max(-m, Math.min(m, v)));
    line(svg, pts, cx, (r) => clampY(r.change_pct), C[1]).attr('stroke-width', 1.6);
    svg.append('g').selectAll('circle').data(pts).join('circle').attr('cx', cx).attr('cy', (r) => clampY(r.change_pct)).attr('r', 2.5).style('fill', C[1]);
    xLabels(svg, everyK(rows, x1 - x0), cx, (r) => fDay(r.d), y1, x0, x1, w);
    hover({ el, svg, rows, xOf: cx, x0, x1, y0, y1, title: (r) => 'Week of ' + fDay(r.d), series: [
      { name: 'Load', color: (rows[0] && 'var(--cds-chart-muted)'), value: (r) => r.load, fmt: f0 },
      { name: 'Change', color: C[1], value: (r) => r.change_pct, y: (r) => (r.change_pct == null ? null : clampY(r.change_pct)), fmt: (v) => (v == null ? '—' : fP(v)) },
    ] });
  }

  dash.draw('ring', (el) => {
    const L = dash.data('latest'), P = dash.data('pmc'), N = dash.data('now');
    const l = L.status === 'ok' && L.data.length ? L.data[0] : null, n = N.status === 'ok' && N.data.length ? N.data[0] : null;
    const k = el.dataset.ring;
    if (k === 'ctl' || k === 'atl') {
      const mx = P.status === 'ok' && P.data.length ? d3.max(P.data, (r) => r[k]) : null;
      ring(el, l && mx ? l[k] / mx : null, k === 'ctl' ? C[0] : C[1]);
    } else if (k === 'tsb') ring(el, l ? Math.abs(l.tsb) / 60 : null, l ? statusColor[statusOf.tsb(l.tsb)] : null, l && l.tsb < 0);
    else if (k === 'acwr') ring(el, l ? l.acwr / 2 : null, l ? statusColor[statusOf.acwr(l.acwr)] : null);
    else if (k === 'bb') ring(el, n ? n.body_battery / 100 : null, n ? statusColor[statusOf.bb(n.body_battery)] : null);
    else if (k === 'sleep') ring(el, n ? n.sleep_score / 100 : null, C[3]);
  });
  function syncTints() {
    const L = dash.data('latest');
    const l = L.status === 'ok' && L.data.length ? L.data[0] : null;
    const set = (sel, st) => document.querySelectorAll(sel).forEach((el) => { el.classList.remove('gp-ok', 'gp-warn', 'gp-bad'); if (st) el.classList.add('gp-' + st); });
    set('#gp .gp-num-tsb', l ? statusOf.tsb(l.tsb) : null);
    set('#gp .gp-num-acwr', l ? statusOf.acwr(l.acwr) : null);
  }


  const D = (id, fn) => dash.draw(id, (el) => scoped(id, () => fn(el)));
  D('c-pmc90', (el) => drawPMC(el));
  D('c-acwr', (el) => drawACWR(el));
  D('c-hrv', (el) => { const d = dash.data('hrv_daily'); timeChart(el, ['hrv_daily'], d.status === 'ok' ? d.data.map((r) => ({ ...r, d: parseDay(r.date) })) : [], [
    { name: 'Normal range', value: (r) => r.hi, band: (r) => [r.lo, r.hi], color: C[0], side: 'L', axisFmt: f0, line: false, tipHide: true },
    { name: 'HRV', value: (r) => r.hrv, bars: true, line: false, color: 'var(--color-ok)', side: 'L', axisFmt: f0, fmt: (v) => f0(v) + ' ms' },
    { name: '7-night average', value: (r) => r.avg7, color: C[0], side: 'L', fmt: (v) => f0(v) + ' ms' },
    { name: 'Baseline', value: (r) => r.lt, color: 'var(--cds-chart-reference)', side: 'L', fmt: (v) => f0(v) + ' ms' },
    { name: 'Normal range', value: (r) => r.lo + '–' + r.hi + ' ms', tip: true, fmt: String },
    { name: 'Variation (CV, 7 nights)', value: (r) => r.cv7, color: 'var(--color-bad)', side: 'R', axisFmt: (v) => f0(v) + '%', fmt: (v) => f1(v) + '%' },
  ]); });
  D('c-mono', (el) => drawMono(el));
  D('c-ramp', (el) => drawRamp(el));
  D('c-loadsafety', (el) => drawLoadSafety(el));
  D('c-sportmix', (el) => drawSportMix(el));
  D('c-consistency', (el) => drawConsistency(el));
  D('c-run-year', (el) => drawRunYear(el));
  D('c-run-intensity', (el) => drawRunIntensity(el));
  D('c-run-week', (el) => drawWeekly(el, 'run'));
  D('c-bike-week', (el) => drawWeekly(el, 'bike'));
  D('c-run-trend', (el) => drawTrend(el, 'run'));
  D('c-bike-trend', (el) => drawTrend(el, 'bike'));
  dash.draw('c-eff', (el) => {
    const ed = dash.data('efficiency');
    scoped('c-eff', () => timeChart(el, ['efficiency'],
      inRange(ed.status === 'ok' ? ed.data.map((r) => ({ ...r, d: parseDay(r.week) })) : [], (r) => r.d, 28), [
        { name: 'Efficiency', value: (r) => r.ef, color: C[0], side: 'L', axisFmt: f2, fmt: f2, dots: true },
        { name: 'Average heart rate', value: (r) => r.avg_hr, color: C[1], side: 'R', axisFmt: (v) => f0(v) + ' bpm', fmt: (v) => f0(v) + ' bpm', dots: true },
        { name: 'Easy pace', value: (r) => r.avg_pace + ' /km', color: 'var(--cds-chart-muted)', tip: true, fmt: String },
        { name: 'Easy runs', value: (r) => r.runs, color: 'var(--cds-chart-muted)', tip: true, fmt: f0 },
      ]));
  });
  dash.draw('c-best', (el) => {
    const bd = dash.data('best_efforts');
    scoped('c-best', () => timeChart(el, ['best_efforts'],
      inRange(bd.status === 'ok' ? bd.data.map((r) => ({ ...r, d: parseDay(r.month + '-01') })) : [], (r) => r.d, 62),
      [['1k', '1 km', C[0]], ['5k', '5 km', C[1]], ['10k', '10 km', C[2]], ['half', 'Half marathon', C[3]]].map(([k, name, color]) => ({
        name, color, side: 'L', invert: true, dots: true, value: (r) => (r['pace_' + k + '_s'] == null ? NaN : r['pace_' + k + '_s']), axisFmt: fPace, fmt: (v) => fPace(v) + ' /km',
      }))));
  });
  dash.draw('c-form', (el) => {
    const ad = dash.data('activities');
    const runs = ad.status === 'ok' ? ad.data.filter((a) => a.sport === 'run' && Number(a.cadence_spm) > 0).map((a) => ({ d: parseDay(String(a.date).slice(0, 10)), cad: Number(a.cadence_spm), stride: Number(a.stride_cm) || NaN, name: a.name })) : [];
    scoped('c-form', () => timeChart(el, ['activities'], inRange(runs.sort((p, q) => p.d - q.d), (r) => r.d, 1), [
      { name: 'Cadence', value: (r) => r.cad, color: C[0], side: 'L', axisFmt: (v) => f0(v) + ' spm', fmt: (v) => f0(v) + ' spm', dots: true },
      { name: 'Stride length', value: (r) => r.stride, color: C[2], side: 'R', axisFmt: (v) => f0(v) + ' cm', fmt: (v) => f0(v) + ' cm', dots: true },
      { name: 'Session', value: (r) => r.name, color: 'var(--cds-chart-muted)', tip: true, fmt: String },
    ]));
  });
  dash.draw('c-ftp', (el) => {
    const fd = dash.data('ftp_trend');
    scoped('c-ftp', () => timeChart(el, ['ftp_trend'],
      inRange(fd.status === 'ok' ? fd.data.map((r) => ({ ...r, d: parseDay(r.month + '-01') })) : [], (r) => r.d, 62), [
        { name: 'Estimated FTP', value: (r) => r.ftp_w, color: C[0], side: 'L', axisFmt: (v) => f0(v) + ' W', fmt: (v) => f0(v) + ' W', dots: true },
        { name: 'Best 20-min power', value: (r) => r.best_20m_w, color: 'var(--cds-chart-muted)', side: 'L', axisFmt: (v) => f0(v) + ' W', fmt: (v) => f0(v) + ' W', dots: true, line: false },
      ]));
  });
  dash.draw('c-pcurve', (el) => drawPowerCurve(el));
  D('c-sleep', (el) => drawSleep(el));
  D('c-bb', (el) => drawBB(el));
  D('c-sleeptime', (el) => drawSleepTiming(el));
  D('c-longterm', (el) => drawLongTerm(el));
  dash.draw('c-heart', (el) => {
    const rd = dash.data('health_rolling');
    const roll = rd.status === 'ok' ? rd.data.map((r) => ({ ...r, d: parseDay(String(r.date).slice(0, 10)) })) : [];
    scoped('c-heart', () => timeChart(el, ['health_rolling'], inRange(roll, (r) => r.d), [
      { name: 'Resting HR', value: (r) => r.rhr, color: C[1], side: 'L', axisFmt: (v) => f0(v) + ' bpm', fmt: (v) => f0(v) + ' bpm', dots: true, faint: true, line: false },
      { name: 'Resting HR, 7-day', value: (r) => r.rhr_7d, color: C[1], side: 'L', axisFmt: (v) => f0(v) + ' bpm', fmt: (v) => f1(v) + ' bpm' },
    ]));
  });
  D('t-run', () => drawTable('run'));
  D('t-bike', () => drawTable('bike'));
  dash.draw('t-best', () => drawBestTable());
  D('zl-run', (el) => drawZoneList(el, 'run'));
  D('zl-bike', (el) => drawZoneList(el, 'bike'));
  D('cal', (el) => drawCalendar(el));
  dash.draw('records', () => drawRecords());

  const fWd = d3.utcFormat('%a'), fDd = d3.utcFormat('%-d');
  function weekEnd() {
    const d = dash.data('health_long_stats');
    return d.status === 'ok' && d.data.length ? parseDay(d.data[d.data.length - 1].date) : null;
  }
  function weekChart(el, ids, byDate, o) {
    if (!chartState(el, ids)) return;
    const end = weekEnd();
    const h = 230;
    const { svg, w } = setup(el, h);
    if (!end) return;
    const days = d3.range(6, -1, -1).map((k) => d3.utcDay.offset(end, -k));
    const pts = days.map((d) => ({ d, v: byDate.get(d3.utcFormat('%Y-%m-%d')(d)) }));
    const vals = pts.map((p) => p.v).filter((v) => v != null && Number.isFinite(v));
    const top = 30, bot = 44, x = d3.scaleBand().domain(days.map(String)).range([0, w]).paddingInner(0.08);
    let y;
    if (o.type === 'bar') y = d3.scaleLinear().domain([0, o.max || d3.max(vals) || 1]).range([h - bot, top]);
    else {
      const lo = d3.min(vals), hi = d3.max(vals), pad = Math.max((hi - lo) * 0.35, o.pad || 1);
      y = d3.scaleLinear().domain([lo - pad, hi + pad]).range([h - bot, top]);
    }
    svg.attr('role', 'img').attr('aria-label', o.label + ', last 7 days: ' + pts.map((p) => fWd(p.d) + ' ' + (p.v == null ? 'no data' : o.fmt(p.v))).join(', '));
    const last = x(String(end));
    svg.append('rect').attr('x', last).attr('y', 4).attr('width', x.bandwidth()).attr('height', h - 8).attr('rx', 8).style('fill', 'var(--color-fg)').style('opacity', 0.06);
    [0, 0.25, 0.5, 0.75, 1].forEach((f) => svg.append('line').attr('x1', 0).attr('x2', w).attr('y1', top + (h - bot - top) * f).attr('y2', top + (h - bot - top) * f).style('stroke', 'var(--cds-chart-grid)'));
    const cx = (p) => x(String(p.d)) + x.bandwidth() / 2;
    const col = (p) => (o.color ? o.color(p) : C[0]);
    if (o.type === 'bar') {
      const bw = Math.min(26, x.bandwidth() * 0.42);
      pts.filter((p) => p.v != null).forEach((p) => {
        svg.append('rect').attr('x', cx(p) - bw / 2).attr('y', y(p.v)).attr('width', bw).attr('height', Math.max(1, y(0) - y(p.v))).attr('rx', 3).style('fill', col(p));
      });
    } else {
      const ok = pts.filter((p) => p.v != null);
      svg.append('path').datum(ok).attr('d', d3.area().x(cx).y0(h - bot).y1((p) => y(p.v))).style('fill', C[0]).style('opacity', 0.08);
      svg.append('path').datum(ok).attr('d', d3.line().x(cx).y((p) => y(p.v))).style('fill', 'none').style('stroke', C[0]).style('stroke-width', 2.5).style('opacity', 0.75);
      ok.forEach((p) => svg.append('circle').attr('cx', cx(p)).attr('cy', y(p.v)).attr('r', 5).style('fill', 'var(--color-panel)').style('stroke', C[0]).style('stroke-width', 2.5));
    }
    pts.forEach((p) => {
      const ty = p.v == null ? h - bot - 8 : y(p.v) - (o.type === 'bar' ? 7 : 11);
      svg.append('text').attr('class', 'gp-wk-val').attr('x', cx(p)).attr('y', ty).attr('text-anchor', 'middle').style('fill', p.v == null ? 'var(--color-fg-muted)' : col(p)).text(p.v == null ? '—' : o.fmt(p.v));
      const on = +p.d === +end;
      svg.append('text').attr('class', 'gp-wk-day' + (on ? ' on' : '')).attr('x', cx(p)).attr('y', h - bot + 18).attr('text-anchor', 'middle').text(fWd(p.d));
      svg.append('text').attr('class', 'gp-wk-day' + (on ? ' on' : '')).attr('x', cx(p)).attr('y', h - bot + 34).attr('text-anchor', 'middle').text(fDd(p.d));
    });
  }
  const mapOf = (id, k) => { const d = dash.data(id); return new Map(d.status === 'ok' ? d.data.map((r) => [String(r.date).slice(0, 10), r[k] == null || r[k] === '' ? null : Number(r[k])]) : []); };
  const READY_COL = { green: 'var(--color-ok)', amber: 'var(--color-warn)', red: 'var(--color-bad)' };
  dash.draw('c-wk-rec', (el) => {
    const d = dash.data('recovery_daily');
    const st = new Map(d.status === 'ok' ? d.data.map((r) => [r.date, r.status]) : []);
    weekChart(el, ['recovery_daily', 'health_long_stats'], mapOf('recovery_daily', 'recovery_pct'), { type: 'bar', max: 100, label: 'Readiness', fmt: (v) => f0(v) + '%', color: (p) => READY_COL[st.get(d3.utcFormat('%Y-%m-%d')(p.d))] || C[0] });
  });
  dash.draw('c-wk-rhr', (el) => weekChart(el, ['health_rolling', 'health_long_stats'], mapOf('health_rolling', 'rhr'), { type: 'line', pad: 3, label: 'Resting heart rate', fmt: f0 }));
  dash.draw('c-wk-resp', (el) => weekChart(el, ['respiration', 'health_long_stats'], mapOf('respiration', 'brpm'), { type: 'line', pad: 1, label: 'Respiratory rate', fmt: (v) => (Number.isInteger(v) ? f0(v) : f1(v)) }));
  dash.draw('c-wk-sleep', (el) => weekChart(el, ['health_long_stats'], mapOf('health_long_stats', 'sleep'), { type: 'bar', max: 100, label: 'Sleep score', fmt: f0, color: () => C[3] || C[0] }));

  const consBand = (v) => (v >= 80 ? 'opt' : v >= 70 ? 'suf' : 'poor');
  const CONS_COL = { opt: 'var(--color-ok)', suf: 'var(--cds-chart-muted)', poor: 'var(--color-warn)' };
  function consRows() {
    const d = dash.data('sleep_consistency');
    if (d.status !== 'ok') return null;
    let out;
    scoped('c-sleepcons', () => { out = inRange(d.data.map((r) => ({ ...r, d: parseDay(r.date) })), (r) => r.d); });
    return out;
  }
  dash.draw('cons-avg', (el) => {
    const rows = consRows();
    el.textContent = rows && rows.length ? f0(d3.mean(rows, (r) => r.consistency_pct)) : '—';
    if (dash.data('sleep_consistency').status !== 'loading') el.classList.remove('dash-skeleton');
  });
  dash.draw('cons-n', (el) => {
    const rows = consRows();
    el.textContent = rows ? fN(rows.filter((r) => consBand(r.consistency_pct) === el.dataset.k).length) : '—';
  });
  dash.draw('myday', (el) => {
    const d = dash.data('my_day');
    el.classList.toggle('dash-skeleton', d.status === 'loading');
    const rows = d.status === 'ok' ? d.data : [];
    const ic = { sleep: 'moon', wake: 'sun', run: 'run', bike: 'bike', other: 'bolt' };
    const mk = (tag, cls, txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; };
    if (!rows.length) { el.replaceChildren(mk('p', 'gp-note', d.status === 'loading' ? '' : 'Nothing recorded for this day yet.')); return; }
    el.replaceChildren(...rows.map((r) => {
      const row = mk('div', 'gp-md-row gp-md-' + r.kind);
      const badge = mk('span', 'gp-md-badge'); badge.append(icon(ic[r.kind]), mk('b', '', r.value));
      const name = mk('span', 'gp-md-name'); name.append(mk('b', '', r.name), mk('small', '', r.detail));
      const time = mk('span', 'gp-md-time'); time.append(mk('span', '', r.t1), mk('span', '', r.t2));
      row.append(badge, name, time, mk('i', 'gp-md-bar'));
      return row;
    }));
  });
  dash.draw('hrv-corr', (el) => {
    const d = dash.data('hrv_corr'), mk = (t, c, x) => { const n = document.createElement(t); n.className = c; if (x != null) n.textContent = x; return n; };
    el.classList.toggle('dash-skeleton', d.status === 'loading');
    if (d.status !== 'ok' || !d.data.length) { el.replaceChildren(mk('p', 'gp-note', d.status === 'loading' ? '' : 'Not enough nights with HRV yet.')); return; }
    el.replaceChildren(...d.data.map((x) => {
      const a = Math.abs(x.r), w = a >= 0.5 ? 'Strongly' : a >= 0.3 ? 'Clearly' : a >= 0.15 ? 'Slightly' : '', row = mk('div', 'gp-cor-row' + (x.r < 0 ? ' neg' : ''));
      const bar = mk('div', 'gp-cor-bar'), fill = mk('i', '');
      fill.style.width = a * 50 + '%'; fill.style[x.r < 0 ? 'right' : 'left'] = '50%'; bar.append(fill);
      const left = mk('span', 'gp-cor-name'); left.append(mk('b', '', x.metric), mk('small', '', x.n + ' days together · r ' + x.r.toFixed(2)));
      row.append(left, mk('span', 'gp-cor-tag' + (w ? '' : ' none'), w ? w + (x.r < 0 ? ' against it' : ' with it') : 'No clear link'), bar);
      return row;
    }));
  });
  dash.draw('body-clock', (el) => {
    const d = dash.data('body_clock'), r = d.status === 'ok' ? d.data[0] : null;
    el.classList.toggle('dash-skeleton', d.status === 'loading');
    const S = 290, c = S / 2, R = 96, a = (min) => (min / 1440) * 2 * Math.PI;
    let svg = d3.select(el).select('svg');
    if (svg.empty()) svg = d3.select(el).append('svg');
    svg.attr('viewBox', `0 0 ${S} ${S}`).attr('width', '100%').attr('height', S).attr('role', 'img');
    svg.selectAll('*').remove();
    const g = svg.append('g').attr('transform', `translate(${c},${c})`);
    g.append('circle').attr('r', R + 22).attr('fill', 'none').style('stroke', '#2c3641');
    g.append('circle').attr('r', R - 22).attr('fill', 'none').style('stroke', '#1e262f').attr('stroke-width', 14);
    [['00', 0], ['06', 360], ['12', 720], ['18', 1080]].forEach(([t, m]) => {
      const x = Math.sin(a(m)), y = -Math.cos(a(m));
      g.append('line').attr('x1', x * (R + 16)).attr('y1', y * (R + 16)).attr('x2', x * (R + 22)).attr('y2', y * (R + 22)).style('stroke', '#6b7684');
      g.append('text').attr('class', 'gp-tick').attr('x', x * (R + 34)).attr('y', y * (R + 34)).attr('text-anchor', 'middle').attr('dy', '0.35em').text(t);
    });
    if (!r) { svg.attr('aria-label', 'Body clock: not enough nights with sleep times'); return; }
    const pt = (r0, m) => [Math.sin(a(m)) * r0, -Math.cos(a(m)) * r0], arc = (r0, b, w) => { const p = pt(r0, b), q = pt(r0, w); return `M${p}A${r0},${r0} 0 ${w - b > 720 ? 1 : 0} 1 ${q}`; };
    g.append('path').attr('d', arc(R + 4, r.usual_bed, r.usual_wake)).attr('fill', 'none').style('stroke', '#8f7bff').attr('stroke-width', 7).attr('stroke-dasharray', '7 6').attr('opacity', 0.8);
    g.append('path').attr('d', arc(R - 12, r.bed, r.wake)).attr('fill', 'none').style('stroke', '#8f7bff').attr('stroke-width', 9).attr('stroke-linecap', 'round');
    const mx = Math.sin(a(r.bed)) * (R - 12), my = -Math.cos(a(r.bed)) * (R - 12);
    g.append('path').attr('d', 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z').attr('transform', `translate(${mx * 0.78 - 7},${my * 0.78 - 7}) scale(0.6)`).style('fill', '#8f7bff');
    svg.attr('aria-label', `Body clock: last night ${r.shift_text}. Usual sleep ${r.usual_bed_time} to ${r.usual_wake_time}.`);
  });
  dash.draw('cons-bar', (el) => {
    const rows = consRows() || [];
    el.replaceChildren(...['opt', 'suf', 'poor'].map((k) => {
      const n = rows.filter((r) => consBand(r.consistency_pct) === k).length;
      const s = document.createElement('span'); s.style.flex = String(n); s.style.background = CONS_COL[k]; s.hidden = !n; return s;
    }));
  });
  dash.draw('c-sleepcons', (el) => {
    if (!chartState(el, ['sleep_consistency'])) return;
    const rows = consRows();
    const h = 260;
    const { svg, w } = setup(el, h);
    if (!rows || !rows.length) return;
    const rk = rangeOf('c-sleepcons');
    const weekly = rk === '1D' || rk === '1W' || rk === '1M';
    const keyOf = weekly ? (d) => d3.utcMonday.floor(d) : (d) => d3.utcMonth.floor(d);
    const step = weekly ? d3.utcMonday : d3.utcMonth;
    const groups = d3.groups(rows, (r) => +keyOf(r.d)).sort((a, b) => a[0] - b[0]).map(([k, rs]) => ({ start: new Date(k), avg: d3.mean(rs, (r) => r.consistency_pct) }));
    const yl = textW(svg, ['100%']) + 8;
    const x0 = yl, x1 = w - 4, top = 16, bot = 26;
    const dom = [d3.min(rows, (r) => r.d), d3.utcDay.offset(d3.max(rows, (r) => r.d), 1)];
    const x = d3.scaleUtc().domain(dom).range([x0, x1]);
    const y = d3.scaleLinear().domain([0, 100]).range([h - bot, top]);
    const ticks = [0, 25, 50, 75, 100];
    yGrid(svg, y, ticks, x0, x1);
    yLabels(svg, y, ticks, (v) => v + '%', x0 - 8, 'end');
    svg.attr('role', 'img').attr('aria-label', 'Sleep consistency per night with ' + (weekly ? 'weekly' : 'monthly') + ' averages: ' + groups.map((g) => (weekly ? fDay(g.start) : d3.utcFormat('%B')(g.start)) + ' ' + f0(g.avg) + '%').join(', '));
    svg.append('path').datum(rows).attr('d', d3.line().x((r) => x(d3.utcHour.offset(r.d, 12))).y((r) => y(r.consistency_pct))).style('fill', 'none').style('stroke', 'var(--cds-chart-muted)').style('stroke-width', 1).style('opacity', 0.7);
    groups.forEach((g, i) => {
      const a = x(new Date(Math.max(+g.start, +dom[0]))) + 3, b = x(new Date(Math.min(+step.offset(g.start, 1), +dom[1]))) - 3;
      if (b - a < 6) return;
      const prev = groups[i - 1];
      const ch = prev && prev.avg ? ((g.avg - prev.avg) / prev.avg) * 100 : null;
      const c = ch == null ? 'var(--color-fg)' : ch >= 0 ? 'var(--color-ok)' : 'var(--color-warn)';
      svg.append('line').attr('x1', a).attr('x2', b).attr('y1', y(g.avg)).attr('y2', y(g.avg)).style('stroke', c).style('stroke-width', 3).style('stroke-linecap', 'round');
      svg.append('text').attr('class', 'gp-wk-val').attr('x', a).attr('y', y(g.avg) - 8).style('fill', 'var(--color-fg)').text(f0(g.avg) + '%');
      if (ch != null && b - a > 34) svg.append('text').attr('class', 'gp-wk-val').attr('x', a).attr('y', y(g.avg) + 18).style('fill', c).text((ch >= 0 ? '+' : '−') + f0(Math.abs(ch)) + '%');
    });
    const lab = groups.filter((g) => x(new Date(Math.min(+step.offset(g.start, 1), +dom[1]))) - x(new Date(Math.max(+g.start, +dom[0]))) > 0.4 * (x(step.offset(g.start, 1)) - x(g.start))).map((g) => ({ d: new Date(Math.max(+g.start, +dom[0])), t: weekly ? fDay(g.start) : d3.utcFormat('%b')(g.start) }));
    let lastX = -Infinity;
    lab.forEach((l) => {
      const lx = x(l.d) + 3, tw = textW(svg, [l.t]);
      if (lx < lastX + 8 || lx + tw > x1 + 2) return;
      svg.append('text').attr('class', 'gp-tick').attr('x', lx).attr('y', h - 6).text(l.t);
      lastX = lx + tw;
    });
  });

  document.querySelectorAll('#gp .gp-sw[data-c]').forEach((sw) => {
    const c = C[Number(sw.dataset.c)];
    if (sw.dataset.k === 'dashed') sw.style.borderTopColor = c; else sw.style.background = c;
  });

  function measureStickyTop() {
    const gp = document.getElementById('gp'); if (!gp) return;
    let top = 0;
    for (const el of document.body.querySelectorAll('*')) {
      if (gp.contains(el)) continue;
      const pos = getComputedStyle(el).position;
      if (pos !== 'sticky' && pos !== 'fixed') continue;
      const r = el.getBoundingClientRect();
      if (r.top <= 1 && r.bottom > 0 && r.height < 160 && r.width > window.innerWidth / 2) top = Math.max(top, r.bottom);
    }
    gp.style.setProperty('--gp-sticky-top', Math.round(top) + 'px');
  }
  measureStickyTop();
  window.addEventListener('resize', measureStickyTop);
  setTimeout(measureStickyTop, 1500);

  const loadBtn = document.getElementById('gp-load'), loadPanel = document.getElementById('gp-load-panel');
  const loadMsg = document.getElementById('gp-load-msg');
  const status = (k) => document.querySelectorAll('#gp [data-st]').forEach((s) => { s.hidden = s.dataset.st !== k; });
  function copyLoadMsg() {
    if (!loadMsg) return;
    const fallback = () => {
      const r = document.createRange(); r.selectNodeContents(loadMsg);
      const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
      status('selected');
    };
    try { navigator.clipboard.writeText(loadMsg.textContent).then(() => status('copied'), fallback); } catch (e) { fallback(); }
  }
  if (loadBtn && loadPanel) {
    loadBtn.addEventListener('click', () => {
      const open = loadPanel.hidden;
      loadPanel.hidden = !open; loadBtn.setAttribute('aria-expanded', String(open));
      status(null);
      if (open) copyLoadMsg();
    });
  }
  document.querySelectorAll('#gp-load-copy').forEach((b) => b.addEventListener('click', copyLoadMsg));
  document.querySelectorAll('#gp-load-close').forEach((b) => b.addEventListener('click', () => { if (loadPanel) loadPanel.hidden = true; if (loadBtn) { loadBtn.setAttribute('aria-expanded', 'false'); loadBtn.focus(); } }));

  document.querySelectorAll('#gp .gp-range-btn').forEach((b) => b.addEventListener('click', () => {
    const g = b.closest('[data-for]'); if (g) dash.setParams({ [pkey(g.dataset.for)]: b.dataset.range });
  }));
  function syncRanges() {
    document.querySelectorAll('#gp .gp-range[data-for]').forEach((g) => {
      const rk = rangeOf(g.dataset.for);
      g.querySelectorAll('.gp-range-btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.range === rk)));
    });
    document.querySelectorAll('#gp .gp-range-note').forEach((note) => {
      const id = note.dataset.for, rk = rangeOf(id), weekly = WEEKLY.has(id), monthly = MONTHLY.has(id);
      note.hidden = !(monthly ? rk !== '6M' && rk !== '1Y' : weekly ? rk === '1D' || rk === '1W' : rk === '1D');
    });
  }
  const WEEKLY = new Set(['c-run-week', 'c-bike-week', 'c-run-intensity', 'c-eff', 'c-loadsafety', 'c-consistency']);
  const MONTHLY = new Set(['c-sportmix', 'c-best', 'c-ftp']);

  const PAGES = ['today', 'training', 'run', 'bike', 'calendar', 'sleep', 'health'];
  const TOP = ['today', 'training', 'sleep', 'health'];
  const TRAIN = ['training', 'run', 'bike', 'calendar'];
  const OLD = { overview: 'today', recovery: 'health', 'training-load': 'training', zones: 'run' };
  let current = 'today', lastTrain = 'training';
  function show(id, link) {
    current = id;
    if (TRAIN.includes(id)) lastTrain = id;
    const top = TRAIN.includes(id) ? 'training' : id;
    PAGES.forEach((p) => { const sec = document.getElementById(p); if (sec) sec.hidden = p !== id; });
    TOP.forEach((t) => { const b = document.getElementById('tab-' + t); if (b) b.setAttribute('aria-selected', String(t === top)); });
    TRAIN.forEach((t) => { const b = document.getElementById('sub-' + t); if (b) b.setAttribute('aria-pressed', String(t === id)); });
    const sub = document.getElementById('gp-subtabs'); if (sub) sub.hidden = top !== 'training';
    if (link) { dash.setLink(id); dash.draw && requestAnimationFrame(() => window.dispatchEvent(new Event('dash:redraw'))); }
  }
  ['today', 'sleep', 'health'].forEach((p) => document.querySelectorAll('#tab-' + p).forEach((t) => t.addEventListener('click', () => show(p, true))));
  document.querySelectorAll('#tab-training').forEach((t) => t.addEventListener('click', () => show(lastTrain, true)));
  TRAIN.forEach((p) => document.querySelectorAll('#sub-' + p).forEach((t) => t.addEventListener('click', () => show(p, true))));
  const start = OLD[location.hash.slice(1)] || location.hash.slice(1);
  show(PAGES.includes(start) ? start : 'today', false);

  window.addEventListener('beforeprint', () => PAGES.forEach((p) => { const s = document.getElementById(p); if (s) s.hidden = false; }));
  window.addEventListener('afterprint', () => show(current, false));

  dash.onData(() => { syncRanges(); syncReadiness(); syncLast7(); syncTints(); syncRings(); });
})();
