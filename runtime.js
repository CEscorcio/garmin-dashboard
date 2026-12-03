// Minimal stand-in for the Claude dashboard runtime, so the page runs as a plain static site.
// Loads the CSV files in /data, evaluates calculations lazily, and redraws on data, filter or width changes.
(function () {
  const FILES = {
    activities: 'data/activities.csv',
    all_sessions: 'data/all_sessions.csv',
    body_battery: 'data/body_battery.csv',
    daily_load: 'data/daily_load.csv',
    health: 'data/health.csv',
    health_long: 'data/health_long.csv',
    profile: 'data/profile.csv',
    run_history: 'data/run_history.csv',
    sleep: 'data/sleep.csv',
    hrv: 'data/hrv.csv',
    zone_config: 'data/zones.csv',
  };

  const sources = {};   // id -> {status, data, columns, message}
  const calcs = {};     // id -> {inputs, fn}
  const calcCache = {}; // id -> result object
  const draws = {};     // name -> fn
  const listeners = [];
  const STORE_KEY = 'garmin-dashboard-params';
  let params = {};
  try { params = JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; } catch (e) { params = {}; }

  function parseCSV(text) {
    const rows = [];
    let row = [], field = '', inQ = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (inQ) {
        if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
        else field += c;
      } else if (c === '"') inQ = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else if (c !== '\r') field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    const header = rows.shift() || [];
    const data = rows.filter((r) => r.length > 1 || r[0] !== '').map((r) => {
      const o = {};
      header.forEach((h, j) => { const v = r[j]; o[h] = v === '' || v == null ? null : v; });
      return o;
    });
    data.columns = header;
    return data;
  }

  function result(status, data, extra) {
    return Object.assign({ status, data, message: '', refreshing: false, truncated: false, meta: null }, extra || {});
  }

  function data(id) {
    if (sources[id]) return sources[id];
    if (calcs[id]) {
      if (calcCache[id]) return calcCache[id];
      const ins = calcs[id].inputs.map(data);
      const bad = ins.find((d) => d.status !== 'ok');
      if (bad) return result(bad.status === 'loading' ? 'loading' : 'error', null, { message: bad.message });
      try {
        const out = calcs[id].fn(...ins.map((d) => d.data));
        const r = result('ok', out);
        if (Array.isArray(out) && out.length && typeof out[0] === 'object' && out[0]) r.columns = Object.keys(out[0]);
        calcCache[id] = r;
        return r;
      } catch (e) {
        console.error('calc ' + id, e);
        return (calcCache[id] = result('error', null, { message: String(e && e.message || e) }));
      }
    }
    if (FILES[id] === undefined) return result('missing', []);
    return result('loading', []);
  }

  function runDraw(name, el) {
    try { draws[name](el); } catch (e) { console.error('draw ' + name, e); }
  }
  function drawAll() {
    Object.keys(draws).forEach((name) => {
      document.querySelectorAll('[data-draw="' + name + '"]').forEach((el) => runDraw(name, el));
    });
  }
  function notify() {
    drawAll();
    listeners.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
  }
  let pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; notify(); });
  }

  const css = getComputedStyle(document.documentElement);
  const colors = ['--chart-1', '--chart-2', '--chart-3', '--chart-4', '--chart-5', '--chart-6']
    .map((v) => css.getPropertyValue(v).trim() || '#888');

  window.dash = {
    colors,
    data,
    calc(id, def) { calcs[id] = def; },
    loader() {},
    draw(name, fn) {
      if (typeof fn === 'function') {
        draws[name] = fn;
        if (document.readyState !== 'loading') document.querySelectorAll('[data-draw="' + name + '"]').forEach((el) => runDraw(name, el));
      } else if (draws[name]) {
        document.querySelectorAll('[data-draw="' + name + '"]').forEach((el) => runDraw(name, el));
      }
    },
    onData(fn) { listeners.push(fn); try { fn(); } catch (e) { console.error(e); } },
    params() { return Object.assign({}, params); },
    setParams(p) {
      Object.entries(p).forEach(([k, v]) => { if (v == null) delete params[k]; else params[k] = v; });
      try { localStorage.setItem(STORE_KEY, JSON.stringify(params)); } catch (e) { /* storage unavailable */ }
      schedule();
    },
    resetParams() { params = {}; try { localStorage.removeItem(STORE_KEY); } catch (e) { /* ignore */ } schedule(); },
    setLink(name) { try { history.replaceState(null, '', '#' + name); } catch (e) { location.hash = name; } },
    refresh() {},
  };

  Object.keys(FILES).forEach((id) => { sources[id] = result('loading', []); });
  Promise.all(Object.entries(FILES).map(([id, url]) =>
    fetch(url, { cache: 'no-cache' })
      .then((r) => { if (!r.ok) throw new Error(url + ' ' + r.status); return r.text(); })
      .then((t) => { const rows = parseCSV(t); sources[id] = result('ok', rows, { columns: rows.columns }); })
      .catch((e) => { console.error(e); sources[id] = result('error', [], { message: String(e.message || e) }); })
  )).then(() => { Object.keys(calcCache).forEach((k) => delete calcCache[k]); notify(); });

  window.addEventListener('dash:redraw', schedule);
  let lastW = window.innerWidth;
  window.addEventListener('resize', () => { if (window.innerWidth !== lastW) { lastW = window.innerWidth; schedule(); } });
})();
