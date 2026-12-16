"""Merge a Garmin export (fetched through the local Garmin connector) into the dashboard CSVs.

Usage: python3 garmin_update.py garmin.json [data_dir]
garmin.json: {"activities": [...search_activities items...], "sleep": [...], "daily": [...], "weight": [...]}
Rows for the dates covered replace whatever was there (intervals.icu rows included); those dates are
dropped from intervals_state.json so the daily Action does not rescale Garmin loads.
"""
import csv, datetime as dt, json, os, sys

D = (sys.argv[2] if len(sys.argv) > 2 else 'data').rstrip('/') + '/'
G = json.load(open(sys.argv[1]))
TE = {'AEROBIC_BASE': 'Aerobic base', 'VO2MAX': 'VO2 max', 'RECOVERY': 'Recovery', 'TEMPO': 'Tempo', 'LACTATE_THRESHOLD': 'Threshold',
      'ANAEROBIC_CAPACITY': 'Anaerobic', 'SPEED': 'Speed', 'NO_BENEFIT': 'No benefit'}
GROUP = lambda k: 'Run' if 'running' in k else 'Bike' if 'cycling' in k or 'biking' in k else 'Swim' if 'swim' in k else 'Other'


def read(name):
    with open(D + name, newline='') as f:
        r = list(csv.reader(f))
    return r[0], r[1:]


def write(name, head, rows):
    with open(D + name, 'w', newline='') as f:
        csv.writer(f, lineterminator='\n').writerows([head] + rows)


def upsert_by_date(name, values):
    """values: {date: {col: val}}; replaces those columns for the date, adds the row if missing."""
    head, rows = read(name)
    idx = {r[0]: r for r in rows}
    for d, v in values.items():
        row = idx.get(d) or ([d] + [''] * (len(head) - 1))
        for c, x in v.items():
            if c in head and x is not None:
                row[head.index(c)] = str(x)
        if d not in idx:
            rows.append(row); idx[d] = row
    rows.sort(key=lambda r: r[0])
    write(name, head, rows)


r1 = lambda x: None if x is None else round(x, 1)
r2 = lambda x: None if x is None else round(x, 2)
mins = lambda s: None if s is None else round(s / 60)
hm = lambda ms: dt.datetime.fromtimestamp(ms / 1000, dt.timezone.utc).strftime('%H:%M')

# ---------- activities ----------
acts = G['activities']
dates = sorted({a['startTimeLocal'][:10] for a in acts} | {s['calendarDate'] for s in G['sleep']} | {d['calendarDate'] for d in G['daily']})
lo, hi = dates[0], dates[-1]
head, rows = read('activities.csv')
ids = {a['activityId'] for a in acts}
act_dates = {a['startTimeLocal'][:10] for a in acts}
rows = [r for r in rows if int(r[0]) not in ids and not (lo <= r[1][:10] <= hi and r[1][:10] in act_dates)]
sessions, runhist = [], {}
for a in acts:
    k = a['activityType']['typeKey']
    date, start = a['startTimeLocal'][:10], a['startTimeLocal'][11:16]
    load = round(a.get('activityTrainingLoad') or 0)
    sessions.append([date, GROUP(k), k, str(mins(a['duration'])), str(load)])
    if GROUP(k) not in ('Run', 'Bike'):
        continue
    run = GROUP(k) == 'Run'
    spd = a.get('averageSpeed') or 0
    v = {c: '' for c in head}
    v.update(activity_id=a['activityId'], date=date, sport='run' if run else 'bike',
             type='indoor' if ('indoor' in k or 'treadmill' in k or 'virtual' in k) else 'outdoor',
             name=a.get('activityName', ''), duration_min=mins(a['duration']), distance_km=r2((a.get('distance') or 0) / 1000),
             avg_pace=(f"{int(1000 / spd // 60)}:{round(1000 / spd % 60):02d}" if run and spd else ''),
             avg_speed_kmh=('' if run or not spd else r1(spd * 3.6)), avg_power_w=('' if run else round(a.get('avgPower') or 0) or ''),
             avg_hr=round(a.get('averageHR') or 0) or '', elevation_m=round(a.get('elevationGain') or 0) if a.get('elevationGain') is not None else '',
             load=load, training_effect=TE.get(a.get('trainingEffectLabel'), ''), start_time=start,
             cadence_spm=round(a['averageRunningCadenceInStepsPerMinute']) if run and a.get('averageRunningCadenceInStepsPerMinute') else '',
             stride_cm=round(a['avgStrideLength']) if run and a.get('avgStrideLength') else '')
    for i in range(1, 6):
        v[f'z{i}_min'] = mins(a.get(f'hrTimeInZone_{i}') or 0)
    for i in range(1, 8):
        v[f'p{i}_min'] = mins(a.get(f'powerTimeInZone_{i}') or 0)
    for col, key in [('best_1k_s', 'fastestSplit_1000'), ('best_5k_s', 'fastestSplit_5000'), ('best_10k_s', 'fastestSplit_10000'), ('best_half_s', 'fastestSplit_21098')]:
        if run and a.get(key):
            v[col] = round(a[key])
    for col, sec in [('pw_5s', 5), ('pw_30s', 30), ('pw_1m', 60), ('pw_5m', 300), ('pw_10m', 600), ('pw_20m', 1200), ('pw_60m', 3600)]:
        if not run and a.get(f'maxAvgPower_{sec}'):
            v[col] = a[f'maxAvgPower_{sec}']
    rows.append([str(v[c]) for c in head])
    if run:
        h = runhist.setdefault(date, [0.0, 0, 0, 0, 0, 0])
        h[0] += (a.get('distance') or 0) / 1000
        for i in range(5):
            h[i + 1] += mins(a.get(f'hrTimeInZone_{i + 1}') or 0)
rows.sort(key=lambda r: (r[1], r[-1]))
write('activities.csv', head, rows)

# all_sessions and daily load: the activity days are rebuilt from Garmin
head, rows = read('all_sessions.csv')
rows = [r for r in rows if r[0] not in act_dates] + sessions
rows.sort(key=lambda r: r[0])
write('all_sessions.csv', head, rows)
load_by = {}
for s in sessions:
    load_by[s[0]] = load_by.get(s[0], 0) + int(s[4])
day = dt.date.fromisoformat(lo)
while day.isoformat() <= hi:
    load_by.setdefault(day.isoformat(), 0); day += dt.timedelta(days=1)
upsert_by_date('daily_load.csv', {d: {'load': v} for d, v in load_by.items()})
head, rows = read('run_history.csv')
rows = [r for r in rows if r[0] not in act_dates] + [[d, str(round(h[0], 2))] + [str(x) for x in h[1:]] for d, h in runhist.items()]
rows.sort(key=lambda r: r[0])
write('run_history.csv', head, rows)

# ---------- sleep ----------
sl, sl_hl = {}, {}
for s in G['sleep']:
    h = lambda k: r2((s.get(k) or 0) / 3600)
    score = (s.get('sleepScores') or {}).get('overall', {}).get('value')
    sl[s['calendarDate']] = dict(deep_h=h('deepSleepSeconds'), rem_h=h('remSleepSeconds'), light_h=h('lightSleepSeconds'), awake_h=h('awakeSleepSeconds'),
                                score=score, bed_time=hm(s['sleepStartTimestampLocal']), wake_time=hm(s['sleepEndTimestampLocal']), total_h=h('sleepTimeSeconds'))
    sl_hl[s['calendarDate']] = dict(sleep_score=score, sleep_h=h('sleepTimeSeconds'))
upsert_by_date('sleep.csv', sl)

# ---------- daily wellness ----------
bb, hl, he = {}, {}, {}
for d in G['daily']:
    c = d['calendarDate']; b = d.get('bodyBattery') or {}; st = (d.get('movement') or {}).get('steps') or {}
    bb[c] = dict(bb_high=b.get('maxValue'), bb_low=b.get('minValue'), bb_latest=b.get('latestValue'), stress_pct=(d.get('stress') or {}).get('avgLevel'),
                 bb_charged=b.get('chargedValue'), steps=st.get('value'), steps_goal=st.get('goal'))
    rhr = (d.get('heartRate') or {}).get('restingValue')
    hl[c] = dict(bb_high=b.get('maxValue'), bb_low=b.get('minValue'), rhr_bpm=rhr, **sl_hl.get(c, {}))
    he[c] = dict(rhr_bpm=rhr)
for s in G['sleep']:
    he.setdefault(s['calendarDate'], {})['respiration_brpm'] = r1(s.get('averageRespirationValue'))
for w in G.get('weight', []):
    he.setdefault(w['date'], {})['weight_kg'] = r1(w['kg'])
upsert_by_date('body_battery.csv', bb)
upsert_by_date('health_long.csv', hl)
upsert_by_date('health.csv', he)

# ---------- intervals.icu state: these days are Garmin now ----------
st = json.load(open(D + 'intervals_state.json'))
st['raw'] = {k: v for k, v in st.get('raw', {}).items() if int(k) not in ids}
st['sess'] = [s for s in st.get('sess', []) if not (lo <= s[0] <= hi)]
json.dump(st, open(D + 'intervals_state.json', 'w'))

head, rows = read('profile.csv')
rows[0][head.index('exported_at')] = dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:00Z')
write('profile.csv', head, rows)
print(f'Merged {len(acts)} activities, {len(G["sleep"])} nights, {len(G["daily"])} days ({lo} to {hi})')
