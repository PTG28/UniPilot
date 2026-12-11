// Degree rules of the AUEB Computer Science programme: prerequisites (one of
// the listed courses is enough), the term a course is taught in, progress
// toward the degree and the rule-aware plan for next term.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { prepareCatalog } from '../src/data.js';
import { seasonOf, termOf, offeredIn, prerequisiteStatus, degreeProgress, suggestPlan, STANDARD_LOAD } from '../src/degree.js';

const root = join(import.meta.dirname, '..');
const real = prepareCatalog(JSON.parse(readFileSync(join(root, 'data', 'courses.json'), 'utf8')));

const RULES = { coreCourses: 2, minRestricted: 2, minElectiveEcts: 12, totalEcts: 40, maxFreeElectiveEcts: 6, maxEctsByYear: { 1: 38, 2: 46, 3: 54, 4: 60 }, advisedMaxCourses: 6, moduleCourses: 5 };
const course = (id, level, semester, ects, extra = {}) => ({ id, name: id, level, semester, ects, modules: [1], requires: [], ...extra });
const small = prepareCatalog({
  programme: { rules: RULES },
  modules: { 1: 'Module one' },
  pathwayModules: { data: { 1: 1 } },
  courses: [
    course('core-a', 'core', 1, 6),
    course('core-b', 'core', 2, 6),
    course('res-a', 'restricted', 6, 6),
    course('res-b', 'restricted', 6, 6, { requires: ['core-a', 'core-b'] }),
    course('ele-a', 'elective', 8, 6),
    course('ele-b', 'elective', 8, 6),
    course('thesis', 'elective', [7, 8], 6, { noLectures: true })
  ]
});
const passed = (...ids) => ids.map((id) => ({ id, ects: 6 }));

test('the real catalogue matches the study guide', () => {
  const by = (level) => real.courses.filter((c) => c.level === level);
  assert.equal(by('core').length, 22);
  assert.equal(by('restricted').length, 10);
  assert.equal(by('core').reduce((s, c) => s + c.ects, 0), 152);
  for (const c of real.courses) {
    for (const id of c.requires) assert.ok(real.byId.has(id), `${c.id} requires unknown ${id}`);
    assert.ok([c.semester].flat().every((s) => Number.isInteger(s) && s >= 1 && s <= 8), c.id);
    assert.ok(c.modules.every((m) => real.modules[m]), c.id);
  }
  assert.deepEqual(real.byId.get('logic').requires, []);
  assert.ok(real.byId.get('machine-learning').requires.length > 1, 'needs one of several courses');
});

test('odd semesters are taught in winter, even ones in spring, 7-8 in both', () => {
  assert.equal(termOf({ semester: 5 }), 'winter');
  assert.equal(termOf({ semester: 6 }), 'spring');
  assert.equal(termOf({ semester: [7, 8] }), 'both');
  assert.equal(seasonOf('Spring 2027'), 'spring');
  assert.equal(seasonOf('Winter 2026–27'), 'winter');
  assert.ok(offeredIn({ semester: [7, 8] }, 'winter') && offeredIn({ semester: 8 }, 'spring'));
  assert.ok(!offeredIn({ semester: 7 }, 'spring'));
});

test('passing ONE of the listed prerequisites is enough', () => {
  const c = { requires: ['a', 'b', 'c'] };
  assert.equal(prerequisiteStatus(c, new Set(['b'])).met, true);
  assert.equal(prerequisiteStatus(c, new Set()).met, false);
  assert.equal(prerequisiteStatus({ requires: [] }, new Set()).met, true);
  const pending = prerequisiteStatus(c, new Set(), new Set(['c']));
  assert.deepEqual([pending.met, pending.pending], [false, true]);
  assert.deepEqual(pending.items.map((i) => i.status), ['not passed yet', 'not passed yet', 'in progress']);
});

test('degree progress counts each rule, now and after this term', () => {
  const p = degreeProgress(small, {
    passedCourses: [...passed('core-a', 'res-a', 'ele-a'), { id: 'other-dept-1', ects: 5 }, { id: 'other-dept-2', ects: 5 }],
    enrolled: passed('res-b'),
    owedIds: new Set(['core-b']),
    language: { met: true, how: 'English IV' }
  });
  assert.deepEqual([p.core.value, p.core.met], [1, false]);
  assert.deepEqual(p.core.missing.map((m) => [m.id, m.status]), [['core-b', 'owed']]);
  assert.deepEqual([p.restricted.value, p.restricted.afterTerm, p.restricted.met], [1, 2, false]);
  assert.deepEqual([p.electiveEcts.value, p.electiveEcts.afterTerm], [12, 18]);
  // 18 ECTS from the programme + free electives from other departments capped at 6.
  assert.deepEqual([p.totalEcts.value, p.totalEcts.afterTerm], [24, 30]);
  assert.deepEqual(p.freeEcts, { value: 10, counted: 6, cap: 6 });
  assert.equal(p.language.met, true);
  assert.equal(p.complete, false);
});

test('the plan puts owed compulsory courses first, then restricted electives', () => {
  const progress = degreeProgress(small, { passedCourses: passed('core-a'), owedIds: new Set(['core-b']) });
  const ranked = ['ele-a', 'res-a', 'core-b', 'ele-b', 'res-b'].map((id, i) => ({ course: small.byId.get(id), fit: 90 - i, met: true, owed: id === 'core-b' }));
  const plan = suggestPlan(progress, ranked, { yearOfStudy: 3, term: 'Spring 2027' });
  assert.deepEqual(plan.courses, [
    { id: 'core-b', reason: 'owed' },
    { id: 'res-a', reason: 'restricted' },
    { id: 'res-b', reason: 'restricted' },
    { id: 'ele-a', reason: 'elective' },
    { id: 'ele-b', reason: 'elective' }
  ]);
  assert.equal(plan.afterPlan.restrictedStillNeeded, 0);
  assert.equal(plan.maxEcts, 54);
});

test('the plan skips blocked, clashing and lecture-free courses and keeps to the limits', () => {
  const progress = degreeProgress(small, { passedCourses: passed('core-a', 'core-b') });
  const slot = { day: 'Mon', start: '09:00', end: '11:00' };
  const ranked = [
    { course: small.byId.get('thesis'), fit: 99, met: true },
    { course: small.byId.get('res-a'), fit: 95, met: false },
    { course: { ...small.byId.get('ele-a'), schedule: slot }, fit: 90, met: true },
    { course: { ...small.byId.get('ele-b'), schedule: slot }, fit: 80, met: true },
    { course: small.byId.get('res-b'), fit: 70, met: true }
  ];
  const plan = suggestPlan(progress, ranked, { yearOfStudy: 4, term: 'Spring 2027' });
  assert.deepEqual(plan.courses.map((c) => c.id), ['res-b', 'ele-a']);

  // A first-year student can register for at most 38 ECTS, and at most 6 courses are advised.
  const many = Array.from({ length: 10 }, (_, i) => ({ course: { ...small.byId.get('ele-a'), id: `e${i}`, ects: 7 }, fit: 50, met: true }));
  const capped = suggestPlan(degreeProgress({ ...small, programme: { rules: { ...RULES, totalEcts: 300, minElectiveEcts: 100 } } }, { passedCourses: [] }), many, { yearOfStudy: 1, term: 'Spring 2027' });
  assert.ok(capped.ects <= 38 && capped.courses.length <= 6);
  assert.equal(capped.targetEcts, STANDARD_LOAD);
});

test('the plan aims to finish the degree when what is left fits in one term', () => {
  // 36 ECTS left: more than a standard term, but within 6 courses and the 4th-year cap.
  const rules = { ...RULES, coreCourses: 0, minRestricted: 0, minElectiveEcts: 0, totalEcts: 36 };
  const catalog = { ...small, programme: { rules } };
  const ranked = Array.from({ length: 8 }, (_, i) => ({ course: { ...small.byId.get('ele-a'), id: `e${i}` }, fit: 50, met: true }));
  const plan = suggestPlan(degreeProgress(catalog, { passedCourses: [] }), ranked, { yearOfStudy: 4, term: 'Spring 2027' });
  assert.equal(plan.targetEcts, 36);
  assert.equal(plan.ects, 36);
  assert.equal(plan.afterPlan.ectsStillNeeded, 0);
});
