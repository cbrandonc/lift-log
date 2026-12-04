'use strict';
/* Smart Coach: context-aware exercise picks (offline) + optional Google Gemini answers with Google Search.
   The Gemini key is stored only on this phone (in Lift Log's data); requests go straight from the phone to Google. */

/* ---------- which muscle is the question asking about? ---------- */
const MUSCLE_WORDS = {
  biceps: ['biceps'], bicep: ['biceps'], bis: ['biceps'], triceps: ['triceps'], tricep: ['triceps'], tris: ['triceps'],
  chest: ['chest'], pecs: ['chest'], pec: ['chest'], back: ['lats', 'upperback'], lats: ['lats'], lat: ['lats'],
  shoulders: ['fdelt', 'sdelt', 'rdelt'], shoulder: ['fdelt', 'sdelt', 'rdelt'], delts: ['fdelt', 'sdelt', 'rdelt'],
  arms: ['biceps', 'triceps'], arm: ['biceps', 'triceps'], legs: ['quads', 'hamstrings', 'glutes'], leg: ['quads', 'hamstrings', 'glutes'],
  quads: ['quads'], quad: ['quads'], hamstrings: ['hamstrings'], hamstring: ['hamstrings'], hammies: ['hamstrings'],
  glutes: ['glutes'], glute: ['glutes'], butt: ['glutes'], calves: ['calves'], calf: ['calves'], abs: ['abs'], ab: ['abs'],
  core: ['abs', 'obliques'], obliques: ['obliques'], forearms: ['forearms'], forearm: ['forearms'], traps: ['traps'], trap: ['traps'],
  'rear delts': ['rdelt'], 'side delts': ['sdelt'], 'front delts': ['fdelt'], 'upper back': ['upperback'], 'lower back': ['lowerback']
};
/* Picks the muscle the person wants exercises for, e.g. "already hit back, what bicep exercises to finish" → biceps. */
function targetMuscle(q) {
  const n = cnorm(q), hits = [];
  for (const w of Object.keys(MUSCLE_WORDS)) { let i = n.indexOf(' ' + w + ' '); while (i >= 0) { hits.push({ w, i }); i = n.indexOf(' ' + w + ' ', i + 1); } }
  if (!hits.length) return null;
  // drop words that are part of a longer match ("back" inside "upper back")
  const real = hits.filter(h => !hits.some(o => o !== h && o.w.length > h.w.length && o.i <= h.i && o.i + o.w.length >= h.i + h.w.length));
  // drop muscles the person says they already did ("already hit back", "did chest")
  const done = real.filter(h => /(already|hit|did|done|trained|worked|finished|after) (my )?$/.test(n.slice(Math.max(0, h.i - 24), h.i + 1)));
  const cands = real.filter(h => !done.includes(h));
  const pool = cands.length ? cands : real;
  const ex = n.search(/ (exercise|exercises|movement|movements|moves|workout|finisher|isolation) /);
  pool.sort((a, b) => ex >= 0 ? Math.abs(a.i - ex) - Math.abs(b.i - ex) : b.i - a.i);
  return { word: pool[0].w, ids: MUSCLE_WORDS[pool[0].w], done: done.map(h => h.w) };
}

/* ---------- offline: pick exercises for a muscle, aware of today's workout ---------- */
function finishCard(q) {
  const t = targetMuscle(q); if (!t) return null;
  const a = db.active, inWorkout = new Set((a?.exercises || []).map(e => e.exId));
  const load = a ? muscleLoad(a.exercises) : {};
  const st = muscleStatus();
  const score = e => {
    const mu = musclesOf(e.id), main = mu.p.filter(m => t.ids.includes(m)).length; if (!main) return -1;
    let s = main * 10 - (mu.p.length - main) * 4;            // isolation for this muscle first
    if (sessions(e.id).length) s += 3;                       // you've done it before
    if (a && mu.p.some(m => !t.ids.includes(m) && (load[m] || 0) >= 3)) s -= 6; // avoids muscles already worked hard today
    return s;
  };
  const list = db.exercises.filter(e => !inWorkout.has(e.id)).map(e => ({ e, s: score(e) })).filter(x => x.s > 0).sort((x, y) => y.s - x.s).slice(0, 3);
  if (!list.length) return null;
  const name = t.ids.map(m => MUSCLE_NAMES[m]).join(' & ');
  const already = t.ids.reduce((s, m) => s + (load[m] || 0), 0);
  const recovering = t.ids.filter(m => st[m].state === 'recovering');
  const sets = already >= 3 ? '2 sets each' : '3 sets each';
  let intro = a
    ? (already >= 1 ? `Your ${name.toLowerCase()} already got about <b>${fmt(already)} sets</b> of work from today's exercises (${esc(a.exercises.filter(x => { const mu = musclesOf(x.exId); return [...mu.p, ...mu.s].some(m => t.ids.includes(m)); }).map(x => exName(x.exId)).join(', '))}), so ${sets} of 8–15 reps, taken close to failure, is plenty to finish.`
      : `Nothing in today's workout has worked your ${name.toLowerCase()} yet. Do 3 sets each of 8–15 reps.`)
    : `Good ${name.toLowerCase()} exercises, ${sets}, 8–15 reps:`;
  if (recovering.length) intro += ` <span class="warn">⚠️ ${recovering.map(m => MUSCLE_NAMES[m]).join(', ')} still recovering from a recent session. Keep it light.</span>`;
  return card(`Finish with ${esc(name.toLowerCase())}`, `<p>${intro}</p>
    <div class="list">${list.map(({ e }) => { const ss = sessions(e.id), last = ss[ss.length - 1];
      return `<div class="item"><div class="grow"><b data-a="guide" data-name="${esc(e.name)}" style="cursor:pointer">${esc(e.name)}</b> <span class="muted small">ⓘ</span>
        <div class="muted small">${last ? `Last: best ${last.bestSet}` : 'New for you'} · ${muscleList(musclesOf(e.id).p)}</div></div>
        ${a ? `<button class="primary" data-a="addToWorkout" data-id="${e.id}" data-n="${already >= 3 ? 2 : 3}">+ Add</button>` : ''}</div>`; }).join('')}</div>
    ${a ? '' : '<p class="small muted">Start a workout and ask again, and I’ll add them for you.</p>'}`);
}

/* ---------- Gemini ---------- */
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
const aiOn = () => !!db.settings.gkey;

function trainingContext() {
  const u = U(), L = [], now = Date.now();
  L.push(`Today: ${new Date().toDateString()}. Units: ${u}.`);
  const a = db.active;
  if (a) {
    L.push(`WORKOUT IN PROGRESS: "${a.name}", started ${Math.round((now - a.start) / 60000)} min ago:`);
    a.exercises.forEach(e => { const d = e.sets.filter(s => s.done); L.push(`- ${exName(e.exId)}: ${d.length ? d.map(s => `${s.w}${u}x${s.r}`).join(', ') : 'no sets done yet'} (${e.sets.length} planned)`); });
    const ld = muscleLoad(a.exercises); L.push(`Muscle sets in this workout so far (secondary muscles count 0.5): ${Object.entries(ld).map(([m, v]) => `${MUSCLE_NAMES[m]} ${fmt(v)}`).join(', ') || 'none'}`);
  } else L.push('No workout in progress right now.');
  const ws = sorted().slice(-10).reverse();
  if (ws.length) { L.push('RECENT WORKOUTS (newest first):'); ws.forEach(w => L.push(`- ${new Date(w.start).toDateString()} "${w.name}": ${w.exercises.map(e => { const top = e.sets.reduce((m, s) => num(s.w) > num(m.w) ? s : m, e.sets[0]); return `${exName(e.exId)} ${e.sets.length} sets (top ${top.w}${u}x${top.r})`; }).join('; ')}`)); }
  else L.push('No finished workouts logged yet.');
  const st = muscleStatus();
  L.push(`MUSCLE STATUS (last 7 days, hard sets; target ~${WEEKLY_TARGET}/week): ${MUSCLE_IDS.map(m => `${MUSCLE_NAMES[m]} ${fmt(st[m].week)}${st[m].state === 'recovering' ? ' (recovering, ~' + st[m].readyIn + 'h left)' : st[m].state === 'priority' ? ' (under-trained)' : ''}`).join('; ')}`);
  const prs = db.exercises.map(e => ({ e, ss: sessions(e.id) })).filter(x => x.ss.length).map(x => ({ n: x.e.name, b: Math.max(...x.ss.map(s => s.e1rm)) })).sort((a, b) => b.b - a.b).slice(0, 10);
  if (prs.length) L.push(`BEST ESTIMATED 1RMs: ${prs.map(p => `${p.n} ${fmt(p.b)}${u}`).join(', ')}`);
  if (db.routines.length) L.push(`ROUTINES: ${db.routines.map(r => `"${r.name}" (${r.items.map(i => exName(i.exId)).join(', ')})`).join('; ')}`);
  const bw = [...db.bw].sort((x, y) => x.t - y.t);
  if (bw.length) { const l = bw[bw.length - 1], old = bw.find(b => b.t > now - 30 * 864e5) || l; L.push(`BODY WEIGHT: ${l.w}${u} (${shortDate(l.t)}); 30 days ago ${old.w}${u}.`); }
  const s = db.settings, td = foodDays(1)[0], wk = foodDays(7);
  L.push(`NUTRITION GOALS: ${s.cal} kcal, protein ${s.p}g, carbs ${s.c}g, fat ${s.f}g. Today logged: ${td ? `${fmt(td.cal)} kcal, ${fmt(td.p)}g protein` : 'nothing'}. 7-day average: ${wk.length ? fmt(wk.reduce((a, d) => a + d.cal, 0) / wk.length) + ' kcal' : 'no logs'}.`);
  L.push(`EXERCISES IN THE APP: ${db.exercises.map(e => e.name).join(', ')}`);
  return L.join('\n');
}
const SYSTEM = `You are the Coach inside Lift Log, a personal workout and food tracking app on the user's iPhone. You are an experienced, friendly strength coach and sports nutritionist.
- Use the user's training data below to personalize every answer (today's workout, what's recovering, recent weights). Refer to their real numbers.
- Be concise and practical: lead with the direct answer, then short bullet points. Give concrete exercises, sets, reps and weights in the user's units. Aim for under ~180 words unless they ask for detail.
- When you suggest exercises, prefer names exactly as listed in EXERCISES IN THE APP, so the app can offer to add them; you may suggest others if clearly better.
- Use Google Search when current or factual information helps (research, specific products, foods' nutrition).
- You are not a doctor. For sharp pain, injuries, chest pain, dizziness or medical conditions, give safe general guidance and recommend a doctor or physical therapist.
- Format with simple Markdown: **bold**, bullet lists, numbered lists, short ### headings. No tables.`;

async function geminiFetch(model, body) {
  return fetch(`${GEMINI}/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': db.settings.gkey }, body: JSON.stringify(body)
  });
}
/* Finds the best available "Flash" model for this key, so the app keeps working as Google renames models. */
async function pickModel() {
  const r = await fetch(`${GEMINI}/models?pageSize=200`, { headers: { 'x-goog-api-key': db.settings.gkey } });
  if (!r.ok) throw new Error(await errText(r));
  const ms = ((await r.json()).models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name.replace(/^models\//, ''));
  const ver = n => parseFloat((n.match(/gemini-(\d+(?:\.\d+)?)/) || [0, 0])[1]);
  const ok = n => /flash/.test(n) && !/lite|image|tts|live|audio|embed|thinking|exp|learnlm|robotics|computer/.test(n);
  const stable = ms.filter(n => ok(n) && !/preview/.test(n)), any = ms.filter(ok);
  const pick = (stable.length ? stable : any).sort((a, b) => ver(b) - ver(a) || a.length - b.length)[0];
  if (!pick) throw new Error('No Gemini Flash model is available for this key.');
  return pick;
}
async function errText(r) {
  try { const j = await r.json(); return j.error?.message || `HTTP ${r.status}`; } catch (e) { return `HTTP ${r.status}`; }
}
async function askGemini(q, history) {
  const contents = [];
  history.forEach(h => { contents.push({ role: 'user', parts: [{ text: h.q }] }); contents.push({ role: 'model', parts: [{ text: h.ai }] }); });
  contents.push({ role: 'user', parts: [{ text: q }] });
  const body = { systemInstruction: { parts: [{ text: SYSTEM + '\n\nUSER DATA:\n' + trainingContext() }] }, contents, tools: [{ google_search: {} }], generationConfig: { maxOutputTokens: 2048 } };
  let model = db.settings.gmodel || 'gemini-flash-latest';
  let r = await geminiFetch(model, body);
  if (r.status === 404 || r.status === 400 && /model/i.test(await r.clone().text())) {
    model = await pickModel(); db.settings.gmodel = model; save(); r = await geminiFetch(model, body);
  }
  if (!r.ok && r.status !== 401 && r.status !== 403) {
    const nb = { ...body }; delete nb.tools; // retry without Google Search (e.g. search quota used up)
    const r2 = await geminiFetch(model, nb); if (r2.ok) r = r2;
  }
  if (!r.ok) { const m = await errText(r); throw new Error(r.status === 400 && /key/i.test(m) || r.status === 403 ? 'Your Gemini key was rejected. Check it in Settings.' : r.status === 429 ? 'Gemini’s free limit is used up for now. Try again in a little while.' : m); }
  const data = await r.json(), c = data.candidates?.[0];
  const text = (c?.content?.parts || []).map(p => p.text || '').join('').trim();
  if (!text) throw new Error(c?.finishReason === 'SAFETY' ? 'Gemini declined to answer that one.' : 'Gemini returned an empty answer.');
  const gm = c.groundingMetadata || {};
  const sources = []; const seen = new Set();
  (gm.groundingChunks || []).forEach(ch => { if (ch.web?.uri && !seen.has(ch.web.uri)) { seen.add(ch.web.uri); sources.push({ uri: ch.web.uri, title: ch.web.title || ch.web.uri }); } });
  return { text, sources, chips: gm.searchEntryPoint?.renderedContent || '', model };
}

/* Minimal, safe Markdown → HTML (text is escaped first). */
function md(src) {
  const inline = s => esc(s)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, t, u) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>').replace(/`([^`]+)`/g, '<code>$1</code>');
  const out = []; let list = null;
  const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const raw of src.split('\n')) {
    const l = raw.trimEnd(); let m;
    if (!l.trim()) { close(); continue; }
    if ((m = l.match(/^\s*#{1,6}\s+(.*)/))) { close(); out.push(`<h4>${inline(m[1])}</h4>`); }
    else if ((m = l.match(/^\s*[-*•]\s+(.*)/))) { if (list !== 'ul') { close(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${inline(m[1])}</li>`); }
    else if ((m = l.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== 'ol') { close(); out.push('<ol>'); list = 'ol'; } out.push(`<li>${inline(m[1])}</li>`); }
    else { close(); out.push(`<p>${inline(l)}</p>`); }
  }
  close(); return out.join('');
}
/* Exercises named in the answer that exist in the app → one-tap add during a workout. */
function addChips(text) {
  if (!db.active) return '';
  const t = text.toLowerCase(), inW = new Set(db.active.exercises.map(e => e.exId));
  const found = db.exercises.filter(e => !inW.has(e.id) && t.includes(e.name.toLowerCase())).slice(0, 6);
  return found.length ? `<div class="chips" style="margin-top:8px">${found.map(e => `<button data-a="addToWorkout" data-id="${e.id}" data-n="3">+ ${esc(e.name)}</button>`).join('')}</div>` : '';
}
function aiAnswerHtml(res, q) {
  const src = res.sources.length ? `<details class="sources"><summary class="small muted">Sources (${res.sources.length})</summary><ul class="small">${res.sources.map(s => `<li><a href="${esc(s.uri)}" target="_blank" rel="noopener">${esc(s.title)}</a></li>`).join('')}</ul></details>` : '';
  const chips = res.chips ? `<iframe class="gsearch" sandbox="allow-popups allow-popups-to-escape-sandbox" srcdoc="${esc('<base target="_blank">' + res.chips)}"></iframe>` : '';
  const add = addChips(res.text);
  const extra = !add && / (finish|finisher|exercises|exercise|add) /.test(cnorm(q)) ? finishCard(q) || '' : '';
  return `<div class="answer"><div class="ai-badge">✨ Gemini${res.sources.length ? ' + Google Search' : ''}</div>${md(res.text)}${add}${src}${chips}</div>${extra}`;
}

/* ---------- ask ---------- */
async function coachAsk(q) {
  q = String(q || '').trim(); if (!q) return;
  ui.coachLog = ui.coachLog || [];
  if (!aiOn() || !navigator.onLine) {
    const note = aiOn() ? '<p class="small muted">You’re offline, so this is the built-in answer.</p>' : '';
    ui.coachLog.unshift({ q, html: coachAnswer(q) + note }); ui.coachLog = ui.coachLog.slice(0, 20); render(); window.scrollTo(0, 0); return;
  }
  const entry = { q, html: '<p class="muted thinking">Thinking…</p>' };
  ui.coachLog.unshift(entry); ui.coachLog = ui.coachLog.slice(0, 20); render(); window.scrollTo(0, 0);
  const history = ui.coachLog.filter(x => x.ai && x !== entry).slice(0, 4).reverse();
  try {
    const res = await askGemini(q, history);
    entry.ai = res.text; entry.html = aiAnswerHtml(res, q);
  } catch (e) {
    entry.html = `<p class="small warn">Smart answer unavailable: ${esc(e.message)} Here’s the built-in answer instead.</p>` + coachAnswer(q);
  }
  if (ui.tab === 'coach') render();
}
async function testGeminiKey() {
  try { const m = await pickModel(); db.settings.gmodel = m; save(); render(); toast(`✅ Key works, using ${m}`); }
  catch (e) { toast('❌ ' + e.message); }
}
