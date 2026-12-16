// Starts the real request handler on a random port with a fake AI and
// checks the API, validation, rate limits and static file safety.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { loadData } from '../src/data.js';
import { loadStaticFiles, HttpError } from '../src/http.js';
import vm from 'node:vm';
import { createApp } from '../src/app.js';

const root = join(import.meta.dirname, '..');
const examBank = JSON.parse(readFileSync(join(root, 'data', 'exams.json'), 'utf8')).exams;
const answerKey = (id) => examBank.find((e) => e.courseId === id).questions.map((q) => q.correct);
// The key with the first n questions answered wrongly.
const missFirst = (id, n) => answerKey(id).map((a, i) => (i < n ? (a + 1) % 4 : a));
let server;
let base;
const aiCalls = [];

function fakeAi({ configured = true } = {}) {
  return {
    configured,
    isCached: () => false,
    async explainMatches(key, facts, lang) {
      if (!configured) throw new HttpError(503, 'off', { code: 'ai_unconfigured' });
      aiCalls.push({ key, facts, lang });
      return { summary: 'ok', courses: facts.matches.map((m) => ({ courseId: m.courseId, text: 'fits' })) };
    },
    async writeStudyPlan(key, facts, lang) {
      aiCalls.push({ key, facts, lang });
      return { summary: 'plan', steps: [{ when: 'Days 1–3', task: 'Revise TCP' }], encouragement: 'You can do it.' };
    }
  };
}

before(async () => {
  const handler = createApp({
    data: loadData(join(root, 'data')),
    ai: fakeAi(),
    staticFiles: loadStaticFiles(join(root, 'public')),
    limits: { aiPer10Min: 3 }
  });
  server = createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

const post = (path, body, headers = {}) =>
  fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

test('serves the front end with security headers and a favicon', async () => {
  const res = await fetch(base + '/');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await fetch(base + '/favicon.svg')).status, 200);
});

test('never serves files outside public/', async () => {
  for (const path of ['/../.env', '/%2e%2e/server.js', '/../package.json', '/.env', '/data/students/petros.json']) {
    const res = await fetch(base + path);
    assert.equal(res.status, 404, path);
  }
});

test('profile is computed from the transcript', async () => {
  const body = await (await fetch(base + '/api/profile')).json();
  const p = body.profile;
  assert.equal(p.id, 'petros');
  assert.equal(p.passedCourses, 24);
  assert.equal(p.passedEcts, 164);
  assert.equal(p.requiredEcts, 240);
  // Now is the winter term; the plan is for spring, which starts on 20 February.
  assert.deepEqual([p.currentTerm, p.planningTerm, p.planningStarts], ['Winter 2026–27', 'Spring 2027', '2027-02-20']);
  assert.equal(p.gpa, 6.63); // AUEB: plain average of course grades
  assert.deepEqual(p.owed.map((o) => [o.id, o.level, o.term]), [
    ['data-structures', 'core', 'winter'], ['algorithms', 'core', 'spring'],
    ['mathematics-1', 'core', 'winter']
  ]);
  // Probability was failed in September 2026 and passed in the December 2026 extra exams, so it is no longer owed.
  assert.deepEqual([p.degree.core.value, p.degree.core.required, p.degree.restricted.value], [17, 22, 4]);
  assert.deepEqual(p.degree.core.missing.map((m) => [m.id, m.status]), [
    ['mathematics-1', 'owed'], ['data-structures', 'owed'],
    ['computational-mathematics', 'not taken'], ['algorithms', 'owed'], ['theory-of-computation', 'not taken']
  ]);
  // Not taken yet, but compulsory and taught next term, so its check-in is offered.
  assert.deepEqual(body.exams.map((e) => [e.courseId, e.reason]), [['theory-of-computation', 'compulsory']]);
  assert.deepEqual(body.meta.rules.minRestricted, 4);
  assert.equal(Object.keys(body.meta.modules).length, 8);
});

test('each sample student gets their own profile and exams', async () => {
  const list = await (await fetch(base + '/api/students')).json();
  assert.deepEqual(list.students.map((s) => s.id), ['petros', 'eleni', 'markellos']);
  assert.equal(list.defaultStudent, 'petros');

  const eleni = await (await fetch(base + '/api/profile?student=eleni')).json();
  assert.equal(eleni.profile.owed[0].id, 'operating-systems');
  assert.equal(eleni.profile.degree.language.met, false);
  assert.deepEqual(eleni.exams.map((e) => [e.courseId, e.reason]), [['communication-networks', 'enrolled']]);

  // Markellos is taking his last two compulsory courses now and passed both courses that have a check-in.
  const markellos = await (await fetch(base + '/api/profile?student=markellos')).json();
  assert.deepEqual([markellos.profile.passedCourses, markellos.profile.passedEcts, markellos.profile.gpa], [25, 173, 6.54]);
  assert.deepEqual(markellos.exams, []);
  assert.deepEqual(markellos.profile.degree.core.missing.map((m) => [m.id, m.status]), [['mathematics-1', 'retaking'], ['computational-mathematics', 'in progress']]);
  assert.equal(markellos.profile.degree.language.met, true);

  for (const q of ['student=nobody', 'student=', 'student=petros&admin=1']) {
    assert.equal((await fetch(`${base}/api/profile?${q}`)).status, 400, q);
  }
});

const recs = async (query) => (await fetch(`${base}/api/recommendations?${query}`)).json();
const electivesOf = (body) => body.courses.filter((c) => c.level !== 'core' && c.eligible);

test('recommendations follow the chosen pathway', async () => {
  const sec = await recs('student=eleni&pathway=security&interests=&grades=0');
  const data = await recs('student=eleni&pathway=data&interests=&grades=0');
  // Module 8 is Cybersecurity, module 1 Data Science and Machine Learning.
  assert.ok(electivesOf(sec).slice(0, 3).every((c) => c.modules.some((m) => m.id === 8)));
  assert.ok(electivesOf(data).slice(0, 3).every((c) => c.modules.some((m) => m.id === 1)));
  assert.equal(sec.pathways[0].pathway, 'security');
  assert.ok(sec.courses.filter((c) => c.schedule).every((c) => typeof c.attendance.priority === 'number'));
});

test('only next term\'s courses the student still needs are suggested', async () => {
  const data = loadData(join(root, 'data'));
  const petros = data.students.get('petros');
  const body = await recs('student=petros&pathway=security&interests=&grades=1');
  assert.ok(body.courses.length > 10);
  for (const c of body.courses) {
    assert.ok(['spring', 'both'].includes(c.term), `${c.id} is not taught in Spring 2027`);
    assert.ok(!petros.grades.has(c.id), `${c.id} is already passed`);
    assert.ok(!petros.profile.enrolled.some((e) => e.id === c.id), `${c.id} is being taken now`);
  }
  // Algorithms is owed and taught in spring, so it is suggested and marked as owed;
  // Theory of Computation is compulsory but not attempted yet. Probability is passed now.
  const pick = (id) => body.courses.find((c) => c.id === id);
  assert.deepEqual(['level', 'owed', 'eligible'].map((k) => pick('algorithms')[k]), ['core', true, true]);
  assert.equal(pick('probability'), undefined);
  assert.deepEqual(['level', 'owed', 'eligible'].map((k) => pick('theory-of-computation')[k]), ['core', false, true]);
  // Mathematics I is owed too, but it is a winter course.
  assert.equal(pick('mathematics-1'), undefined);
});

test('prerequisites: one passed course is enough, and blocked courses come last', async () => {
  const eleni = await recs('student=eleni&pathway=data&interests=&grades=1');
  const groups = eleni.courses.map((c) => (c.eligible ? 0 : c.pending ? 1 : 2));
  assert.deepEqual(groups, [...groups].sort((a, b) => a - b));
  // Data Analysis needs Statistics in Informatics, which Eleni is taking now.
  const analysis = eleni.courses.find((c) => c.id === 'data-analysis');
  assert.deepEqual([analysis.eligible, analysis.pending], [false, true]);
  assert.deepEqual(analysis.requires.map((r) => [r.id, r.status]), [['statistics-in-informatics', 'in progress']]);

  // Markellos failed Statistics in Informatics, so Data Analysis stays closed.
  const markellos = await recs('student=markellos&pathway=data&interests=&grades=1');
  const blocked = markellos.courses.find((c) => c.id === 'data-analysis');
  assert.deepEqual([blocked.eligible, blocked.pending], [false, false]);
  // Numerical Linear Algebra needs Mathematics II or Computational Mathematics: Mathematics II is enough.
  const nla = markellos.courses.find((c) => c.id === 'numerical-linear-algebra');
  assert.deepEqual(nla.requires.map((r) => [r.id, r.status]), [['mathematics-2', 'passed'], ['computational-mathematics', 'in progress']]);
  assert.equal(nla.eligible, true);
});

test('the suggested plan follows the degree rules', async () => {
  // Petros: the owed spring compulsory course first, then the compulsory course not taken yet;
  // 4 restricted electives are done. The winter compulsory courses remain for later.
  const petros = await recs('student=petros&pathway=security&interests=&grades=1');
  assert.deepEqual(petros.plan.courses.slice(0, 2), [
    { id: 'algorithms', reason: 'owed' }, { id: 'theory-of-computation', reason: 'core' }
  ]);
  assert.ok(petros.plan.courses.slice(2).every((c) => c.reason === 'elective'));
  assert.deepEqual(petros.plan.afterPlan.coreStillNeeded.map((c) => c.id), ['mathematics-1', 'data-structures', 'computational-mathematics']);

  // Eleni: owes Operating Systems, still needs Distributed Systems and 3 restricted electives.
  const eleni = await recs('student=eleni&pathway=data&interests=data&grades=1');
  const reasons = eleni.plan.courses.map((c) => c.reason);
  assert.deepEqual(reasons.slice(0, 2), ['owed', 'core']);
  assert.deepEqual(eleni.plan.courses.slice(0, 2).map((c) => c.id), ['operating-systems', 'distributed-systems']);
  assert.ok(reasons.slice(2).every((r) => r === 'restricted'));
  assert.equal(eleni.plan.ects, 30);
  assert.equal(eleni.plan.afterPlan.restrictedStillNeeded, 1);

  // Markellos: nothing compulsory left for spring, and the courses he won't take again are never suggested.
  const markellos = await recs('student=markellos&pathway=data&interests=data&grades=1');
  assert.ok(markellos.courses.every((c) => !['machine-learning', 'web-applications'].includes(c.id)));
  assert.ok(markellos.plan.courses.every((c) => c.reason === 'elective'));
  assert.deepEqual([markellos.plan.afterPlan.ectsStillNeeded, markellos.plan.afterPlan.coreStillNeeded], [0, []]);

  for (const body of [petros, eleni, markellos, await recs('student=markellos&pathway=software&interests=building&grades=1')]) {
    const picked = body.plan.courses.map((p) => body.courses.find((c) => c.id === p.id));
    assert.ok(picked.every((c) => c.eligible && !c.noLectures));
    assert.ok(picked.length <= body.plan.advisedMaxCourses);
    assert.equal(picked.reduce((s, c) => s + c.ects, 0), body.plan.ects);
    assert.ok(body.plan.ects <= body.plan.maxEcts);
    for (const a of picked) for (const b of picked) {
      if (a !== b && a.schedule && b.schedule) assert.ok(a.schedule.day !== b.schedule.day || a.schedule.end <= b.schedule.start || b.schedule.end <= a.schedule.start, `${a.id} clashes with ${b.id}`);
    }
  }
});

test('rejects bad recommendation queries', async () => {
  for (const q of ['pathway=hacking', 'pathway=security&interests=evil', 'pathway=security&grades=yes', 'pathway=security&admin=1', 'pathway=security&student=nobody']) {
    assert.equal((await fetch(`${base}/api/recommendations?${q}`)).status, 400, q);
  }
});

test('check-in answers stay on the server until graded', async () => {
  const exam = await (await fetch(base + '/api/exams/communication-networks')).json();
  assert.equal(exam.questions.length, 12);
  assert.ok(exam.questions.every((q) => !('correct' in q) && !('explain' in q)));
  assert.deepEqual([...new Set(exam.questions.map((q) => q.difficulty))].sort(), ['easy', 'hard', 'medium']);

  const res = await post('/api/exams/communication-networks/check', { answers: answerKey('communication-networks') });
  const result = await res.json();
  assert.equal(result.correctCount, 12);
  assert.equal(result.readiness, 100);
  assert.ok(result.predictedGrade > 7);
  assert.equal(result.model.records, 160);
  assert.equal(result.topics.length, 6);
  assert.ok(result.topics.every((t) => t.read && t.total === 2));
  assert.equal(Object.values(result.byDifficulty).reduce((s, d) => s + d.total, 0), 12);
});

test('the second course has its own check-in and model', async () => {
  const res = await post('/api/exams/theory-of-computation/check', { student: 'markellos', answers: missFirst('theory-of-computation', 4) });
  const result = await res.json();
  assert.equal(result.correctCount, 8);
  assert.equal(result.model.records, 140);
  assert.deepEqual(result.whatIf.map((w) => w.topicId).sort(), ['automata', 'cfg']);
});

test('validates check-in bodies strictly', async () => {
  const key = answerKey('communication-networks');
  const cases = [
    [{ answers: [0, 1] }, 400],
    [{ answers: [...key.slice(0, 11), 9] }, 400],
    [{ answers: ['0', ...key.slice(1)] }, 400],
    [{ answers: key, isAdmin: true }, 400],
    [{ answers: key, student: 'nobody' }, 400],
    [{ answers: key, student: ['petros'] }, 400],
    [{ answers: { $ne: null } }, 400],
    ['not json', 400]
  ];
  for (const [body, status] of cases) {
    assert.equal((await post('/api/exams/communication-networks/check', body)).status, status, JSON.stringify(body));
  }
  assert.equal((await post('/api/exams/nope/check', { answers: [] })).status, 404);
  const big = await post('/api/exams/communication-networks/check', JSON.stringify({ answers: [0], pad: 'A'.repeat(10_000) }));
  assert.equal(big.status, 413);
  const wrongType = await fetch(base + '/api/exams/communication-networks/check', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' });
  assert.equal(wrongType.status, 415);
});

test('AI routes build facts on the server and are rate limited per visitor', async () => {
  const res = await post('/api/ai/advisor', { pathway: 'security', interests: ['puzzles'], useGrades: true });
  assert.equal(res.status, 200);
  const { facts } = aiCalls.at(-1);
  assert.equal(facts.matches.length, 3);
  assert.ok(facts.matches.every((m) => m.type !== 'Compulsory'), 'matches are courses the student chooses');
  assert.ok(facts.matches.some((m) => m.relatedGrades.length > 0));
  assert.deepEqual([facts.degree.restrictedElectivesNeeded, facts.degree.ectsNeeded], [4, 240]);

  const plan = await post('/api/ai/study-plan/communication-networks', { answers: missFirst('communication-networks', 2) });
  assert.equal(plan.status, 200);
  const transport = aiCalls.at(-1).facts.checkin.topics.find((t) => t.topic === 'TCP & UDP');
  assert.equal(transport.questionsRight, '0/2');
  assert.match(transport.textbookSection, /Kurose/);

  const third = await post('/api/ai/advisor', { student: 'eleni', pathway: 'data', interests: [], useGrades: false });
  assert.equal(third.status, 200);
  assert.equal(aiCalls.at(-1).facts.student.firstName, 'Eleni');
  assert.match(aiCalls.at(-1).key, /^advisor:eleni:/);
  const fourth = await post('/api/ai/advisor', { pathway: 'software', interests: [], useGrades: false });
  assert.equal(fourth.status, 429);
  assert.ok(fourth.headers.get('retry-after'));
});

test("Emile's tips are served and every text exists in English and Greek", async () => {
  const res = await fetch(base + '/emile.js');
  assert.equal(res.status, 200);
  const code = await res.text();
  const html = await (await fetch(base + '/')).text();
  assert.ok(html.indexOf('src="emile.js"') > html.indexOf('src="app.js"'), 'emile.js loads after app.js');
  const sandbox = {};
  vm.runInNewContext(`${await (await fetch(base + '/i18n.js')).text()}; this.I18N = I18N;`, sandbox);
  const keys = [...new Set([...code.matchAll(/\bt\('(emile\w+)'/g), ...html.matchAll(/"(emile\w+)"/g)].map((m) => m[1]))];
  assert.ok(keys.length >= 10, `found ${keys.length} keys`);
  for (const key of keys) for (const lang of ['en', 'el']) assert.ok(sandbox.I18N[lang][key], `${lang}.${key}`);
});

test('every response carries Greek text next to the English', async () => {
  const js = await fetch(base + '/i18n.js');
  assert.equal(js.status, 200);
  assert.match(js.headers.get('content-type'), /javascript/);

  const { profile, exams, meta } = await (await fetch(base + '/api/profile?student=eleni')).json();
  assert.deepEqual([profile.nameEl, profile.firstNameEl, profile.initialsEl], ['Ελένη Μ.', 'Ελένη', 'ΕΜ']);
  assert.equal(meta.el.pathways.data, 'Δεδομένα & ΤΝ');
  assert.ok(profile.owed.every((o) => /[\u0370-\u03ff]/.test(o.nameEl)), 'owed courses have Greek names');
  assert.ok(exams.every((e) => e.nameEl && e.iconEl));

  const { courses, pathways } = await (await fetch(base + '/api/recommendations?pathway=data&interests=data&grades=1')).json();
  assert.ok(pathways.every((p) => p.labelEl));
  for (const c of courses) {
    assert.ok(c.nameEl && c.iconEl, c.id);
    assert.equal(c.skillsEl.length, c.skills.length, c.id);
    if (c.description) assert.ok(c.descriptionEl, c.id);
    assert.ok(c.modules.every((m) => m.nameEl), c.id);
    assert.ok(c.matchedInterests.every((i) => i in meta.interests), 'interests are ids');
  }

  const exam = await (await fetch(base + '/api/exams/communication-networks')).json();
  for (const q of exam.questions) {
    assert.ok(q.promptEl && q.topicEl);
    assert.equal(q.optionsEl.length, q.options.length);
    assert.equal(q.correct, undefined);
  }
  const result = await (await post('/api/exams/communication-networks/check', { answers: missFirst('communication-networks', 2) })).json();
  assert.ok(['ready', 'almost-ready', 'not-ready-yet'].includes(result.levelKey));
  assert.ok(result.questions.every((q) => q.promptEl && q.explainEl && q.topicEl));
  assert.ok(result.topics.every((tp) => tp.nameEl && tp.readEl));
  assert.ok(result.whatIf.every((w) => w.topicEl));
  assert.ok(result.tips.every((tip) => tip.textEl && tip.whoEl));
});

test('the AI writes in the chosen language from Greek facts', async () => {
  const data = loadData(join(root, 'data'));
  const other = createServer(createApp({ data, ai: fakeAi(), staticFiles: new Map() }));
  await new Promise((resolve) => other.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${other.address().port}`;
  const send = (path, body) => fetch(url + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  try {
    assert.equal((await send('/api/ai/advisor', { student: 'eleni', pathway: 'data', interests: [], useGrades: true, lang: 'fr' })).status, 400);
    assert.equal((await send('/api/ai/advisor', { student: 'eleni', pathway: 'data', interests: [], useGrades: true, lang: ['el'] })).status, 400);

    assert.equal((await send('/api/ai/advisor', { student: 'eleni', pathway: 'data', interests: ['data'], useGrades: true, lang: 'el' })).status, 200);
    let call = aiCalls.at(-1);
    assert.equal(call.lang, 'el');
    assert.match(call.key, /^advisor:eleni:.*:el$/);
    assert.equal(call.facts.student.firstName, 'Ελένη');
    assert.equal(call.facts.preferences.pathway, 'Δεδομένα & ΤΝ');
    assert.deepEqual(call.facts.preferences.interests, ['Εργασία με δεδομένα']);
    for (const m of call.facts.matches) assert.equal(m.name, data.catalog.byId.get(m.courseId).nameEl);

    assert.equal((await send('/api/ai/study-plan/communication-networks', { student: 'eleni', answers: missFirst('communication-networks', 2), lang: 'el' })).status, 200);
    call = aiCalls.at(-1);
    assert.equal(call.lang, 'el');
    assert.match(call.key, /:el$/);
    assert.equal(call.facts.exam.course, data.catalog.byId.get('communication-networks').nameEl);
    assert.ok(['ready', 'almost-ready', 'not-ready-yet'].includes(call.facts.checkin.level));
    const greekTopics = examBank.find((e) => e.courseId === 'communication-networks').topics.map((tp) => tp.nameEl);
    assert.deepEqual(call.facts.checkin.topics.map((tp) => tp.topic).sort(), [...greekTopics].sort());

    // English stays the default when no language is sent.
    assert.equal((await send('/api/ai/advisor', { student: 'eleni', pathway: 'data', interests: [], useGrades: true })).status, 200);
    assert.equal(aiCalls.at(-1).lang, 'en');
    assert.match(aiCalls.at(-1).key, /:en$/);
  } finally {
    other.close();
  }
});

test('rejects unknown methods and routes', async () => {
  assert.equal((await post('/api/profile', {})).status, 405);
  assert.equal((await fetch(base + '/api/nothing')).status, 404);
  assert.equal((await fetch(base + '/', { method: 'DELETE' })).status, 405);
});

test('the planner never suggests a course twice, even if the catalogue lists it twice', async () => {
  const data = loadData(join(root, 'data'));
  const petros = data.students.get('petros');
  const spring = data.catalog.courses.find((c) => c.term === 'spring' && c.level === 'elective');
  const passedId = [...petros.grades.keys()].find((id) => data.catalog.byId.get(id)?.term === 'spring');
  data.catalog.courses.push({ ...spring, id: passedId });
  const other = createServer(createApp({ data, ai: fakeAi({ configured: false }), staticFiles: new Map() }));
  await new Promise((resolve) => other.listen(0, '127.0.0.1', resolve));
  try {
    const body = await (await fetch(`http://127.0.0.1:${other.address().port}/api/recommendations?pathway=data&interests=&grades=1`)).json();
    const ids = body.courses.map((c) => c.id);
    assert.ok(!ids.includes(passedId), passedId);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(new Set(body.plan.courses.map((c) => c.id)).size, body.plan.courses.length);
  } finally {
    other.close();
  }
});
