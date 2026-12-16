"""Fetch new activities and wellness from intervals.icu and append them to data/*.csv.

Runs in GitHub Actions with the secret INTERVALS_API_KEY (athlete 0 = the key's owner).
Only fills rows/fields that intervals.icu returns; values it does not have are left as they were.
"""
import base64, csv, datetime as dt, io, json, os, sys, urllib.error, urllib.request

KEY = os.environ.get('INTERVALS_API_KEY')
if not KEY:
    sys.exit('INTERVALS_API_KEY is not set')
BASE = 'https://intervals.icu/api/v1/athlete/0'
AUTH = 'Basic ' + base64.b64encode(f'API_KEY:{KEY}'.encode()).decode()
D = 'data/'


def get(path):
    req = urllib.request.Request(BASE + path, headers={'Authorization': AUTH, 'Accept': 'application/json', 'User-Agent': 'garmin-recovery-dashboard/1.0 (GitHub Actions)'})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        body = e.read()[:300].decode('utf-8', 'replace')
        sys.exit(f'intervals.icu answered {e.code} for {path.split("?")[0]}: {body}')


def read(name):
    with open(D + name, newline='') as f:
        rows = list(csv.reader(f))
    return rows[0], rows[1:]


def write(name, head, rows):
    s = io.StringIO()
    csv.writer(s, lineterminator='\n').writerows([head] + rows)
    with open(D + name, 'w', newline='') as f:
        f.write(s.getvalue())


def num(v, nd=None):
    if v is None or v == '':
        return ''
    try:
        v = float(v)
    except (TypeError, ValueError):
        return ''
    return str(round(v)) if nd == 0 else str(round(v, nd)) if nd else ('%g' % v)


def pick(r, *keys):
    for k in keys:
        if r.get(k) not in (None, ''):
            return r[k]
    return None


def upsert(name, date, values):
    """values: {column: value}; empty values never overwrite what is there."""
    head, rows = read(name)
    idx = {r[0]: i for i, r in enumerate(rows)}
    row = rows[idx[date]] if date in idx else [date] + [''] * (len(head) - 1)
    row += [''] * (len(head) - len(row))
    for col, v in values.items():
        if v not in (None, '') and col in head:
            row[head.index(col)] = str(v)
    if date in idx:
        rows[idx[date]] = row
    elif any(row[1:]):
        rows.append(row)
        rows.sort(key=lambda r: r[0])
    write(name, head, rows)


today = dt.date.today()
_, sl = read('sleep.csv')
last = max(r[0] for r in sl) if sl else str(today - dt.timedelta(days=14))
oldest = os.environ.get('SINCE') or str(dt.date.fromisoformat(last) - dt.timedelta(days=2))
aoldest = min(oldest, str(today - dt.timedelta(days=21)))
newest = str(today)
print(f'Fetching {oldest} to {newest}')
wellness = get(f'/wellness?oldest={oldest}&newest={newest}')
acts = get(f'/activities?oldest={aoldest}&newest={newest}')
print(f'{len(wellness)} wellness days, {len(acts)} activities')

# Keys only (no values), so the field mapping can be checked and improved.
with open(D + 'intervals_fields.json', 'w') as f:
    lastw = wellness[-1] if wellness else {}
    json.dump({'wellness': sorted({k for w in wellness for k in w}), 'activity': sorted({k for a in acts for k in a}),
               'sample': {k: lastw.get(k) for k in ('id', 'BodyBatteryMax', 'BodyBatteryMin', 'stress', 'steps', 'hrv', 'readiness', 'sleepQuality', 'sleepScore')}}, f, indent=1)

hhmm = lambda s: s[11:16] if s and len(s) >= 16 else ''

# ---------- wellness ----------
for w in wellness:
    d = w.get('id')
    secs = pick(w, 'sleepSecs')
    rhr = pick(w, 'restingHR')
    score = pick(w, 'sleepScore')
    upsert('health.csv', d, {'weight_kg': num(pick(w, 'weight'), 1), 'body_fat_pct': num(pick(w, 'bodyFat'), 1), 'rhr_bpm': num(rhr, 0),
                             'spo2_pct': num(pick(w, 'spO2'), 0), 'respiration_brpm': num(pick(w, 'respiration'), 1)})
    upsert('body_battery.csv', d, {'bb_high': num(pick(w, 'BodyBatteryMax', 'bodyBatteryMax'), 0), 'bb_low': num(pick(w, 'BodyBatteryMin', 'bodyBatteryMin'), 0),
                                   'stress_pct': num(pick(w, 'stressAvg', 'avgStress'), 0), 'steps': num(pick(w, 'steps'), 0)})
    upsert('health_long.csv', d, {'bb_high': num(pick(w, 'BodyBatteryMax', 'bodyBatteryMax'), 0), 'bb_low': num(pick(w, 'BodyBatteryMin', 'bodyBatteryMin'), 0),
                                  'rhr_bpm': num(rhr, 0), 'sleep_score': num(score, 0), 'sleep_h': num(secs / 3600, 2) if secs else ''})
    if secs or score:
        deep, rem, light, awake = (pick(w, k) for k in ('deepSleepSecs', 'remSleepSecs', 'lightSleepSecs', 'awakeSecs'))
        h = lambda s: num(s / 3600, 2) if s else ''
        upsert('sleep.csv', d, {'deep_h': h(deep), 'rem_h': h(rem), 'light_h': h(light), 'awake_h': h(awake), 'score': num(score, 0), 'total_h': h(secs)})
    if pick(w, 'hrv') and d not in {r[0] for r in read('hrv.csv')[1]}:
        upsert('hrv.csv', d, {'hrv_ms': num(w['hrv'], 0), 'source': 'intervals.icu'})

# ---------- activities ----------
head, rows = read('activities.csv')
H = {c: i for i, c in enumerate(head)}
# intervals.icu load is on a different scale from Garmin's training load: keep the raw value and scale it
# by the median Garmin/intervals ratio over activities both sources have.
SF = D + 'intervals_state.json'
had_state = os.path.exists(SF)
state = json.load(open(SF)) if had_state else {'factor': None, 'raw': {}, 'sess': []}
# Only when the file is missing: the first runs before it existed added raw loads from Dec 4 2026.
# (An empty state is normal after Garmin data replaced those days; rebuilding it then would rescale Garmin loads.)
if not had_state:
    for r in rows:
        if r[1] >= '2026-12-04' and not r[H['training_effect']] and r[H['load']]:
            state['raw'][r[0]] = float(r[H['load']])
    state['sess'] = [[r[0], r[2], r[3], float(r[4])] for r in read('all_sessions.csv')[1] if r[0] >= '2026-12-04' and r[4]]
byid = {r[0]: r for r in rows}
ratios = []
for a in acts:
    ext = str(a.get('external_id') or '').split('.')[0]
    g = byid.get(ext)
    il = pick(a, 'icu_training_load')
    if g and ext not in state['raw'] and g[H['load']] and il:
        ratios.append(float(g[H['load']]) / float(il))
if len(ratios) >= 2:
    ratios.sort()
    state['factor'] = round(ratios[len(ratios) // 2], 3)
F = state['factor'] or 1.0
print(f'Load scale {F} from {len(ratios)} shared activities')
seen = {r[0] for r in rows} | {(r[1], r[H['start_time']], r[2]) for r in rows}
_, sess = read('all_sessions.csv')
SPORT = {'Run': ('run', 'outdoor'), 'TrailRun': ('run', 'outdoor'), 'VirtualRun': ('run', 'indoor'), 'Treadmill': ('run', 'indoor'),
         'Ride': ('bike', 'outdoor'), 'GravelRide': ('bike', 'outdoor'), 'MountainBikeRide': ('bike', 'outdoor'), 'VirtualRide': ('bike', 'indoor')}
GROUP = {'run': 'Run', 'bike': 'Bike'}
new = 0
for a in sorted(acts, key=lambda a: a.get('start_date_local') or ''):
    start = a.get('start_date_local') or ''
    date, st = start[:10], hhmm(start)
    t = a.get('type') or 'Other'
    sport, kind = SPORT.get(t, ('swim' if 'Swim' in t else 'other', 'outdoor'))
    ext = str(a.get('external_id') or '').split('.')[0]
    if ext in seen or str(a.get('id')) in seen or (date, st, sport) in seen:
        continue
    secs = pick(a, 'moving_time', 'elapsed_time') or 0
    raw = pick(a, 'icu_training_load', 'training_load')
    load = round(float(raw) * F) if raw not in (None, '') else None
    mins = round(secs / 60)
    # A session Garmin already exported (same day, same length) is not counted twice.
    if any(r[0] == date and abs(int(float(r[3] or 0)) - mins) <= 1 for r in sess):
        continue
    gtype = {'Run': 'running', 'TrailRun': 'trail_running', 'VirtualRun': 'treadmill_running', 'Ride': 'cycling', 'VirtualRide': 'indoor_cycling', 'Swim': 'lap_swimming', 'WeightTraining': 'strength_training', 'Walk': 'walking'}.get(t, t.lower())
    sess.append([date, GROUP.get(sport, 'Swim' if sport == 'swim' else 'Other'), gtype, str(mins), num(load, 0)])
    if raw not in (None, ''):
        state['sess'].append([date, gtype, str(mins), float(raw)])
        state['raw'][ext or str(a.get('id'))] = float(raw)
    if sport in ('run', 'bike'):
        r = [''] * len(head)
        spd = pick(a, 'average_speed')
        zones = a.get('icu_hr_zone_times') or []
        vals = {'activity_id': ext or str(a.get('id')), 'date': date, 'sport': sport, 'type': kind, 'name': a.get('name') or t,
                'duration_min': str(mins), 'distance_km': num((pick(a, 'distance') or 0) / 1000, 2), 'avg_hr': num(pick(a, 'average_heartrate'), 0),
                'elevation_m': num(pick(a, 'total_elevation_gain'), 0), 'load': num(load, 0), 'start_time': st,
                'avg_power_w': num(pick(a, 'icu_average_watts', 'average_watts'), 0) if sport == 'bike' else '',
                'avg_speed_kmh': num(spd * 3.6, 1) if spd and sport == 'bike' else '',
                'avg_pace': '%d:%02d' % divmod(round(1000 / spd), 60) if spd and sport == 'run' else ''}
        for i, z in enumerate(zones[:5]):
            vals[f'z{i + 1}_min'] = str(round(z / 60))
        for k, v in vals.items():
            r[H[k]] = v
        rows.append(r)
        if sport == 'run':
            hh, rr = read('run_history.csv')
            if date not in {x[0] for x in rr}:
                rr.append([date, '0', '0', '0', '0', '0', '0'])
                rr.sort(key=lambda x: x[0])
            for row in rr:
                if row[0] == date:
                    row[1] = num(float(row[1] or 0) + float(vals['distance_km'] or 0), 2)
                    for i in range(5):
                        row[2 + i] = str(int(row[2 + i] or 0) + int(vals.get(f'z{i + 1}_min') or 0))
            write('run_history.csv', hh, rr)
    new += 1
# apply the current scale to every intervals.icu activity and rebuild those days' total load
for r in rows:
    if r[0] in state['raw']:
        r[H['load']] = str(round(state['raw'][r[0]] * F))
key = {(d_, t_, m_): v for d_, t_, m_, v in state['sess']}
for r in sess:
    if (r[0], r[2], r[3]) in key:
        r[4] = str(round(key[(r[0], r[2], r[3])] * F))
write('activities.csv', head, rows)
hs, _ = read('all_sessions.csv')
write('all_sessions.csv', hs, sess)
days = {d_ for d_, *_ in state['sess']}
hd, dl = read('daily_load.csv')
tot = {}
for r in sess:
    if r[0] in days and r[4]:
        tot[r[0]] = tot.get(r[0], 0) + int(float(r[4]))
dl = [r for r in dl if r[0] not in days] + [[d_, str(v)] for d_, v in tot.items()]
dl.sort(key=lambda r: r[0])
write('daily_load.csv', hd, dl)
with open(SF, 'w') as f:
    json.dump(state, f)

hp, pr = read('profile.csv')
# FTP as set in intervals.icu (its cycling sport settings)
try:
    ath = get('')
    for ss in ath.get('sportSettings') or []:
        if 'Ride' in (ss.get('types') or []) and ss.get('ftp'):
            if 'ftp_intervals' not in hp:
                hp.append('ftp_intervals'); pr[0].append('')
            pr[0][hp.index('ftp_intervals')] = str(round(ss['ftp']))
            print('intervals.icu FTP', ss['ftp'])
except SystemExit as e:
    print('Could not read athlete settings:', e)
pr[0][hp.index('exported_at')] = dt.datetime.utcnow().strftime('%Y-%m-%dT%H:%M:00Z')
write('profile.csv', hp, pr)
print(f'Added {new} activities')
