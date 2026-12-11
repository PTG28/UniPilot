// Starts the real request handler on a random port with a fake AI and
// checks the API, validation, rate limits and static file safety.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { loadData } from '../src/data.js';
import { loadStaticFiles, HttpError } from '../src/http.js';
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
    async explainMatches(key, facts) {
      if (!configured) throw new HttpError(503, 'off', { code: 'ai_unconfigured' });
      aiCalls.push({ key, facts });
      return { summary: 'ok', courses: facts.matches.map((m) => ({ courseId: m.courseId, text: 'fits' })) };
    },
    async writeStudyPlan(key, facts) {
      aiCalls.push({ key, facts });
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
  assert.equal(body.profile.id, 'petros');
  assert.equal(body.profile.passedCourses, 28);
  assert.equal(body.profile.passedEcts, 168);
  assert.equal(body.profile.owed[0].id, 'theory-of-computation');
  assert.deepEqual(body.exams.map((e) => [e.courseId, e.reason]), [['networks', 'enrolled'], ['theory-of-computation', 'resit']]);
});

test('each sample student gets their own profile and exams', async () => {
  const list = await (await fetch(base + '/api/students')).json();
  assert.deepEqual(list.students.map((s) => s.id), ['petros', 'eleni', 'dimitris']);
  assert.equal(list.defaultStudent, 'petros');

  const eleni = await (await fetch(base + '/api/profile?student=eleni')).json();
  assert.equal(eleni.profile.owed[0].id, 'operating-systems');
  assert.deepEqual(eleni.exams.map((e) => e.courseId), ['networks']);

  const dimitris = await (await fetch(base + '/api/profile?student=dimitris')).json();
  assert.deepEqual(dimitris.exams.map((e) => [e.courseId, e.reason]), [['networks', 'resit'], ['theory-of-computation', 'enrolled']]);

  for (const q of ['student=nobody', 'student=', 'student=petros&admin=1']) {
    assert.equal((await fetch(`${base}/api/profile?${q}`)).status, 400, q);
  }
});

test('recommendations follow the chosen pathway', async () => {
  const sec = await (await fetch(base + '/api/recommendations?pathway=security&interests=puzzles,systems&grades=1')).json();
  const data = await (await fetch(base + '/api/recommendations?pathway=data&interests=data&grades=1')).json();
  assert.equal(sec.courses[0].path, 'security');
  assert.equal(data.courses[0].path, 'data');
  assert.equal(sec.courses.length, 10);
  assert.ok(sec.courses.every((c) => typeof c.attendance.priority === 'number'));
});

test('courses with unmet prerequisites are ranked after the ones you can take', async () => {
  const body = await (await fetch(base + '/api/recommendations?student=eleni&pathway=security&interests=puzzles,systems&grades=1')).json();
  const firstBlocked = body.courses.findIndex((c) => !c.eligible);
  assert.ok(firstBlocked > 0);
  assert.ok(body.courses.slice(firstBlocked).every((c) => !c.eligible));
  const cyber = body.courses.find((c) => c.id === 'cybersecurity');
  assert.equal(cyber.eligible, false);
  assert.deepEqual(cyber.requires, [{ id: 'operating-systems', name: 'Operating Systems', status: 'not passed yet' }]);
});

test('rejects bad recommendation queries', async () => {
  for (const q of ['pathway=hacking', 'pathway=security&interests=evil', 'pathway=security&grades=yes', 'pathway=security&admin=1', 'pathway=security&student=nobody']) {
    assert.equal((await fetch(`${base}/api/recommendations?${q}`)).status, 400, q);
  }
});

test('check-in answers stay on the server until graded', async () => {
  const exam = await (await fetch(base + '/api/exams/networks')).json();
  assert.equal(exam.questions.length, 12);
  assert.ok(exam.questions.every((q) => !('correct' in q) && !('explain' in q)));
  assert.deepEqual([...new Set(exam.questions.map((q) => q.difficulty))].sort(), ['easy', 'hard', 'medium']);

  const res = await post('/api/exams/networks/check', { answers: answerKey('networks') });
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
  const res = await post('/api/exams/theory-of-computation/check', { student: 'dimitris', answers: missFirst('theory-of-computation', 4) });
  const result = await res.json();
  assert.equal(result.correctCount, 8);
  assert.equal(result.model.records, 140);
  assert.deepEqual(result.whatIf.map((w) => w.topicId).sort(), ['automata', 'cfg']);
});

test('validates check-in bodies strictly', async () => {
  const key = answerKey('networks');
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
    assert.equal((await post('/api/exams/networks/check', body)).status, status, JSON.stringify(body));
  }
  assert.equal((await post('/api/exams/nope/check', { answers: [] })).status, 404);
  const big = await post('/api/exams/networks/check', JSON.stringify({ answers: [0], pad: 'A'.repeat(10_000) }));
  assert.equal(big.status, 413);
  const wrongType = await fetch(base + '/api/exams/networks/check', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' });
  assert.equal(wrongType.status, 415);
});

test('AI routes build facts on the server and are rate limited per visitor', async () => {
  const res = await post('/api/ai/advisor', { pathway: 'security', interests: ['puzzles'], useGrades: true });
  assert.equal(res.status, 200);
  const { facts } = aiCalls.at(-1);
  assert.equal(facts.matches.length, 3);
  assert.ok(facts.matches[0].relatedGrades.length > 0);

  const plan = await post('/api/ai/study-plan/networks', { answers: missFirst('networks', 2) });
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

test('rejects unknown methods and routes', async () => {
  assert.equal((await post('/api/profile', {})).status, 405);
  assert.equal((await fetch(base + '/api/nothing')).status, 404);
  assert.equal((await fetch(base + '/', { method: 'DELETE' })).status, 405);
});

test('never suggests a course the student has passed, is taking or still owes', async () => {
  const data = loadData(join(root, 'data'));
  const petros = data.students.get('petros');
  const passedId = [...petros.grades.keys()][0];
  const template = data.catalog.courses[0];
  data.catalog.courses.push(
    { ...template, id: passedId },
    { ...template, id: petros.profile.enrolled[0].id },
    { ...template, id: petros.profile.owed[0].id }
  );
  const other = createServer(createApp({ data, ai: fakeAi({ configured: false }), staticFiles: new Map() }));
  await new Promise((resolve) => other.listen(0, '127.0.0.1', resolve));
  try {
    const res = await fetch(`http://127.0.0.1:${other.address().port}/api/recommendations?pathway=security&interests=&grades=1`);
    const ids = (await res.json()).courses.map((c) => c.id);
    assert.equal(ids.length, 10);
    for (const id of [passedId, petros.profile.enrolled[0].id, petros.profile.owed[0].id]) assert.ok(!ids.includes(id), id);
  } finally {
    other.close();
  }
});
