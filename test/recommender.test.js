import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreCourse, rankCourses, gradeToScore } from '../src/recommender.js';

const course = (id, pathways, interests, basedOn) => ({ id, name: id, pathways, interests, basedOn });
const catalog = [
  course('sec', { security: 1, software: 0.3, data: 0.2 }, ['puzzles', 'systems'], [{ id: 'os', weight: 1 }]),
  course('web', { security: 0.3, software: 1, data: 0.3 }, ['building', 'people'], [{ id: 'oop', weight: 1 }]),
  course('ml', { security: 0.2, software: 0.4, data: 1 }, ['data', 'puzzles'], [{ id: 'stats', weight: 1 }])
];
const grades = new Map([
  ['os', { name: 'Operating Systems', grade: 9 }],
  ['oop', { name: 'OOP', grade: 6 }],
  ['stats', { name: 'Statistics', grade: 5 }]
]);

test('grades map 5 -> 0 and 10 -> 1, clamped', () => {
  assert.equal(gradeToScore(5), 0);
  assert.equal(gradeToScore(10), 1);
  assert.equal(gradeToScore(3), 0);
  assert.equal(gradeToScore(7.5), 0.5);
});

test('the chosen pathway puts its own courses first', () => {
  for (const [pathway, expected] of [['security', 'sec'], ['software', 'web'], ['data', 'ml']]) {
    const top = rankCourses(catalog, { pathway, interests: [], useGrades: false }, grades)[0];
    assert.equal(top.course.id, expected, `pathway ${pathway}`);
  }
});

test('interests change the ranking', () => {
  const prefs = { pathway: 'software', interests: ['data'], useGrades: false };
  const withData = rankCourses(catalog, prefs, grades).map((r) => r.course.id);
  const withPeople = rankCourses(catalog, { ...prefs, interests: ['people'] }, grades).map((r) => r.course.id);
  assert.ok(withData.indexOf('ml') < withPeople.indexOf('ml'));
});

test('turning grades off ignores grades', () => {
  const prefs = { pathway: 'security', interests: ['puzzles'], useGrades: false };
  const strong = scoreCourse(catalog[0], prefs, grades);
  const weak = scoreCourse(catalog[0], prefs, new Map([['os', { name: 'Operating Systems', grade: 5 }]]));
  assert.equal(strong.fit, weak.fit);
  assert.equal(strong.breakdown.grades, null);
});

test('better grades in related courses raise the fit', () => {
  const prefs = { pathway: 'security', interests: ['puzzles'], useGrades: true };
  const strong = scoreCourse(catalog[0], prefs, grades);
  const weak = scoreCourse(catalog[0], prefs, new Map([['os', { name: 'Operating Systems', grade: 5.5 }]]));
  assert.ok(strong.fit > weak.fit);
  assert.deepEqual(strong.evidence, [{ id: 'os', name: 'Operating Systems', grade: 9 }]);
});

test('fit stays within 0-100', () => {
  for (const c of catalog) {
    const { fit } = scoreCourse(c, { pathway: 'data', interests: ['puzzles', 'data'], useGrades: true }, grades);
    assert.ok(fit >= 0 && fit <= 100);
  }
});

test('courses with unmet prerequisites rank after the ones you can take', () => {
  const locked = { ...catalog[0], id: 'sec2', requires: ['networks'] };
  const ranked = rankCourses([locked, ...catalog.slice(1)], { pathway: 'security', interests: ['puzzles'], useGrades: true }, grades);
  assert.equal(ranked.at(-1).course.id, 'sec2');
  assert.deepEqual(ranked.at(-1).score.unmet, ['networks']);
  assert.ok(ranked.at(-1).score.fit > ranked[0].score.fit, 'its fit is still the highest, it is just not available yet');
});

test('one passed prerequisite is enough; courses that open after this term rank before blocked ones', () => {
  const prefs = { pathway: 'security', interests: [], useGrades: false };
  const oneOf = { ...catalog[1], id: 'one-of', requires: ['networks', 'os'] };
  const pending = { ...catalog[0], id: 'pending', requires: ['networks'] };
  const blocked = { ...catalog[0], id: 'blocked', requires: ['compilers'] };
  const ranked = rankCourses([blocked, pending, oneOf], prefs, grades, new Set(['networks']));
  assert.deepEqual(ranked.map((r) => [r.course.id, r.score.met, r.score.pending]), [
    ['one-of', true, false], // passed os, one of the two
    ['pending', false, true], // networks is being taken now
    ['blocked', false, false]
  ]);
});
