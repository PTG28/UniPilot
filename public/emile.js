// emile.js – Emile's pop-up tips: a small bubble that suggests a next step
// (take a break, take an exam check-in, look at next term's plan).
// Used on: index.html, after app.js (it reads app.js's state and helpers).
//
// Rules are checked every 15 seconds. To stay helpful rather than annoying:
// nothing in the first 20 seconds, at most one tip every 4 minutes, each tip
// at most once a day per student, never during a check-in or over an open
// course, and "Not today" silences Emile until tomorrow.

const EMILE_KEY = 'unipilot:emile';       // localStorage: tips already shown today, quiet day
const STUDY_KEY = 'unipilot:study';       // sessionStorage: active minutes in this visit
const EMILE_TICK_MS = 15_000;
const EMILE_FIRST_DELAY_MS = 20_000;
const EMILE_GAP_MS = 4 * 60_000;
const EMILE_HIDE_AFTER_MS = 25_000;
const BREAK_AFTER_MIN = 45;               // active minutes before suggesting a break
const BREAK_CHECKINS = 3;                 // or this many check-ins within an hour
const IDLE_AFTER_MS = 2 * 60_000;         // no clicks, keys or scrolling for this long = away

const emile = {
  current: null,          // the tip on screen: { id, text(), action }
  hideTimer: null,
  readyAt: Date.now() + EMILE_FIRST_DELAY_MS,
  lastInput: Date.now(),
  visitedPlanner: sessionStorage.getItem('unipilot:visited-planner') === '1'
};

const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in local time

function emileMemory() {
  try {
    const m = JSON.parse(localStorage.getItem(EMILE_KEY) || 'null');
    if (m && m.day === today() && m.shown && typeof m.shown === 'object') return m;
  } catch {
    // Unreadable: start again.
  }
  return { day: today(), shown: {}, quiet: false, lastAt: 0 };
}

function saveEmileMemory(m) {
  try {
    localStorage.setItem(EMILE_KEY, JSON.stringify(m));
  } catch {
    // Storage full or disabled: Emile only forgets sooner.
  }
}

function studyTime() {
  try {
    const s = JSON.parse(sessionStorage.getItem(STUDY_KEY) || 'null');
    if (s && Number.isFinite(s.activeMs)) return s;
  } catch {
    // Unreadable: start again.
  }
  return { activeMs: 0 };
}

function saveStudyTime(s) {
  try {
    sessionStorage.setItem(STUDY_KEY, JSON.stringify(s));
  } catch {
    // Ignore: the timer restarts with the page.
  }
}

const checkinsLastHour = () => Object.values(state.history).flat()
  .filter((h) => Date.now() - new Date(h.at).getTime() < 60 * 60_000).length;

/** The tips, most important first. Each returns null when it doesn't apply right now. */
const EMILE_RULES = [
  function takeABreak() {
    const minutes = Math.floor(studyTime().activeMs / 60_000);
    const checkins = checkinsLastHour();
    if (minutes < BREAK_AFTER_MIN && checkins < BREAK_CHECKINS) return null;
    return {
      id: 'break',
      once: false,
      text: () => (checkins >= BREAK_CHECKINS ? t('emileBreakCheckins', checkins) : t('emileBreakTime', minutes)),
      button: () => t('emileBreakOk'),
      onShow: () => saveStudyTime({ activeMs: 0 })
    };
  },

  function takeACheckin() {
    const exam = state.exams.find((e) => e.daysLeft >= 0);
    if (!exam || state.page === 'exam') return null;
    const last = (state.history[exam.courseId] ?? []).at(-1);
    const daysSince = last ? (Date.now() - new Date(last.at).getTime()) / 86_400_000 : Infinity;
    // Never tested: suggest it. Tested before: suggest checking again a week later, once the exam is near.
    if (last && (daysSince < 7 || exam.daysLeft > 30)) return null;
    return {
      id: `checkin:${exam.courseId}`,
      text: () => (last
        ? t('emileCheckinAgain', pick(exam), daysLeftLabel(exam.daysLeft), fmtWhen(last.at))
        : t('emileCheckin', pick(exam), daysLeftLabel(exam.daysLeft), exam.reason === 'resit')),
      button: () => t('emileCheckinGo'),
      attrs: { 'data-goto': 'exam', 'data-exam': exam.courseId }
    };
  },

  function owedNotInPlan() {
    if (!state.plan || !state.courses.length) return null;
    const owed = state.courses.find((c) => c.owed && c.level === 'core' && c.eligible && !inPlan(c.id));
    if (!owed) return null;
    return {
      id: `owed:${owed.id}`,
      text: () => t('emileOwed', pick(owed), t('termAcc', state.profile.planningTerm)),
      button: () => t('emileOwedGo'),
      attrs: { 'data-add': owed.id }
    };
  },

  function lookAtThePlan() {
    if (emile.visitedPlanner || state.page === 'planner' || !state.plan?.length) return null;
    const starts = state.profile.planningStarts;
    return {
      id: 'plan',
      text: () => t('emilePlan', state.profile.planningTerm, starts && fmtDate(starts, { day: 'numeric', month: 'long' })),
      button: () => t('emilePlanGo'),
      attrs: { 'data-goto': 'planner' }
    };
  }
];

/** True when a tip would interrupt something: a check-in in progress, an open course, a menu. */
function emileBusy() {
  return state.examView === 'question' || Boolean(state.modalCourse)
    || !$('#notif-panel').hidden || !$('#student-panel').hidden;
}

function emileTick() {
  if (!state.profile) return;
  const study = studyTime();
  if (document.visibilityState === 'visible' && Date.now() - emile.lastInput < IDLE_AFTER_MS) {
    study.activeMs += EMILE_TICK_MS;
    saveStudyTime(study);
  }
  if (emile.current || Date.now() < emile.readyAt || emileBusy()) return;
  const memory = emileMemory();
  if (memory.quiet || Date.now() - memory.lastAt < EMILE_GAP_MS) return;
  const shown = memory.shown[state.studentId] ?? [];
  const tip = EMILE_RULES.map((rule) => rule()).find((r) => r && (r.once === false || !shown.includes(r.id)));
  if (!tip) return;
  memory.shown[state.studentId] = [...new Set([...shown, tip.id])];
  memory.lastAt = Date.now();
  saveEmileMemory(memory);
  tip.onShow?.();
  showEmile(tip);
}

function renderEmile() {
  const tip = emile.current;
  if (!tip) return;
  $('#emile-text').textContent = tip.text();
  const go = $('#emile-go');
  for (const name of ['data-goto', 'data-exam', 'data-add']) go.removeAttribute(name);
  for (const [name, value] of Object.entries(tip.attrs ?? {})) go.setAttribute(name, value);
  go.textContent = tip.button();
}

function showEmile(tip) {
  emile.current = tip;
  renderEmile();
  const box = $('#emile-nudge');
  box.hidden = false;
  requestAnimationFrame(() => box.classList.add('show'));
  scheduleEmileHide();
}

function scheduleEmileHide() {
  clearTimeout(emile.hideTimer);
  emile.hideTimer = setTimeout(() => {
    // Keep it while the student is reading it or about to press a button.
    if ($('#emile-nudge').matches(':hover, :focus-within')) scheduleEmileHide();
    else hideEmile();
  }, EMILE_HIDE_AFTER_MS);
}

function hideEmile() {
  clearTimeout(emile.hideTimer);
  emile.current = null;
  const box = $('#emile-nudge');
  box.classList.remove('show');
  box.hidden = true;
}

// Any click, key or scroll counts as studying; going quiet for 2 minutes pauses the timer.
for (const type of ['pointerdown', 'keydown', 'scroll', 'wheel']) {
  window.addEventListener(type, () => { emile.lastInput = Date.now(); }, { passive: true, capture: true });
}

$('#emile-nudge').addEventListener('click', (e) => {
  if (e.target.closest('#emile-quiet')) {
    const memory = emileMemory();
    memory.quiet = true;
    saveEmileMemory(memory);
    toast(t('emileQuietToast'));
  }
  // The action button also carries data-goto / data-add, which app.js handles.
  if (e.target.closest('button')) hideEmile();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && emile.current) hideEmile();
});

document.addEventListener('unipilot:page', (e) => {
  if (e.detail === 'planner') {
    emile.visitedPlanner = true;
    sessionStorage.setItem('unipilot:visited-planner', '1');
  }
  // The tip pointed here: it has done its job.
  const goto = $('#emile-go').getAttribute('data-goto');
  if (emile.current && goto === e.detail) hideEmile();
});
document.addEventListener('unipilot:lang', renderEmile);
document.addEventListener('unipilot:student', () => {
  hideEmile();
  emile.readyAt = Date.now() + EMILE_FIRST_DELAY_MS;
});

setInterval(emileTick, EMILE_TICK_MS);
