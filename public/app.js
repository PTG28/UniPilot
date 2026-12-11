'use strict';

// UniPilot front end. All numbers come from the server's API; preferences and
// the semester plan are saved in this browser (localStorage).

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);

const PAGES = { home: 'Overview', courses: 'Course explorer', advisor: 'AI advisor', planner: 'Semester planner', exam: 'Exam coach' };
const DAYS = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday' };
const PATHWAYS = ['security', 'software', 'data'];
const INTERESTS = ['puzzles', 'building', 'systems', 'data', 'people'];
const TONES = ['indigo', 'violet', 'teal', 'blue', 'amber'];
const ECTS_MIN = 24;
const ECTS_MAX = 30;
const MAX_PLAN = 8;
const STORAGE_KEY = 'unipilot:v1';

const state = {
  profile: null,
  exams: [],
  meta: null,
  aiConfigured: false,
  prefs: { pathway: 'security', interests: ['puzzles', 'systems'], useGrades: true },
  plan: null,
  courses: [],
  pathways: [],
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
const scheduleLong = (c) => `${DAYS[c.schedule.day] ?? c.schedule.day} · ${c.schedule.start}–${c.schedule.end}`;
const scheduleShort = (c) => `${c.schedule.day} ${c.schedule.start}`;
const tone = (t) => (TONES.includes(t) ? t : 'blue');
const fmtGrade = (g) => Number(g).toFixed(1);
const pathwayLabel = (id = state.prefs.pathway) => state.meta?.pathways[id] ?? id;
const courseById = (id) => state.courses.find((c) => c.id === id);
const inPlan = (id) => state.plan?.includes(id);
const prefsKey = () => `${state.prefs.pathway}|${[...state.prefs.interests].sort().join(',')}|${state.prefs.useGrades}`;

function daysLeftLabel(days) {
  if (days > 1) return `in ${days} days`;
  if (days === 1) return 'tomorrow';
  if (days === 0) return 'today';
  return 'date has passed';
}

function clashes(a, b) {
  return a.id !== b.id && a.schedule.day === b.schedule.day && a.schedule.start < b.schedule.end && b.schedule.start < a.schedule.end;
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

// ---------- saved state ----------

function loadSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!saved || typeof saved !== 'object') return;
    const p = saved.prefs;
    if (p && typeof p === 'object') {
      if (PATHWAYS.includes(p.pathway)) state.prefs.pathway = p.pathway;
      if (Array.isArray(p.interests)) state.prefs.interests = [...new Set(p.interests.filter((i) => INTERESTS.includes(i)))];
      if (typeof p.useGrades === 'boolean') state.prefs.useGrades = p.useGrades;
    }
    if (Array.isArray(saved.plan)) state.plan = saved.plan.filter((id) => typeof id === 'string').slice(0, MAX_PLAN);
  } catch {
    // Broken or blocked storage: start fresh.
  }
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ prefs: state.prefs, plan: state.plan }));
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
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ---------- overview ----------

function renderProfile() {
  const p = state.profile;
  $('#rail-initials').textContent = p.initials;
  $('#top-initials').textContent = p.initials;
  $('#rail-name').textContent = p.name;
  $('#rail-dept').textContent = p.department;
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
  $('#progress-foot').textContent = `${p.passedCourses} courses passed · ${p.passedEcts} of ${p.requiredEcts} ECTS`;

  $('#stat-gpa').textContent = p.gpa.toFixed(2);
  if (p.gpaChange !== null) {
    const up = p.gpaChange >= 0;
    $('#gpa-foot').innerHTML = `<span class="${up ? 'positive' : 'negative'}">${up ? '↑' : '↓'} ${Math.abs(p.gpaChange).toFixed(2)}</span> in your last two terms`;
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
  if (!exam) return;
  const upcoming = exam.daysLeft >= 0;
  $('#stat-exam-name').textContent = exam.name;
  $('#stat-exam-days').textContent = daysLeftLabel(exam.daysLeft);
  $('#stat-exam-foot').textContent = `${exam.code} · ${fmtDate(exam.examDate, { day: 'numeric', month: 'short' })}`;
  $('#banner-eyebrow').textContent = upcoming ? `EXAM COACH · ${exam.daysLeft} DAY${exam.daysLeft === 1 ? '' : 'S'} TO GO` : 'EXAM COACH';
  $('#banner-title').textContent = `Know what to focus on before ${exam.name}.`;
  $('#exam-label').textContent = upcoming ? `UP NEXT · ${fmtDate(exam.examDate, { day: 'numeric', month: 'long' }).toUpperCase()}` : 'EXAM DATE HAS PASSED';
  $('#exam-name').textContent = exam.name;
  $('#exam-meta').innerHTML = `${exam.ects} ECTS <span>·</span> ${esc(daysLeftLabel(exam.daysLeft))} <span>·</span> ${esc(exam.lecturer)}`;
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
    <div class="rec-meta"><span>${c.ects} ECTS</span><span>·</span><span>${esc(c.level)}</span><span>·</span><span>${esc(scheduleShort(c))}</span></div>
    <div class="rec-action"><button data-detail="${esc(c.id)}">Why this course? ↗</button><button data-add="${esc(c.id)}">${inPlan(c.id) ? '✓ In planner' : '+ Add'}</button></div>
  </article>`;
}

function renderHome() {
  $('#home-recommendations').innerHTML = state.courses.slice(0, 3).map(recCard).join('');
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
  const exam = state.exams[0];
  if (exam && exam.daysLeft >= 0) {
    items.push({ icon: '◷', page: 'exam', text: `${exam.name} exam ${daysLeftLabel(exam.daysLeft)} (${fmtDate(exam.examDate, { day: 'numeric', month: 'long' })}). Take the readiness check-in.` });
  }
  for (const o of state.profile.owed) {
    items.push({ icon: '↻', page: 'planner', text: `${o.name} is still owed after ${o.attempts} attempts (last grade ${fmtGrade(o.lastGrade)}).` });
  }
  const top = state.courses[0];
  if (top) items.push({ icon: '✦', page: 'advisor', text: `Your top match for ${pathwayLabel()}: ${top.name} (${top.fit}% fit).` });
  $('#notif-list').innerHTML = items.map((i) => `<button class="notif-item" data-goto="${i.page}"><span>${i.icon}</span>${esc(i.text)}</button>`).join('');
  $('#notif-dot').hidden = state.notificationsSeen || items.length === 0;
}

function toggleNotifications() {
  const panel = $('#notif-panel');
  const open = panel.hidden;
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

function requirementNote(c) {
  const pending = c.requires.filter((r) => r.status !== 'passed');
  return pending.length ? `Needs ${listJoin(pending.map((r) => `${r.name} (${r.status})`))}` : '';
}

function courseRow(c) {
  const note = requirementNote(c);
  return `<article class="course-row">
    <span class="course-symbol ${tone(c.tone)}">${esc(c.icon)}</span>
    <div class="course-row-main"><h3>${esc(c.name)}</h3><p>${esc(c.code)} · ${c.ects} ECTS · ${esc(c.level)} · ${esc(scheduleLong(c))}</p>
      <div class="course-row-tags">${c.skills.map((s) => `<span>${esc(s)}</span>`).join('')}</div>
      ${note ? `<span class="course-req">${esc(note)}</span>` : ''}</div>
    <div class="course-row-side"><span class="fit-large">${c.fit}%<small>your fit</small></span><button class="add-button ${inPlan(c.id) ? 'added' : ''}" data-add="${esc(c.id)}">${inPlan(c.id) ? '✓ Added' : '+ Add'}</button></div>
    <button class="more-button" data-detail="${esc(c.id)}" aria-label="Details for ${esc(c.name)}">›</button>
  </article>`;
}

function renderCourses() {
  const search = $('#course-search').value.trim().toLowerCase();
  const path = $('#interest-filter').value;
  const level = $('#level-filter').value;
  const list = state.courses.filter((c) =>
    (!search || `${c.name} ${c.code} ${c.skills.join(' ')} ${c.description}`.toLowerCase().includes(search))
    && (path === 'all' || c.path === path)
    && (level === 'all' || c.level === level));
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

  const top = state.courses.slice(0, 3);
  const list = $('#advisor-recommendations');
  list.innerHTML = top.map((c, i) => `<article class="advisor-match">
      <div class="match-head"><span class="course-symbol ${tone(c.tone)}">${esc(c.icon)}</span>
        <div><h3>${i === 0 ? `${esc(pathwayLabel())} path · ` : ''}${esc(c.name)}</h3><p>${c.ects} ECTS · ${esc(c.level)} · ${esc(c.code)}</p></div>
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
    const out = await api('/api/ai/advisor', state.prefs);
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

function renderPlanner() {
  const selected = planCourses();
  const ects = selected.reduce((s, c) => s + c.ects, 0);
  $('#planner-total').textContent = `${ects} ECTS planned`;
  $('#planner-count').textContent = selected.length;
  $('#planner-hint').textContent = ects < ECTS_MIN
    ? `Suggested range: ${ECTS_MIN}–${ECTS_MAX} ECTS · add ${ECTS_MIN - ects} more to reach it.`
    : ects <= ECTS_MAX
      ? `Inside the suggested ${ECTS_MIN}–${ECTS_MAX} ECTS range. Nicely balanced.`
      : `${ects - ECTS_MAX} ECTS above the suggested ${ECTS_MIN}–${ECTS_MAX} range: that is a heavy semester.`;

  const warnings = [];
  selected.forEach((a, i) => selected.slice(i + 1).forEach((b) => {
    if (clashes(a, b)) warnings.push(`<div class="warning-row">⚠ <span>${esc(a.name)} and ${esc(b.name)} overlap on ${esc(DAYS[a.schedule.day])}s (${esc(a.schedule.start)}–${esc(a.schedule.end)} and ${esc(b.schedule.start)}–${esc(b.schedule.end)}).</span></div>`);
  }));
  selected.forEach((c) => {
    const note = requirementNote(c);
    if (note) warnings.push(`<div class="warning-row info">ⓘ <span>${esc(c.name)}: ${esc(note)}.</span></div>`);
  });
  state.profile.owed.forEach((o) => warnings.push(`<div class="warning-row info">↻ <span>${esc(o.name)} is still owed (${o.attempts} attempts). Leave room in your week to prepare for the resit.</span></div>`));
  $('#planner-warnings').innerHTML = warnings.join('');

  $('#planner-selected').innerHTML = selected.length
    ? selected.map((c) => {
        const clash = selected.some((o) => clashes(c, o));
        return `<div class="planner-course"><span class="course-symbol ${tone(c.tone)}">${esc(c.icon)}</span><div><b>${esc(c.name)}${clash ? '<span class="clash-tag">CLASH</span>' : ''}</b><small>${c.ects} ECTS · ${esc(scheduleLong(c))} · ${c.fit}% fit</small></div><button class="remove-button" data-remove="${esc(c.id)}" aria-label="Remove ${esc(c.name)}">×</button></div>`;
      }).join('')
    : '<div class="empty-state">Your plan is clear. Add a course to get started.</div>';

  const suggestions = state.courses.filter((c) => !inPlan(c.id)).slice(0, 4);
  $('#planner-suggestions').innerHTML = suggestions.map((c) => {
    const clash = selected.find((o) => clashes(c, o));
    return `<div class="planner-suggest"><div><b>${esc(c.name)}</b><small>${c.ects} ECTS · ${c.fit}% fit · ${esc(scheduleShort(c))}${clash ? ` <span class="clash-hint">· clashes with ${esc(clash.name)}</span>` : ''}</small></div><button data-add="${esc(c.id)}">+ Add</button></div>`;
  }).join('');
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
    toast(clash ? `${c.name} added, but it clashes with ${clash.name}` : `${c.name} added to your ${state.profile.planningTerm} plan`);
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
  $('#modal-content').innerHTML = `
    <div class="modal-hero"><span class="course-symbol ${tone(c.tone)}">${esc(c.icon)}</span><div><h2 id="modal-title">${esc(c.name)}</h2><p>${esc(c.code)} · ${c.ects} ECTS · ${esc(c.level)}</p></div></div>
    <span class="fit-badge">${c.fit}% match for ${esc(pathwayLabel())}</span>
    <h3>What you’ll explore</h3><p>${esc(c.description)}</p>
    <div class="modal-reasons">${c.skills.map((s) => `<span>${esc(s)}</span>`).join('')}</div>
    <h3>Why it fits you ${ai ? '<span class="ai-badge">✦ Claude</span>' : ''}</h3><p>${esc(ai ?? ruleBasedWhy(c))}</p>
    ${scoreParts(c)}
    ${note ? `<p class="course-req">${esc(note)}</p>` : ''}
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

function setQuizProgress(label, percent) {
  $('#quiz-progress').textContent = label;
  $('#quiz-bar').style.width = `${percent}%`;
}

function showQuizWelcome() {
  state.quiz = { index: 0, answers: [] };
  state.result = null;
  state.studyPlan = { status: 'idle' };
  setQuizProgress('Not started', 0);
  const e = state.exam;
  $('#quiz-container').innerHTML = `<div class="quiz-welcome"><div class="quiz-icon">✦</div><h3>Let’s find your focus areas</h3>
    <p>${e.questions.length} quick questions on the topics that came up most in the last ${e.pastPapers} ${esc(e.name)} papers. UniPilot’s exam model then predicts your readiness, your likely grade and your chance to pass.</p>
    <button class="primary-button" id="start-quiz">Start my ${e.questions.length}-question check-in <span>→</span></button></div>`;
}

function renderQuestion() {
  const { index, answers } = state.quiz;
  const total = state.exam.questions.length;
  const q = state.exam.questions[index];
  setQuizProgress(`Question ${index + 1} of ${total}`, (index / total) * 100);
  $('#quiz-container').innerHTML = `<div class="quiz-question">
    <span class="question-kicker">QUICK CHECK · ${esc(q.topic.toUpperCase())} · IN ${q.freq}/${state.exam.pastPapers} PAST PAPERS</span>
    <h3>${esc(q.prompt)}</h3>
    <div class="answer-options">${q.options.map((o, i) => `<button class="answer-option ${answers[index] === i ? 'chosen' : ''}" data-answer="${i}" aria-pressed="${answers[index] === i}">${String.fromCharCode(65 + i)}. &nbsp;${esc(o)}</button>`).join('')}</div>
    <div class="quiz-footer">${index > 0 ? '<button class="quiz-back" id="prev-question">← Back</button>' : '<span>No pressure. This is just for your study plan.</span>'}
      <button id="next-question" ${answers[index] === undefined ? 'disabled' : ''}>${index === total - 1 ? 'See my results' : 'Next question →'}</button></div>
  </div>`;
}

async function submitQuiz() {
  setQuizProgress('Checking your answers…', 100);
  try {
    state.result = await api(`/api/exams/${encodeURIComponent(state.exam.courseId)}/check`, { answers: state.quiz.answers });
  } catch (err) {
    $('#quiz-container').innerHTML = `<div class="empty-state">${esc(err.message)} <button class="text-button" id="next-question">Try again</button></div>`;
    return;
  }
  renderResult();
  requestStudyPlan();
}

function fallbackPlan() {
  const r = state.result;
  if (!r.whatIf.length) return 'Your core concepts look solid. Do one full past paper under exam timing to confirm you are ready.';
  const top = r.whatIf.slice(0, 2);
  const freq = (topicId) => r.questions.find((q) => q.topicId === topicId).freq;
  return `Start with ${listJoin(top.map((w) => `${w.topic} (in ${freq(w.topicId)}/${r.exam.pastPapers} past papers)`))}: getting ${top.length > 1 ? 'them' : 'it'} right lifts your predicted grade the most. Then finish with one full past paper under timed conditions.`;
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
  try {
    const out = await api(`/api/ai/study-plan/${encodeURIComponent(state.exam.courseId)}`, { answers });
    if (state.quiz.answers.join() !== answers.join()) return;
    state.studyPlan = { status: 'ok', ...out };
  } catch (err) {
    if (state.quiz.answers.join() !== answers.join()) return;
    state.studyPlan = { status: 'error', message: aiMessage(err) };
  }
  renderStudyPlan();
}

function renderResult() {
  const r = state.result;
  const questions = state.exam.questions;
  const m = r.model;
  setQuizProgress(`${r.correctCount}/${r.total} correct`, 100);
  const container = $('#quiz-container');
  container.innerHTML = `<div class="quiz-result">
    <div class="readiness-ring ${r.readiness < 50 ? 'low' : ''}" id="readiness-ring"><span>${r.readiness}%</span></div>
    <h3>${esc(r.level)}</h3>
    <p>Readiness for ${esc(r.exam.name)}: the share of typical exam content you got right · ${r.correctCount}/${r.total} correct</p>
    <div class="predict-row"><div><b>${r.predictedGrade.toFixed(1)}</b><small>Predicted grade if the exam were today</small></div><div><b>${r.passChance}%</b><small>Chance to pass (5/10 or more)</small></div></div>
    <div class="topic-list">${r.questions.map((q, i) => `<div class="topic-row ${q.correct ? '' : 'review'}">
        <span class="topic-status">${q.correct ? '✓' : '↻'}</span>
        <span>${esc(q.topic)}<small class="freq">In ${q.freq}/${r.exam.pastPapers} past papers</small>
          ${q.correct ? '' : `<span class="answer-review">Answer: ${esc(questions[i].options[q.correctAnswer])}. ${esc(q.explain)}</span>`}</span>
        <small>${q.correct ? 'Looking good' : 'Worth a review'}</small></div>`).join('')}</div>
    ${r.whatIf.length ? `<div class="whatif"><b>What would move your grade most</b><ul>${r.whatIf.slice(0, 3).map((w) => `<li><span>Master ${esc(w.topic)}</span><em>${w.predictedGrade.toFixed(1)} (+${w.gain.toFixed(1)})</em></li>`).join('')}</ul></div>` : ''}
    <div class="study-plan" id="study-plan"></div>
    <div class="tips-block"><b>Tips from students who passed</b>${r.tips.map((t) => `<div class="tip-card"><p>“${esc(t.text)}”</p><small>🎓 ${esc(t.who)}</small></div>`).join('')}</div>
    <details class="model-details"><summary>How this prediction works</summary>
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
    pathway: state.prefs.pathway,
    interests: state.prefs.interests.join(','),
    grades: state.prefs.useGrades ? '1' : '0'
  });
  const data = await api(`/api/recommendations?${query}`);
  if (id !== recRequest) return;
  state.courses = data.courses;
  state.pathways = data.pathways;
  if (state.plan === null) state.plan = [...state.profile.defaultPlan];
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

async function init() {
  loadSaved();
  navigate(location.hash.slice(1) || 'home');
  try {
    const data = await api('/api/profile');
    state.profile = data.profile;
    state.exams = data.exams;
    state.meta = data.meta;
    state.aiConfigured = data.ai.configured;
    renderProfile();
    renderExamSummary();
    await refreshRecommendations();
  } catch (err) {
    showLoadError(err);
    return;
  }
  if (state.exams[0]) {
    try {
      state.exam = await api(`/api/exams/${encodeURIComponent(state.exams[0].courseId)}`);
      showQuizWelcome();
    } catch (err) {
      $('#quiz-container').innerHTML = `<div class="empty-state">${esc(err.message)}</div>`;
    }
  } else {
    $('#quiz-container').innerHTML = '<div class="empty-state">No upcoming exams with a check-in.</div>';
  }
}

// ---------- events ----------

document.addEventListener('click', (e) => {
  const t = e.target;
  const page = t.closest('[data-page]');
  if (page) {
    e.preventDefault();
    navigate(page.dataset.page);
    return;
  }
  const go = t.closest('[data-goto]');
  if (go) {
    navigate(go.dataset.goto);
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
});

$('#use-grades').addEventListener('change', (e) => changePrefs({ useGrades: e.target.checked }));
$('#course-search').addEventListener('input', renderCourses);
$('#interest-filter').addEventListener('change', renderCourses);
$('#level-filter').addEventListener('change', renderCourses);
window.addEventListener('hashchange', () => navigate(location.hash.slice(1)));

init();
