// Loads the JSON data files once at start-up and derives each sample
// student's statistics (GPA, progress, per-term GPA, courses still owed) from
// their transcript, so nothing on the dashboard is hard-coded.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const round2 = (x) => Math.round(x * 100) / 100;

function weightedGpa(courses) {
  const ects = courses.reduce((s, c) => s + c.ects, 0);
  return ects ? courses.reduce((s, c) => s + c.grade * c.ects, 0) / ects : null;
}

export function computeProfile(student) {
  const attempts = student.terms.flatMap((t) => t.courses.map((c) => ({ ...c, term: t.name })));
  const passed = attempts.filter((c) => c.status === 'passed');
  const passedIds = new Set(passed.map((c) => c.id));

  // Courses with only failed attempts are still owed.
  const owed = [];
  for (const c of attempts) {
    if (c.status === 'failed' && !passedIds.has(c.id) && !owed.some((o) => o.id === c.id)) {
      const tries = attempts.filter((a) => a.id === c.id);
      owed.push({ id: c.id, name: c.name, attempts: tries.length, lastGrade: tries.at(-1).grade });
    }
  }

  // GPA per regular term; resit passes count toward the term they were sat in.
  const termGpas = student.terms
    .map((t) => ({ term: t.name, resit: Boolean(t.resit), gpa: weightedGpa(t.courses.filter((c) => c.status === 'passed')) }))
    .filter((t) => !t.resit && t.gpa !== null)
    .map((t) => ({ term: t.term, gpa: round2(t.gpa) }));

  // "Last year" = the two most recent terms with passed courses vs everything before.
  const recentTerms = new Set(student.terms.filter((t) => !t.resit).slice(-2).map((t) => t.name));
  const recent = passed.filter((c) => recentTerms.has(c.term));
  const earlier = passed.filter((c) => !recentTerms.has(c.term));

  const passedEcts = passed.reduce((s, c) => s + c.ects, 0);
  const gpa = weightedGpa(passed);

  return {
    id: student.id,
    name: student.name,
    firstName: student.firstName,
    initials: student.initials,
    department: student.department,
    year: student.year,
    about: student.about,
    source: student.source,
    syncedAt: student.syncedAt,
    currentTerm: student.currentTerm,
    planningTerm: student.planningTerm,
    gpa: round2(gpa),
    // Sum of grade x ECTS over passed courses: lets the planner work out a what-if GPA.
    gradePoints: round2(passed.reduce((s, c) => s + c.grade * c.ects, 0)),
    gpaChange: recent.length && earlier.length ? round2(weightedGpa(recent) - weightedGpa(earlier)) : null,
    passedCourses: passed.length,
    passedEcts,
    requiredEcts: student.requiredEcts,
    progress: Math.round((passedEcts / student.requiredEcts) * 100),
    termGpas,
    owed,
    enrolled: student.enrolled,
    strongest: [...passed].sort((a, b) => b.grade - a.grade).slice(0, 3).map(({ id, name, grade }) => ({ id, name, grade })),
    defaultPlan: student.defaultPlan
  };
}

/** Map courseId -> { name, grade } using the best passing grade. */
export function passedGrades(student) {
  const grades = new Map();
  for (const term of student.terms) {
    for (const c of term.courses) {
      if (c.status !== 'passed') continue;
      const prev = grades.get(c.id);
      if (!prev || c.grade > prev.grade) grades.set(c.id, { name: c.name, grade: c.grade });
    }
  }
  return grades;
}

function loadStudent(student) {
  const grades = passedGrades(student);
  const profile = computeProfile(student);

  // Features of this student that an exam model needs.
  const featuresFor = (exam) => {
    const related = exam.relatedCourses.filter((id) => grades.has(id)).map((id) => grades.get(id).grade);
    return {
      gpa: profile.gpa,
      relatedAvg: related.length ? related.reduce((s, g) => s + g, 0) / related.length : profile.gpa
    };
  };

  return { student, profile, grades, featuresFor };
}

export function loadData(dir) {
  const read = (file) => JSON.parse(readFileSync(join(dir, file), 'utf8'));
  const catalog = read('courses.json');
  const exams = read('exams.json').exams;
  const history = read('exam-history.json');

  // Every file in data/students/ is one sample student; "order" sets the list order.
  const students = readdirSync(join(dir, 'students'))
    .filter((f) => f.endsWith('.json'))
    .map((f) => read(join('students', f)))
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name));
  if (!students.length) throw new Error('No sample students in data/students/.');

  return {
    catalog,
    examsById: new Map(exams.map((e) => [e.courseId, e])),
    historyByCourse: new Map(Object.entries(history.courses)),
    students: new Map(students.map((s) => [s.id, loadStudent(s)])),
    defaultStudentId: students[0].id
  };
}
