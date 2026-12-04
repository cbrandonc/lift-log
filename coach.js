'use strict';
/* Offline coach: matches questions against the built-in knowledge in coach-data.js
   and answers personal questions from the data stored on this phone. Uses globals from app.js at call time. */

const cnorm = s => ' ' + String(s).toLowerCase().replace(/[’'`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
const STOP = new Set('a an the i im me my to for of and or is are am do does did can could should would what whats how much many with on in at it its be when which why your you this that best good way get there any some more most than then so if just really need want like about from by vs'.split(' '));
const words = s => cnorm(s).trim().split(' ').filter(w => w && !STOP.has(w));
const stem = w => w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w;

const TOPIC_INDEX = COACH_TOPICS.map(t => ({
  ...t,
  phrases: t.k.split(',').map(p => cnorm(p)).filter(p => p.trim()),
  tw: new Set(words(t.t + ' ' + t.k).map(stem))
}));
const guideFor = name => EXERCISE_GUIDE[name] || null;
const ytLink = name => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(name + ' proper form tutorial');

/* ---------- matching ---------- */
function findExercise(q) {
  const nq = cnorm(q);
  let best = null, len = 0;
  const consider = (name, phrase) => { const p = cnorm(phrase); if (p.trim() && nq.includes(p) && p.length > len) { best = name; len = p.length; } };
  for (const [name, g] of Object.entries(EXERCISE_GUIDE)) { consider(name, name); (g.a || []).forEach(a => consider(name, a)); }
  for (const e of db.exercises) consider(e.name, e.name);
  return best;
}
function rankTopics(q) {
  const nq = cnorm(q), qw = words(q).map(stem);
  return TOPIC_INDEX.map(t => {
    let s = 0;
    for (const p of t.phrases) if (nq.includes(p)) s += 2 + p.trim().split(' ').length;
    for (const w of qw) if (t.tw.has(w)) s += 1;
    return { t, s };
  }).filter(x => x.s > 0).sort((a, b) => b.s - a.s);
}
const exIdByName = name => (db.exercises.find(e => e.name.toLowerCase() === String(name).toLowerCase()) || {}).id;
const has = (q, re) => re.test(cnorm(q));

/* ---------- personal answers ---------- */
const UNIT_INC = (name) => { const lower = guideFor(name)?.lower; return U() === 'kg' ? (lower ? 5 : 2.5) : (lower ? 10 : 5); };
function suggestFor(exId) {
  const name = exName(exId), sets = lastSets(exId).map(s => ({ w: num(s.w), r: num(s.r) }));
  if (!sets.length) return `<b>${esc(name)}</b>: no history yet. Pick a weight you could lift about 10 times with clean form.`;
  const last = sets.map(s => `${fmt(s.w)}×${s.r}`).join(', ');
  const top = Math.max(...sets.map(s => s.w)), topSets = sets.filter(s => s.w === top), target = topSets[0].r;
  let tip;
  if (top === 0) tip = 'add a rep to each set';
  else if (topSets.every(s => s.r >= target) && target >= 5) tip = `go up to <b>${fmt(top + UNIT_INC(name))} ${U()}</b> × ${target}`;
  else tip = `stay at <b>${fmt(top)} ${U()}</b> and aim for ${target} reps on every set`;
  return `<b>${esc(name)}</b>: last time ${last}, so ${tip}.`;
}
function nextWorkoutCard() {
  if (db.active) return card('You’re mid-workout', `<p>You have <b>${esc(db.active.name)}</b> in progress. Open the Train tab to keep going.</p>`);
  if (!db.routines.length) {
    const last = sorted().pop();
    return card('What to do today', `<p>${last ? `Your last workout was <b>${esc(last.name)}</b>, ${daysAgo(last.start)}. ` : ''}Make a routine for each workout day on the Train tab, and I'll tell you which one is next and what weights to use.</p>`) + topicCard(byId('splits'));
  }
  const lastDone = r => Math.max(-1, ...db.workouts.filter(w => w.routineId === r.id || (!w.routineId && w.name === r.name)).map(w => w.start));
  const r = [...db.routines].sort((a, b) => lastDone(a) - lastDone(b))[0], ld = lastDone(r);
  return card(`Next up: ${esc(r.name)}`, `<p class="muted small">${ld > 0 ? 'Last done ' + daysAgo(ld) : 'You haven’t done this routine yet'}. It's the routine you've gone longest without.</p>
    <ul>${r.items.map(i => `<li>${suggestFor(i.exId)}</li>`).join('')}</ul>
    <button class="primary block" data-a="startRoutine" data-id="${r.id}">Start ${esc(r.name)}</button>`);
}
function prCard(exId) {
  const rows = (exId ? [exId] : db.exercises.map(e => e.id)).map(id => {
    const ss = sessions(id); if (!ss.length) return null;
    const be = ss.reduce((m, s) => s.e1rm > m.e1rm ? s : m), bt = ss.reduce((m, s) => s.top > m.top ? s : m);
    return { id, be, bt };
  }).filter(Boolean).sort((a, b) => b.be.e1rm - a.be.e1rm);
  if (!rows.length) return card('Your PRs', '<p>No finished workouts yet. Your records will show up here.</p>');
  return card(exId ? `${esc(exName(exId))} records` : 'Your PRs', `<div class="list">${rows.slice(0, 15).map(x => `<div class="item"><span class="grow">${esc(exName(x.id))}</span>
    <span class="small" style="text-align:right">${fmt(x.bt.top)} ${U()} top<br><span class="muted">${x.be.bestSet} ≈ ${fmt(x.be.e1rm)} e1RM · ${shortDate(x.be.x)}</span></span></div>`).join('')}</div>`);
}
function trendCard(exId) {
  const ss = sessions(exId), name = esc(exName(exId));
  if (ss.length < 2) return card(`${name} progress`, `<p>${ss.length ? 'Only one session logged so far.' : 'No sessions logged yet.'} Log a few more and I can show your trend.</p>`);
  const now = ss[ss.length - 1].x, recent = Math.max(...ss.slice(-2).map(s => s.e1rm));
  const old = ss.filter(s => s.x <= now - 21 * 864e5); const base = old.length ? old[old.length - 1] : ss[0];
  const pct = (recent - base.e1rm) / base.e1rm * 100;
  const verdict = pct > 2 ? `📈 Up <b>${fmt(pct)}%</b> since ${shortDate(base.x)}. Keep doing what you're doing.`
    : pct < -2 ? `📉 Down <b>${fmt(-pct)}%</b> since ${shortDate(base.x)}. Check sleep, food and fatigue; a deload might help.`
    : `➡️ About flat since ${shortDate(base.x)} (${pct >= 0 ? '+' : ''}${fmt(pct)}%). The plateau tips below should help.`;
  return card(`${name} progress`, `<p>Estimated 1RM ${fmt(base.e1rm)} → <b>${fmt(recent)} ${U()}</b>. ${verdict}</p>
    <p class="small muted">${ss.length} sessions logged. Next time: ${suggestFor(exId).replace(/^<b>.*?<\/b>: /, '')}</p>`);
}
function latestBw() { const b = [...db.bw].sort((a, b) => a.t - b.t); return b[b.length - 1]; }
function proteinCard() {
  const bw = latestBw(), kg = U() === 'kg';
  let p = '';
  if (bw) { const lo = bw.w * (kg ? 1.6 : 0.7), hi = bw.w * (kg ? 2.2 : 1); p = `<p>At <b>${fmt(bw.w)} ${U()}</b>, aim for about <b>${Math.round(lo)}–${Math.round(hi)} g of protein a day</b>.</p>`; }
  else p = `<p>Log your body weight on the Progress tab and I'll give you an exact number. The rule of thumb is 0.7–1 g per lb (1.6–2.2 g/kg).</p>`;
  const days = foodDays(7); const avgP = days.length ? days.reduce((a, d) => a + d.p, 0) / days.length : null;
  if (avgP !== null) p += `<p class="small">Your last ${days.length} logged day${days.length > 1 ? 's' : ''}: <b>${fmt(avgP)} g/day</b> on average. Your goal in Settings is ${fmt(db.settings.p)} g.</p>`;
  return card('Your protein target', p);
}
function foodDays(n) {
  const today = fromKey(dkey()), map = {};
  for (const f of db.food) { const age = (today - fromKey(f.d)) / 864e5; if (age >= 0 && age < n) { const d = map[f.d] || (map[f.d] = { d: f.d, cal: 0, p: 0 }); d.cal += num(f.cal); d.p += num(f.p); } }
  return Object.values(map);
}
function caloriesCard() {
  const kg = U() === 'kg', perUnit = kg ? 7700 : 3500;
  const bw = [...db.bw].sort((a, b) => a.t - b.t).filter(b => b.t > Date.now() - 28 * 864e5);
  const days = foodDays(28);
  let tdee = null, how = '';
  if (bw.length >= 2 && bw[bw.length - 1].t - bw[0].t >= 10 * 864e5 && days.length >= 7) {
    const xs = bw.map(b => b.t / 864e5), ys = bw.map(b => b.w), mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length;
    const slope = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / xs.reduce((a, x) => a + (x - mx) ** 2, 0); // units/day
    const avg = days.reduce((a, d) => a + d.cal, 0) / days.length;
    tdee = avg - slope * perUnit;
    how = `<p class="small muted">From your logs: you averaged ${fmt(avg)} kcal over ${days.length} logged days, and your weight trend is ${slope >= 0 ? '+' : ''}${fmt(slope * 7)} ${U()}/week. This is only accurate if you log everything you eat.</p>`;
  } else {
    const b = latestBw();
    if (!b) return card('Your calories', `<p>Log your body weight (Progress tab) and I'll estimate your maintenance calories. Log food and weight for 2+ weeks and I'll calculate it from your real data.</p>`) + topicCard(byId('calories'));
    tdee = b.w * (kg ? 33 : 15);
    how = `<p class="small muted">A rough estimate from your weight (${fmt(b.w)} ${U()}). Log food and weight for 2+ weeks and I'll calculate it from your actual results.</p>`;
  }
  tdee = Math.round(tdee / 10) * 10;
  return card('Your calories', `<p>Estimated maintenance: <b>${fmt(tdee)} kcal/day</b></p>
    <ul><li>Lose fat: <b>${fmt(tdee - 450)}</b> kcal</li><li>Maintain: <b>${fmt(tdee)}</b> kcal</li><li>Lean bulk: <b>${fmt(tdee + 250)}</b> kcal</li></ul>${how}
    <p class="small">Your goal in Settings is ${fmt(db.settings.cal)} kcal; you can change it there.</p>`);
}
function statsCard() {
  const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); const wk = +d;
  const thisWk = db.workouts.filter(w => w.start >= wk), last4 = db.workouts.filter(w => w.start >= wk - 28 * 864e5 && w.start < wk);
  let streak = 0; for (let i = thisWk.length ? 0 : 1; ; i++) { const a = wk - i * 7 * 864e5, b = a + 7 * 864e5; if (db.workouts.some(w => w.start >= a && w.start < b)) streak++; else break; }
  return card('Your training', `<ul><li>This week: <b>${thisWk.length}</b> workouts, ${thisWk.reduce((a, w) => a + workoutSets(w), 0)} sets</li>
    <li>Previous 4 weeks: <b>${fmt(last4.length / 4)}</b> workouts/week on average</li><li>Streak: <b>${streak}</b> week${streak === 1 ? '' : 's'} in a row with at least one workout</li><li>All time: ${db.workouts.length} workouts</li></ul>`);
}
const MUSCLES = { chest: ['chest'], back: ['lats', 'back'], lats: ['lats'], shoulders: ['delts', 'shoulders'], delts: ['delts'], arms: ['biceps', 'triceps'], biceps: ['biceps'], triceps: ['triceps'], legs: ['quads', 'hamstrings', 'glutes'], quads: ['quads'], hamstrings: ['hamstrings'], glutes: ['glutes'], abs: ['abs', 'core'], core: ['core', 'abs'], calves: ['calves'], forearms: ['forearms'] };
function muscleCard(q) {
  const key = Object.keys(MUSCLES).find(k => cnorm(q).includes(' ' + k + ' ')); if (!key) return null;
  const list = Object.entries(EXERCISE_GUIDE).filter(([, g]) => MUSCLES[key].some(m => g.m.toLowerCase().includes(m)));
  if (!list.length) return null;
  return card(`Exercises for ${key}`, `<p class="small muted">Tap one for how-to, cues and form videos.</p><div class="chips">${list.map(([n]) => `<button data-a="guide" data-name="${esc(n)}">${esc(n)}</button>`).join('')}</div>`);
}

/* ---------- cards ---------- */
const card = (title, body) => `<div class="answer"><h3>${title}</h3>${body}</div>`;
const byId = id => COACH_TOPICS.find(t => t.id === id);
const topicCard = t => card(esc(t.t), t.b);
const daysAgo = t => { const d = Math.round((fromKey(dkey()) - fromKey(dkey(new Date(t)))) / 864e5); return d === 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`; };
function guideHtml(name, focus) {
  const g = guideFor(name), id = exIdByName(name);
  const video = `<a class="btn primary block" href="${ytLink(name)}" target="_blank" rel="noopener" style="text-align:center;margin-top:10px">▶ Watch ${esc(name)} form videos</a>`;
  const mine = id && sessions(id).length ? `<p class="small">${suggestFor(id)}</p>` : '';
  if (!g) return card(esc(name), `${exerciseMap(name)}<p>There's no built-in guide for this exercise yet, but these videos will show proper form.</p>${mine}${video}`);
  const altList = g.alts || autoAlts(name);
  const alts = !altList.length ? '' : `<h4>Alternatives</h4><div class="chips">${altList.map(a => guideFor(a) ? `<button data-a="guide" data-name="${esc(a)}">${esc(a)}</button>` : `<span class="pill" style="padding:6px 10px">${esc(a)}</span>`).join('')}</div>`;
  return card(esc(name), `<p class="muted small">${esc(g.m)} · ${esc(g.eq)}</p>${exerciseMap(name)}${video}
    ${focus === 'alts' ? alts : ''}
    ${g.steps ? `<h4>How to do it</h4><ol>${g.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>` : ''}
    <h4>${g.steps ? 'Form cues' : 'How to do it well'}</h4><ul>${g.cues.map(s => `<li>${esc(s)}</li>`).join('')}</ul>
    ${g.mistakes ? `<h4>Common mistakes</h4><ul>${g.mistakes.map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
    ${focus === 'alts' ? '' : alts}${mine}`);
}

/* ---------- main answer ---------- */
function coachAnswer(q) {
  const ex = findExercise(q), exId = ex && exIdByName(ex);
  const topics = rankTopics(q);
  const related = (skip = []) => { const r = topics.filter(x => !skip.includes(x.t.id)).slice(0, 3); return r.length ? `<div class="chips" style="margin-top:8px">${r.map(x => `<button data-a="topic" data-id="${x.t.id}">${esc(x.t.t)}</button>`).join('')}</div>` : ''; };
  const out = [];
  const alt = has(q, / (alternative|alternatives|substitute|substitutes|sub|instead|replace|replacement|swap|other than|cant do|can t do|dont have|don t have|no access|hurts|pain|similar|besides) /);
  const form = has(q, / (form|how to|how do i|how do you|technique|cue|cues|proper|correctly|video|videos|tutorial|teach|mistakes|tips|perform) /);

  if (has(q, / (what muscles|which muscles|muscles need|need rest|needs rest|recovered|recovery|recovering|prioritize|priority|neglect|neglecting|lagging|undertrained|under trained|body map|muscle map|what should i train|what to train|overtrained|overtraining) /)) out.push(recoveryCard(true));
  else if (has(q, / (today|tonight|tomorrow|next workout|what should i (do|lift|train|work)|what do i (do|lift|train)|which workout|what workout|what to (do|lift|train)) /)) out.push(nextWorkoutCard());
  else if (has(q, / (pr|prs|personal record|personal records|personal best|personal bests|records|best lifts|my best|my max|my maxes) /)) out.push(prCard(exId));
  else if (exId && has(q, / (progress|progressing|going|improv|improving|trend|stuck|plateau|plateaued|stalled|stall|stalling|not moving|getting stronger|how am i doing) /)) {
    out.push(trendCard(exId)); if (has(q, / (stuck|plateau|plateaued|stall|stalled|stalling|not moving) /)) out.push(topicCard(byId('plateau')));
  }
  else if (has(q, / (protein) /) && !alt) out.push(proteinCard());
  else if (has(q, / (calorie|calories|maintenance|tdee|kcal|how much should i eat|how much to eat) /) || (has(q, / (cut|cutting|bulk|bulking|lose weight|gain weight) /) && has(q, / (how much|how many|eat) /))) out.push(caloriesCard());
  else if (has(q, / (how many workouts|this week|this month|streak|consistent|consistency|my stats|how often have i) /)) out.push(statsCard());
  else if (!ex && has(q, / (exercises|exercise|workout|workouts|moves|movements|train|training|build|grow|bigger|stronger|hit|target|finish|finisher|add) /) && finishCard(q)) out.push(finishCard(q));

  if (!out.length && ex) out.push(guideHtml(ex, alt ? 'alts' : null));
  if (out.length && ex && alt && has(q, / (hurts|hurt|pain|painful|injury|injured) /)) out.push(topicCard(byId('pain')));
  if (!out.length && !ex && !topics.length && finishCard(q)) out.push(finishCard(q));

  if (!out.length && topics.length) { out.push(topicCard(topics[0].t)); return out.join('') + related([topics[0].t.id]); }
  if (!out.length) return card('I don’t have a specific answer for that', `<p>Try rephrasing with key words, like “protein”, “plateau”, “squat form” or “alternatives to bench”. You can also browse the topics and exercise guides below.</p>
    <div class="chips">${COACH_SUGGESTIONS.slice(0, 6).map(s => `<button data-a="coachAsk" data-q="${esc(s)}">${esc(s)}</button>`).join('')}</div>`);
  if (ex && form && out[0].indexOf('form videos') < 0) out.push(guideHtml(ex));
  if (out[0].includes('Finish with ')) return out.join(''); // exercise picks: no unrelated topic links
  return out.join('') + related();
}

/* ---------- view ---------- */
function coachView() {
  const log = ui.coachLog || (ui.coachLog = []);
  const cats = [...new Set(COACH_TOPICS.map(t => t.c))];
  return `<h1>Coach</h1>
    ${aiOn() ? '<p class="small muted" style="margin:-6px 0 10px">✨ Smart answers on (Gemini + Google Search)</p>' : '<p class="small muted" style="margin:-6px 0 10px">Built-in answers · <a href="#" data-a="tab" data-t="more">turn on Smart answers</a> for anything else</p>'}
    <form id="coachForm" class="row" autocomplete="off"><input id="coachQ" enterkeyhint="send" placeholder="Ask anything about training or food…"><button class="primary" type="submit">Ask</button></form>
    ${!log.length ? `<div class="chips" style="margin:12px 0">${COACH_SUGGESTIONS.map(s => `<button data-a="coachAsk" data-q="${esc(s)}">${esc(s)}</button>`).join('')}</div>` : `<div class="row between" style="margin-top:6px"><span class="muted small">Newest answer first</span><button class="ghost" data-a="coachClear">Clear</button></div>`}
    ${log.map(x => `<div class="card"><div class="qline">${esc(x.q)}</div>${x.html}</div>`).join('')}
    <h2>Exercise guides</h2>
    <p class="muted small" style="margin-top:-4px">${Object.keys(EXERCISE_GUIDE).length} exercises, each with a muscle diagram, cues and form videos.</p>
    ${Object.keys(BODY_GROUPS).map(gr => { const names = Object.keys(EXERCISE_GUIDE).filter(n => groupOfMuscles(MUSCLE_MAP[n] || { p: [] }) === gr).sort();
      return `<details class="card"><summary><b>${gr}</b> <span class="muted small">${names.length}</span></summary><div class="chips" style="margin-top:10px">${names.map(n => `<button data-a="guide" data-name="${esc(n)}">${esc(n)}</button>`).join('')}</div></details>`; }).join('')}
    <h2>Topics</h2>
    ${cats.map(c => `<div class="card"><h3 style="margin-bottom:8px">${c}</h3><div class="chips">${COACH_TOPICS.filter(t => t.c === c).map(t => `<button data-a="topic" data-id="${t.id}">${esc(t.t)}</button>`).join('')}</div></div>`).join('')}
    <p class="muted small" style="text-align:center">General fitness information, not medical advice.</p>`;
}
