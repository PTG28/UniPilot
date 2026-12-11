import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solveLinearSystem, fitLinearRegression, normalCdf, buildExamModel, evaluateCheckin } from '../src/predictor.js';

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('solves a linear system', () => {
  const x = solveLinearSystem([[2, 1], [1, 3]], [5, 10]);
  close(x[0], 1);
  close(x[1], 3);
});

test('regression recovers exact coefficients', () => {
  const X = [];
  const y = [];
  for (let a = 0; a < 5; a++) for (let b = 0; b < 4; b++) {
    X.push([1, a, b]);
    y.push(2 + 3 * a - 0.5 * b);
  }
  const fit = fitLinearRegression(X, y);
  close(fit.beta[0], 2);
  close(fit.beta[1], 3);
  close(fit.beta[2], -0.5);
  close(fit.r2, 1);
});

test('normal CDF matches known values', () => {
  close(normalCdf(0), 0.5, 1e-7);
  close(normalCdf(1.96), 0.975, 1e-4);
  close(normalCdf(-1), 0.1587, 1e-4);
});

const history = [];
for (let i = 0; i < 40; i++) {
  const checkin = (i % 10) / 10;
  const gpa = 6 + (i % 4);
  const relatedAvg = 6 + ((i * 7) % 5);
  history.push({ checkin, gpa, relatedAvg, grade: -1 + 4 * checkin + 0.5 * gpa + 0.2 * relatedAvg + ((i % 3) - 1) * 0.3 });
}
const exam = {
  topics: [{ id: 'a', name: 'A', freq: 10 }, { id: 'b', name: 'B', freq: 5 }],
  questions: [
    { topic: 'a', prompt: 'qa', options: ['x', 'y'], correct: 0, explain: '' },
    { topic: 'b', prompt: 'qb', options: ['x', 'y'], correct: 1, explain: '' }
  ]
};
const student = { gpa: 7.5, relatedAvg: 8 };

test('more correct answers predict a higher grade and pass chance', () => {
  const model = buildExamModel(history);
  const none = evaluateCheckin(exam, [1, 0], student, model);
  const half = evaluateCheckin(exam, [0, 0], student, model);
  const all = evaluateCheckin(exam, [0, 1], student, model);
  assert.ok(none.predictedGrade < half.predictedGrade && half.predictedGrade < all.predictedGrade);
  assert.ok(none.passChance <= half.passChance && half.passChance <= all.passChance);
  assert.equal(all.readiness, 100);
  assert.equal(none.readiness, 0);
});

test('readiness weights topics by how often they appear in past papers', () => {
  const model = buildExamModel(history);
  const frequentRight = evaluateCheckin(exam, [0, 0], student, model);
  const rareRight = evaluateCheckin(exam, [1, 1], student, model);
  assert.equal(frequentRight.readiness, 67);
  assert.equal(rareRight.readiness, 33);
});

test('what-if lists missed topics with the grade gain of fixing them', () => {
  const model = buildExamModel(history);
  const result = evaluateCheckin(exam, [1, 0], student, model);
  assert.deepEqual(result.whatIf.map((w) => w.topicId), ['a', 'b']);
  assert.ok(result.whatIf[0].gain > result.whatIf[1].gain);
});

test('groups questions by topic and difficulty', () => {
  const model = buildExamModel(history);
  const twoPerTopic = {
    topics: [{ id: 'a', name: 'A', freq: 10, read: 'Chapter 1' }, { id: 'b', name: 'B', freq: 5, read: 'Chapter 2' }],
    questions: [
      { topic: 'a', difficulty: 'easy', prompt: 'a1', options: ['x', 'y'], correct: 0, explain: '' },
      { topic: 'a', difficulty: 'hard', prompt: 'a2', options: ['x', 'y'], correct: 1, explain: '' },
      { topic: 'b', difficulty: 'easy', prompt: 'b1', options: ['x', 'y'], correct: 0, explain: '' },
      { topic: 'b', difficulty: 'medium', prompt: 'b2', options: ['x', 'y'], correct: 0, explain: '' }
    ]
  };
  const r = evaluateCheckin(twoPerTopic, [0, 0, 0, 1], student, model);
  assert.deepEqual(r.topics.map((t) => [t.id, t.correct, t.total, t.read]), [['a', 1, 2, 'Chapter 1'], ['b', 1, 2, 'Chapter 2']]);
  assert.deepEqual(r.byDifficulty, { easy: { correct: 2, total: 2 }, medium: { correct: 0, total: 1 }, hard: { correct: 0, total: 1 } });
  // One what-if entry per weak topic, the more frequent topic first.
  assert.deepEqual(r.whatIf.map((w) => w.topicId), ['a', 'b']);
});
