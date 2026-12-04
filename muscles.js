'use strict';
/* Muscle map: which muscles each exercise works, recovery status, and an SVG body diagram (front + back). */

const MUSCLE_NAMES = {
  chest: 'Chest', fdelt: 'Front delts', sdelt: 'Side delts', rdelt: 'Rear delts', biceps: 'Biceps', triceps: 'Triceps',
  forearms: 'Forearms', abs: 'Abs', obliques: 'Obliques', traps: 'Traps', lats: 'Lats', upperback: 'Upper back',
  lowerback: 'Lower back', glutes: 'Glutes', quads: 'Quads', hamstrings: 'Hamstrings', adductors: 'Adductors', calves: 'Calves'
};
const MUSCLE_IDS = Object.keys(MUSCLE_NAMES);
const BIG_MUSCLES = new Set(['chest', 'lats', 'upperback', 'lowerback', 'glutes', 'quads', 'hamstrings']);
const MINOR_MUSCLES = new Set(['forearms', 'obliques', 'adductors', 'traps']);
const WEEKLY_TARGET = 10; // hard sets per muscle per week (secondary muscles count half)

// p: primary (main) muscles, s: secondary (supporting) muscles
const MUSCLE_MAP = {
  'Bench Press': { p: ['chest'], s: ['fdelt', 'triceps'] },
  'Incline Bench Press': { p: ['chest', 'fdelt'], s: ['triceps'] },
  'Incline Dumbbell Press': { p: ['chest', 'fdelt'], s: ['triceps'] },
  'Dumbbell Bench Press': { p: ['chest'], s: ['fdelt', 'triceps'] },
  'Overhead Press': { p: ['fdelt', 'sdelt'], s: ['triceps', 'traps', 'abs'] },
  'Dumbbell Shoulder Press': { p: ['fdelt', 'sdelt'], s: ['triceps'] },
  'Lateral Raise': { p: ['sdelt'], s: ['traps'] },
  'Chest Fly': { p: ['chest'], s: ['fdelt'] },
  'Dips': { p: ['chest', 'triceps'], s: ['fdelt'] },
  'Push-up': { p: ['chest'], s: ['fdelt', 'triceps', 'abs'] },
  'Squat': { p: ['quads', 'glutes'], s: ['adductors', 'lowerback'] },
  'Front Squat': { p: ['quads'], s: ['glutes', 'upperback', 'abs'] },
  'Leg Press': { p: ['quads'], s: ['glutes', 'adductors'] },
  'Romanian Deadlift': { p: ['hamstrings', 'glutes'], s: ['lowerback', 'forearms'] },
  'Deadlift': { p: ['glutes', 'hamstrings', 'lowerback'], s: ['quads', 'traps', 'lats', 'forearms'] },
  'Lunge': { p: ['quads', 'glutes'], s: ['adductors'] },
  'Bulgarian Split Squat': { p: ['quads', 'glutes'], s: ['adductors'] },
  'Leg Extension': { p: ['quads'], s: [] },
  'Leg Curl': { p: ['hamstrings'], s: ['calves'] },
  'Hip Thrust': { p: ['glutes'], s: ['hamstrings'] },
  'Calf Raise': { p: ['calves'], s: [] },
  'Pull-up': { p: ['lats'], s: ['biceps', 'upperback', 'rdelt', 'forearms'] },
  'Chin-up': { p: ['lats', 'biceps'], s: ['upperback', 'forearms'] },
  'Lat Pulldown': { p: ['lats'], s: ['biceps', 'upperback'] },
  'Barbell Row': { p: ['upperback', 'lats'], s: ['rdelt', 'biceps', 'lowerback'] },
  'Dumbbell Row': { p: ['lats', 'upperback'], s: ['rdelt', 'biceps'] },
  'Seated Cable Row': { p: ['upperback', 'lats'], s: ['rdelt', 'biceps'] },
  'Face Pull': { p: ['rdelt'], s: ['upperback', 'traps'] },
  'Barbell Curl': { p: ['biceps'], s: ['forearms'] },
  'Dumbbell Curl': { p: ['biceps'], s: ['forearms'] },
  'Hammer Curl': { p: ['biceps', 'forearms'], s: [] },
  'Triceps Pushdown': { p: ['triceps'], s: [] },
  'Skull Crusher': { p: ['triceps'], s: [] },
  'Overhead Triceps Extension': { p: ['triceps'], s: [] },
  'Plank': { p: ['abs'], s: ['obliques'] },
  'Hanging Leg Raise': { p: ['abs'], s: ['obliques'] },
  'Cable Crunch': { p: ['abs'], s: ['obliques'] }
};

// Best guess for exercises you create yourself (editable in Settings → Exercises).
const MUSCLE_RULES = [
  [/leg curl|hamstring|nordic/, ['hamstrings'], ['calves']],
  [/leg ext|sissy/, ['quads'], []],
  [/calf/, ['calves'], []],
  [/hip thrust|glute|bridge|kickback|abduct/, ['glutes'], ['hamstrings']],
  [/adduct/, ['adductors'], []],
  [/deadlift|rdl|good morning|back ext|hyperext/, ['hamstrings', 'glutes', 'lowerback'], ['forearms']],
  [/squat|leg press|lunge|step ?up|hack/, ['quads', 'glutes'], ['adductors']],
  [/shrug/, ['traps'], ['forearms']],
  [/face pull|rear delt|reverse fly|reverse pec/, ['rdelt'], ['upperback']],
  [/lateral|side raise|upright row/, ['sdelt'], ['traps']],
  [/pull ?down|pull ?up|chin ?up|pullover/, ['lats'], ['biceps', 'upperback']],
  [/row/, ['upperback', 'lats'], ['rdelt', 'biceps']],
  [/curl/, ['biceps'], ['forearms']],
  [/tricep|pushdown|skull|kickback|close grip|dip/, ['triceps'], ['chest']],
  [/overhead|shoulder|military|arnold|ohp|landmine|pike/, ['fdelt', 'sdelt'], ['triceps']],
  [/bench|chest|pec|fly|push ?up|press/, ['chest'], ['fdelt', 'triceps']],
  [/oblique|twist|side bend|woodchop|side plank/, ['obliques'], ['abs']],
  [/crunch|plank|sit ?up|ab |abs|leg raise|core|rollout|dead bug|pallof/, ['abs'], ['obliques']],
  [/wrist|forearm|grip|farmer|carry/, ['forearms'], ['traps']]
];
function inferMuscles(name) {
  const n = ' ' + name.toLowerCase() + ' ';
  for (const [re, p, s] of MUSCLE_RULES) if (re.test(n)) return { p: [...p], s: [...s] };
  return { p: [], s: [] };
}
function musclesOf(exId) {
  const e = db.exercises.find(x => x.id === exId); if (!e) return { p: [], s: [] };
  return e.mu || MUSCLE_MAP[e.name] || inferMuscles(e.name);
}
function musclesOfName(name) {
  const e = db.exercises.find(x => x.name.toLowerCase() === name.toLowerCase());
  return e ? musclesOf(e.id) : (MUSCLE_MAP[name] || inferMuscles(name));
}
const muscleList = ids => ids.map(m => MUSCLE_NAMES[m]).join(', ');

/* Sets per muscle for a list of {exId, sets} (primary = 1, secondary = 0.5 per set). */
function muscleLoad(exercises, countSet = () => true) {
  const load = {};
  for (const ex of exercises) {
    const n = ex.sets.filter(countSet).length, mu = musclesOf(ex.exId);
    mu.p.forEach(m => load[m] = (load[m] || 0) + n);
    mu.s.forEach(m => load[m] = (load[m] || 0) + n * 0.5);
  }
  return load;
}

/* Recovery status from finished workouts. */
function muscleStatus(now = Date.now()) {
  const st = {}; MUSCLE_IDS.forEach(m => st[m] = { week: 0, last: 0, recent: 0 });
  for (const w of db.workouts) {
    const age = now - (w.end || w.start); if (age > 7 * 864e5 || age < 0) continue;
    const load = muscleLoad(w.exercises);
    for (const m in load) {
      st[m].week += load[m];
      if (age < 72 * 3600e3) st[m].recent += load[m];
      if (load[m] >= 1) st[m].last = Math.max(st[m].last, w.end || w.start);
    }
  }
  for (const m of MUSCLE_IDS) {
    const s = st[m], hrs = s.last ? (now - s.last) / 3600e3 : Infinity;
    const need = BIG_MUSCLES.has(m) ? (s.recent >= 6 ? 72 : 48) : (s.recent >= 6 ? 48 : 36);
    s.hours = hrs; s.need = need;
    s.state = s.recent >= 2 && hrs < need ? 'recovering' : 'ready';
    s.readyIn = s.state === 'recovering' ? Math.ceil(need - hrs) : 0;
    s.frac = s.state === 'recovering' ? Math.max(0, Math.min(1, hrs / need)) : 1; // 0 = just trained, 1 = fully recovered
  }
  // Prioritize: the 5 most under-trained major muscles this week (minor ones get plenty of indirect work).
  MUSCLE_IDS.filter(m => !MINOR_MUSCLES.has(m) && st[m].state === 'ready' && st[m].week < WEEKLY_TARGET / 2)
    .sort((a, b) => st[a].week - st[b].week).slice(0, 5).forEach(m => st[m].state = 'priority');
  return st;
}
const agoText = h => h < 24 ? `${Math.max(1, Math.round(h))}h ago` : `${Math.round(h / 24)}d ago`;

/* ---------- SVG body ---------- */
const BODY_BASE = `
  <circle cx="50" cy="14" r="9"/><rect x="46" y="21" width="8" height="9" rx="2"/>
  <path d="M35 31 Q50 27 65 31 L67 58 Q65 78 62 95 L38 95 Q35 78 33 58 Z"/>
  <ellipse cx="28" cy="58" rx="6" ry="16"/><ellipse cx="72" cy="58" rx="6" ry="16"/>
  <ellipse cx="24" cy="85" rx="5" ry="14"/><ellipse cx="76" cy="85" rx="5" ry="14"/>
  <circle cx="22" cy="102" r="4"/><circle cx="78" cy="102" r="4"/>
  <path d="M38 93 L62 93 L64 108 L36 108 Z"/>
  <ellipse cx="42" cy="128" rx="9" ry="24"/><ellipse cx="58" cy="128" rx="9" ry="24"/>
  <ellipse cx="41" cy="167" rx="6" ry="17"/><ellipse cx="59" cy="167" rx="6" ry="17"/>
  <ellipse cx="40" cy="187" rx="5.5" ry="3"/><ellipse cx="60" cy="187" rx="5.5" ry="3"/>`;
const mirror = d => d.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (_, x, y) => `${+(100 - x).toFixed(1)} ${y}`);
const both = d => [d, mirror(d)];
const SHAPES = {
  front: {
    traps: both('M44 30 L37 35 L45 34 Z'),
    fdelt: both('M36 34 C31 35 30 41 32 47 L37 44 C38 40 38 36 36 34 Z'),
    sdelt: both('M33 34 C27 36 26 43 27 48 L31 47 C30 41 31 37 33 34 Z'),
    chest: both('M49 36 C43 35 38 37 37 43 C37 49 42 53 49 52 Z'),
    biceps: both('M27 50 C23 54 23 64 27 70 C31 66 32 56 30 50 Z'),
    forearms: both('M24 73 C20 78 20 90 22 97 C25 95 28 84 27 74 Z'),
    abs: ['M44 55 L56 55 L56 88 Q50 92 44 88 Z'],
    obliques: both('M43 56 L37 58 C36 69 37 80 41 90 L43 88 Z'),
    quads: both('M36 108 C33 118 34 136 38 148 L44 150 C47 138 47 120 46 109 Z'),
    adductors: both('M48 106 L46 109 C47 119 47 128 48 136 L49 134 Z'),
    calves: both('M37 156 C35 164 36 174 39 180 L42 180 C44 172 44 162 42 155 Z')
  },
  back: {
    traps: ['M50 25 L38 35 L44 40 L50 47 L56 40 L62 35 Z'],
    rdelt: both('M37 34 C32 35 31 41 33 46 L38 43 C39 40 39 36 37 34 Z'),
    sdelt: both('M33 34 C27 36 26 43 27 48 L31 47 C30 41 31 37 33 34 Z'),
    upperback: ['M44 41 L50 48 L56 41 L57 58 L43 58 Z'],
    lats: both('M43 45 L36 44 C35 56 38 68 46 79 L46 60 L43 59 Z'),
    triceps: both('M27 50 C23 54 23 64 27 70 C31 66 32 56 30 50 Z'),
    forearms: both('M24 73 C20 78 20 90 22 97 C25 95 28 84 27 74 Z'),
    lowerback: ['M44 61 L49 61 L49 86 L44 84 Z', 'M51 61 L56 61 L56 84 L51 86 Z'],
    glutes: both('M49 94 C42 93 37 97 37 104 C38 111 44 113 49 110 Z'),
    hamstrings: both('M37 114 C34 124 35 140 39 150 L45 150 C47 138 47 124 47 114 Z'),
    calves: both('M36 154 C33 161 35 172 39 178 L42 178 C45 171 45 160 42 153 Z')
  }
};

/* fill(m) -> color or null (idle). Returns HTML with front + back side by side. */
function bodyMap(fill, { tap = false, size = '', outline = null } = {}) {
  const fig = side => `<figure><svg viewBox="0 0 100 192" role="img" aria-label="${side} muscles">
    <g fill="#2a2e36">${BODY_BASE}</g>
    ${Object.entries(SHAPES[side]).map(([m, ds]) => ds.map(d => `<path d="${d}" fill="${fill(m) || '#3b414b'}" stroke="${outline && outline(m) || '#1a1c21'}" stroke-width="${outline && outline(m) ? 1.6 : .6}"${tap ? ` data-a="muscleTap" data-m="${m}"` : ''}><title>${MUSCLE_NAMES[m]}</title></path>`).join('')).join('')}
  </svg><figcaption>${side === 'front' ? 'Front' : 'Back'}</figcaption></figure>`;
  return `<div class="body-map ${size}">${fig('front')}${fig('back')}</div>`;
}
/* Recovery ramp: dark red (just trained) → amber → bright green (fully recovered). Lightness rises with recovery so it reads without color vision too. */
const REC_STOPS = [[0xc4, 0x3b, 0x2f], [0xe0, 0x9a, 0x00], [0x6f, 0xdc, 0x8c]];
function recoveryColor(f) {
  const t = Math.max(0, Math.min(1, f)) * 2, i = Math.min(1, Math.floor(t)), k = t - i, a = REC_STOPS[i], b = REC_STOPS[i + 1];
  return '#' + a.map((v, j) => Math.round(v + (b[j] - v) * k).toString(16).padStart(2, '0')).join('');
}
const C_PRIMARY = '#6aa1ff', C_SECONDARY = '#2f5aa8', C_RECOVER = '#e07f00', C_PRIORITY = '#4f8cff';
const sw = (c, label) => `<span class="sw"><i style="background:${c}"></i>${label}</span>`;

/* Exercise guide diagram */
function exerciseMap(name) {
  const mu = musclesOfName(name);
  if (!mu.p.length && !mu.s.length) return '';
  const fill = m => mu.p.includes(m) ? C_PRIMARY : mu.s.includes(m) ? C_SECONDARY : null;
  return `${bodyMap(fill, { size: 'sm' })}<div class="legend">${sw(C_PRIMARY, 'Main: ' + muscleList(mu.p))}${mu.s.length ? sw(C_SECONDARY, 'Supporting: ' + muscleList(mu.s)) : ''}</div>`;
}

/* Workout-in-progress diagram: everything in today's workout, plus warnings. */
function workoutMapCard(a) {
  const load = muscleLoad(a.exercises), st = muscleStatus();
  const hit = Object.keys(load).filter(m => load[m] > 0);
  const lvl = v => v >= 4 ? '#9cc2ff' : v >= 1.5 ? '#4f8cff' : v > 0 ? '#2a4a85' : null;
  const recovering = hit.filter(m => st[m].state === 'recovering' && load[m] >= 1);
  const prio = MUSCLE_IDS.filter(m => st[m].state === 'priority' && !(load[m] >= 1)).sort((x, y) => st[x].week - st[y].week);
  const open = ui.mapOpen !== false;
  return `<details class="card" ${open ? 'open' : ''} data-mapdetails>
    <summary><b>Muscles this workout</b> <span class="muted small">${hit.length ? hit.length + ' worked' : 'add exercises'}</span></summary>
    ${hit.length ? bodyMap(m => lvl(load[m] || 0), { tap: true }) + `<div class="legend">${sw('#9cc2ff', '4+ sets')}${sw('#4f8cff', '2–3 sets')}${sw('#2a4a85', '1 set or supporting')}</div>
      <div class="small" style="margin-top:6px">${hit.sort((x, y) => load[y] - load[x]).map(m => `${MUSCLE_NAMES[m]} <span class="muted">${fmt(load[m])}</span>`).join(' · ')}</div>` : '<p class="muted small">Add exercises and the diagram fills in.</p>'}
    ${recovering.length ? `<p class="warn small">⚠️ Still recovering: ${recovering.map(m => `<b>${MUSCLE_NAMES[m]}</b> (trained ${agoText(st[m].hours)})`).join(', ')}. Go lighter or swap exercises.</p>` : ''}
    ${prio.length ? `<p class="small muted">Under-trained this week (not in this workout): ${prio.slice(0, 6).map(m => MUSCLE_NAMES[m]).join(', ')}</p>` : ''}
  </details>`;
}

/* Recovery status card (Train tab + Coach). */
function recoveryCard(asAnswer) {
  const st = muscleStatus();
  const by = k => MUSCLE_IDS.filter(m => st[m].state === k);
  const rec = by('recovering').sort((a, b) => st[b].readyIn - st[a].readyIn), pri = by('priority').sort((a, b) => st[a].week - st[b].week), rdy = by('ready');
  const body = `${db.workouts.length ? '' : '<p class="muted small">Finish a workout to see recovery here.</p>'}
    ${bodyMap(m => recoveryColor(st[m].frac), { tap: true, outline: m => st[m].state === 'priority' ? C_PRIORITY : null })}
    <div class="rec-legend"><span>Needs rest</span><i></i><span>Ready</span></div>
    <div class="legend">${sw('transparent;outline:2px solid ' + C_PRIORITY, 'Blue outline = prioritize')}</div>
    ${rec.length ? `<p class="small"><b style="color:var(--warn)">Needs rest:</b> ${rec.map(m => `${MUSCLE_NAMES[m]} <span class="muted">(ready in ~${st[m].readyIn}h)</span>`).join(', ')}</p>` : ''}
    ${pri.length ? `<p class="small"><b style="color:var(--accent)">Prioritize:</b> ${pri.map(m => `${MUSCLE_NAMES[m]} <span class="muted">(${fmt(st[m].week)}/${WEEKLY_TARGET} sets this week)</span>`).join(', ')}</p>` : ''}
    ${rdy.length ? `<p class="small muted">Ready to train: ${rdy.map(m => MUSCLE_NAMES[m]).join(', ')}</p>` : ''}
    <p class="small muted">Based on the last 7 days. Colors fade from red to green as each muscle recovers, usually 36–72h after hard training (longer for big muscles and big workouts). Prioritize shows up to 5 major muscles with under ${WEEKLY_TARGET / 2} of the ~${WEEKLY_TARGET} hard sets a week they need.</p>`;
  return asAnswer ? `<div class="answer"><h3>Muscle recovery</h3>${body}</div>` : `<div class="card"><h3 style="margin-bottom:6px">Muscle recovery</h3>${body}</div>`;
}

/* Editing muscles for an exercise: tap cycles none → main → supporting → none. */
function muscleEditorHtml(exId) {
  const e = db.exercises.find(x => x.id === exId), mu = musclesOf(exId);
  const state = m => mu.p.includes(m) ? 'p' : mu.s.includes(m) ? 's' : '';
  return `<p class="muted small">${esc(e.name)}: tap a muscle to cycle Main → Supporting → off.</p>
    ${bodyMap(m => state(m) === 'p' ? C_PRIMARY : state(m) === 's' ? C_SECONDARY : null, { tap: true, size: 'sm' })}
    <div class="chips" style="margin-top:10px">${MUSCLE_IDS.map(m => `<button data-a="muCycle" data-m="${m}" class="${state(m) ? 'mu-' + state(m) : ''}">${MUSCLE_NAMES[m]}${state(m) === 'p' ? ' ●' : state(m) === 's' ? ' ○' : ''}</button>`).join('')}</div>
    ${e.mu ? `<button class="ghost" data-a="muReset" style="margin-top:8px">Reset to default</button>` : ''}`;
}
function cycleMuscle(exId, m) {
  const e = db.exercises.find(x => x.id === exId), mu = musclesOf(exId);
  const p = mu.p.filter(x => x !== m), s = mu.s.filter(x => x !== m);
  if (mu.p.includes(m)) s.push(m); else if (!mu.s.includes(m)) p.push(m);
  e.mu = { p, s }; save();
}
