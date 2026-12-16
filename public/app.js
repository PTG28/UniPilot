'use strict';

// app.js – UniPilot front end, used by index.html (loaded after i18n.js).
// All numbers come from the server's API; the language, the chosen demo
// student and, per student, preferences, semester plan, expected grades and
// check-in history are saved in this browser (localStorage).
// Every text is in English and Greek: t() reads public/i18n.js and pick()
// reads the Greek fields ("...El") the API sends next to the English ones.

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);

const PAGE_IDS = ['home', 'courses', 'advisor', 'planner', 'exam'];
const DAY_KEYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const PATHWAYS = ['security', 'software', 'data'];
const INTERESTS = ['puzzles', 'building', 'systems', 'data', 'people'];
const TONES = ['indigo', 'violet', 'teal', 'blue', 'amber'];
const DIFFICULTIES = ['easy', 'medium', 'hard'];
const MAX_PLAN = 8;
const MAX_HISTORY = 8;
const STORAGE_KEY = 'unipilot:v3';
const V2_STORAGE_KEY = 'unipilot:v2'; // V2 used made-up course ids
const V1_STORAGE_KEY = 'unipilot:v1';
const LANG_KEY = 'unipilot:lang';
const DEFAULT_PREFS = { pathway: 'security', interests: ['puzzles', 'systems'], useGrades: true };

const state = {
  lang: 'en',
  page: 'home',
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
  examView: 'none', // welcome, question, result or error: what the exam coach shows
  examError: null,
  quiz: { index: 0, answers: [] },
  result: null,
  resultPrevious: null,
  studyPlan: { status: 'idle' },
  modalCourse: null,
  notificationsSeen: false
};

// ---------- language ----------

/** Interface text in the chosen language (English when a Greek text is missing). */
function t(key, ...args) {
  const value = I18N[state.lang][key] ?? I18N.en[key];
  if (value === undefined) return key;
  return typeof value === 'function' ? value(...args) : value;
}

const greek = () => state.lang === 'el';
/** A field of API data in the chosen language: the API sends "name" and "nameEl". */
const pick = (obj, field = 'name') => (greek() ? obj?.[`${field}El`] ?? obj?.[field] : obj?.[field]);
const locale = () => (greek() ? 'el-GR' : 'en-GB');
/** Capitals; Greek capitals are written without accents. */
const upper = (s) => (greek()
  ? String(s ?? '').toUpperCase().normalize('NFD').replace(/́/g, '').normalize('NFC')
  : String(s ?? '').toUpperCase());
const lower = (s) => String(s ?? '').toLocaleLowerCase(locale());
/** A number with fixed decimals: Greek uses a decimal comma. */
const num = (x, digits) => {
  const s = Number(x).toFixed(digits);
  return greek() ? s.replace('.', ',') : s;
};
/** A number as the data gives it, with a decimal comma in Greek. */
const plain = (x) => (greek() ? String(x).replace('.', ',') : String(x));
/** Lower case without accents, for search: "Δίκτυα" matches "δικτυα". */
const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/ς/g, 'σ');
const listJoin = (items) => joinWith(items, t('and'));

function initialLang() {
  try {
    const savedLang = localStorage.getItem(LANG_KEY);
    if (savedLang === 'en' || savedLang === 'el') return savedLang;
  } catch {
    // Storage blocked: use the browser's languages.
  }
  const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
  return langs.some((l) => /^el\b/i.test(l ?? '')) ? 'el' : 'en';
}

/** Fixed page text: data-i18n (text), data-i18n-html (markup from i18n.js only) and data-i18n-attr. */
function applyStatic() {
  document.documentElement.lang = state.lang;
  document.title = t('docTitle');
  $$('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  $$('[data-i18n-html]').forEach((el) => { el.innerHTML = t(el.dataset.i18nHtml); });
  $$('[data-i18n-attr]').forEach((el) => {
    for (const pair of el.dataset.i18nAttr.split(';')) {
      const [attr, key] = pair.split(':');
      el.setAttribute(attr, t(key));
    }
  });
  $$('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === state.lang)));
  $('#crumb-name').textContent = t(`page.${state.page}`);
  renderLabels();
}

/** Pathway and interest buttons: their names come from the catalogue (data-label="group:id"). */
function renderLabels() {
  if (!state.meta) return;
  $$('[data-label]').forEach((el) => {
    const [group, id] = el.dataset.label.split(':');
    el.textContent = metaLabel(group, id);
  });
}

/** What the page shows before the student's data has arrived. */
function renderPlaceholders() {
  $('#rail-name').textContent = t('loading');
  $('#exam-name').textContent = t('loading');
  $('#exam-label').textContent = t('labelNext');
  $('#course-count').textContent = t('loadingCourses');
  $('#insight-title').textContent = t('insightLoading');
  $('#sync-pill').textContent = t('syncing');
  $('#plan-card-title').textContent = t('semesterPlan');
  $('#planner-term').textContent = t('nextSemester');
  $('#planner-total').textContent = t('plannedEcts', 0);
  $('#quiz-progress').textContent = t('notStarted');
  $('#banner-eyebrow').textContent = t('examCoach');
  $('#banner-title').textContent = '';
  $('#greeting').textContent = '';
  $('#courses-subtitle').textContent = '';
  $('#module-filter').options[0].textContent = t('allModules');
}

function setLang(lang) {
  if (!I18N[lang] || lang === state.lang) return;
  state.lang = lang;
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    // Storage full or disabled: the choice lasts for this visit.
  }
  applyStatic();
  document.dispatchEvent(new Event('unipilot:lang')); // for emile.js
  if (!state.profile) {
    renderPlaceholders();
    return;
  }
  renderStudentList();
  renderModuleFilter();
  renderProfile();
  renderExamSummary();
  renderExamPicker();
  if (state.courses.length) renderAll();
  renderExamView();
  if ($('#course-modal').classList.contains('open') && state.modalCourse) openCourse(state.modalCourse);
}

// ---------- small helpers ----------

const fmtDate = (iso, options) => new Date(`${iso}T12:00:00`).toLocaleDateString(locale(), options);
const fmtWhen = (iso) => new Date(iso).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const scheduleLong = (c) => (c.schedule ? `${t('days')[c.schedule.day] ?? c.schedule.day} · ${c.schedule.start}–${c.schedule.end}` : t('noLectures'));
const scheduleShort = (c) => (c.schedule ? `${t('daysShort')[c.schedule.day] ?? c.schedule.day} ${c.schedule.start}` : t('noLectures'));
const semesterLabel = (c) => t('semester', [c.semester].flat());
/** A catalogue label (pathways, interests, levels, modules) in the chosen language. */
const metaLabel = (group, id) => (greek() ? state.meta?.el?.[group]?.[id] : null) ?? state.meta?.[group]?.[id] ?? id;
const levelLabel = (c) => metaLabel('levels', c.level);
const levelChip = (c) => `<span class="level-chip ${esc(c.level)}">${esc(levelLabel(c))}</span>${c.owed ? `<span class="level-chip owed">${esc(t('youOweIt'))}</span>` : ''}`;
/** A fit score means nothing for a course the student must take anyway. */
const fitText = (c) => (c.level === 'core' ? t('compulsoryShort') : t('fit', c.fit));
/** Courses the student chooses (not compulsory) that they can take next term. */
const choices = () => state.courses.filter((c) => c.level !== 'core' && c.eligible);
const tone = (x) => (TONES.includes(x) ? x : 'blue');
const fmtGrade = (g) => num(g, 1);
const signed = (x, digits) => `${x >= 0 ? '+' : '−'}${num(Math.abs(x), digits)}`;
const pathwayLabel = (id = state.prefs.pathway) => metaLabel('pathways', id);
const interestLabel = (id) => metaLabel('interests', id);
const yearLabel = (p) => (p.yearOfStudy ? t('year', p.yearOfStudy) : p.year);
const deptLabel = (p) => t('department', p.department);
const courseById = (id) => state.courses.find((c) => c.id === id);
const inPlan = (id) => state.plan?.includes(id);
const prefsKey = () => `${state.studentId}|${state.prefs.pathway}|${[...state.prefs.interests].sort().join(',')}|${state.prefs.useGrades}|${state.lang}`;
const toMinutes = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const fmtMinutes = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const studentParam = () => `student=${encodeURIComponent(state.studentId)}`;

/** A failed course the student must pass again: compulsory, or a restricted elective while they still need some. */
const mustRetake = (o) => o.level === 'core' || (o.level === 'restricted' && !state.profile.degree.restricted.met);

function daysLeftLabel(days) {
  if (days > 1) return t('inDays', days);
  if (days === 1) return t('tomorrow');
  if (days === 0) return t('today');
  return t('datePassed');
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

/** The server writes its errors in English; in Greek, show a Greek message for the error's code. */
function errText(err) {
  if (!greek()) return err.message;
  return I18N.el[`err.${err.code}`] ?? (err.status === 429 ? t('err.rate_limited') : t('err.generic'));
}

function aiMessage(err) {
  if (err.code === 'ai_unconfigured') return t('aiOff');
  const known = I18N[state.lang][`err.${err.code}`];
  if (known) return known;
  if (err.status === 429) return greek() ? t('err.rate_limited') : err.message;
  return t('aiFailed', err.message.replace(/\.$/, ''));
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
  if (!PAGE_IDS.includes(page)) page = 'home';
  state.page = page;
  $$('.page').forEach((p) => p.classList.toggle('active', p.id === `page-${page}`));
  $$('.nav-item[data-page], .mobile-nav [data-page]').forEach((b) => b.classList.toggle('active', b.dataset.page === page));
  $('#crumb-name').textContent = t(`page.${page}`);
  if (location.hash !== `#${page}`) history.replaceState(null, '', `#${page}`);
  closeNotifications();
  closeStudentPanel();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  document.dispatchEvent(new CustomEvent('unipilot:page', { detail: page })); // for emile.js
}

// ---------- demo students ----------

function renderStudentList() {
  $('#student-list').innerHTML = state.students.map((s) => {
    const current = s.id === state.studentId;
    return `<button class="student-item ${current ? 'current' : ''}" data-student="${esc(s.id)}" aria-pressed="${current}">
      <span class="avatar">${esc(pick(s, 'initials'))}</span>
      <span class="student-text"><b>${esc(pick(s))}</b><small>${esc(yearLabel(s))} · ${esc(deptLabel(s))}</small><small>${esc(pick(s, 'about'))}</small></span>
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
    toast(t('viewingAs', pick(state.profile)));
  } catch (err) {
    showLoadError(err);
  }
}

// ---------- overview ----------

function renderProfile() {
  const p = state.profile;
  const initials = pick(p, 'initials');
  $('#rail-initials').textContent = initials;
  $('#top-initials').textContent = initials;
  $('#top-initials').title = t('switchStudentOf', pick(p));
  $('#rail-name').textContent = pick(p);
  $('#rail-dept').textContent = `${yearLabel(p)} · ${deptLabel(p)}`;
  $('#sync-pill').textContent = t('syncedWith', p.source);
  $('#sync-pill').title = t('syncedOn', fmtDate(p.syncedAt, { day: 'numeric', month: 'long', year: 'numeric' }));
  // The pill shows the term in progress; next term (the one UniPilot plans for) follows when its start is known.
  const starts = p.planningStarts ? fmtDate(p.planningStarts, { day: 'numeric', month: 'short' }) : null;
  $('#term-pill').textContent = t('term', p.currentTerm);
  $('#term-next').textContent = starts ? t('termNext', p.planningTerm, starts) : '';
  $('#term-next').hidden = !starts;
  $('#courses-subtitle').textContent = t('coursesSubtitle', t('termAcc', p.planningTerm));
  $('#planner-term').textContent = upper(t('plannerTerm', p.planningTerm, p.planningStarts && fmtDate(p.planningStarts, { day: 'numeric', month: 'long' })));
  $('#plan-card-title').textContent = t('planTitle', p.planningTerm);

  const now = new Date();
  $('#greeting').innerHTML = `${esc(t('greeting', now.getHours(), greek() ? p.vocativeEl : p.firstName))} <span class="wave">✋</span>`;
  $('#today-label').textContent = upper(now.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));

  $('#stat-progress').textContent = p.progress;
  $('#progress-bar').style.width = `${p.progress}%`;
  $('#progress-foot').textContent = t('progressFoot', { ...p, passedEcts: plain(p.passedEcts) }, p.degree);

  $('#stat-gpa').textContent = num(p.gpa, 2);
  if (p.gpaChange !== null) {
    const up = p.gpaChange >= 0;
    $('#gpa-foot').innerHTML = `<span class="${up ? 'positive' : 'negative'}">${up ? '↑' : '↓'} ${num(Math.abs(p.gpaChange), 2)}</span> ${esc(t('gpaChange'))}`;
  } else {
    $('#gpa-foot').textContent = '';
  }
  const spark = $('#sparkline');
  spark.replaceChildren(...p.termGpas.map((tg) => {
    const bar = document.createElement('i');
    bar.style.height = `${Math.max(8, ((tg.gpa - 5) / 5) * 100)}%`;
    bar.title = `${t('term', tg.term)}: ${num(tg.gpa, 2)}`;
    return bar;
  }));
}

function renderExamSummary() {
  const exam = state.exams[0];
  if (!exam) {
    $('#stat-exam-name').textContent = t('noExam');
    $('#stat-exam-days').textContent = '';
    $('#stat-exam-foot').textContent = t('noExamFoot');
    $('#banner-eyebrow').textContent = t('examCoach');
    $('#banner-title').textContent = t('noExamBanner');
    return;
  }
  const upcoming = exam.daysLeft >= 0;
  $('#stat-exam-name').textContent = pick(exam);
  $('#stat-exam-days').textContent = daysLeftLabel(exam.daysLeft);
  $('#stat-exam-foot').textContent = `${exam.code} · ${fmtDate(exam.examDate, { day: 'numeric', month: 'short' })}${exam.reason === 'resit' ? ` · ${t('resitTag')}` : ''}`;
  $('#banner-eyebrow').textContent = upcoming ? t('examCoachDays', exam.daysLeft) : t('examCoach');
  $('#banner-title').textContent = t('bannerTitle', pick(exam));
}

function renderInsight() {
  const best = state.pathways[0];
  if (!best) return;
  $('#insight-title').innerHTML = t('insightTitle', esc(pick(best, 'label')));
  $('#insight-text').textContent = t('insightText', {
    evidence: state.prefs.useGrades ? best.evidence.map((e) => ({ name: pick(e), grade: fmtGrade(e.grade) })) : [],
    interests: state.prefs.interests.map((i) => lower(interestLabel(i))),
    fit: best.fit
  });
  const tags = [
    t('fit', best.fit),
    best.pathway === state.prefs.pathway ? t('chosenPath') : t('aheadOf', pathwayLabel()),
    state.prefs.useGrades ? t('basedOnCourses', state.profile.passedCourses) : t('basedOnInterests')
  ];
  $('#insight-tags').innerHTML = tags.map((x) => `<span>${esc(x)}</span>`).join('');
  $('#insight-button').dataset.pathway = best.pathway;
}

function recCard(c) {
  return `<article class="recommend-card">
    <div class="recommend-top"><span class="rec-symbol ${tone(c.tone)}">${esc(pick(c, 'icon'))}</span><span class="fit-badge">${esc(t('fit', c.fit))}</span></div>
    <h3>${esc(pick(c))}</h3><p>${esc(pick(c, 'description'))}</p>
    <div class="rec-meta"><span>${plain(c.ects)} ECTS</span><span>·</span><span>${esc(levelLabel(c))}</span><span>·</span><span>${esc(scheduleShort(c))}</span></div>
    <div class="rec-action"><button data-detail="${esc(c.id)}">${esc(t('whyCourse'))}</button><button data-add="${esc(c.id)}">${esc(inPlan(c.id) ? t('inPlanner') : t('add'))}</button></div>
  </article>`;
}

function renderHome() {
  $('#home-recommendations').innerHTML = choices().slice(0, 3).map(recCard).join('');
  const selected = planCourses();
  const ects = selected.reduce((s, c) => s + c.ects, 0);
  $('#plan-card-ects').textContent = t('ects', plain(ects));
  $('#plan-card-list').innerHTML = selected.length
    ? selected.slice(0, 3).map((c) => `<div class="course-mini"><span class="course-symbol ${tone(c.tone)}">${esc(pick(c, 'icon'))}</span><div><b>${esc(pick(c))}</b><small>${plain(c.ects)} ECTS · ${esc(scheduleShort(c))}</small></div><span class="checkmark">✓</span></div>`).join('')
      + (selected.length > 3 ? `<div class="plan-more">${esc(t('planMore', selected.length - 3))}</div>` : '')
    : `<p class="plan-empty">${esc(t('planEmpty'))}</p>`;
}

function renderNotifications() {
  const items = [];
  for (const exam of state.exams) {
    if (exam.daysLeft < 0) continue;
    items.push({ icon: '◷', page: 'exam', exam: exam.courseId, text: t('notifExam', pick(exam), exam.reason === 'resit', daysLeftLabel(exam.daysLeft), fmtDate(exam.examDate, { day: 'numeric', month: 'long' })) });
  }
  const p = state.profile;
  for (const o of p.owed.filter(mustRetake)) {
    const when = o.term === 'winter' ? t('owedWinter') : o.term ? t('owedAgain', t('termAcc', p.planningTerm)) : '';
    items.push({ icon: '↻', page: 'planner', text: t('notifOwed', { name: pick(o), attempts: o.attempts, grade: fmtGrade(o.lastGrade) }, when) });
  }
  const top = choices()[0];
  if (top) items.push({ icon: '✦', page: 'advisor', text: t('notifTop', pathwayLabel(), pick(top), top.fit) });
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
  if (c.pending) return t('reqPending', c.requires.filter((r) => r.status === 'in progress').map((r) => pick(r)));
  return t('reqNeeds', c.requires.map((r) => pick(r)));
}

function courseRow(c) {
  const note = requirementNote(c);
  return `<article class="course-row ${c.eligible ? '' : 'blocked'}">
    <span class="course-symbol ${tone(c.tone)}">${esc(pick(c, 'icon'))}</span>
    <div class="course-row-main"><h3>${esc(pick(c))} ${levelChip(c)}</h3><p>${esc(c.code)} · ${plain(c.ects)} ECTS · ${esc(semesterLabel(c))} · ${esc(scheduleLong(c))}${c.taughtInEnglish ? esc(t('inEnglish')) : ''}</p>
      <div class="course-row-tags">${c.modules.map((m) => `<span class="module-tag">${esc(pick(m))}</span>`).join('')}${(pick(c, 'skills') ?? []).map((s) => `<span>${esc(s)}</span>`).join('')}</div>
      ${note ? `<span class="course-req">⚑ ${esc(note)}</span>` : ''}</div>
    <div class="course-row-side">${c.level === 'core' ? `<span class="fit-large core">${esc(t('mustTake'))}<small>${esc(t('compulsoryShort'))}</small></span>` : `<span class="fit-large">${c.fit}%<small>${esc(t('yourFit'))}</small></span>`}<button class="add-button ${inPlan(c.id) ? 'added' : ''}" data-add="${esc(c.id)}">${esc(inPlan(c.id) ? t('added') : t('add'))}</button></div>
    <button class="more-button" data-detail="${esc(c.id)}" aria-label="${esc(t('detailsFor', pick(c)))}">›</button>
  </article>`;
}

/** Search both languages, ignoring accents. */
const searchText = (c) => fold([c.name, c.nameEl, c.code, ...c.skills, ...(c.skillsEl ?? []), c.description, c.descriptionEl].join(' '));

function renderCourses() {
  const search = fold($('#course-search').value.trim());
  const level = $('#type-filter').value;
  const module = $('#module-filter').value;
  const list = state.courses.filter((c) =>
    (!search || searchText(c).includes(search))
    && (level === 'all' || c.level === level)
    && (module === 'all' || c.modules.some((m) => String(m.id) === module)))
    // Compulsory courses the student can take come first: they are not optional.
    .sort((a, b) => (b.level === 'core' && b.eligible) - (a.level === 'core' && a.eligible));
  $('#course-count').textContent = t('courseCount', list.length);
  $('#results-order').innerHTML = t('resultsOrder', esc(pathwayLabel()));
  $('#course-list').innerHTML = list.length
    ? list.map(courseRow).join('')
    : `<div class="empty-state">${esc(t('noCourses'))}</div>`;
}

// ---------- AI advisor ----------

function ruleBasedWhy(c) {
  let text = t('why', {
    evidence: c.evidence.slice(0, 2).map((e) => ({ name: pick(e), grade: fmtGrade(e.grade) })),
    interests: c.matchedInterests.map((i) => lower(interestLabel(i)))
  }) || pick(c, 'description');
  const restricted = state.profile.degree.restricted;
  if (c.level === 'restricted' && restricted.afterTerm < restricted.required) {
    text += ` ${t('whyRestricted', restricted.required, restricted.afterTerm)}`;
  }
  const note = requirementNote(c);
  if (note) text += ` ${note}.`;
  return text;
}

/** The short reasons under each match. */
function reasonChips(c) {
  const chips = [];
  if (c.level === 'core') chips.push(c.owed ? t('reasonCoreOwed') : t('reasonCore'));
  if (c.level === 'restricted') chips.push(levelLabel(c));
  c.evidence.slice(0, 2).forEach((e) => chips.push(`${pick(e)} ${fmtGrade(e.grade)}`));
  if (c.keyCourse) chips.push(t('reasonKey', pathwayLabel()));
  c.matchedInterests.slice(0, 2).forEach((i) => chips.push(interestLabel(i)));
  return chips;
}

function aiTextFor(id) {
  const ai = state.advisorAi;
  return ai.key === prefsKey() && ai.status === 'ok' ? ai.texts[id] : null;
}

function scoreParts(c) {
  const row = (label, value) => `<div><span>${esc(label)}</span><i><b data-w="${value}"></b></i><em>${value}</em></div>`;
  return `<div class="score-parts" aria-label="${esc(t('scoreParts'))}">${row(t('partPathway'), c.breakdown.pathway)}${c.breakdown.grades === null ? '' : row(t('partGrades'), c.breakdown.grades)}${row(t('partInterests'), c.breakdown.interests)}</div>`;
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
    box.innerHTML = `<div class="ai-loading"><span class="spinner"></span>${esc(t('aiLoading'))}</div>`;
  } else if (ai.status === 'ok') {
    box.innerHTML = `<span class="ai-badge">${esc(t('aiBadge'))}</span><p>${esc(ai.summary)}</p>`;
  } else if (ai.status === 'error') {
    box.innerHTML = `<p class="ai-note">${esc(t('aiFallback', aiMessage(ai.err)))}</p>`;
  } else if (!state.aiConfigured) {
    box.innerHTML = `<p class="ai-note">${esc(t('aiOffNote'))}</p>`;
  } else {
    box.innerHTML = `<p class="ai-note">${esc(t('aiIdle'))}</p>`;
  }

  // Matches are the courses you choose (not compulsory ones) that you can take next term.
  const top = choices().slice(0, 3);
  const list = $('#advisor-recommendations');
  list.innerHTML = top.map((c, i) => `<article class="advisor-match">
      <div class="match-head"><span class="course-symbol ${tone(c.tone)}">${esc(pick(c, 'icon'))}</span>
        <div><h3>${i === 0 ? esc(t('pathPrefix', pathwayLabel())) : ''}${esc(pick(c))}</h3><p>${plain(c.ects)} ECTS · ${esc(levelLabel(c))} · ${esc(c.code)}</p></div>
        <span class="match-percent">${c.fit}%</span></div>
      <p>${esc(aiTextFor(c.id) ?? ruleBasedWhy(c))}</p>
      ${scoreParts(c)}
      <div class="why-row">${reasonChips(c).map((r) => `<span>${esc(r)}</span>`).join('')}</div>
      <div class="match-actions"><button data-detail="${esc(c.id)}">${esc(t('courseDetails'))}</button><button data-add="${esc(c.id)}">${esc(inPlan(c.id) ? t('inPlanner') : t('addToPlan'))}</button></div>
    </article>`).join('');
  fillBars(list);
  renderAdvisorForm();
}

async function askAdvisor() {
  const key = prefsKey();
  state.advisorAi = { key, status: 'loading' };
  renderAdvisor();
  try {
    const out = await api('/api/ai/advisor', { student: state.studentId, ...state.prefs, lang: state.lang });
    if (state.advisorAi.key !== key) return;
    state.advisorAi = { key, status: 'ok', summary: out.summary, texts: Object.fromEntries(out.courses.map((c) => [c.courseId, c.text])) };
  } catch (err) {
    if (state.advisorAi.key !== key) return;
    state.advisorAi = { key, status: 'error', err };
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
  const head = t('clashHead', pick(a), pick(b), t('days')[a.schedule.day] ?? a.schedule.day, start, end);
  if (!a.attendance || !b.attendance) {
    return `<div class="warning-row">⚠ <span><b>${esc(head)}</b> ${esc(t('clashPick'))}</span></div>`;
  }
  const aFirst = a.attendance.priority > b.attendance.priority || (a.attendance.priority === b.attendance.priority && a.fit >= b.fit);
  const [go, skip] = aFirst ? [a, b] : [b, a];
  const g = go.attendance;
  const k = skip.attendance;
  const why = g.priority === k.priority ? t('clashSame', go.fit) : t('clashEssential', g.lecturesEssential, g.responses, g.recorded);
  const catchUp = k.recorded ? t('catchUpRecorded', pick(skip), plain(k.notesRating)) : t('catchUpNot', pick(skip), plain(k.notesRating));
  return `<div class="warning-row clash-advice">⚠ <span><b>${esc(head)}</b> ${esc(t('clashSuggest', pick(go), why, catchUp))}<small>${esc(t('clashSource'))}</small></span></div>`;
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
  DAY_KEYS.forEach((d, i) => place('tt-day', String(i + 2), 1, 2, t('daysShort')[d]));
  for (let m = first; m < last; m += 60) {
    place('tt-time', '1', row(m), row(m + 60), fmtMinutes(m));
    DAY_KEYS.forEach((d, i) => place('tt-cell', String(i + 2), row(m), row(m + 60)));
  }
  if (!selected.length) {
    place('tt-empty', '2 / 7', 2, row(last), t('weekEmpty'));
    return;
  }
  for (const c of selected) {
    const day = c.schedule ? DAY_KEYS.indexOf(c.schedule.day) : -1;
    if (day < 0) continue;
    const block = place(`tt-block ${tone(c.tone)}`, String(day + 2), row(toMinutes(c.schedule.start)), row(toMinutes(c.schedule.end)));
    block.innerHTML = `<b>${esc(c.code)}</b><span>${esc(pick(c))}</span><small>${esc(c.schedule.start)}–${esc(c.schedule.end)}</small>`;
    block.title = `${pick(c)} · ${scheduleLong(c)}`;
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
    rows.innerHTML = `<p class="plan-empty">${esc(t('gpaEmpty'))}</p>`;
    $('#gpa-result').textContent = '';
    return;
  }
  const fallback = defaultExpected();
  rows.innerHTML = selected.map((c) => `<label class="gpa-row"><span>${esc(pick(c))}<small>${plain(c.ects)} ECTS</small></span>
    <input type="number" min="5" max="10" step="0.5" inputmode="decimal" data-expect="${esc(c.id)}" value="${state.expected[c.id] ?? fallback}" aria-label="${esc(t('expectedIn', pick(c)))}"></label>`).join('');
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
    $('#gpa-result').textContent = t('gpaInvalid');
    return;
  }
  const projected = points / count;
  const diff = projected - p.gpa;
  $('#gpa-result').innerHTML = t('gpaResult', num(p.gpa, 2), num(projected, 2), selected.length, `<span class="${diff >= 0 ? 'positive' : 'negative'}">(${signed(diff, 2)})</span>`);
}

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
  const p = state.profile;
  const d = p.degree;
  const after = degreeAfter(selected);
  const rows = [
    [t('rowCore'), d.core, after.core, ''],
    [t('rowRestricted'), d.restricted, after.restricted, ''],
    [t('rowElective'), d.electiveEcts, after.electiveEcts, ' ECTS'],
    [t('rowTotal'), d.totalEcts, after.totalEcts, ' ECTS']
  ];
  const pct = (x, req) => Math.min(100, Math.round((x / req) * 100));
  const rowsHtml = rows.map(([label, now, then, unit]) => {
    const ok = then >= now.required;
    return `<div class="degree-row ${ok ? 'met' : ''}"><span class="degree-label">${ok ? '✓' : '○'} ${esc(label)}</span>
      <span class="degree-bar" aria-hidden="true"><i class="after" data-w="${pct(then, now.required)}"></i><i class="now" data-w="${pct(now.value, now.required)}"></i></span>
      <span class="degree-value">${t('rowValue', plain(now.value), plain(then), plain(now.required), unit)}</span></div>`;
  }).join('');
  const lang = d.language;
  $('#degree-rows').innerHTML = `${rowsHtml}<div class="degree-row no-bar ${lang.met ? 'met' : ''}"><span class="degree-label">${lang.met ? '✓' : '○'} ${esc(t('rowLanguage'))}</span>
    <span class="degree-value">${esc(lang.met ? pick(lang, 'how') ?? t('done') : t('notDone'))}</span></div>`;
  fillBars($('#degree-rows'));

  const r = d.rules;
  const missingCore = d.core.missing.filter((m) => m.status === 'owed' || m.status === 'not taken').filter((m) => !inPlan(m.id));
  const gaps = [];
  if (after.core < r.coreCourses) gaps.push(t('gapCore', r.coreCourses - after.core, missingCore.length ? listJoin(missingCore.map((m) => pick(m))) : ''));
  if (after.restricted < r.minRestricted) gaps.push(t('gapRestricted', r.minRestricted - after.restricted));
  if (after.electiveEcts < r.minElectiveEcts) gaps.push(t('gapElective', plain(r.minElectiveEcts - after.electiveEcts)));
  if (after.totalEcts < r.totalEcts) gaps.push(t('gapTotal', plain(r.totalEcts - after.totalEcts)));
  if (!lang.met) gaps.push(t('gapLanguage'));
  $('#degree-verdict').innerHTML = gaps.length
    ? esc(t('verdictGaps', t('termAcc', p.currentTerm), gaps))
    : t('verdictDone', esc(t('termGen', p.planningTerm)));
  const mods = d.modules.slice(0, 2).map((m) => `${pick(m)} ${m.afterTerm}/${m.needed}`);
  $('#degree-foot').textContent = t('degreeFoot', r.moduleCourses, mods);
}

function renderPlanner() {
  const p = state.profile;
  const selected = planCourses();
  const ects = selected.reduce((s, c) => s + c.ects, 0);
  const plan = state.suggested;
  $('#planner-total').textContent = t('plannedEcts', plain(ects));
  $('#planner-count').textContent = selected.length;
  if (plan) {
    $('#planner-hint').textContent = ects > plan.maxEcts
      ? t('hintOver', plain(ects - plan.maxEcts), plan.maxEcts, yearLabel(p))
      : selected.length > plan.advisedMaxCourses
        ? t('hintAdvised', plan.advisedMaxCourses)
        : t('hintNormal', plan.targetEcts, plan.maxEcts, yearLabel(p));
  }

  const warnings = [];
  selected.forEach((a, i) => selected.slice(i + 1).forEach((b) => {
    if (clashes(a, b)) warnings.push(clashAdvice(a, b));
  }));
  selected.forEach((c) => {
    const note = requirementNote(c);
    if (note) warnings.push(`<div class="warning-row info">ⓘ <span>${esc(pick(c))}: ${esc(note)}.</span></div>`);
  });
  if (plan && ects > plan.maxEcts) warnings.push(`<div class="warning-row">⚠ <span>${esc(t('warnMax', yearLabel(p), plan.maxEcts))}</span></div>`);
  // Compulsory courses taught next term that aren't in the plan.
  state.courses.filter((c) => c.level === 'core' && c.eligible && !inPlan(c.id)).forEach((c) => {
    warnings.push(`<div class="warning-row info">↻ <span>${esc(t('warnCore', pick(c), c.owed, t('termAcc', p.planningTerm)))}</span></div>`);
  });
  p.owed.filter((o) => mustRetake(o) && o.term === 'winter' && !p.enrolled.some((e) => e.id === o.id)).forEach((o) => {
    warnings.push(`<div class="warning-row info">↻ <span>${esc(t('warnWinterOwed', pick(o)))}</span></div>`);
  });
  $('#planner-warnings').innerHTML = warnings.join('');

  $('#planner-selected').innerHTML = selected.length
    ? selected.map((c) => {
        const clash = selected.some((o) => clashes(c, o));
        return `<div class="planner-course"><span class="course-symbol ${tone(c.tone)}">${esc(pick(c, 'icon'))}</span><div><b>${esc(pick(c))}${clash ? `<span class="clash-tag">${esc(t('clashTag'))}</span>` : ''}</b><small>${plain(c.ects)} ECTS · ${esc(scheduleLong(c))} · ${esc(fitText(c))}</small></div><button class="remove-button" data-remove="${esc(c.id)}" aria-label="${esc(t('removeCourse', pick(c)))}">×</button></div>`;
      }).join('')
    : `<div class="empty-state">${esc(t('planClear'))}</div>`;

  // The rule-based plan from the server, then other courses you could take instead.
  const suggestRow = (c, reason) => {
    const clash = selected.find((o) => clashes(c, o));
    return `<div class="planner-suggest"><div><b>${esc(pick(c))}</b><small>${reason ? `<span class="reason-chip ${esc(c.level)}">${esc(reason)}</span> ` : ''}${plain(c.ects)} ECTS${c.level === 'core' ? '' : ` · ${esc(t('fit', c.fit))}`} · ${esc(scheduleShort(c))}${clash && !inPlan(c.id) ? ` <span class="clash-hint">${esc(t('clashesWith', pick(clash)))}</span>` : ''}</small></div>
      <button data-add="${esc(c.id)}" class="${inPlan(c.id) ? 'added' : ''}">${esc(inPlan(c.id) ? t('inPlan') : t('add'))}</button></div>`;
  };
  const planned = (plan?.courses ?? []).map((x) => ({ c: courseById(x.id), reason: x.reason })).filter((x) => x.c);
  const more = plan?.afterPlan;
  const notes = [];
  if (more?.restrictedStillNeeded) notes.push(t('stillRestricted', more.restrictedStillNeeded));
  if (more?.ectsStillNeeded) notes.push(t('stillEcts', plain(more.ectsStillNeeded)));
  $('#planner-suggestions').innerHTML = planned.length
    ? planned.map(({ c, reason }) => {
        // After the 4 restricted electives, extra ones count like any elective.
        const label = reason === 'elective' ? `${levelLabel(c)}${c.modules[0] ? ` · ${pick(c.modules[0])}` : ''}` : t(`reason.${reason}`);
        return suggestRow(c, label);
      }).join('') + `<p class="plan-note">${esc(t('planNote', plain(plan.ects), notes))}</p>`
    : `<p class="plan-empty">${esc(t('nothingToPlan'))}</p>`;
  const samePlan = planned.length === selected.length && planned.every(({ c }) => inPlan(c.id));
  $('#use-plan').hidden = !planned.length || samePlan;

  const alternatives = choices().filter((c) => !inPlan(c.id) && !planned.some((x) => x.c.id === c.id)).slice(0, 3);
  $('#planner-alternatives').innerHTML = alternatives.map((c) => suggestRow(c, '')).join('') || `<p class="plan-empty">${esc(t('noAlternatives'))}</p>`;

  renderDegree(selected);
  renderTimetable(selected);
  renderGpa(selected);
}

function usePlan() {
  if (!state.suggested) return;
  state.plan = state.suggested.courses.map((x) => x.id).slice(0, MAX_PLAN);
  save();
  renderHome();
  renderCourses();
  renderAdvisor();
  renderPlanner();
  toast(t('usedPlan', t('term', state.profile.planningTerm)));
}

function toggleCourse(id, remove = false) {
  const c = courseById(id);
  if (!c) return;
  if (inPlan(id) || remove) {
    state.plan = state.plan.filter((x) => x !== id);
    toast(t('removed', pick(c)));
  } else {
    if (state.plan.length >= MAX_PLAN) {
      toast(t('tooMany'));
      return;
    }
    const clash = planCourses().find((o) => clashes(c, o));
    state.plan.push(id);
    const note = requirementNote(c);
    toast(note ? t('addedNote', pick(c), note)
      : clash ? t('addedClash', pick(c), pick(clash))
        : t('addedOk', pick(c), t('term', state.profile.planningTerm)));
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
  state.modalCourse = id;
  const ai = aiTextFor(id);
  const note = requirementNote(c);
  const a = c.attendance;
  const statusIcon = { passed: '✓', 'in progress': '◷', 'not passed yet': '○' };
  const prereqs = c.requires.length
    ? `<h3>${esc(t('prereqTitle'))}</h3><p class="prereq-intro">${esc(t('prereqIntro'))}</p>
      <ul class="prereq-list">${c.requires.map((r) => `<li class="${r.status === 'passed' ? 'ok' : ''}">${statusIcon[r.status] ?? '○'} ${esc(pick(r))}${r.abbr ? ` [${esc(r.abbr)}]` : ''} <small>${esc(t(`status.${r.status}`))}</small></li>`).join('')}</ul>`
    : `<h3>${esc(t('prereqTitle'))}</h3><p>${esc(t('none'))}</p>`;
  // The course's name in the other language, under the title.
  const other = greek() ? { lang: 'en', name: c.name } : { lang: 'el', name: c.nameEl };
  $('#modal-content').innerHTML = `
    <div class="modal-hero"><span class="course-symbol ${tone(c.tone)}">${esc(pick(c, 'icon'))}</span><div><h2 id="modal-title">${esc(pick(c))}</h2><p>${esc(c.code)} · ${plain(c.ects)} ECTS · ${esc(semesterLabel(c))}${c.taughtInEnglish ? esc(t('taughtInEnglish')) : ''}</p>${other.name && other.name !== pick(c) ? `<p class="modal-greek" lang="${other.lang}">${esc(other.name)}</p>` : ''}</div></div>
    <div class="modal-chips">${levelChip(c)}${c.level === 'core' ? '' : `<span class="fit-badge">${esc(t('matchFor', c.fit, pathwayLabel()))}</span>`}</div>
    <h3>${esc(t('explore'))}</h3><p>${esc(pick(c, 'description'))}</p>
    <div class="modal-reasons">${c.modules.map((m) => `<span class="module-tag">${esc(t('moduleTag', pick(m)))}</span>`).join('')}${(pick(c, 'skills') ?? []).map((s) => `<span>${esc(s)}</span>`).join('')}</div>
    ${prereqs}
    <h3>${esc(t('whyFits'))} ${ai ? '<span class="ai-badge">✦ Claude</span>' : ''}</h3><p>${esc(ai ?? ruleBasedWhy(c))}</p>
    ${scoreParts(c)}
    ${note ? `<p class="course-req">⚑ ${esc(note)}</p>` : ''}
    ${a ? `<h3>${esc(t('pastStudents'))}</h3><p>${esc(t('attendance', { ...a, notesRating: plain(a.notesRating) }))}</p>` : ''}
    <div class="modal-footer"><small>${esc(scheduleLong(c))}</small><button data-add="${esc(c.id)}">${esc(inPlan(c.id) ? t('inYourPlan') : t('addToSemester'))}</button></div>`;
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
  state.modalCourse = null;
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
    `<option value="${esc(e.courseId)}">${esc(pick(e))} · ${esc(fmtDate(e.examDate, { day: 'numeric', month: 'short' }))}${e.reason === 'resit' ? esc(t('resitOption')) : ''}</option>`).join('');
  const current = state.exam?.courseId ?? state.exams[0]?.courseId;
  if (current) $('#exam-select').value = current;
}

function renderExamHead(exam) {
  const icon = $('#exam-icon');
  if (!exam) {
    $('#exam-label').textContent = t('noCheckin');
    $('#exam-name').textContent = t('noExams');
    $('#exam-meta').textContent = '';
    icon.textContent = '··';
    icon.className = 'course-symbol large teal';
    return;
  }
  const upcoming = exam.daysLeft >= 0;
  const kind = exam.reason === 'resit' ? t('labelResit') : t('labelNext');
  $('#exam-label').textContent = upcoming ? `${kind} · ${upper(fmtDate(exam.examDate, { day: 'numeric', month: 'long' }))}` : t('examPassed');
  $('#exam-name').textContent = pick(exam);
  $('#exam-meta').innerHTML = `${esc(exam.code)} <span>·</span> ${plain(exam.ects)} ECTS <span>·</span> ${esc(daysLeftLabel(exam.daysLeft))}`;
  icon.textContent = pick(exam, 'icon') ?? '··';
  icon.className = `course-symbol large ${tone(exam.tone)}`;
  $('#exam-select').value = exam.courseId;
}

function showNoExam() {
  state.examView = 'none';
  setQuizProgress('—', 0);
  $('#quiz-container').innerHTML = `<div class="empty-state">${esc(t('noExamCourses'))}</div>`;
}

async function selectExam(courseId) {
  const summary = examSummaryById(courseId);
  renderExamHead(summary ?? null);
  state.exam = null;
  if (!summary) {
    showNoExam();
    return;
  }
  try {
    const exam = await api(`/api/exams/${encodeURIComponent(courseId)}`);
    if (examSummaryById(courseId) !== summary) return; // the student changed meanwhile
    state.exam = { ...exam, reason: summary.reason };
    showQuizWelcome();
  } catch (err) {
    $('#quiz-container').innerHTML = `<div class="empty-state">${esc(errText(err))}</div>`;
  }
}

/** Show the exam coach again in the chosen language, at the step the student is on. */
function renderExamView() {
  const summary = state.exam ? examSummaryById(state.exam.courseId) : state.exams[0];
  renderExamHead(summary ?? null);
  if (!summary) {
    showNoExam();
    return;
  }
  if (!state.exam) return; // still loading
  if (state.examView === 'question') {
    renderQuestion();
  } else if (state.examView === 'result') {
    renderResult(state.resultPrevious);
    const plan = state.studyPlan;
    if ((plan.status === 'ok' || plan.status === 'loading') && plan.lang !== state.lang) requestStudyPlan();
  } else if (state.examView === 'error') {
    renderQuizError();
  } else {
    setQuizProgress(t('notStarted'), 0);
    renderQuizWelcome();
  }
}

const historyFor = (examId) => state.history[examId] ?? [];

function historyBlock(entries) {
  if (!entries.length) return '';
  const rows = entries.slice(-4).reverse().map((h) => `<li><span>${esc(fmtWhen(h.at))}</span><span>${esc(t('historyRow', h))}</span><em>${esc(t('predicted', fmtGrade(h.predictedGrade)))}</em></li>`).join('');
  return `<div class="checkin-history"><b>${esc(t('yourCheckins'))}</b><ul>${rows}</ul></div>`;
}

function showQuizWelcome() {
  state.quiz = { index: 0, answers: [] };
  state.result = null;
  state.resultPrevious = null;
  state.studyPlan = { status: 'idle' };
  state.examView = 'welcome';
  setQuizProgress(t('notStarted'), 0);
  renderQuizWelcome();
}

function renderQuizWelcome() {
  const e = state.exam;
  const counts = DIFFICULTIES.map((k) => [t(`diffMany.${k}`), e.questions.filter((q) => q.difficulty === k).length]).filter(([, n]) => n);
  const resit = e.reason === 'resit' ? `<p class="resit-note">${esc(t('resitNote'))}</p>` : '';
  $('#quiz-container').innerHTML = `<div class="quiz-welcome"><div class="quiz-icon">✦</div><h3>${esc(t('focusTitle'))}</h3>
    <p>${esc(t('focusText', e.questions.length, counts.map(([l, n]) => `${n} ${l}`).join(', '), e.pastPapers, pick(e)))}</p>
    ${resit}
    <button class="primary-button" id="start-quiz">${esc(t('startCheckin', e.questions.length))} <span>→</span></button>
    ${historyBlock(historyFor(e.courseId))}</div>`;
}

function renderQuestion() {
  state.examView = 'question';
  const { index, answers } = state.quiz;
  const total = state.exam.questions.length;
  const q = state.exam.questions[index];
  setQuizProgress(t('questionOf', index + 1, total), (index / total) * 100);
  $('#quiz-container').innerHTML = `<div class="quiz-question">
    <span class="question-kicker">${esc(upper(pick(q, 'topic')))} · <span class="difficulty ${esc(q.difficulty)}">${esc(upper(t(`diff.${q.difficulty}`)))}</span> · ${esc(t('inPastPapers', q.freq, state.exam.pastPapers))}</span>
    <h3>${esc(pick(q, 'prompt'))}</h3>
    <div class="answer-options">${pick(q, 'options').map((o, i) => `<button class="answer-option ${answers[index] === i ? 'chosen' : ''}" data-answer="${i}" aria-pressed="${answers[index] === i}">${String.fromCharCode(65 + i)}. &nbsp;${esc(o)}</button>`).join('')}</div>
    <div class="quiz-footer">${index > 0 ? `<button class="quiz-back" id="prev-question">${esc(t('back'))}</button>` : `<span>${esc(t('noPressure'))}</span>`}
      <button id="next-question" ${answers[index] === undefined ? 'disabled' : ''}>${esc(index === total - 1 ? t('seeResults') : t('nextQuestion'))}</button></div>
  </div>`;
}

function renderQuizError() {
  $('#quiz-container').innerHTML = `<div class="empty-state">${esc(errText(state.examError))} <button class="text-button" id="next-question">${esc(t('tryAgain'))}</button></div>`;
}

async function submitQuiz() {
  setQuizProgress(t('checking'), 100);
  const examId = state.exam.courseId;
  try {
    state.result = await api(`/api/exams/${encodeURIComponent(examId)}/check`, { student: state.studentId, answers: state.quiz.answers });
  } catch (err) {
    state.examView = 'error';
    state.examError = err;
    renderQuizError();
    return;
  }
  const r = state.result;
  state.resultPrevious = historyFor(examId).at(-1) ?? null;
  state.history[examId] = [...historyFor(examId), {
    at: new Date().toISOString(), readiness: r.readiness, predictedGrade: r.predictedGrade, passChance: r.passChance, correct: r.correctCount, total: r.total
  }].slice(-MAX_HISTORY);
  save();
  state.examView = 'result';
  renderResult(state.resultPrevious);
  requestStudyPlan();
}

function fallbackPlan() {
  const r = state.result;
  if (!r.whatIf.length) return t('fallbackSolid');
  const top = r.whatIf.slice(0, 2).map((w) => r.topics.find((tp) => tp.id === w.topicId));
  return t('fallbackPlan', top.map((tp) => ({ name: pick(tp), freq: tp.freq })), r.exam.pastPapers, pick(top[0], 'read'));
}

function renderStudyPlan() {
  const el = $('#study-plan');
  if (!el) return;
  const plan = state.studyPlan;
  if (plan.status === 'loading') {
    el.innerHTML = `<b>${esc(t('whereFocus'))}</b><div class="ai-loading"><span class="spinner"></span>${esc(t('planLoading'))}</div>`;
  } else if (plan.status === 'ok' && plan.lang === state.lang) {
    el.innerHTML = `<b>${esc(t('yourStudyPlan'))}</b><span class="ai-badge">${esc(t('claudeBadge'))}</span><p>${esc(plan.summary)}</p>
      <ol class="study-steps">${plan.steps.map((s) => `<li><span>${esc(s.when)}</span>${esc(s.task)}</li>`).join('')}</ol>
      ${plan.encouragement ? `<p class="encourage">${esc(plan.encouragement)}</p>` : ''}`;
  } else {
    el.innerHTML = `<b>${esc(t('whereFocus'))}</b><p>${esc(fallbackPlan())}</p>${plan.err ? `<p class="ai-note">${esc(aiMessage(plan.err))}</p>` : ''}`;
  }
}

async function requestStudyPlan() {
  const lang = state.lang;
  state.studyPlan = { status: 'loading', lang };
  renderStudyPlan();
  const answers = [...state.quiz.answers];
  const examId = state.exam.courseId;
  // Drop the answer if the student moved on, retook the check-in or changed language meanwhile.
  const stillWanted = () => state.examView === 'result' && state.exam?.courseId === examId
    && state.quiz.answers.join() === answers.join() && state.lang === lang;
  try {
    const out = await api(`/api/ai/study-plan/${encodeURIComponent(examId)}`, { student: state.studentId, answers, lang });
    if (!stillWanted()) return;
    state.studyPlan = { status: 'ok', lang, ...out };
  } catch (err) {
    if (!stillWanted()) return;
    state.studyPlan = { status: 'error', lang, err };
  }
  renderStudyPlan();
}

function topicRow(topic, r) {
  const ok = topic.correct === topic.total;
  const missed = r.questions.filter((q) => q.topicId === topic.id && !q.correct);
  const options = (q) => pick(state.exam.questions[r.questions.indexOf(q)], 'options');
  const sentence = (s) => (/[.!?…;]$/.test(s) ? s : `${s}.`);
  const read = pick(topic, 'read');
  const review = ok ? '' : `
    ${read ? `<span class="revise"><b>${esc(t('read'))}</b> ${esc(read)}</span>` : ''}
    <span class="revise">${t('practise', esc(pick(topic)), topic.freq, r.exam.pastPapers)}</span>
    ${missed.map((q) => `<span class="answer-review">${esc(t('answerReview', pick(q, 'prompt'), sentence(options(q)[q.correctAnswer]), pick(q, 'explain')))}</span>`).join('')}`;
  return `<div class="topic-row ${ok ? '' : 'review'}">
    <span class="topic-status">${ok ? '✓' : '↻'}</span>
    <span>${esc(pick(topic))}<small class="freq">${esc(t('topicFreq', topic, r.exam.pastPapers))}</small>${review}</span>
    <small>${esc(ok ? t('lookingGood') : t('worthReview'))}</small></div>`;
}

function renderResult(previous = null) {
  const r = state.result;
  const m = r.model;
  setQuizProgress(t('correctOf', r.correctCount, r.total), 100);
  const difficulty = Object.entries(r.byDifficulty)
    .map(([k, d]) => `<span class="difficulty ${esc(k)}">${esc(t(`diff.${k}`))} ${d.correct}/${d.total}</span>`).join('');
  const progress = previous
    ? `<p class="progress-note">${t('sinceLast', esc(fmtWhen(previous.at)), previous.readiness, r.readiness, signed(r.readiness - previous.readiness, 0), fmtGrade(previous.predictedGrade), fmtGrade(r.predictedGrade))}</p>`
    : '';
  const coefficients = Object.fromEntries(Object.entries(m.coefficients).map(([k, v]) => [k, plain(v)]));
  const container = $('#quiz-container');
  container.innerHTML = `<div class="quiz-result">
    <div class="readiness-ring ${r.readiness < 50 ? 'low' : ''}" id="readiness-ring"><span>${r.readiness}%</span></div>
    <h3>${esc(t(`level.${r.levelKey}`))}</h3>
    <p>${esc(t('readinessFor', pick(r.exam), r.correctCount, r.total))}</p>
    <div class="difficulty-row" aria-label="${esc(t('byDifficulty'))}">${difficulty}</div>
    ${progress}
    <div class="predict-row"><div><b>${num(r.predictedGrade, 1)}</b><small>${esc(t('predictedToday'))}</small></div><div><b>${r.passChance}%</b><small>${esc(t('passChance'))}</small></div></div>
    <div class="topic-list">${r.topics.map((topic) => topicRow(topic, r)).join('')}</div>
    ${r.whatIf.length ? `<div class="whatif"><b>${esc(t('moveGrade'))}</b><ul>${r.whatIf.slice(0, 3).map((w) => `<li><span>${esc(t('master', pick(w, 'topic')))}</span><em>${num(w.predictedGrade, 1)} (+${num(w.gain, 1)})</em></li>`).join('')}</ul></div>` : ''}
    <div class="study-plan" id="study-plan"></div>
    <div class="tips-block"><b>${esc(t('tipsTitle'))}</b>${r.tips.map((tip) => `<div class="tip-card"><p>“${esc(pick(tip, 'text'))}”</p><small>🎓 ${esc(pick(tip, 'who'))}</small></div>`).join('')}</div>
    ${historyBlock(historyFor(r.exam.courseId))}
    <details class="model-details"><summary>${esc(t('howWorks'))}</summary>
      <p>${esc(t('howWeights', r.exam.pastPapers))}</p>
      <p>${esc(t('howModel', m.records, Math.round(m.r2 * 100)))}</p>
      <p><code>${esc(t('formula', coefficients))}</code></p>
      <p>${esc(t('howInputs', Math.round(r.features.checkin * 100), plain(r.features.gpa), plain(r.features.relatedAvg), plain(m.sigma)))}</p>
    </details>
    <button class="secondary-button" id="retake-quiz">${esc(t('retake'))}</button>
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
  if (state.plan === null) state.plan = data.plan.courses.map((x) => x.id).slice(0, MAX_PLAN);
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
    toast(errText(err));
  }
}

function showLoadError(err) {
  const box = $('#load-error');
  box.hidden = false;
  box.textContent = t('loadError', err.message);
}

function renderModuleFilter() {
  const select = $('#module-filter');
  const current = select.value;
  select.innerHTML = `<option value="all">${esc(t('allModules'))}</option>`
    + Object.keys(state.meta.modules).map((id) => `<option value="${esc(id)}">${esc(metaLabel('modules', id))}</option>`).join('');
  select.value = [...select.options].some((o) => o.value === current) ? current : 'all';
}

/** Load everything for the current demo student. */
async function loadStudent() {
  document.dispatchEvent(new Event('unipilot:student')); // for emile.js
  loadStudentState(state.studentId);
  Object.assign(state, {
    courses: [], pathways: [], suggested: null, advisorAi: { key: null, status: 'idle' },
    exam: null, examView: 'none', result: null, resultPrevious: null, studyPlan: { status: 'idle' }, notificationsSeen: false
  });
  const data = await api(`/api/profile?${studentParam()}`);
  state.profile = data.profile;
  state.exams = data.exams;
  state.meta = data.meta;
  state.aiConfigured = data.ai.configured;
  $('#load-error').hidden = true;
  renderLabels();
  renderModuleFilter();
  renderProfile();
  renderExamSummary();
  renderExamPicker();
  await refreshRecommendations();
  await selectExam(state.exams[0]?.courseId);
}

async function init() {
  readStorage();
  state.lang = initialLang();
  applyStatic();
  renderPlaceholders();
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
  const target = e.target;
  const langButton = target.closest('[data-lang]');
  if (langButton) {
    setLang(langButton.dataset.lang);
    return;
  }
  const menu = target.closest('[data-student-menu]');
  if (menu) {
    toggleStudentPanel(menu.dataset.studentMenu);
    return;
  }
  const student = target.closest('[data-student]');
  if (student) {
    switchStudent(student.dataset.student);
    return;
  }
  if (!target.closest('#student-panel')) closeStudentPanel();

  const page = target.closest('[data-page]');
  if (page) {
    e.preventDefault();
    navigate(page.dataset.page);
    return;
  }
  const go = target.closest('[data-goto]');
  if (go) {
    navigate(go.dataset.goto);
    if (go.dataset.exam && go.dataset.exam !== state.exam?.courseId) selectExam(go.dataset.exam);
    return;
  }
  if (target.closest('#notif-button')) {
    toggleNotifications();
    return;
  }
  if (!target.closest('#notif-panel')) closeNotifications();

  const add = target.closest('[data-add]');
  if (add) return toggleCourse(add.dataset.add);
  const remove = target.closest('[data-remove]');
  if (remove) return toggleCourse(remove.dataset.remove, true);
  const detail = target.closest('[data-detail]');
  if (detail) return openCourse(detail.dataset.detail);

  const path = target.closest('.path-option');
  if (path) return changePrefs({ pathway: path.dataset.path });
  const chip = target.closest('.choice-chip');
  if (chip) {
    const id = chip.dataset.interest;
    const interests = state.prefs.interests.includes(id) ? state.prefs.interests.filter((i) => i !== id) : [...state.prefs.interests, id];
    return changePrefs({ interests });
  }
  if (target.closest('#generate-recs')) return askAdvisor();
  if (target.closest('[data-use-plan]')) return usePlan();
  if (target.closest('#insight-button')) {
    const pathway = target.closest('#insight-button').dataset.pathway;
    if (pathway && pathway !== state.prefs.pathway) changePrefs({ pathway });
    navigate('advisor');
    return;
  }

  const answer = target.closest('[data-answer]');
  if (answer) {
    state.quiz.answers[state.quiz.index] = Number(answer.dataset.answer);
    renderQuestion();
    return;
  }
  if (target.closest('#start-quiz')) return renderQuestion();
  if (target.closest('#prev-question')) {
    state.quiz.index -= 1;
    renderQuestion();
    return;
  }
  if (target.closest('#next-question')) {
    if (state.quiz.answers[state.quiz.index] === undefined) return;
    if (state.quiz.index < state.exam.questions.length - 1) {
      state.quiz.index += 1;
      renderQuestion();
    } else {
      submitQuiz();
    }
    return;
  }
  if (target.closest('#retake-quiz')) return showQuizWelcome();

  if (target.classList.contains('modal-close') || target.id === 'course-modal') closeModal();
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
