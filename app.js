'use strict';
/* Lift Log — all data lives in this device's localStorage. No network calls. */

const KEY = 'liftlog.v1';
const $ = (s, r = document) => r.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : 0; };
const fmt = n => { n = Math.round(n * 10) / 10; return n.toLocaleString(undefined, { maximumFractionDigits: 1 }); };
const z = n => String(n).padStart(2, '0');
const dkey = (d = new Date()) => d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate());
const fromKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const shortDate = t => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const longDate = t => new Date(t).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const dur = ms => { const s = Math.max(0, Math.floor(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? `${h}:${z(m)}:${z(s % 60)}` : `${m}:${z(s % 60)}`; };
const e1rm = (w, r) => r <= 0 ? 0 : r === 1 ? w : w * (1 + r / 30); // Epley

const DEFAULT_EX = [
  'Bench Press', 'Incline Bench Press', 'Incline Dumbbell Press', 'Dumbbell Bench Press', 'Overhead Press',
  'Dumbbell Shoulder Press', 'Lateral Raise', 'Chest Fly', 'Dips', 'Push-up',
  'Squat', 'Front Squat', 'Leg Press', 'Romanian Deadlift', 'Deadlift', 'Lunge', 'Bulgarian Split Squat',
  'Leg Extension', 'Leg Curl', 'Hip Thrust', 'Calf Raise',
  'Pull-up', 'Chin-up', 'Lat Pulldown', 'Barbell Row', 'Dumbbell Row', 'Seated Cable Row', 'Face Pull',
  'Barbell Curl', 'Dumbbell Curl', 'Hammer Curl', 'Triceps Pushdown', 'Skull Crusher', 'Overhead Triceps Extension',
  'Plank', 'Hanging Leg Raise', 'Cable Crunch'
];

function fresh() {
  return {
    v: 1,
    settings: { unit: 'lb', rest: 90, cal: 2500, p: 180, c: 250, f: 80, lastBackup: 0, lib: LIB_VERSION },
    exercises: [...DEFAULT_EX, ...EXTRA_EXERCISES.map(x => x.name)].map(name => ({ id: uid(), name })),
    routines: [], workouts: [], active: null, bw: [], food: []
  };
}
const LIB_VERSION = 2; // bump when new exercises are added to the library
function migrate(d) {
  const f = fresh(), lib = (d.settings && d.settings.lib) || 1;
  for (const k in f) if (d[k] === undefined) d[k] = f[k];
  d.settings = { ...f.settings, ...d.settings, lib };
  if (lib < LIB_VERSION) { // add new library exercises to existing data (keeps everything you have)
    const have = new Set(d.exercises.map(e => e.name.toLowerCase()));
    EXTRA_EXERCISES.forEach(x => { if (!have.has(x.name.toLowerCase())) d.exercises.push({ id: uid(), name: x.name }); });
    d.settings.lib = LIB_VERSION;
  }
  return d;
}
function load() {
  try { const s = localStorage.getItem(KEY); if (s) return migrate(JSON.parse(s)); } catch (e) { console.error(e); }
  return fresh();
}
let db = load();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) { toast('⚠️ Could not save — storage full or blocked'); }
}

const ui = { tab: 'train', sheet: null, progEx: null, metric: 'e1rm', foodDate: dkey(), restShownOver: false };

/* ---------- lookups ---------- */
const exName = id => (db.exercises.find(e => e.id === id) || { name: 'Unknown' }).name;
const U = () => db.settings.unit;
const sorted = () => [...db.workouts].sort((a, b) => a.start - b.start);
function lastSets(exId, beforeTs = Infinity) {
  const ws = sorted().filter(w => w.start < beforeTs);
  for (let i = ws.length - 1; i >= 0; i--) {
    const ex = ws[i].exercises.find(e => e.exId === exId);
    if (ex && ex.sets.length) return ex.sets;
  }
  return [];
}
function sessions(exId) {
  return sorted().flatMap(w => {
    const ex = w.exercises.find(e => e.exId === exId);
    if (!ex || !ex.sets.length) return [];
    let best = 0, top = 0, vol = 0, bestSet = '';
    for (const s of ex.sets) {
      const W = num(s.w), R = num(s.r);
      const e = e1rm(W, R);
      if (e > best) { best = e; bestSet = `${fmt(W)}×${R}`; }
      top = Math.max(top, W); vol += W * R;
    }
    return [{ x: w.start, e1rm: best, top, vol, bestSet, sets: ex.sets.length }];
  });
}
const workoutVolume = w => w.exercises.reduce((a, e) => a + e.sets.reduce((b, s) => b + num(s.w) * num(s.r), 0), 0);
const workoutSets = w => w.exercises.reduce((a, e) => a + e.sets.length, 0);

/* ---------- toast & sound ---------- */
let toastT;
function toast(msg) {
  let t = $('.toast'); if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = msg; clearTimeout(toastT); toastT = setTimeout(() => t.remove(), 2800);
}
let actx;
function unlockAudio() { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch (e) {} }
function beep() {
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  if (!actx) return;
  [0, 0.25, 0.5].forEach(t => {
    const o = actx.createOscillator(), g = actx.createGain();
    o.frequency.value = 880; o.connect(g); g.connect(actx.destination);
    g.gain.setValueAtTime(0.25, actx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + t + 0.2);
    o.start(actx.currentTime + t); o.stop(actx.currentTime + t + 0.21);
  });
}

/* ---------- chart (single series line, SVG) ---------- */
function chart(pts, unit = '') {
  if (pts.length < 2) return `<div class="empty small">${pts.length ? 'Log one more entry to see a trend.' : 'No data yet.'}</div>`;
  const W = 340, H = 180, L = 44, R = 12, T = 16, B = 26;
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  let x0 = Math.min(...xs), x1 = Math.max(...xs); if (x0 === x1) x1 = x0 + 1;
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  const pad = (y1 - y0) * 0.15 || Math.max(1, Math.abs(y1) * 0.05); y0 -= pad; y1 += pad;
  const sx = x => L + (x - x0) / (x1 - x0) * (W - L - R);
  const sy = y => T + (1 - (y - y0) / (y1 - y0)) * (H - T - B);
  const ticks = [y0 + pad, (y0 + y1) / 2, y1 - pad];
  const grid = ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${sy(v)}" y2="${sy(v)}" stroke="#2e323a" stroke-width="1"/>
    <text x="${L - 6}" y="${sy(v) + 4}" text-anchor="end" font-size="11" fill="#9aa0ab">${fmt(v)}</text>`).join('');
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join('');
  const dots = pts.length <= 40 ? pts.map(p => `<circle cx="${sx(p.x)}" cy="${sy(p.y)}" r="4" fill="#4f8cff" stroke="#1a1c21" stroke-width="2"/>`).join('') : '';
  const data = pts.map(p => [Math.round(sx(p.x) * 10) / 10, Math.round(sy(p.y) * 10) / 10, `${shortDate(p.x)} · ${fmt(p.y)}${unit ? ' ' + unit : ''}`]);
  return `<div class="chart" data-pts="${esc(JSON.stringify(data))}" data-w="${W}">
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Trend chart">
      ${grid}
      <text x="${L}" y="${H - 6}" font-size="11" fill="#9aa0ab">${shortDate(x0)}</text>
      <text x="${W - R}" y="${H - 6}" font-size="11" fill="#9aa0ab" text-anchor="end">${shortDate(x1)}</text>
      <line class="xh" x1="0" x2="0" y1="${T}" y2="${H - B}" stroke="#9aa0ab" stroke-width="1" stroke-dasharray="3 3" visibility="hidden"/>
      <path d="${d}" fill="none" stroke="#4f8cff" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
      ${dots}
      <circle class="hl" r="6" fill="#4f8cff" stroke="#f2f3f5" stroke-width="2" visibility="hidden"/>
    </svg><div class="tip" hidden></div></div>`;
}
function chartPointer(e) {
  const c = e.target.closest('.chart');
  document.querySelectorAll('.chart .tip').forEach(t => { if (!c || !c.contains(t)) t.hidden = true; });
  if (!c) return;
  const pts = JSON.parse(c.dataset.pts), W = +c.dataset.w, svg = c.querySelector('svg');
  const r = svg.getBoundingClientRect(), vx = (e.clientX - r.left) / r.width * W;
  let best = pts[0]; for (const p of pts) if (Math.abs(p[0] - vx) < Math.abs(best[0] - vx)) best = p;
  const xh = svg.querySelector('.xh'), hl = svg.querySelector('.hl'), tip = c.querySelector('.tip');
  xh.setAttribute('x1', best[0]); xh.setAttribute('x2', best[0]); xh.setAttribute('visibility', 'visible');
  hl.setAttribute('cx', best[0]); hl.setAttribute('cy', best[1]); hl.setAttribute('visibility', 'visible');
  tip.hidden = false; tip.textContent = best[2];
  const pct = Math.min(80, Math.max(20, best[0] / W * 100)); tip.style.left = pct + '%';
}
document.addEventListener('pointerdown', chartPointer);
document.addEventListener('pointermove', e => { if (e.target.closest('.chart')) chartPointer(e); });

/* ---------- views ---------- */
const views = {};

views.train = () => {
  const a = db.active;
  if (!a) {
    const weekStart = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return +d; })();
    const wk = db.workouts.filter(w => w.start >= weekStart);
    const last = sorted().pop();
    return `<h1>Train</h1>
      <div class="stats">
        <div class="stat"><b>${wk.length}</b><span>workouts this week</span></div>
        <div class="stat"><b>${wk.reduce((a, w) => a + workoutSets(w), 0)}</b><span>sets this week</span></div>
        <div class="stat"><b>${db.workouts.length}</b><span>all time</span></div>
      </div>
      ${last ? `<p class="muted small">Last: ${esc(last.name)} · ${longDate(last.start)}</p>` : ''}
      ${db.workouts.length ? recoveryCard() : ''}
      <button class="primary block big" data-a="startEmpty" style="margin:14px 0">Start empty workout</button>
      <div class="row between"><h2>Routines</h2><button class="ghost" data-a="newRoutine">+ New</button></div>
      ${db.routines.length ? db.routines.map(r => `<div class="card">
        <div class="row between"><h3 class="grow">${esc(r.name)}</h3><button class="ghost" data-a="editRoutine" data-id="${r.id}">Edit</button></div>
        <p class="muted small" style="margin:6px 0 10px">${r.items.map(i => `${esc(exName(i.exId))} ×${i.sets}`).join(' · ') || 'No exercises'}</p>
        <button class="primary block" data-a="startRoutine" data-id="${r.id}">Start</button></div>`).join('')
        : `<div class="card empty">No routines yet. Make one for each workout day, like “Push”, “Pull” and “Legs”.</div>`}`;
  }
  return `<div class="row between" style="margin-top:8px">
      <input value="${esc(a.name)}" data-f="wname" style="font-size:22px;font-weight:700;background:none;padding:4px 0">
    </div>
    <div class="row between" style="margin-bottom:12px">
      <span class="muted">⏱ <span data-elapsed>${dur(Date.now() - a.start)}</span></span>
      <div class="row"><button class="danger" data-a="cancelWorkout">Discard</button><button class="primary" data-a="finish">Finish</button></div>
    </div>
    ${workoutMapCard(a)}
    ${a.exercises.map((ex, ei) => {
      const prev = lastSets(ex.exId, a.start);
      return `<div class="card ex-card">
        <div class="row between"><h3 class="grow" data-a="guide" data-name="${esc(exName(ex.exId))}" style="cursor:pointer">${esc(exName(ex.exId))} <span class="muted small">ⓘ</span></h3>
          <button class="icon" data-a="moveEx" data-e="${ei}" data-d="-1" aria-label="Move up">↑</button>
          <button class="icon danger" data-a="removeEx" data-e="${ei}" aria-label="Remove">✕</button></div>
        <table class="sets"><tr><th>Set</th><th>Previous</th><th>${U()}</th><th>Reps</th><th>✓</th><th></th></tr>
        ${ex.sets.map((s, si) => {
          const p = prev[si];
          return `<tr class="${s.done ? 'done' : ''}">
            <td class="num">${si + 1}</td>
            <td class="prev">${p ? `${fmt(num(p.w))}×${num(p.r)}` : '—'}</td>
            <td><input inputmode="decimal" data-f="w" data-e="${ei}" data-s="${si}" value="${esc(s.w)}" placeholder="${p ? fmt(num(p.w)) : ''}"></td>
            <td><input inputmode="numeric" data-f="r" data-e="${ei}" data-s="${si}" value="${esc(s.r)}" placeholder="${p ? num(p.r) : ''}"></td>
            <td><button class="check" data-a="toggleSet" data-e="${ei}" data-s="${si}" aria-label="Done">✓</button></td>
            <td><button class="del-set" data-a="delSet" data-e="${ei}" data-s="${si}" aria-label="Delete set">✕</button></td></tr>`;
        }).join('')}</table>
        <button class="block" data-a="addSet" data-e="${ei}" style="margin-top:8px">+ Add set</button></div>`;
    }).join('')}
    <button class="block big" data-a="pick" data-for="active">+ Add exercise</button>`;
};

views.history = () => {
  const ws = sorted().reverse();
  if (!ws.length) return `<h1>History</h1><div class="card empty">Finished workouts show up here.</div>`;
  let month = '', out = '<h1>History</h1>';
  for (const w of ws) {
    const m = new Date(w.start).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    if (m !== month) { out += `<h2>${m}</h2>`; month = m; }
    out += `<div class="card" data-a="openWorkout" data-id="${w.id}">
      <div class="row between"><h3>${esc(w.name)}</h3>${w.prs?.length ? `<span class="pill pr">🏆 ${w.prs.length} PR</span>` : ''}</div>
      <div class="muted small">${longDate(w.start)} · ${dur(w.end - w.start)} · ${workoutSets(w)} sets · ${fmt(workoutVolume(w))} ${U()}</div>
      <div class="small" style="margin-top:6px">${w.exercises.map(e => esc(exName(e.exId))).join(', ')}</div></div>`;
  }
  return out;
};

views.progress = () => {
  const bw = [...db.bw].sort((a, b) => a.t - b.t);
  const last = bw[bw.length - 1];
  const trained = db.exercises.filter(e => db.workouts.some(w => w.exercises.some(x => x.exId === e.id)));
  if (!ui.progEx || !trained.some(e => e.id === ui.progEx)) ui.progEx = trained[0]?.id || null;
  let exHtml = `<div class="card empty">Finish a workout to see exercise progress.</div>`;
  if (ui.progEx) {
    const ss = sessions(ui.progEx);
    const key = ui.metric;
    const label = { e1rm: 'Estimated 1-rep max', top: 'Heaviest weight', vol: 'Volume (weight × reps)' }[key];
    const best = k => ss.reduce((m, s) => s[k] > m[k] ? s : m, ss[0]);
    exHtml = `<select data-f="progEx">${trained.map(e => `<option value="${e.id}" ${e.id === ui.progEx ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select>
      <div class="seg" style="margin:10px 0">${[['e1rm', 'Est. 1RM'], ['top', 'Top weight'], ['vol', 'Volume']].map(([k, l]) => `<button class="${k === key ? 'on' : ''}" data-a="metric" data-k="${k}">${l}</button>`).join('')}</div>
      <div class="card"><div class="muted small">${label}</div>${chart(ss.map(s => ({ x: s.x, y: s[key] })), U())}</div>
      <div class="stats">
        <div class="stat"><b>${fmt(best('top').top)}</b><span>best weight (${U()})</span></div>
        <div class="stat"><b>${fmt(best('e1rm').e1rm)}</b><span>best est. 1RM</span></div>
        <div class="stat"><b>${ss.length}</b><span>sessions</span></div>
      </div>
      <div class="card list" style="margin-top:12px">${ss.slice(-8).reverse().map(s => `<div class="item"><span class="grow">${longDate(s.x)}</span><span class="muted small">${s.sets} sets · best ${s.bestSet}</span></div>`).join('')}</div>`;
  }
  return `<h1>Progress</h1>
    <div class="card">
      <div class="row between"><h3>Body weight</h3><span class="muted">${last ? `${fmt(last.w)} ${U()} · ${shortDate(last.t)}` : ''}</span></div>
      <div class="row" style="margin:10px 0"><input inputmode="decimal" id="bwIn" placeholder="Today’s weight (${U()})"><button class="primary" data-a="logBw">Log</button></div>
      ${chart(bw.map(b => ({ x: b.t, y: b.w })), U())}
      ${bw.length ? `<button class="ghost" data-a="bwList">All entries (${bw.length})</button>` : ''}
    </div>
    <h2>Exercises</h2>${exHtml}`;
};

views.food = () => {
  const s = db.settings, day = ui.foodDate;
  const items = db.food.filter(f => f.d === day);
  const tot = items.reduce((a, f) => ({ cal: a.cal + num(f.cal), p: a.p + num(f.p), c: a.c + num(f.c), f: a.f + num(f.f) }), { cal: 0, p: 0, c: 0, f: 0 });
  const bar = (v, g) => `<div class="bar ${g && v > g ? 'over' : ''}"><i style="width:${g ? Math.min(100, v / g * 100) : 0}%"></i></div>`;
  const recent = []; const seen = new Set();
  for (const f of [...db.food].reverse()) { const k = f.name.toLowerCase(); if (!seen.has(k)) { seen.add(k); recent.push(f); } if (recent.length >= 12) break; }
  const isToday = day === dkey();
  // 7-day average calories (days with entries)
  const days = {}; db.food.forEach(f => { const age = (fromKey(dkey()) - fromKey(f.d)) / 864e5; if (age >= 0 && age < 7) days[f.d] = (days[f.d] || 0) + num(f.cal); });
  const nd = Object.keys(days).length; const avg = nd ? Object.values(days).reduce((a, b) => a + b, 0) / nd : 0;
  return `<h1>Food</h1>
    <div class="datebar"><button class="icon" data-a="day" data-d="-1" aria-label="Previous day">‹</button>
      <b>${isToday ? 'Today' : fromKey(day).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</b>
      <button class="icon" data-a="day" data-d="1" ${isToday ? 'disabled style="opacity:.3"' : ''} aria-label="Next day">›</button></div>
    <div class="card">
      <div class="row between"><b style="font-size:22px">${fmt(tot.cal)} <span class="muted small">/ ${fmt(s.cal)} kcal</span></b><span class="muted small">${fmt(Math.max(0, s.cal - tot.cal))} left</span></div>
      ${bar(tot.cal, s.cal)}
      <div class="stats" style="margin-top:12px">
        ${[['Protein', tot.p, s.p], ['Carbs', tot.c, s.c], ['Fat', tot.f, s.f]].map(([l, v, g]) => `<div><div class="small"><b>${fmt(v)}</b><span class="muted"> / ${fmt(g)}g</span></div><div class="muted small">${l}</div>${bar(v, g)}</div>`).join('')}
      </div>
      ${nd ? `<div class="muted small" style="margin-top:10px">7-day average: ${fmt(avg)} kcal over ${nd} logged day${nd > 1 ? 's' : ''}</div>` : ''}
    </div>
    <div class="card">
      <h3>Add food</h3>
      <input id="fName" placeholder="Food (e.g. Chicken breast 6 oz)" style="margin-top:10px">
      <div class="grid4" style="margin-top:8px">
        <input id="fCal" inputmode="decimal" placeholder="kcal"><input id="fP" inputmode="decimal" placeholder="P g">
        <input id="fC" inputmode="decimal" placeholder="C g"><input id="fF" inputmode="decimal" placeholder="F g"></div>
      <button class="primary block" data-a="addFood" style="margin-top:10px">Add</button>
      ${recent.length ? `<label>Quick add</label><div class="chips">${recent.map(f => `<button data-a="quickFood" data-id="${f.id}">${esc(f.name)} · ${fmt(num(f.cal))}</button>`).join('')}</div>` : ''}
    </div>
    ${items.length ? `<div class="card list">${items.map(f => `<div class="item"><div class="grow"><div>${esc(f.name)}</div>
      <div class="muted small">${fmt(num(f.cal))} kcal · P ${fmt(num(f.p))} · C ${fmt(num(f.c))} · F ${fmt(num(f.f))}</div></div>
      <button class="icon danger" data-a="delFood" data-id="${f.id}" aria-label="Delete">✕</button></div>`).join('')}</div>` : `<div class="empty">Nothing logged ${isToday ? 'today' : 'this day'}.</div>`}`;
};

views.more = () => {
  const s = db.settings;
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  const days = s.lastBackup ? Math.floor((Date.now() - s.lastBackup) / 864e5) : null;
  return `<h1>Settings</h1>
    ${!standalone ? `<div class="card"><b>Install on your iPhone</b><p class="muted small" style="margin:6px 0 0">In Safari, tap the Share button, then <b>Add to Home Screen</b>. Then always open the app from the Home Screen icon. iOS keeps a Home Screen app's data much more reliably than a website's.</p></div>` : ''}
    <div class="card">
      <label>Weight unit</label>
      <div class="seg">${['lb', 'kg'].map(u => `<button class="${s.unit === u ? 'on' : ''}" data-a="unit" data-u="${u}">${u}</button>`).join('')}</div>
      <label>Default rest timer (seconds)</label><input inputmode="numeric" data-f="set" data-k="rest" value="${s.rest}">
    </div>
    <div class="card"><h3>Daily nutrition goals</h3>
      <div class="grid4">${[['cal', 'kcal'], ['p', 'Protein g'], ['c', 'Carbs g'], ['f', 'Fat g']].map(([k, l]) => `<div><label>${l}</label><input inputmode="numeric" data-f="set" data-k="${k}" value="${s[k]}"></div>`).join('')}</div>
    </div>
    <div class="card"><h3>Smart Coach answers</h3>
      <p class="muted small" style="margin:6px 0">Lets the Coach answer anything using Google Gemini with Google Search, personalized with your training data. It’s free: get a key at <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a> (sign in with Google → <b>Create API key</b>), then paste it here.</p>
      ${s.gkey ? `<p class="small">✅ Key saved (…${esc(s.gkey.slice(-4))})${s.gmodel ? ` · model ${esc(s.gmodel)}` : ''}</p>
        <div class="row"><button class="grow" data-a="testKey">Test key</button><button class="grow danger" data-a="removeKey">Remove key</button></div>`
      : `<div class="row"><input id="gkeyIn" type="password" autocomplete="off" placeholder="Paste your Gemini API key"><button class="primary" data-a="saveKey">Save</button></div>`}
      <p class="muted small" style="margin:8px 0 0">The key stays on this phone. When you ask a question, the question plus a short summary of your recent training and food goes to Google. On the free tier Google may use it to improve its products. Without a key, or offline, the Coach uses its built-in answers.</p>
    </div>
    <div class="card"><div class="row between"><h3>Exercises</h3><button class="ghost" data-a="manageEx">Manage (${db.exercises.length})</button></div></div>
    <div class="card"><h3>Backup</h3>
      <p class="muted small" style="margin:6px 0 10px">Your data is stored only on this phone. If you delete the app or switch phones, it’s gone unless you have a backup file. Save one to the Files app or iCloud Drive now and then.<br>
      ${days === null ? '<b style="color:var(--warn)">Not backed up yet.</b>' : `Last backup: ${days === 0 ? 'today' : days + ' days ago'}.`}</p>
      <div class="row"><button class="primary grow" data-a="export">Export backup</button><button class="grow" data-a="import">Import backup</button></div>
      <input type="file" id="importFile" accept="application/json,.json" hidden>
    </div>
    <div class="card"><p class="muted small" style="margin:0 0 10px" id="persist"></p>
      <button class="danger block" data-a="wipe">Erase all data</button></div>
    <p class="muted small" style="text-align:center">Lift Log · ${db.workouts.length} workouts · ${db.food.length} food entries</p>`;
};

views.coach = () => coachView();

/* ---------- sheets ---------- */
function openSheet(s) { ui.sheet = s; renderSheet(); }
function closeSheet() { ui.sheet = null; renderSheet(); }
function renderSheet() {
  let bg = $('.sheet-bg');
  if (!ui.sheet) { bg?.remove(); document.body.style.overflow = ''; return; }
  if (!bg) { bg = document.createElement('div'); bg.className = 'sheet-bg'; bg.innerHTML = '<div class="sheet"></div>'; document.body.appendChild(bg);
    bg.addEventListener('click', e => { if (e.target === bg) closeSheet(); }); }
  document.body.style.overflow = 'hidden';
  const sh = bg.firstChild, s = ui.sheet;
  const head = (t, right = '') => `<div class="head row between"><h2 style="margin:0">${t}</h2><div class="row">${right}<button class="ghost" data-a="closeSheet">Done</button></div></div>`;
  if (s.type === 'picker') {
    sh.innerHTML = head('Add exercise') + `<input id="exSearch" placeholder="Search ${db.exercises.length} exercises or create one…" autocomplete="off">
      <div class="seg" id="pickGroups" style="margin-top:8px;overflow-x:auto">${['All', ...Object.keys(BODY_GROUPS)].map(g => `<button class="${(ui.pickGroup || 'All') === g ? 'on' : ''}" data-a="pickGroup" data-g="${g}">${g}</button>`).join('')}</div>
      <div class="list" id="exList"></div>`;
    renderPicker('');
  } else if (s.type === 'routine') {
    const r = s.draft;
    sh.innerHTML = head(r.isNew ? 'New routine' : 'Edit routine') + `
      <label>Name</label><input data-f="rname" value="${esc(r.name)}" placeholder="e.g. Push Day">
      <div class="list" style="margin-top:10px">${r.items.map((it, i) => `<div class="item"><span class="grow">${esc(exName(it.exId))}</span>
        <button class="icon" data-a="rSets" data-i="${i}" data-d="-1">−</button><span style="width:52px;text-align:center">${it.sets} sets</span>
        <button class="icon" data-a="rSets" data-i="${i}" data-d="1">+</button>
        <button class="icon" data-a="rMove" data-i="${i}">↑</button>
        <button class="icon danger" data-a="rDel" data-i="${i}">✕</button></div>`).join('')}</div>
      <button class="block" data-a="pick" data-for="routine" style="margin:10px 0">+ Add exercise</button>
      <button class="primary block big" data-a="saveRoutine">Save routine</button>
      ${r.isNew ? '' : `<button class="danger block" data-a="deleteRoutine" style="margin-top:10px">Delete routine</button>`}`;
  } else if (s.type === 'workout') {
    const w = db.workouts.find(x => x.id === s.id);
    if (!w) return closeSheet();
    sh.innerHTML = head(esc(w.name)) + `<p class="muted small">${longDate(w.start)} · ${dur(w.end - w.start)} · ${fmt(workoutVolume(w))} ${U()} volume</p>
      ${w.exercises.map(e => `<div class="card"><div class="row between"><h3>${esc(exName(e.exId))}</h3>${w.prs?.includes(e.exId) ? '<span class="pill pr">🏆 PR</span>' : ''}</div>
        <div class="small" style="margin-top:6px">${e.sets.map((st, i) => `<div class="row between"><span class="muted">Set ${i + 1}</span><span>${fmt(num(st.w))} ${U()} × ${num(st.r)}</span></div>`).join('')}</div></div>`).join('')}
      <button class="block" data-a="asRoutine" data-id="${w.id}">Save as routine</button>
      <button class="danger block" data-a="deleteWorkout" data-id="${w.id}" style="margin-top:10px">Delete workout</button>`;
  } else if (s.type === 'exercises') {
    const ex = [...db.exercises].sort((a, b) => a.name.localeCompare(b.name));
    sh.innerHTML = head('Exercises') + `<div class="list">${ex.map(e => `<div class="item"><span class="grow">${esc(e.name)}<br><span class="muted small">${muscleList(musclesOf(e.id).p) || 'No muscles set'}</span></span>
      <button class="ghost" data-a="editMuscles" data-id="${e.id}">Muscles</button><button class="ghost" data-a="renameEx" data-id="${e.id}">Rename</button><button class="icon danger" data-a="deleteEx" data-id="${e.id}">✕</button></div>`).join('')}</div>`;
  } else if (s.type === 'muscles') {
    sh.innerHTML = head('Muscles worked') + muscleEditorHtml(s.id);
  } else if (s.type === 'guide') {
    sh.innerHTML = head('Exercise guide') + guideHtml(s.name);
    sh.scrollTop = 0;
  } else if (s.type === 'bw') {
    const bw = [...db.bw].sort((a, b) => b.t - a.t);
    sh.innerHTML = head('Body weight') + `<div class="list">${bw.map(b => `<div class="item"><span class="grow">${longDate(b.t)}</span><b>${fmt(b.w)} ${U()}</b>
      <button class="icon danger" data-a="delBw" data-id="${b.id}">✕</button></div>`).join('')}</div>`;
  }
}
function renderPicker(q) {
  const list = $('#exList'); if (!list) return;
  const ql = q.trim().toLowerCase();
  const g = ui.pickGroup || 'All';
  const ex = db.exercises.filter(e => e.name.toLowerCase().includes(ql) && inGroup(musclesOf(e.id), g)).sort((a, b) => a.name.localeCompare(b.name));
  const exact = db.exercises.some(e => e.name.toLowerCase() === ql);
  const create = ql && !exact ? `<div class="item"><button class="${ex.length ? '' : 'primary '}block" data-a="createEx">+ Create “${esc(q.trim())}”</button></div>` : '';
  list.innerHTML = (ex.length ? '' : create) + ex.map(e => `<div class="item" data-a="pickEx" data-id="${e.id}" style="cursor:pointer"><span class="grow">${esc(e.name)}<br><span class="muted small">${muscleList(musclesOf(e.id).p)}</span></span><span class="muted">+</span></div>`).join('') + (ex.length ? create : '');
}

/* ---------- rest timer ---------- */
function startRest() {
  if (!db.active) return;
  db.active.restEnd = Date.now() + db.settings.rest * 1000; ui.restShownOver = false; save(); renderRest();
}
function renderRest() {
  let el = $('.rest');
  const end = db.active?.restEnd;
  if (!end || Date.now() - end > 20000) { el?.remove(); return; }
  if (!el) { el = document.createElement('div'); el.className = 'rest';
    el.innerHTML = `<span class="time"></span><button data-a="rest" data-d="-15">−15</button><button data-a="rest" data-d="15">+15</button><button data-a="rest" data-d="0">Skip</button>`;
    document.body.appendChild(el); }
  const left = end - Date.now();
  el.classList.toggle('over', left <= 0);
  el.querySelector('.time').textContent = left > 0 ? 'Rest ' + dur(left + 999) : 'Rest done 💪';
  if (left <= 0 && !ui.restShownOver) { ui.restShownOver = true; beep(); }
}
setInterval(() => {
  if (db.active) { const e = $('[data-elapsed]'); if (e) e.textContent = dur(Date.now() - db.active.start); }
  renderRest();
}, 250);

/* ---------- actions ---------- */
function newActive(name, exercises, routineId = null) {
  db.active = { id: uid(), start: Date.now(), name, exercises, restEnd: 0, routineId };
  save(); render(); window.scrollTo(0, 0);
}
function finishWorkout() {
  const a = db.active;
  const exercises = a.exercises.map(e => ({ exId: e.exId, sets: e.sets.filter(s => s.done).map(s => ({ w: num(s.w), r: num(s.r) })) })).filter(e => e.sets.length);
  if (!exercises.length) {
    if (confirm('No sets are checked off. Discard this workout?')) { db.active = null; save(); render(); }
    return;
  }
  const prs = [];
  for (const e of exercises) {
    const prior = sessions(e.exId);
    if (!prior.length) continue;
    const pe = Math.max(...prior.map(s => s.e1rm)), pt = Math.max(...prior.map(s => s.top));
    const ne = Math.max(...e.sets.map(s => e1rm(s.w, s.r))), nt = Math.max(...e.sets.map(s => s.w));
    if (ne > pe + 1e-9 || nt > pt + 1e-9) prs.push(e.exId);
  }
  const w = { id: a.id, name: a.name || 'Workout', start: a.start, end: Date.now(), exercises, prs, routineId: a.routineId || null };
  db.workouts.push(w); db.active = null; save();
  ui.tab = 'history'; render(); window.scrollTo(0, 0);
  toast(prs.length ? `🏆 Workout saved, with ${prs.length} new PR${prs.length > 1 ? 's' : ''}!` : '✅ Workout saved');
}
async function exportData() {
  const name = `liftlog-backup-${dkey()}.json`;
  const blob = new Blob([JSON.stringify({ ...db, settings: { ...db.settings, gkey: '', gmodel: '' } })], { type: 'application/json' }); // never put the API key in a backup file
  const file = new File([blob], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: 'Lift Log backup' });
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
    db.settings.lastBackup = Date.now(); save(); render(); toast('Backup created. Choose “Save to Files” to keep it.');
  } catch (e) { if (e.name !== 'AbortError') toast('Export failed: ' + e.message); }
}

const A = {
  tab: el => { ui.tab = el.dataset.t; closeSheet(); render(); window.scrollTo(0, 0); },
  startEmpty: () => newActive('Workout', []),
  startRoutine: el => {
    if (db.active) return toast('Finish your current workout first');
    const r = db.routines.find(x => x.id === el.dataset.id);
    ui.tab = 'train';
    newActive(r.name, r.items.map(i => ({ exId: i.exId, sets: Array.from({ length: i.sets }, () => ({ w: '', r: '', done: false })) })), r.id);
  },
  cancelWorkout: () => { if (confirm('Discard this workout? Its sets will not be saved.')) { db.active = null; save(); render(); } },
  finish: finishWorkout,
  toggleSet: el => {
    unlockAudio();
    const ex = db.active.exercises[+el.dataset.e], s = ex.sets[+el.dataset.s];
    if (!s.done) {
      const p = lastSets(ex.exId, db.active.start)[+el.dataset.s];
      if (s.w === '' && p) s.w = String(num(p.w));
      if (s.r === '' && p) s.r = String(num(p.r));
      if (s.w === '') s.w = '0';
      if (!(num(s.r) > 0)) { save(); render(); return toast('Enter reps first'); }
      s.done = true; save(); render(); startRest();
    } else { s.done = false; save(); render(); }
  },
  addSet: el => {
    const ex = db.active.exercises[+el.dataset.e], l = ex.sets[ex.sets.length - 1];
    ex.sets.push({ w: l ? l.w : '', r: l ? l.r : '', done: false }); save(); render();
  },
  delSet: el => { db.active.exercises[+el.dataset.e].sets.splice(+el.dataset.s, 1); save(); render(); },
  removeEx: el => { if (confirm('Remove this exercise from the workout?')) { db.active.exercises.splice(+el.dataset.e, 1); save(); render(); } },
  moveEx: el => { const i = +el.dataset.e, x = db.active.exercises; if (i > 0) { [x[i - 1], x[i]] = [x[i], x[i - 1]]; save(); render(); } },
  pick: el => {
    const prev = ui.sheet;
    openSheet({ type: 'picker', for: el.dataset.for, back: prev });
    setTimeout(() => $('#exSearch')?.focus(), 50);
  },
  pickEx: el => addPicked(el.dataset.id),
  pickGroup: el => { ui.pickGroup = el.dataset.g; document.querySelectorAll('#pickGroups button').forEach(b => b.classList.toggle('on', b === el)); renderPicker($('#exSearch').value); },
  createEx: () => {
    const name = $('#exSearch').value.trim(); if (!name) return;
    const e = { id: uid(), name }; db.exercises.push(e); save(); addPicked(e.id);
  },
  closeSheet: () => { const b = ui.sheet?.back; b ? openSheet(b) : closeSheet(); },
  rest: el => {
    const d = +el.dataset.d; if (!db.active) return;
    if (!d) db.active.restEnd = 0; else db.active.restEnd = Math.max(Date.now(), db.active.restEnd) + d * 1000;
    if (d) ui.restShownOver = db.active.restEnd <= Date.now();
    save(); renderRest();
  },
  newRoutine: () => openSheet({ type: 'routine', draft: { id: uid(), name: '', items: [], isNew: true } }),
  editRoutine: el => { const r = db.routines.find(x => x.id === el.dataset.id); openSheet({ type: 'routine', draft: JSON.parse(JSON.stringify(r)) }); },
  rSets: el => { const it = ui.sheet.draft.items[+el.dataset.i]; it.sets = Math.max(1, Math.min(20, it.sets + +el.dataset.d)); renderSheet(); },
  rMove: el => { const i = +el.dataset.i, x = ui.sheet.draft.items; if (i > 0) { [x[i - 1], x[i]] = [x[i], x[i - 1]]; renderSheet(); } },
  rDel: el => { ui.sheet.draft.items.splice(+el.dataset.i, 1); renderSheet(); },
  saveRoutine: () => {
    const r = ui.sheet.draft; r.name = r.name.trim() || 'Routine'; delete r.isNew;
    const i = db.routines.findIndex(x => x.id === r.id); i >= 0 ? db.routines[i] = r : db.routines.push(r);
    save(); closeSheet(); render(); toast('Routine saved');
  },
  deleteRoutine: () => { if (!confirm('Delete this routine?')) return; db.routines = db.routines.filter(x => x.id !== ui.sheet.draft.id); save(); closeSheet(); render(); },
  openWorkout: el => openSheet({ type: 'workout', id: el.dataset.id }),
  deleteWorkout: el => { if (!confirm('Delete this workout permanently?')) return; db.workouts = db.workouts.filter(w => w.id !== el.dataset.id); save(); closeSheet(); render(); },
  asRoutine: el => {
    const w = db.workouts.find(x => x.id === el.dataset.id);
    openSheet({ type: 'routine', draft: { id: uid(), name: w.name, isNew: true, items: w.exercises.map(e => ({ exId: e.exId, sets: e.sets.length })) } });
  },
  metric: el => { ui.metric = el.dataset.k; render(); },
  logBw: () => {
    const v = num($('#bwIn').value); if (!(v > 0)) return toast('Enter your weight');
    const today = dkey(); const ex = db.bw.find(b => dkey(new Date(b.t)) === today);
    if (ex) { ex.w = v; ex.t = Date.now(); } else db.bw.push({ id: uid(), t: Date.now(), w: v });
    save(); render(); toast(ex ? 'Updated today’s weight' : 'Weight logged');
  },
  bwList: () => openSheet({ type: 'bw' }),
  delBw: el => { db.bw = db.bw.filter(b => b.id !== el.dataset.id); save(); renderSheet(); render(); },
  day: el => { const d = fromKey(ui.foodDate); d.setDate(d.getDate() + +el.dataset.d); if (dkey(d) <= dkey()) { ui.foodDate = dkey(d); render(); } },
  addFood: () => {
    const name = $('#fName').value.trim(); if (!name) return toast('Enter a food name');
    db.food.push({ id: uid(), d: ui.foodDate, name, cal: num($('#fCal').value), p: num($('#fP').value), c: num($('#fC').value), f: num($('#fF').value) });
    save(); render();
  },
  quickFood: el => { const f = db.food.find(x => x.id === el.dataset.id); db.food.push({ ...f, id: uid(), d: ui.foodDate }); save(); render(); toast(`Added ${f.name}`); },
  delFood: el => { db.food = db.food.filter(f => f.id !== el.dataset.id); save(); render(); },
  unit: el => { db.settings.unit = el.dataset.u; save(); render(); },
  manageEx: () => openSheet({ type: 'exercises' }),
  renameEx: el => { const e = db.exercises.find(x => x.id === el.dataset.id); const n = prompt('Rename exercise', e.name); if (n && n.trim()) { e.name = n.trim(); save(); renderSheet(); } },
  deleteEx: el => {
    const id = el.dataset.id;
    const used = db.workouts.some(w => w.exercises.some(e => e.exId === id)) || db.routines.some(r => r.items.some(i => i.exId === id)) || db.active?.exercises.some(e => e.exId === id);
    if (used) return toast('That exercise is used in your history or routines, so it can’t be deleted. You can rename it.');
    db.exercises = db.exercises.filter(e => e.id !== id); save(); renderSheet();
  },
  coachAsk: el => coachAsk(el.dataset.q),
  coachClear: () => { ui.coachLog = []; render(); },
  topic: el => { const t = COACH_TOPICS.find(x => x.id === el.dataset.id); ui.tab = 'coach'; closeSheet(); ui.coachLog = [{ q: t.t, html: topicCard(t) }, ...(ui.coachLog || [])].slice(0, 20); render(); window.scrollTo(0, 0); },
  guide: el => openSheet({ type: 'guide', name: el.dataset.name }),
  addToWorkout: el => {
    if (!db.active) return toast('Start a workout first');
    const id = el.dataset.id, n = +el.dataset.n || 3;
    if (db.active.exercises.some(e => e.exId === id)) return toast('Already in your workout');
    db.active.exercises.push({ exId: id, sets: Array.from({ length: n }, () => ({ w: '', r: '', done: false })) });
    save(); el.disabled = true; el.textContent = '✓ Added'; toast(`Added ${exName(id)} to ${db.active.name}`);
  },
  saveKey: () => { const k = $('#gkeyIn').value.trim(); if (k.length < 20) return toast('That doesn’t look like a full key'); db.settings.gkey = k; db.settings.gmodel = ''; save(); render(); testGeminiKey(); },
  testKey: () => { toast('Testing…'); testGeminiKey(); },
  removeKey: () => { if (confirm('Remove your Gemini key from this phone?')) { db.settings.gkey = ''; db.settings.gmodel = ''; save(); render(); } },
  editMuscles: el => openSheet({ type: 'muscles', id: el.dataset.id, back: ui.sheet }),
  muCycle: el => { cycleMuscle(ui.sheet.id, el.dataset.m); renderSheet(); render(); },
  muReset: () => { delete db.exercises.find(x => x.id === ui.sheet.id).mu; save(); renderSheet(); render(); },
  muscleTap: el => {
    const m = el.dataset.m;
    if (ui.sheet?.type === 'muscles') { cycleMuscle(ui.sheet.id, m); renderSheet(); render(); return; }
    const s = muscleStatus()[m];
    toast(`${MUSCLE_NAMES[m]}: ${s.state === 'recovering' ? `${Math.round(s.frac * 100)}% recovered (ready in ~${s.readyIn}h)` : s.state === 'priority' ? `prioritize (${fmt(s.week)}/${WEEKLY_TARGET} sets this week)` : `ready (${fmt(s.week)} sets this week)`}`);
  },
  export: exportData,
  import: () => $('#importFile').click(),
  wipe: () => {
    if (!confirm('Erase ALL workouts, routines, body weight and food data from this phone?')) return;
    if (!confirm('Are you sure? This can’t be undone unless you have a backup.')) return;
    db = fresh(); save(); render(); toast('All data erased');
  }
};
function addPicked(id) {
  const s = ui.sheet;
  if (s.for === 'active' && db.active) {
    const n = Math.max(1, lastSets(id, db.active.start).length || 3);
    db.active.exercises.push({ exId: id, sets: Array.from({ length: n }, () => ({ w: '', r: '', done: false })) });
    save(); closeSheet(); render();
    setTimeout(() => window.scrollTo(0, document.body.scrollHeight), 30);
  } else if (s.for === 'routine' && s.back) {
    s.back.draft.items.push({ exId: id, sets: 3 }); openSheet(s.back);
  }
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]'); if (!el || el.disabled) return;
  const fn = A[el.dataset.a]; if (fn) { e.preventDefault(); fn(el, e); }
});
document.addEventListener('input', e => {
  const el = e.target, f = el.dataset.f;
  if (el.id === 'exSearch') return renderPicker(el.value);
  if (!f) return;
  if ((f === 'w' || f === 'r') && db.active) { db.active.exercises[+el.dataset.e].sets[+el.dataset.s][f] = el.value; save(); }
  else if (f === 'wname' && db.active) { db.active.name = el.value; save(); }
  else if (f === 'rname' && ui.sheet?.draft) ui.sheet.draft.name = el.value;
  else if (f === 'set') { const v = num(el.value); if (v > 0) { db.settings[el.dataset.k] = v; save(); } }
});
document.addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.f === 'progEx') { ui.progEx = el.value; render(); }
  if (el.id === 'importFile' && el.files[0]) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const d = JSON.parse(r.result);
        if (!d || !Array.isArray(d.workouts) || !Array.isArray(d.exercises)) throw new Error('Not a Lift Log backup');
        if (!confirm(`Replace everything on this phone with this backup (${d.workouts.length} workouts, ${(d.food || []).length} food entries)?`)) return;
        const keep = { gkey: db.settings.gkey, gmodel: db.settings.gmodel }; db = migrate(d); Object.assign(db.settings, keep); save(); render(); toast('Backup restored');
      } catch (err) { toast('Import failed: ' + err.message); }
      el.value = '';
    };
    r.readAsText(el.files[0]);
  }
});
document.addEventListener('toggle', e => { if (e.target.matches?.('[data-mapdetails]')) ui.mapOpen = e.target.open; }, true);
document.addEventListener('submit', e => {
  if (e.target.id === 'coachForm') { e.preventDefault(); const i = $('#coachQ'); const q = i.value; i.blur(); coachAsk(q); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.id === 'exSearch') { const first = $('#exList [data-a]'); first && first.click(); }
  if (e.key === 'Enter' && e.target.id === 'bwIn') A.logBw();
});

/* ---------- shell ---------- */
const TABS = [
  ['train', 'Train', '<path d="M6 8v8M3 10v4M18 8v8M21 10v4M6 12h12"/>'],
  ['history', 'History', '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'],
  ['progress', 'Progress', '<path d="M3 20h18M5 16l4-5 4 3 6-8"/>'],
  ['food', 'Food', '<path d="M7 3v8a2 2 0 0 0 2 2v8M11 3v8M7 7h4M17 3c-2 0-3 2-3 5s1 4 3 4v9"/>'],
  ['coach', 'Coach', '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M9 10h6M9 13.5h4"/>'],
  ['more', 'Settings', '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>']
];
function render() {
  $('main').innerHTML = views[ui.tab]();
  $('nav.tabs').innerHTML = TABS.map(([k, l, p]) => `<button class="${ui.tab === k ? 'on' : ''}" data-a="tab" data-t="${k}">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>${l}${k === 'train' && db.active ? ' •' : ''}</button>`).join('');
  if (ui.tab === 'more') persistInfo();
  renderRest();
}
async function persistInfo() {
  const el = $('#persist'); if (!el) return;
  try {
    const p = navigator.storage?.persisted ? await navigator.storage.persisted() : null;
    el.textContent = p ? 'Storage is marked persistent on this device.' : 'Your data is saved in this app’s storage on this phone.';
  } catch (e) {}
}

if (db.active) ui.tab = 'train';
render();
try { navigator.storage?.persist?.(); } catch (e) {}
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
