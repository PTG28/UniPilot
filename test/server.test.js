// Starts the real request handler on a random port with a fake AI and
// checks the API, validation, rate limits and static file safety.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { loadData } from '../src/data.js';
import { loadStaticFiles, HttpError } from '../src/http.js';
import { createApp } from '../src/app.js';

const root = join(import.meta.dirname, '..');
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
  for (const path of ['/../.env', '/%2e%2e/server.js', '/../package.json', '/.env', '/data/student.json']) {
    const res = await fetch(base + path);
    assert.equal(res.status, 404, path);
  }
});

test('profile is computed from the transcript', async () => {
  const body = await (await fetch(base + '/api/profile')).json();
  assert.equal(body.profile.passedCourses, 28);
  assert.equal(body.profile.passedEcts, 168);
  assert.equal(body.profile.owed[0].id, 'theory-of-computation');
  assert.equal(body.exams[0].courseId, 'networks');
});

test('recommendations follow the chosen pathway', async () => {
  const sec = await (await fetch(base + '/api/recommendations?pathway=security&interests=puzzles,systems&grades=1')).json();
  const data = await (await fetch(base + '/api/recommendations?pathway=data&interests=data&grades=1')).json();
  assert.equal(sec.courses[0].path, 'security');
  assert.equal(data.courses[0].path, 'data');
  assert.equal(sec.courses.length, 10);
});

test('rejects bad recommendation queries', async () => {
  for (const q of ['pathway=hacking', 'pathway=security&interests=evil', 'pathway=security&grades=yes', 'pathway=security&admin=1']) {
    assert.equal((await fetch(`${base}/api/recommendations?${q}`)).status, 400, q);
  }
});

test('check-in answers stay on the server until graded', async () => {
  const exam = await (await fetch(base + '/api/exams/networks')).json();
  assert.equal(exam.questions.length, 6);
  assert.ok(exam.questions.every((q) => !('correct' in q) && !('explain' in q)));

  const res = await post('/api/exams/networks/check', { answers: [0, 1, 1, 1, 0, 2] });
  const result = await res.json();
  assert.equal(result.correctCount, 6);
  assert.equal(result.readiness, 100);
  assert.ok(result.predictedGrade > 7);
  assert.equal(result.model.records, 160);
});

test('validates check-in bodies strictly', async () => {
  const cases = [
    [{ answers: [0, 1] }, 400],
    [{ answers: [0, 1, 1, 1, 0, 9] }, 400],
    [{ answers: ['0', 1, 1, 1, 0, 2] }, 400],
    [{ answers: [0, 1, 1, 1, 0, 2], isAdmin: true }, 400],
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

  const plan = await post('/api/ai/study-plan/networks', { answers: [1, 0, 1, 1, 0, 2] });
  assert.equal(plan.status, 200);
  assert.deepEqual(aiCalls.at(-1).facts.checkin.topics.filter((t) => !t.answeredCorrectly).map((t) => t.topic), ['IP addressing & subnetting', 'TCP & UDP']);

  const third = await post('/api/ai/advisor', { pathway: 'data', interests: [], useGrades: false });
  assert.equal(third.status, 200);
  const fourth = await post('/api/ai/advisor', { pathway: 'software', interests: [], useGrades: false });
  assert.equal(fourth.status, 429);
  assert.ok(fourth.headers.get('retry-after'));
});

test('rejects unknown methods and routes', async () => {
  assert.equal((await post('/api/profile', {})).status, 405);
  assert.equal((await fetch(base + '/api/nothing')).status, 404);
  assert.equal((await fetch(base + '/', { method: 'DELETE' })).status, 405);
});
