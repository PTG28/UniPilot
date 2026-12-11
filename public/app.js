'use strict';

// UniPilot front end. All numbers come from the server's API; the chosen demo
// student and, per student, preferences, semester plan, expected grades and
// check-in history are saved in this browser (localStorage).

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);

const PAGES = { home: 'Overview', courses: 'Course explorer', advisor: 'AI advisor', planner: 'Semester planner', exam: 'Exam coach' };
const DAYS = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday' };
const DAY_KEYS = Object.keys(DAYS);
const PATHWAYS = ['security', 'software', 'data'];
const INTERESTS = ['puzzles', 'building', 'systems', 'data', 'people'];
const TONES = ['indigo', 'violet', 'teal', 'blue', 'amber'];
const DIFFICULTY = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const MAX_PLAN = 8;
const MAX_HISTORY = 8;
const STORAGE_KEY = 'unipilot:v3';
const V2_STORAGE_KEY = 'unipilot:v2'; // V2 used made-up course ids
const V1_STORAGE_KEY = 'unipilot:v1';
const DEFAULT_PREFS = { pathway: 'security', interests: ['puzzles', 'systems'], useGrades: true };

const state = {
  students: [],
  studentId: null,
  profile: null,
  exams: [],
  meta: null,
  aiConfigured: false,
  prefs: { ...DEFAULT_PREFS },
  plan: null,
  expected: {},
  history: {},
  courses: [],
  pathways: [],
  suggested: null,
  advisorAi: { key: null, status: 'idle' },
  exam: null,
  quiz: { index: 0, answers: [] },
  result: null,
  studyPlan: { status: 'idle' },
  notificationsSeen: false
};

// ---------- small helpers ----------

function listJoin(items) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

const fmtDate = (iso, options) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', options);
const fmtWhen = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
function orJoin(items) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} or ${items.at(-1)}`;
}

const scheduleLong = (c) => (c.schedule ? `${DAYS[c.schedule.day] ?? c.schedule.day} · ${c.schedule.start}–${c.schedule.end}` : 'No lectures');
const scheduleShort = (c) => (c.schedule ? `${c.schedule.day} ${c.schedule.start}` : 'No lectures');
const ordinal = (n) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
const semesterLabel = (c) => `${[c.semester].flat().map(ordinal).join(' or ')} semester`;
const levelLabel = (c) => state.meta?.levels?.[c.level] ?? c.level;
const levelChip = (c) => `<span class="level-chip ${esc(c.level)}">${esc(levelLabel(c))}</span>${c.owed ? '<span class="level-chip owed">You owe it</span>' : ''}`;
/** A fit score means nothing for a course the student must take anyway. */
const fitText = (c) => (c.level === 'core' ? 'compulsory' : `${c.fit}% fit`);
/** Courses the student chooses (not compulsory) that they can take next term. */
const choices = () => state.courses.filter((c) => c.level !== 'core' && c.eligible);
const tone = (t) => (TONES.includes(t) ? t : 'blue');
const fmtGrade = (g) => Number(g).toFixed(1);
const signed = (x, digits) => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(digits)}`;
const pathwayLabel = (id = state.prefs.pathway) => state.meta?.pathways[id] ?? id;
const courseById = (id) => state.courses.find((c) => c.id === id);
const inPlan = (id) => state.plan?.includes(id);
const prefsKey = () => `${state.studentId}|${state.prefs.pathway}|${[...state.prefs.interests].sort().join(',')}|${state.prefs.useGrades}`;
const toMinutes = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const fmtMinutes = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const studentParam = () => `student=${encodeURIComponent(state.studentId)}`;

function daysLeftLabel(days) {
  if (days > 1) return `in ${days} days`;
  if (days === 1) return 'tomorrow';
  if (days === 0) return 'today';
  return 'date has passed';
}

function clashes(a, b) {
  return a.id !== b.id && Boolean(a.schedule && b.schedule) && a.schedule.day === b.schedule.day
    && a.schedule.start < b.schedule.end && b.schedule.start < a.schedule.end;
}

let toastTimer;
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

async function api(path, body) {
  const options = body === undefined
    ? {}
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  const res = await fetch(path, options);
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status}).`);
    err.code = data?.code;
    err.status = res.status;
    throw err;
  }
  return data;
}

function aiMessage(err) {
  if (err.code === 'ai_unconfigured') return 'AI text is turned off on this server.';
  if (err.status === 429) return err.message;
  return `The AI couldn’t answer just now (${err.message.replace(/\.$/, '')}).`;
}

// ---------- saved state (per demo student) ----------

let saved = { student: null, byStudent: {} };
let legacySave = null; // V1 kept one plan for the only demo student

const isSavedState = (x) => x && typeof x === 'object' && x.byStudent && typeof x.byStudent === 'object';

function readStorage() {
  try {
    const v3 = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (isSavedState(v3)) {
      saved = { student: typeof v3.student === 'string' ? v3.student : null, byStudent: v3.byStudent };
      return;
    }
    // V2 plans used made-up course ids: keep preferences and check-in history only.
    const v2 = JSON.parse(localStorage.getItem(V2_STORAGE_KEY) || 'null');
    if (isSavedState(v2)) {
      saved.student = typeof v2.student === 'string' ? v2.student : null;
      for (const [id, s] of Object.entries(v2.byStudent)) {
        if (!/^[a-z0-9-]{1,40}$/.test(id) || !s || typeof s !== 'object') continue;
        const history = s.history && typeof s.history === 'object' ? { ...s.history } : {};
        if (history.networks) history['communication-networks'] = history.networks;
        delete history.networks;
        saved.byStudent[id] = { prefs: s.prefs, history };
      }
      return;
    }
    const v1 = JSON.parse(localStorage.getItem(V1_STORAGE_KEY) || 'null');
    if (v1 && typeof v1 === 'object') legacySave = { prefs: v1.prefs };
  } catch {
    // Broken or blocked storage: start fresh.
  }
}

function cleanPrefs(p) {
  const prefs = { ...DEFAULT_PREFS, interests: [...DEFAULT_PREFS.interests] };
  if (!p || typeof p !== 'object') return prefs;
  if (PATHWAYS.includes(p.pathway)) prefs.pathway = p.pathway;
  if (Array.isArray(p.interests)) prefs.interests = [...new Set(p.interests.filter((i) => INTERESTS.includes(i)))];
  if (typeof p.useGrades === 'boolean') prefs.useGrades = p.useGrades;
  return prefs;
}

const validGrade = (g) => typeof g === 'number' && g >= 5 && g <= 10;

function cleanExpected(e) {
  if (!e || typeof e !== 'object') return {};
  return Object.fromEntries(Object.entries(e).filter(([id, g]) => typeof id === 'string' && validGrade(g)));
}

function cleanHistory(h) {
  if (!h || typeof h !== 'object') return {};
  const ok = (x) => x && typeof x.at === 'string' && !Number.isNaN(Date.parse(x.at))
    && [x.readiness, x.predictedGrade, x.passChance, x.correct, x.total].every((n) => typeof n === 'number');
  return Object.fromEntries(Object.entries(h)
    .filter(([, list]) => Array.isArray(list))
    .map(([id, list]) => [id, list.filter(ok).slice(-MAX_HISTORY)]));
}

function loadStudentState(id) {
  const s = saved.byStudent[id] ?? {};
  state.prefs = cleanPrefs(s.prefs);
  state.plan = Array.isArray(s.plan) ? s.plan.filter((x) => typeof x === 'string').slice(0, MAX_PLAN) : null;
  state.expected = cleanExpected(s.expected);
  state.history = cleanHistory(s.history);
}

function save() {
  if (!state.studentId) return;
  saved.student = state.studentId;
  saved.byStudent[state.studentId] = { prefs: state.prefs, plan: state.plan, expected: state.expected, history: state.history };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  } catch {
    // Storage full or disabled; the app still works for this visit.
  }
}

// ---------- navigation ----------

function navigate(page) {
  if (!PAGES[page]) page = 'home';
  $$('.page').forEach((p) => p.classList.toggle('active', p.id === `page-${page}`));
  $$('.nav-item[data-page], .mobile-nav [data-page]').forEach((b) => b.classList.toggle('active', b.dataset.page === page));
  $('#crumb-name').textContent = PAGES[page];
  if (location.hash !== `#${page}`) history.replaceState(null, '', `#${page}`);
  closeNotifications();
  closeStudentPanel();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ---------- demo students ----------

function renderStudentList() {
  $('#student-list').innerHTML = state.students.map((s) => {
    const current = s.id === state.studentId;
    return `<button class="student-item ${current ? 'current' : ''}" data-student="${esc(s.id)}" aria-pressed="${current}">
      <span class="avatar">${esc(s.initials)}</span>
      <span class="student-text"><b>${esc(s.name)}</b><small>${esc(s.year)} · ${esc(s.department)}</small><small>${esc(s.about)}</small></span>
      ${current ? '<span class="checkmark">✓</span>' : ''}</button>`;
  }).join('');
}

function toggleStudentPanel(from) {
  const panel = $('#student-panel');
  const open = panel.hidden || panel.dataset.from !== from;
  closeNotifications();
  panel.hidden = !open;
  panel.dataset.from = from;
  panel.classList.toggle('from-rail', from === 'rail');
  panel.classList.toggle('from-top', from === 'top');
  $$('[data-student-menu]').forEach((b) => b.setAttribute('aria-expanded', String(open && b.dataset.studentMenu === from)));
}

function closeStudentPanel() {
  $('#student-panel').hidden = true;
  $$('[data-student-menu]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
}

async function switchStudent(id) {
  closeStudentPanel();
  if (id === state.studentId || !state.students.some((s) => s.id === id)) return;
  save();
  state.studentId = id;
  renderStudentList();
  try {
    await loadStudent();
    save();
    toast(`You’re now viewing UniPilot as ${state.profile.name} (sample data)`);
  } catch (err) {
    showLoadError(err);
  }
}

// ---------- overview ----------

function renderProfile() {
  const p = state.profile;
  $('#rail-initials').textContent = p.initials;
  $('#top-initials').textContent = p.initials;
  $('#top-initials').title = `${p.name} · switch demo student`;
  $('#rail-name').textContent = p.name;
  $('#rail-dept').textContent = `${p.year} · ${p.department}`;
  $('#sync-pill').textContent = `✓ Synced with ${p.source}`;
  $('#sync-pill').title = `Grades last synced on ${fmtDate(p.syncedAt, { day: 'numeric', month: 'long', year: 'numeric' })}`;
  $('#term-pill').textContent = p.planningTerm;
  $('#explorer-term').textContent = p.planningTerm;
  $('#planner-term').textContent = `${p.planningTerm.toUpperCase()} SEMESTER`;
  $('#plan-card-title').textContent = `${p.planningTerm} plan`;

  const now = new Date();
  const hour = now.getHours();
  const part = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
  $('#greeting').innerHTML = `Good ${part}, ${esc(p.firstName)} <span class="wave">✋</span>`;
  $('#today-label').textContent = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase();

  $('#stat-progress').textContent = p.progress;
  $('#progress-bar').style.width = `${p.progress}%`;
  const d = p.degree;
  const restricted = d.restricted.met ? `${d.restricted.required} restricted ✓` : `${d.restricted.value}/${d.restricted.required} restricted`;
  $('#progress-foot').textContent = `${p.passedEcts} of ${p.requiredEcts} ECTS · ${d.core.value}/${d.core.required} compulsory · ${restricted}`;

  $('#stat-gpa').textContent = p.gpa.toFixed(2);
  if (p.gpaChange !== null) {
    const up = p.gpaChange >= 0;
    $('#gpa-foot').innerHTML = `<span class="${up ? 'positive' : 'negative'}">${up ? '↑' : '↓'} ${Math.abs(p.gpaChange).toFixed(2)}</span> in your last two terms`;
  } else {
    $('#gpa-foot').textContent = '';
  }
  const spark = $('#sparkline');
  spark.replaceChildren(...p.termGpas.map((t) => {
    const bar = document.createElement('i');
    bar.style.height = `${Math.max(8, ((t.gpa - 5) / 5) * 100)}%`;
    bar.title = `${t.term}: ${t.gpa.toFixed(2)}`;
    return bar;
  }));
}

function renderExamSummary() {
  const exam = state.exams[0];
  if (!exam) {
    $('#stat-exam-name').textContent = 'None';
    $('#stat-exam-days').textContent = '';
    $('#stat-exam-foot').textContent = 'No check-in this term';
    $('#banner-eyebrow').textContent = 'EXAM COACH';
    $('#banner-title').textContent = 'No exams with a check-in for you this term.';
    return;
  }
  const upcoming = exam.daysLeft >= 0;
  $('#stat-exam-name').textContent = exam.name;
  $('#stat-exam-days').textContent = daysLeftLabel(exam.daysLeft);
  $('#stat-exam-foot').textContent = `${exam.code} · ${fmtDate(exam.examDate, { day: 'numeric', month: 'short' })}${exam.reason === 'resit' ? ' · resit' : ''}`;
  $('#banner-eyebrow').textContent = upcoming ? `EXAM COACH · ${exam.daysLeft} DAY${exam.daysLeft === 1 ? '' : 'S'} TO GO` : 'EXAM COACH';
  $('#banner-title').textContent = `Know what to focus on before ${exam.name}.`;
}

function renderInsight() {
  const best = state.pathways[0];
  if (!best) return;
  $('#insight-title').innerHTML = `${esc(best.label)} is looking like <em>your kind of challenge.</em>`;
  const interests = state.prefs.interests.map((i) => state.meta.interests[i].toLowerCase());
  const grades = state.prefs.useGrades && best.evidence.length
    ? `Your results in ${listJoin(best.evidence.map((e) => `${e.name} (${fmtGrade(e.grade)})`))}`
    : 'Your choices';
  const tail = interests.length ? `, plus your interest in ${listJoin(interests)}, point to a ${best.fit}% fit.` : ` point to a ${best.fit}% fit.`;
  $('#insight-text').textContent = grades + tail;
  const tags = [
    `${best.fit}% fit`,
    best.pathway === state.prefs.pathway ? 'Your chosen path' : `Ahead of ${pathwayLabel()}`,
    state.prefs.useGrades ? `Based on ${state.profile.passedCourses} courses` : 'Based on your interests'
  ];
  $('#insight-tags').innerHTML = tags.map((t) => `<span>${esc(t)}</span>`).join('');
  $('#insight-button').dataset.pathway = best.pathway;
}

function recCard(c) {
  return `<article class="recommend-card">
    <div class="recommend-top"><span class="rec-symbol ${tone(c.tone)}">${esc(c.icon)}</span><span class="fit-badge">${c.fit}% fit</span></div>
    <h3>${esc(c.name)}</h3><p>${esc(c.description)}</p>
    <div class="rec-meta"><span>${c.ects} ECTS</span><span>·</span><span>${esc(levelLabel(c))}</span><span>·</span><span>${esc(scheduleShort(c))}</span></div>
    <div class="rec-action"><button data-detail="${esc(c.id)}">Why this course? ↗</button><button data-add="${esc(c.id)}">${inPlan(c.id) ? '✓ In planner' : '+ Add'}</button></div>
  </article>`;
}

function renderHome() {
  $('#home-recommendations').innerHTML = choices().slice(0, 3).map(recCard).join('');
  const selected = planCourses();
  const ects = selected.reduce((s, c) => s + c.ects, 0);
  $('#plan-card-ects').textContent = `${ects} ECTS`;
  $('#plan-card-list').innerHTML = selected.length
    ? selected.slice(0, 3).map((c) => `<div class="course-mini"><span class="course-symbol ${tone(c.tone)}">${esc(c.icon)}</span><div><b>${esc(c.name)}</b><small>${c.ects} ECTS · ${esc(scheduleShort(c))}</small></div><span class="checkmark">✓</span></div>`).join('')
      + (selected.length > 3 ? `<div class="plan-more">+ ${selected.length - 3} more</div>` : '')
    : '<p class="plan-empty">No courses yet. Add some from your matches below.</p>';
}

function renderNotifications() {
  const items = [];
  for (const exam of state.exams) {
    if (exam.daysLeft < 0) continue;
    const kind = exam.reason === 'resit' ? 'resit' : 'exam';
    items.push({ icon: '◷', page: 'exam', exam: exam.courseId, text: `${exam.name} ${kind} ${daysLeftLabel(exam.daysLeft)} (${fmtDate(exam.examDate, { day: 'numeric', month: 'long' })}). Take the readiness check-in.` });
  }
  for (const o of state.profile.owed) {
    const when = o.term === 'winter' ? 'It is taught in winter.' : o.term ? `Register for it again in ${state.profile.planningTerm}.` : '';
    items.push({ icon: '↻', page: 'planner', text: `${o.name} is still owed after ${o.attempts} attempts (last grade ${fmtGrade(o.lastGrade)}). ${when}`.trim() });
  }
  const top = choices()[0];
  if (top) items.push({ icon: '✦', page: 'advisor', text: `Your top match for ${pathwayLabel()}: ${top.name} (${top.fit}% fit).` });
  $('#notif-list').innerHTML = items.map((i) => `<button class="notif-item" data-goto="${i.page}"${i.exam ? ` data-exam="${esc(i.exam)}"` : ''}><span>${i.icon}</span>${esc(i.text)}</button>`).join('');
  $('#notif-dot').hidden = state.notificationsSeen || items.length === 0;
}

function toggleNotifications() {
  const panel = $('#notif-panel');
  const open = panel.hidden;
  closeStudentPanel();
  panel.hidden = !open;
  $('#notif-button').setAttribute('aria-expanded', String(open));
  if (open) {
    state.notificationsSeen = true;
    $('#notif-dot').hidden = true;
  }
}

function closeNotifications() {
  $('#notif-panel').hidden = true;
  $('#notif-button').setAttribute('aria-expanded', 'false');
}

// ---------- course explorer ----------

/** Prerequisites (AUEB rule: passing ONE of them is enough). Empty when the student can take the course. */
function requirementNote(c) {
  if (c.eligible || !c.requires.length) return '';
  if (c.pending) return `Opens if you pass ${orJoin(c.requires.filter((r) => r.status === 'in progress').map((r) => r.name))} this term`;
  return `Needs one of ${orJoin(c.requires.map((r) => r.name))} first`;
}

function courseRow(c) {
  const note = requirementNote(c);
  return `<article class="course-row ${c.eligible ? '' : 'blocked'}">
    <span class="course-symbol ${tone(c.tone)}">${esc(c.icon)}</span>
    <div class="course-row-main"><h3>${esc(c.name)} ${levelChip(c)}</h3><p>${esc(c.code)} · ${c.ects} ECTS · ${esc(semesterLabel(c))} · ${esc(scheduleLong(c))}${c.taughtInEnglish ? ' · in English' : ''}</p>
      <div class="course-row-tags">${c.modules.map((m) => `<span class="module-tag">${esc(m.name)}</span>`).join('')}${c.skills.map((s) => `<span>${esc(s)}</span>`).join('')}</div>
      ${note ? `<span class="course-req">⚑ ${esc(note)}</span>` : ''}</div>
    <div class="course-row-side">${c.level === 'core' ? '<span class="fit-large core">Must take<small>compulsory</small></span>' : `<span class="fit-large">${c.fit}%<small>your fit</small></span>`}<button class="add-button ${inPlan(c.id) ? 'added' : ''}" data-add="${esc(c.id)}">${inPlan(c.id) ? '✓ Added' : '+ Add'}</button></div>
    <button class="more-button" data-detail="${esc(c.id)}" aria-label="Details for ${esc(c.name)}">›</button>
  </article>`;
}

function renderCourses() {
  const search = $('#course-search').value.trim().toLowerCase();
  const level = $('#type-filter').value;
  const module = $('#module-filter').value;
  const list = state.courses.filter((c) =>
    (!search || `${c.name} ${c.nameEl} ${c.code} ${c.skills.join(' ')} ${c.description}`.toLowerCase().includes(search))
    && (level === 'all' || c.level === level)
    && (module === 'all' || c.modules.some((m) => String(m.id) === module)))
    // Compulsory courses the student can take come first: they are not optional.
    .sort((a, b) => (b.level === 'core' && b.eligible) - (a.level === 'core' && a.eligible));
  $('#course-count').textContent = `${list.length} course${list.length === 1 ? '' : 's'}`;
  $('#explorer-pathway').textContent = pathwayLabel();
  $('#course-list').innerHTML = list.length
    ? list.map(courseRow).join('')
    : '<div class="empty-state">No courses match those filters. Try a broader search.</div>';
}

// ---------- AI advisor ----------

function ruleBasedWhy(c) {
  const parts = [];
  if (c.evidence.length) parts.push(`It builds on your ${listJoin(c.evidence.slice(0, 2).map((e) => `${e.name} grade (${fmtGrade(e.grade)})`))}`);
  if (c.matchedInterests.length) {
    parts.push(`${parts.length ? 'and matches' : 'It matches'} your interest in ${listJoin(c.matchedInterests.map((s) => s.toLowerCase()))}`);
  }
  let text = parts.length ? `${parts.join(' ')}.` : c.description;
  const restricted = state.profile.degree.restricted;
  if (c.level === 'restricted' && restricted.afterTerm < restricted.required) {
    text += ` It is a restricted elective: you need ${restricted.required} and will have ${restricted.afterTerm} after this term.`;
  }
  const note = requirementNote(c);
  if (note) text += ` ${note}.`;
  return text;
}

function aiTextFor(id) {
  const ai = state.advisorAi;
  return ai.key === prefsKey() && ai.status === 'ok' ? ai.texts[id] : null;
}

function scoreParts(c) {
  const row = (label, value) => `<div><span>${label}</span><i><b data-w="${value}"></b></i><em>${value}</em></div>`;
  return `<div class="score-parts" aria-label="How the fit score is made up">${row('Pathway', c.breakdown.pathway)}${c.breakdown.grades === null ? '' : row('Grades', c.breakdown.grades)}${row('Interests', c.breakdown.interests)}</div>`;
}

function fillBars(root) {
  root.querySelectorAll('[data-w]').forEach((el) => { el.style.width = `${Number(el.dataset.w)}%`; });
}

function renderAdvisorForm() {
  $$('.path-option').forEach((b) => {
    const on = b.dataset.path === state.prefs.pathway;
    b.classList.toggle('selected', on);
    b.setAttribute('aria-pressed', String(on));
  });
  $$('.choice-chip').forEach((b) => {
    const on = state.prefs.interests.includes(b.dataset.interest);
    b.classList.toggle('selected', on);
    b.setAttribute('aria-pressed', String(on));
  });
  $('#use-grades').checked = state.prefs.useGrades;
  const btn = $('#generate-recs');
  btn.disabled = state.advisorAi.status === 'loading' && state.advisorAi.key === prefsKey();
}

function renderAdvisor() {
  const ai = state.advisorAi.key === prefsKey() ? state.advisorAi : { status: 'idle' };
  const box = $('#advisor-summary');
  box.hidden = false;
  if (ai.status === 'loading') {
    box.innerHTML = '<div class="ai-loading"><span class="spinner"></span>Emile is reading your grades and writing your explanations…</div>';
  } else if (ai.status === 'ok') {
    box.innerHTML = `<span class="ai-badge">✦ Written by Claude from your data</span><p>${esc(ai.summary)}</p>`;
  } else if (ai.status === 'error') {
    box.innerHTML = `<p class="ai-note">${esc(ai.message)} Showing UniPilot’s own explanation instead.</p>`;
  } else if (!state.aiConfigured) {
    box.innerHTML = '<p class="ai-note">AI text is off on this server. Scores and explanations come from UniPilot’s recommender.</p>';
  } else {
    box.innerHTML = '<p class="ai-note">Scores update as you choose. Press “Ask Emile” for a personal explanation written by Claude.</p>';
  }

  // Matches are the courses you choose (not compulsory ones) that you can take next term.
  const top = choices().slice(0, 3);
  const list = $('#advisor-recommendations');
  list.innerHTML = top.map((c, i) => `<article class="advisor-match">
      <div class="match-head"><span class="course-symbol ${tone(c.tone)}">${esc(c.icon)}</span>
        <div><h3>${i === 0 ? `${esc(pathwayLabel())} path · ` : ''}${esc(c.name)}</h3><p>${c.ects} ECTS · ${esc(levelLabel(c))} · ${esc(c.code)}</p></div>
        <span class="match-percent">${c.fit}%</span></div>
      <p>${esc(aiTextFor(c.id) ?? ruleBasedWhy(c))}</p>
      ${scoreParts(c)}
      <div class="why-row">${c.reasons.map((r) => `<span>${esc(r)}</span>`).join('')}</div>
      <div class="match-actions"><button data-detail="${esc(c.id)}">See course details →</button><button data-add="${esc(c.id)}">${inPlan(c.id) ? '✓ In planner' : '+ Add to plan'}</button></div>
    </article>`).join('');
  fillBars(list);
  renderAdvisorForm();
}

async function askAdvisor() {
  const key = prefsKey();
  state.advisorAi = { key, status: 'loading' };
  renderAdvisor();
  try {
    const out = await api('/api/ai/advisor', { student: state.studentId, ...state.prefs });
    if (state.advisorAi.key !== key) return;
    state.advisorAi = { key, status: 'ok', summary: out.summary, texts: Object.fromEntries(out.courses.map((c) => [c.courseId, c.text])) };
  } catch (err) {
    if (state.advisorAi.key !== key) return;
    state.advisorAi = { key, status: 'error', message: aiMessage(err) };
  }
  renderAdvisor();
}

// ---------- planner ----------

function planCourses() {
  return (state.plan ?? []).map(courseById).filter(Boolean);
}

/** Which of two clashing courses to attend in person, from past students' feedback. */
function clashAdvice(a, b) {
  const start = a.schedule.start > b.schedule.start ? a.schedule.start : b.schedule.start;
  const end = a.schedule.end < b.schedule.end ? a.schedule.end : b.schedule.end;
  const head = `${a.name} and ${b.name} clash on ${DAYS[a.schedule.day]}s, ${start}–${end}.`;
  if (!a.attendance || !b.attendance) {
    return `<div class="warning-row">⚠ <span><b>${esc(head)}</b> Pick one, or choose a different course.</span></div>`;
  }
  const aFirst = a.attendance.priority > b.attendance.priority || (a.attendance.priority === b.attendance.priority && a.fit >= b.fit);
  const [go, skip] = aFirst ? [a, b] : [b, a];
  const g = go.attendance;
  const k = skip.attendance;
  const why = g.priority === k.priority
    ? `past students rate both the same, so go with your better fit (${go.fit}%)`
    : `${g.lecturesEssential}% of ${g.responses} past students say its lectures are essential${g.recorded ? '' : ' and they aren’t recorded'}`;
  const catchUp = k.recorded
    ? `${skip.name} lectures are recorded and its notes are rated ${k.notesRating}/5, so you can catch up from them.`
    : `${skip.name} lectures aren’t recorded either: borrow notes (rated ${k.notesRating}/5) or consider another course.`;
  return `<div class="warning-row clash-advice">⚠ <span><b>${esc(head)}</b> Suggestion: attend ${esc(go.name)} in person, because ${esc(why)}. ${esc(catchUp)}<small>Based on feedback from past students in Uni Students (sample data).</small></span></div>`;
}

function renderTimetable(selected) {
  const grid = $('#timetable');
  const timed = selected.filter((c) => c.schedule);
  const starts = timed.map((c) => toMinutes(c.schedule.start));
  const ends = timed.map((c) => toMinutes(c.schedule.end));
  const first = Math.min(9 * 60, ...starts.map((m) => Math.floor(m / 60) * 60));
  const last = Math.max(17 * 60, ...ends.map((m) => Math.ceil(m / 60) * 60));
  const row = (min) => Math.round((min - first) / 30) + 2; // row 1 is the day header, one row per 30 minutes
  grid.replaceChildren();
  grid.style.setProperty('--slots', (last - first) / 30);

  const place = (className, col, fromRow, toRow, text = '') => {
    const el = document.createElement('div');
    el.className = className;
    if (text) el.textContent = text;
    el.style.gridColumn = col;
    el.style.gridRow = `${fromRow} / ${toRow}`;
    grid.append(el);
    return el;
  };
  place('tt-corner', '1', 1, 2);
  DAY_KEYS.forEach((d, i) => place('tt-day', String(i + 2), 1, 2, d));
  for (let m = first; m < last; m += 60) {
    place('tt-time', '1', row(m), row(m + 60), fmtMinutes(m));
    DAY_KEYS.forEach((d, i) => place('tt-cell', String(i + 2), row(m), row(m + 60)));
  }
  if (!selected.length) {
    place('tt-empty', '2 / 7', 2, row(last), 'Add courses to your plan to see your week here.');
    return;
  }
  for (const c of selected) {
    const day = c.schedule ? DAY_KEYS.indexOf(c.schedule.day) : -1;
    if (day < 0) continue;
    const block = place(`tt-block ${tone(c.tone)}`, String(day + 2), row(toMinutes(c.schedule.start)), row(toMinutes(c.schedule.end)));
    block.innerHTML = `<b>${esc(c.code)}</b><span>${esc(c.name)}</span><small>${esc(c.schedule.start)}–${esc(c.schedule.end)}</small>`;
    block.title = `${c.name} · ${scheduleLong(c)}`;
    const clashing = selected.filter((o) => clashes(c, o));
    if (clashing.length) {
      const group = [c, ...clashing].sort((x, y) => x.schedule.start.localeCompare(y.schedule.start) || x.id.localeCompare(y.id));
      block.classList.add('tt-clash', group.indexOf(c) === 0 ? 'tt-left' : 'tt-right');
    }
  }
}

function defaultExpected() {
  return Math.min(10, Math.max(5, Math.round(state.profile.gpa * 2) / 2));
}

function renderGpa(selected) {
  const rows = $('#gpa-rows');
  if (!selected.length) {
    rows.innerHTML = '<p class="plan-empty">Add courses to your plan to try out grades.</p>';
    $('#gpa-result').textContent = '';
    return;
  }
  const fallback = defaultExpected();
  rows.innerHTML = selected.map((c) => `<label class="gpa-row"><span>${esc(c.name)}<small>${c.ects} ECTS</small></span>
    <input type="number" min="5" max="10" step="0.5" inputmode="decimal" data-expect="${esc(c.id)}" value="${state.expected[c.id] ?? fallback}" aria-label="Expected grade in ${esc(c.name)}"></label>`).join('');
  updateGpaResult();
}

function updateGpaResult() {
  const p = state.profile;
  const selected = planCourses();
  const fallback = defaultExpected();
  // AUEB's GPA is the plain average of passed courses' grades.
  let points = p.gradeSum;
  let count = p.passedCourses;
  let invalid = false;
  for (const c of selected) {
    const input = $(`[data-expect="${CSS.escape(c.id)}"]`);
    const g = input ? Number(input.value) : (state.expected[c.id] ?? fallback);
    const ok = input?.value !== '' && validGrade(g) && Number.isInteger(g * 2);
    input?.setAttribute('aria-invalid', String(!ok));
    if (!ok) {
      invalid = true;
      continue;
    }
    points += g;
    count += 1;
  }
  if (invalid) {
    $('#gpa-result').textContent = 'Enter grades from 5 to 10, in steps of 0.5. Failed courses don’t count toward your GPA.';
    return;
  }
  const projected = points / count;
  const diff = projected - p.gpa;
  $('#gpa-result').innerHTML = `Current GPA <b>${p.gpa.toFixed(2)}</b> → <b>${projected.toFixed(2)}</b> if you pass ${selected.length === 1 ? 'this course' : `these ${selected.length} courses`} with these grades <span class="${diff >= 0 ? 'positive' : 'negative'}">(${signed(diff, 2)})</span>`;
}

const REASONS = {
  owed: 'Compulsory · you owe it',
  core: 'Compulsory',
  restricted: 'Restricted elective · counts toward your 4'
};

/** Degree numbers once this term's courses and the planned ones are passed. */
function degreeAfter(selected) {
  const d = state.profile.degree;
  const after = { core: d.core.afterTerm, restricted: d.restricted.afterTerm, electiveEcts: d.electiveEcts.afterTerm, totalEcts: d.totalEcts.afterTerm };
  for (const c of selected) {
    after.totalEcts += c.ects;
    if (c.level === 'core') after.core += 1;
    else {
      after.electiveEcts += c.ects;
      if (c.level === 'restricted') after.restricted += 1;
    }
  }
  return after;
}

function renderDegree(selected) {
  const d = state.profile.degree;
  const after = degreeAfter(selected);
  const rows = [
    ['core', 'Compulsory courses', d.core, after.core, ''],
    ['restricted', 'Restricted electives (orange in the guide)', d.restricted, after.restricted, ''],
    ['electiveEcts', 'ECTS from restricted electives and electives', d.electiveEcts, after.electiveEcts, ' ECTS'],
    ['totalEcts', 'Total ECTS', d.totalEcts, after.totalEcts, ' ECTS']
  ];
  const pct = (x, req) => Math.min(100, Math.round((x / req) * 100));
  const rowsHtml = rows.map(([key, label, now, then, unit]) => {
    const ok = then >= now.required;
    return `<div class="degree-row ${ok ? 'met' : ''}"><span class="degree-label">${ok ? '✓' : '○'} ${esc(label)}</span>
      <span class="degree-bar" aria-hidden="true"><i class="after" data-w="${pct(then, now.required)}"></i><i class="now" data-w="${pct(now.value, now.required)}"></i></span>
      <span class="degree-value"><b>${now.value}</b> now → <b>${then}</b> of ${now.required}${unit}</span></div>`;
  }).join('');
  const lang = d.language;
  $('#degree-rows').innerHTML = `${rowsHtml}<div class="degree-row no-bar ${lang.met ? 'met' : ''}"><span class="degree-label">${lang.met ? '✓' : '○'} Language: C2 certificate or English IV</span>
    <span class="degree-value">${lang.met ? esc(lang.how ?? 'Done') : 'Not done yet'}</span></div>`;
  fillBars($('#degree-rows'));

  const r = d.rules;
  const missingCore = d.core.missing.filter((m) => m.status === 'owed' || m.status === 'not taken').filter((m) => !inPlan(m.id));
  const gaps = [];
  if (after.core < r.coreCourses) gaps.push(`${r.coreCourses - after.core} compulsory course${r.coreCourses - after.core === 1 ? '' : 's'}${missingCore.length ? ` (${listJoin(missingCore.map((m) => m.name))})` : ''}`);
  if (after.restricted < r.minRestricted) gaps.push(`${r.minRestricted - after.restricted} more restricted elective${r.minRestricted - after.restricted === 1 ? '' : 's'}`);
  if (after.electiveEcts < r.minElectiveEcts) gaps.push(`${r.minElectiveEcts - after.electiveEcts} more ECTS of electives`);
  if (after.totalEcts < r.totalEcts) gaps.push(`${r.totalEcts - after.totalEcts} more ECTS in total`);
  if (!lang.met) gaps.push('the language requirement');
  $('#degree-verdict').innerHTML = gaps.length
    ? `After ${esc(state.profile.currentTerm)} and this plan you would still need ${esc(listJoin(gaps))}.`
    : `<b>With this plan you meet every degree requirement by the end of ${esc(state.profile.planningTerm)}</b>, if you pass all your courses.`;
  const mods = d.modules.slice(0, 2).map((m) => `${m.name} ${m.afterTerm}/${m.needed}`);
  $('#degree-foot').textContent = `“After this term” assumes you pass the courses you are taking now.${mods.length ? ` Modules (optional, ${r.moduleCourses} courses each): ${mods.join(', ')}.` : ''} Prerequisites: you need to have passed one of the listed courses.`;
}

function renderPlanner() {
  const selected = planCourses();
  const ects = selected.reduce((s, c) => s + c.ects, 0);
  const plan = state.suggested;
  $('#planner-total').textContent = `${ects} ECTS planned`;
  $('#planner-count').textContent = selected.length;
  if (plan) {
    $('#planner-hint').textContent = ects > plan.maxEcts
      ? `${ects - plan.maxEcts} ECTS over the ${plan.maxEcts} ECTS you may register for in your ${state.profile.year}.`
      : selected.length > plan.advisedMaxCourses
        ? `The department advises at most ${plan.advisedMaxCourses} courses a term.`
        : `UniPilot suggests ${plan.targetEcts} ECTS · you may register for up to ${plan.maxEcts} ECTS in your ${state.profile.year}.`;
  }

  const warnings = [];
  selected.forEach((a, i) => selected.slice(i + 1).forEach((b) => {
    if (clashes(a, b)) warnings.push(clashAdvice(a, b));
  }));
  selected.forEach((c) => {
    const note = requirementNote(c);
    if (note) warnings.push(`<div class="warning-row info">ⓘ <span>${esc(c.name)}: ${esc(note)}.</span></div>`);
  });
  if (plan && ects > plan.maxEcts) warnings.push(`<div class="warning-row">⚠ <span>AUEB lets ${esc(state.profile.year)} students register for at most ${plan.maxEcts} ECTS a term. Remove a course.</span></div>`);
  // Compulsory courses taught next term that aren't in the plan.
  state.courses.filter((c) => c.level === 'core' && c.eligible && !inPlan(c.id)).forEach((c) => {
    warnings.push(`<div class="warning-row info">↻ <span>${esc(c.name)} is compulsory${c.owed ? ' and you still owe it' : ''}. It is taught in ${esc(state.profile.planningTerm)}: add it to your plan.</span></div>`);
  });
  state.profile.owed.filter((o) => o.term === 'winter' && !state.profile.enrolled.some((e) => e.id === o.id)).forEach((o) => {
    warnings.push(`<div class="warning-row info">↻ <span>${esc(o.name)} is still owed. It is taught in winter, so register for it again next winter.</span></div>`);
  });
  $('#planner-warnings').innerHTML = warnings.join('');

  $('#planner-selected').innerHTML = selected.length
    ? selected.map((c) => {
        const clash = selected.some((o) => clashes(c, o));
        return `<div class="planner-course"><span class="course-symbol ${tone(c.tone)}">${esc(c.icon)}</span><div><b>${esc(c.name)}${clash ? '<span class="clash-tag">CLASH</span>' : ''}</b><small>${c.ects} ECTS · ${esc(scheduleLong(c))} · ${esc(fitText(c))}</small></div><button class="remove-button" data-remove="${esc(c.id)}" aria-label="Remove ${esc(c.name)}">×</button></div>`;
      }).join('')
    : '<div class="empty-state">Your plan is clear. Add a course to get started.</div>';

  // The rule-based plan from the server, then other courses you could take instead.
  const suggestRow = (c, reason) => {
    const clash = selected.find((o) => clashes(c, o));
    return `<div class="planner-suggest"><div><b>${esc(c.name)}</b><small>${reason ? `<span class="reason-chip ${esc(c.level)}">${esc(reason)}</span> ` : ''}${c.ects} ECTS${c.level === 'core' ? '' : ` · ${c.fit}% fit`} · ${esc(scheduleShort(c))}${clash && !inPlan(c.id) ? ` <span class="clash-hint">· clashes with ${esc(clash.name)}</span>` : ''}</small></div>
      <button data-add="${esc(c.id)}" class="${inPlan(c.id) ? 'added' : ''}">${inPlan(c.id) ? '✓ In plan' : '+ Add'}</button></div>`;
  };
  const planned = (plan?.courses ?? []).map((p) => ({ c: courseById(p.id), reason: p.reason })).filter((x) => x.c);
  const more = plan?.afterPlan;
  const notes = [];
  if (more?.restrictedStillNeeded) notes.push(`${more.restrictedStillNeeded} more restricted elective${more.restrictedStillNeeded === 1 ? '' : 's'} in a later term`);
  if (more?.ectsStillNeeded) notes.push(`${more.ectsStillNeeded} more ECTS after this term`);
  $('#planner-suggestions').innerHTML = planned.length
    ? planned.map(({ c, reason }) => {
        // After the 4 restricted electives, extra ones count like any elective.
        const label = reason === 'elective' ? `${levelLabel(c)}${c.modules[0] ? ` · ${c.modules[0].name}` : ''}` : REASONS[reason];
        return suggestRow(c, label);
      }).join('') + `<p class="plan-note">${plan.ects} ECTS: compulsory courses first, then restricted electives while you have fewer than 4, then your best fits, with no clashes.${notes.length ? ` Still needed: ${esc(notes.join(' and '))}.` : ' This plan completes your degree.'}</p>`
    : '<p class="plan-empty">Nothing left to plan: you have everything you need for your degree.</p>';
  const samePlan = planned.length === selected.length && planned.every(({ c }) => inPlan(c.id));
  $('#use-plan').hidden = !planned.length || samePlan;

  const alternatives = choices().filter((c) => !inPlan(c.id) && !planned.some((x) => x.c.id === c.id)).slice(0, 3);
  $('#planner-alternatives').innerHTML = alternatives.map((c) => suggestRow(c, '')).join('') || '<p class="plan-empty">No other courses you can take next term.</p>';

  renderDegree(selected);
  renderTimetable(selected);
  renderGpa(selected);
}

function usePlan() {
  if (!state.suggested) return;
  state.plan = state.suggested.courses.map((p) => p.id).slice(0, MAX_PLAN);
  save();
  renderHome();
  renderCourses();
  renderAdvisor();
  renderPlanner();
  toast(`Your ${state.profile.planningTerm} plan now follows the suggested courses`);
}

function toggleCourse(id, remove = false) {
  const c = courseById(id);
  if (!c) return;
  if (inPlan(id) || remove) {
    state.plan = state.plan.filter((x) => x !== id);
    toast(`${c.name} removed from your plan`);
  } else {
    if (state.plan.length >= MAX_PLAN) {
      toast('That is a lot of courses. Remove one first.');
      return;
    }
    const clash = planCourses().find((o) => clashes(c, o));
    state.plan.push(id);
    const note = requirementNote(c);
    toast(note ? `${c.name} added, but it ${note[0].toLowerCase()}${note.slice(1)}`
      : clash ? `${c.name} added, but it clashes with ${clash.name}. See the planner for which to attend.`
        : `${c.name} added to your ${state.profile.planningTerm} plan`);
  }
  save();
  renderHome();
  renderCourses();
  renderAdvisor();
  renderPlanner();
  if ($('#course-modal').classList.contains('open')) openCourse(id);
}

// ---------- course details modal ----------

let lastFocus = null;

function openCourse(id) {
  const c = courseById(id);
  if (!c) return;
  const ai = aiTextFor(id);
  const note = requirementNote(c);
  const a = c.attendance;
  const statusIcon = { passed: '✓', 'in progress': '◷', 'not passed yet': '○' };
  const prereqs = c.requires.length
    ? `<h3>Prerequisites</h3><p class="prereq-intro">Pass at least one of these in an earlier semester:</p>
      <ul class="prereq-list">${c.requires.map((r) => `<li class="${r.status === 'passed' ? 'ok' : ''}">${statusIcon[r.status] ?? '○'} ${esc(r.name)}${r.abbr ? ` [${esc(r.abbr)}]` : ''} <small>${esc(r.status)}</small></li>`).join('')}</ul>`
    : '<h3>Prerequisites</h3><p>None.</p>';
  $('#modal-content').innerHTML = `
    <div class="modal-hero"><span class="course-symbol ${tone(c.tone)}">${esc(c.icon)}</span><div><h2 id="modal-title">${esc(c.name)}</h2><p>${esc(c.code)} · ${c.ects} ECTS · ${esc(semesterLabel(c))}${c.taughtInEnglish ? ' · taught in English' : ''}</p><p class="modal-greek" lang="el">${esc(c.nameEl)}</p></div></div>
    <div class="modal-chips">${levelChip(c)}${c.level === 'core' ? '' : `<span class="fit-badge">${c.fit}% match for ${esc(pathwayLabel())}</span>`}</div>
    <h3>What you’ll explore</h3><p>${esc(c.description)}</p>
    <div class="modal-reasons">${c.modules.map((m) => `<span class="module-tag">${esc(m.name)} module</span>`).join('')}${c.skills.map((s) => `<span>${esc(s)}</span>`).join('')}</div>
    ${prereqs}
    <h3>Why it fits you ${ai ? '<span class="ai-badge">✦ Claude</span>' : ''}</h3><p>${esc(ai ?? ruleBasedWhy(c))}</p>
    ${scoreParts(c)}
    ${note ? `<p class="course-req">⚑ ${esc(note)}</p>` : ''}
    ${a ? `<h3>What past students say</h3><p>${a.lecturesEssential}% of ${a.responses} say attending the lectures is essential. Lectures are ${a.recorded ? '' : 'not '}recorded; notes rated ${a.notesRating}/5 (sample data).</p>` : ''}
    <div class="modal-footer"><small>${esc(scheduleLong(c))}</small><button data-add="${esc(c.id)}">${inPlan(c.id) ? '✓ In your plan (remove)' : 'Add to semester →'}</button></div>`;
  fillBars($('#modal-content'));
  const modal = $('#course-modal');
  if (!modal.classList.contains('open')) {
    lastFocus = document.activeElement;
    modal.classList.add('open');
    $('.modal-close').focus();
  }
}

function closeModal() {
  $('#course-modal').classList.remove('open');
  if (lastFocus) lastFocus.focus();
}

// ---------- exam coach ----------

const examSummaryById = (id) => state.exams.find((e) => e.courseId === id);

function setQuizProgress(label, percent) {
  $('#quiz-progress').textContent = label;
  $('#quiz-bar').style.width = `${percent}%`;
}

function renderExamPicker() {
  const picker = $('#exam-picker');
  picker.hidden = state.exams.length < 2;
  $('#exam-select').innerHTML = state.exams.map((e) =>
    `<option value="${esc(e.courseId)}">${esc(e.name)} · ${esc(fmtDate(e.examDate, { day: 'numeric', month: 'short' }))}${e.reason === 'resit' ? ' (resit)' : ''}</option>`).join('');
}

function renderExamHead(exam) {
  const icon = $('#exam-icon');
  if (!exam) {
    $('#exam-label').textContent = 'NO CHECK-IN';
    $('#exam-name').textContent = 'No exams to check right now';
    $('#exam-meta').textContent = '';
    icon.textContent = '··';
    icon.className = 'course-symbol large teal';
    return;
  }
  const upcoming = exam.daysLeft >= 0;
  const kind = exam.reason === 'resit' ? 'RESIT' : 'UP NEXT';
  $('#exam-label').textContent = upcoming ? `${kind} · ${fmtDate(exam.examDate, { day: 'numeric', month: 'long' }).toUpperCase()}` : 'EXAM DATE HAS PASSED';
  $('#exam-name').textContent = exam.name;
  $('#exam-meta').innerHTML = `${esc(exam.code)} <span>·</span> ${exam.ects} ECTS <span>·</span> ${esc(daysLeftLabel(exam.daysLeft))}`;
  icon.textContent = exam.icon ?? '··';
  icon.className = `course-symbol large ${tone(exam.tone)}`;
  $('#exam-select').value = exam.courseId;
}

async function selectExam(courseId) {
  const summary = examSummaryById(courseId);
  renderExamHead(summary ?? null);
  state.exam = null;
  if (!summary) {
    setQuizProgress('—', 0);
    $('#quiz-container').innerHTML = '<div class="empty-state">No exams with a readiness check-in for your courses this term.</div>';
    return;
  }
  try {
    const exam = await api(`/api/exams/${encodeURIComponent(courseId)}`);
    if (examSummaryById(courseId) !== summary) return; // the student changed meanwhile
    state.exam = { ...exam, reason: summary.reason };
    showQuizWelcome();
  } catch (err) {
    $('#quiz-container').innerHTML = `<div class="empty-state">${esc(err.message)}</div>`;
  }
}

const historyFor = (examId) => state.history[examId] ?? [];

function historyBlock(entries) {
  if (!entries.length) return '';
  const rows = entries.slice(-4).reverse().map((h) => `<li><span>${esc(fmtWhen(h.at))}</span><span>${h.readiness}% ready · ${h.correct}/${h.total}</span><em>predicted ${fmtGrade(h.predictedGrade)}</em></li>`).join('');
  return `<div class="checkin-history"><b>Your check-ins</b><ul>${rows}</ul></div>`;
}

function showQuizWelcome() {
  state.quiz = { index: 0, answers: [] };
  state.result = null;
  state.studyPlan = { status: 'idle' };
  setQuizProgress('Not started', 0);
  const e = state.exam;
  const counts = Object.entries(DIFFICULTY).map(([k, label]) => [label, e.questions.filter((q) => q.difficulty === k).length]).filter(([, n]) => n);
  const resit = e.reason === 'resit'
    ? '<p class="resit-note">You’ve sat this exam before. The check-in shows what to focus on this time.</p>'
    : '';
  $('#quiz-container').innerHTML = `<div class="quiz-welcome"><div class="quiz-icon">✦</div><h3>Let’s find your focus areas</h3>
    <p>${e.questions.length} questions (${esc(counts.map(([l, n]) => `${n} ${l.toLowerCase()}`).join(', '))}) on the topics that came up most in the last ${e.pastPapers} ${esc(e.name)} papers. UniPilot’s exam model then predicts your readiness, your likely grade and your chance to pass.</p>
    ${resit}
    <button class="primary-button" id="start-quiz">Start my ${e.questions.length}-question check-in <span>→</span></button>
    ${historyBlock(historyFor(e.courseId))}</div>`;
}

function renderQuestion() {
  const { index, answers } = state.quiz;
  const total = state.exam.questions.length;
  const q = state.exam.questions[index];
  setQuizProgress(`Question ${index + 1} of ${total}`, (index / total) * 100);
  $('#quiz-container').innerHTML = `<div class="quiz-question">
    <span class="question-kicker">${esc(q.topic.toUpperCase())} · <span class="difficulty ${esc(q.difficulty)}">${esc((DIFFICULTY[q.difficulty] ?? q.difficulty).toUpperCase())}</span> · IN ${q.freq}/${state.exam.pastPapers} PAST PAPERS</span>
    <h3>${esc(q.prompt)}</h3>
    <div class="answer-options">${q.options.map((o, i) => `<button class="answer-option ${answers[index] === i ? 'chosen' : ''}" data-answer="${i}" aria-pressed="${answers[index] === i}">${String.fromCharCode(65 + i)}. &nbsp;${esc(o)}</button>`).join('')}</div>
    <div class="quiz-footer">${index > 0 ? '<button class="quiz-back" id="prev-question">← Back</button>' : '<span>No pressure. This is just for your study plan.</span>'}
      <button id="next-question" ${answers[index] === undefined ? 'disabled' : ''}>${index === total - 1 ? 'See my results' : 'Next question →'}</button></div>
  </div>`;
}

async function submitQuiz() {
  setQuizProgress('Checking your answers…', 100);
  const examId = state.exam.courseId;
  try {
    state.result = await api(`/api/exams/${encodeURIComponent(examId)}/check`, { student: state.studentId, answers: state.quiz.answers });
  } catch (err) {
    $('#quiz-container').innerHTML = `<div class="empty-state">${esc(err.message)} <button class="text-button" id="next-question">Try again</button></div>`;
    return;
  }
  const r = state.result;
  const previous = historyFor(examId).at(-1) ?? null;
  state.history[examId] = [...historyFor(examId), {
    at: new Date().toISOString(), readiness: r.readiness, predictedGrade: r.predictedGrade, passChance: r.passChance, correct: r.correctCount, total: r.total
  }].slice(-MAX_HISTORY);
  save();
  renderResult(previous);
  requestStudyPlan();
}

function fallbackPlan() {
  const r = state.result;
  if (!r.whatIf.length) return 'Your core concepts look solid. Do one full past paper under exam timing to confirm you are ready.';
  const top = r.whatIf.slice(0, 2).map((w) => r.topics.find((t) => t.id === w.topicId));
  return `Start with ${listJoin(top.map((t) => `${t.name} (in ${t.freq}/${r.exam.pastPapers} past papers)`))}: getting ${top.length > 1 ? 'them' : 'it'} right lifts your predicted grade the most.${top[0].read ? ` Read ${top[0].read} first.` : ''} Then finish with one full past paper under timed conditions.`;
}

function renderStudyPlan() {
  const el = $('#study-plan');
  if (!el) return;
  const plan = state.studyPlan;
  if (plan.status === 'loading') {
    el.innerHTML = '<b>Where to focus</b><div class="ai-loading"><span class="spinner"></span>Emile is writing your study plan…</div>';
  } else if (plan.status === 'ok') {
    el.innerHTML = `<b>Your study plan</b><span class="ai-badge">✦ Written by Claude</span><p>${esc(plan.summary)}</p>
      <ol class="study-steps">${plan.steps.map((s) => `<li><span>${esc(s.when)}</span>${esc(s.task)}</li>`).join('')}</ol>
      ${plan.encouragement ? `<p class="encourage">${esc(plan.encouragement)}</p>` : ''}`;
  } else {
    el.innerHTML = `<b>Where to focus</b><p>${esc(fallbackPlan())}</p>${plan.message ? `<p class="ai-note">${esc(plan.message)}</p>` : ''}`;
  }
}

async function requestStudyPlan() {
  state.studyPlan = { status: 'loading' };
  renderStudyPlan();
  const answers = [...state.quiz.answers];
  const examId = state.exam.courseId;
  try {
    const out = await api(`/api/ai/study-plan/${encodeURIComponent(examId)}`, { student: state.studentId, answers });
    if (state.exam?.courseId !== examId || state.quiz.answers.join() !== answers.join()) return;
    state.studyPlan = { status: 'ok', ...out };
  } catch (err) {
    if (state.exam?.courseId !== examId || state.quiz.answers.join() !== answers.join()) return;
    state.studyPlan = { status: 'error', message: aiMessage(err) };
  }
  renderStudyPlan();
}

function topicRow(t, r) {
  const ok = t.correct === t.total;
  const missed = r.questions.filter((q) => q.topicId === t.id && !q.correct);
  const options = (q) => state.exam.questions[r.questions.indexOf(q)].options;
  const sentence = (s) => (/[.!?…]$/.test(s) ? s : `${s}.`);
  const review = ok ? '' : `
    ${t.read ? `<span class="revise"><b>Read:</b> ${esc(t.read)}</span>` : ''}
    <span class="revise"><b>Practise:</b> the ${esc(t.name)} questions in past papers. It came up in ${t.freq} of the last ${r.exam.pastPapers}.</span>
    ${missed.map((q) => `<span class="answer-review">“${esc(q.prompt)}” Answer: ${esc(sentence(options(q)[q.correctAnswer]))} ${esc(q.explain)}</span>`).join('')}`;
  return `<div class="topic-row ${ok ? '' : 'review'}">
    <span class="topic-status">${ok ? '✓' : '↻'}</span>
    <span>${esc(t.name)}<small class="freq">${t.correct}/${t.total} right · in ${t.freq}/${r.exam.pastPapers} past papers</small>${review}</span>
    <small>${ok ? 'Looking good' : 'Worth a review'}</small></div>`;
}

function renderResult(previous = null) {
  const r = state.result;
  const m = r.model;
  setQuizProgress(`${r.correctCount}/${r.total} correct`, 100);
  const difficulty = Object.entries(r.byDifficulty)
    .map(([k, d]) => `<span class="difficulty ${esc(k)}">${esc(DIFFICULTY[k] ?? k)} ${d.correct}/${d.total}</span>`).join('');
  const progress = previous
    ? `<p class="progress-note">Since your last check-in (${esc(fmtWhen(previous.at))}): readiness ${previous.readiness}% → ${r.readiness}% <b>(${signed(r.readiness - previous.readiness, 0)})</b>, predicted grade ${fmtGrade(previous.predictedGrade)} → ${fmtGrade(r.predictedGrade)}.</p>`
    : '';
  const container = $('#quiz-container');
  container.innerHTML = `<div class="quiz-result">
    <div class="readiness-ring ${r.readiness < 50 ? 'low' : ''}" id="readiness-ring"><span>${r.readiness}%</span></div>
    <h3>${esc(r.level)}</h3>
    <p>Readiness for ${esc(r.exam.name)}: the share of typical exam content you got right · ${r.correctCount}/${r.total} correct</p>
    <div class="difficulty-row" aria-label="Correct answers by difficulty">${difficulty}</div>
    ${progress}
    <div class="predict-row"><div><b>${r.predictedGrade.toFixed(1)}</b><small>Predicted grade if the exam were today</small></div><div><b>${r.passChance}%</b><small>Chance to pass (5/10 or more)</small></div></div>
    <div class="topic-list">${r.topics.map((t) => topicRow(t, r)).join('')}</div>
    ${r.whatIf.length ? `<div class="whatif"><b>What would move your grade most</b><ul>${r.whatIf.slice(0, 3).map((w) => `<li><span>Master ${esc(w.topic)}</span><em>${w.predictedGrade.toFixed(1)} (+${w.gain.toFixed(1)})</em></li>`).join('')}</ul></div>` : ''}
    <div class="study-plan" id="study-plan"></div>
    <div class="tips-block"><b>Tips from students who passed</b>${r.tips.map((t) => `<div class="tip-card"><p>“${esc(t.text)}”</p><small>🎓 ${esc(t.who)}</small></div>`).join('')}</div>
    ${historyBlock(historyFor(r.exam.courseId))}
    <details class="model-details"><summary>How this prediction works</summary>
      <p>Readiness weights each question by how often its topic came up in the last ${r.exam.pastPapers} papers, so frequent topics count more.</p>
      <p>A linear regression trained on ${m.records} past students’ results (sample data) explains ${Math.round(m.r2 * 100)}% of the variation in their grades:</p>
      <p><code>grade = ${m.coefficients.intercept} + ${m.coefficients.checkin} × check-in + ${m.coefficients.gpa} × GPA + ${m.coefficients.relatedAvg} × related-course average</code></p>
      <p>Your inputs: check-in ${Math.round(r.features.checkin * 100)}%, GPA ${r.features.gpa}, related courses ${r.features.relatedAvg}. The chance to pass assumes the model is typically off by about ±${m.sigma} grade points.</p>
    </details>
    <button class="secondary-button" id="retake-quiz">Try the check-in again</button>
  </div>`;
  $('#readiness-ring').style.setProperty('--p', r.readiness);
  renderStudyPlan();
}

// ---------- data loading ----------

let recRequest = 0;

async function refreshRecommendations() {
  const id = ++recRequest;
  const query = new URLSearchParams({
    student: state.studentId,
    pathway: state.prefs.pathway,
    interests: state.prefs.interests.join(','),
    grades: state.prefs.useGrades ? '1' : '0'
  });
  const data = await api(`/api/recommendations?${query}`);
  if (id !== recRequest) return;
  state.courses = data.courses;
  state.pathways = data.pathways;
  state.suggested = data.plan;
  // First visit for this student: start from the plan that follows the degree rules.
  if (state.plan === null) state.plan = data.plan.courses.map((p) => p.id).slice(0, MAX_PLAN);
  state.plan = state.plan.filter((pid) => state.courses.some((c) => c.id === pid));
  renderAll();
}

function renderAll() {
  renderInsight();
  renderHome();
  renderCourses();
  renderAdvisor();
  renderPlanner();
  renderNotifications();
}

async function changePrefs(update) {
  Object.assign(state.prefs, update);
  save();
  renderAdvisorForm();
  try {
    await refreshRecommendations();
  } catch (err) {
    toast(err.message);
  }
}

function showLoadError(err) {
  const box = $('#load-error');
  box.hidden = false;
  box.textContent = `Could not load your data (${err.message}) Check that the UniPilot server is running, then reload the page.`;
}

function renderModuleFilter() {
  const select = $('#module-filter');
  const current = select.value;
  select.innerHTML = '<option value="all">All modules</option>'
    + Object.entries(state.meta.modules).map(([id, name]) => `<option value="${esc(id)}">${esc(name)}</option>`).join('');
  select.value = [...select.options].some((o) => o.value === current) ? current : 'all';
}

/** Load everything for the current demo student. */
async function loadStudent() {
  loadStudentState(state.studentId);
  Object.assign(state, {
    courses: [], pathways: [], suggested: null, advisorAi: { key: null, status: 'idle' },
    exam: null, result: null, studyPlan: { status: 'idle' }, notificationsSeen: false
  });
  const data = await api(`/api/profile?${studentParam()}`);
  state.profile = data.profile;
  state.exams = data.exams;
  state.meta = data.meta;
  state.aiConfigured = data.ai.configured;
  $('#load-error').hidden = true;
  renderModuleFilter();
  renderProfile();
  renderExamSummary();
  renderExamPicker();
  await refreshRecommendations();
  await selectExam(state.exams[0]?.courseId);
}

async function init() {
  readStorage();
  navigate(location.hash.slice(1) || 'home');
  try {
    const list = await api('/api/students');
    state.students = list.students;
    if (legacySave && !saved.byStudent[list.defaultStudent]) saved.byStudent[list.defaultStudent] = legacySave;
    state.studentId = list.students.some((s) => s.id === saved.student) ? saved.student : list.defaultStudent;
    renderStudentList();
    await loadStudent();
    save();
  } catch (err) {
    showLoadError(err);
  }
}

// ---------- events ----------

document.addEventListener('click', (e) => {
  const t = e.target;
  const menu = t.closest('[data-student-menu]');
  if (menu) {
    toggleStudentPanel(menu.dataset.studentMenu);
    return;
  }
  const student = t.closest('[data-student]');
  if (student) {
    switchStudent(student.dataset.student);
    return;
  }
  if (!t.closest('#student-panel')) closeStudentPanel();

  const page = t.closest('[data-page]');
  if (page) {
    e.preventDefault();
    navigate(page.dataset.page);
    return;
  }
  const go = t.closest('[data-goto]');
  if (go) {
    navigate(go.dataset.goto);
    if (go.dataset.exam && go.dataset.exam !== state.exam?.courseId) selectExam(go.dataset.exam);
    return;
  }
  if (t.closest('#notif-button')) {
    toggleNotifications();
    return;
  }
  if (!t.closest('#notif-panel')) closeNotifications();

  const add = t.closest('[data-add]');
  if (add) return toggleCourse(add.dataset.add);
  const remove = t.closest('[data-remove]');
  if (remove) return toggleCourse(remove.dataset.remove, true);
  const detail = t.closest('[data-detail]');
  if (detail) return openCourse(detail.dataset.detail);

  const path = t.closest('.path-option');
  if (path) return changePrefs({ pathway: path.dataset.path });
  const chip = t.closest('.choice-chip');
  if (chip) {
    const id = chip.dataset.interest;
    const interests = state.prefs.interests.includes(id) ? state.prefs.interests.filter((i) => i !== id) : [...state.prefs.interests, id];
    return changePrefs({ interests });
  }
  if (t.closest('#generate-recs')) return askAdvisor();
  if (t.closest('[data-use-plan]')) return usePlan();
  if (t.closest('#insight-button')) {
    const pathway = t.closest('#insight-button').dataset.pathway;
    if (pathway && pathway !== state.prefs.pathway) changePrefs({ pathway });
    navigate('advisor');
    return;
  }

  const answer = t.closest('[data-answer]');
  if (answer) {
    state.quiz.answers[state.quiz.index] = Number(answer.dataset.answer);
    renderQuestion();
    return;
  }
  if (t.closest('#start-quiz')) return renderQuestion();
  if (t.closest('#prev-question')) {
    state.quiz.index -= 1;
    renderQuestion();
    return;
  }
  if (t.closest('#next-question')) {
    if (state.quiz.answers[state.quiz.index] === undefined) return;
    if (state.quiz.index < state.exam.questions.length - 1) {
      state.quiz.index += 1;
      renderQuestion();
    } else {
      submitQuiz();
    }
    return;
  }
  if (t.closest('#retake-quiz')) return showQuizWelcome();

  if (t.classList.contains('modal-close') || t.id === 'course-modal') closeModal();
});

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if ($('#course-modal').classList.contains('open')) closeModal();
  closeNotifications();
  closeStudentPanel();
});

// What-if GPA: keep the typed grade, then update only the result line so the input keeps focus.
document.addEventListener('input', (e) => {
  const input = e.target.closest?.('[data-expect]');
  if (!input) return;
  const g = Number(input.value);
  if (input.value !== '' && validGrade(g) && Number.isInteger(g * 2)) {
    state.expected[input.dataset.expect] = g;
    save();
  }
  updateGpaResult();
});

$('#use-grades').addEventListener('change', (e) => changePrefs({ useGrades: e.target.checked }));
$('#course-search').addEventListener('input', renderCourses);
$('#type-filter').addEventListener('change', renderCourses);
$('#module-filter').addEventListener('change', renderCourses);
$('#exam-select').addEventListener('change', (e) => selectExam(e.target.value));
window.addEventListener('hashchange', () => navigate(location.hash.slice(1)));

init();
