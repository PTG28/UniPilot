// Loads the JSON data files once at start-up: the course catalogue (with the
// degree rules) and the sample students, whose statistics (GPA, degree
// progress, per-term GPA, courses still owed) are derived from their
// transcript, so nothing on the dashboard is hard-coded.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { degreeProgress, seasonOf, termOf } from './degree.js';

const round2 = (x) => Math.round(x * 100) / 100;
const mean = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

const SMALL_WORDS = new Set(['and', 'of', 'in', 'the', 'to', 'on', 'via', 'with',
  'και', 'της', 'του', 'των', 'τη', 'την', 'στη', 'στην', 'στον', 'στο', 'με', 'σε', 'για', 'από', 'μέσω']);
const MODULE_TONES = { 1: 'amber', 2: 'teal', 3: 'blue', 4: 'indigo', 5: 'teal', 6: 'blue', 7: 'amber', 8: 'violet' };

/** Two-letter badge from the course name: "Machine Learning" -> "ML", "Μηχανική Μάθηση" -> "ΜΜ". */
function iconFor(name) {
  const words = name.replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter((w) => w && !SMALL_WORDS.has(w.toLowerCase()));
  const letters = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2);
  // Greek capitals are written without accents.
  return letters.normalize('NFD').replace(/\u0301/g, '').toUpperCase().normalize('NFC');
}

/** Adds what the app derives from the guide's fields: term, pathway weights, badge, colour. */
export function prepareCatalog(raw) {
  const courses = raw.courses.map((c) => {
    const pathways = Object.fromEntries(Object.entries(raw.pathwayModules).map(([p, weights]) =>
      [p, Math.max(0, ...c.modules.map((m) => weights[m] ?? 0))]));
    return {
      ...c,
      term: termOf(c),
      pathways,
      interests: c.interests ?? [],
      skills: c.skills ?? [],
      description: c.description ?? '',
      descriptionEl: c.descriptionEl ?? c.description ?? '',
      skillsEl: (c.skills ?? []).map((s) => raw.el?.skills?.[s] ?? s),
      basedOn: (c.basedOn ?? c.requires).map((id) => ({ id, weight: c.basedOn ? 1 : 2 })),
      noLectures: Boolean(c.noLectures),
      icon: iconFor(c.name),
      iconEl: iconFor(c.nameEl ?? c.name),
      tone: c.level === 'core' ? 'indigo' : MODULE_TONES[c.modules[0]] ?? 'blue'
    };
  });
  return { ...raw, courses, byId: new Map(courses.map((c) => [c.id, c])) };
}

export function computeProfile(student, catalog) {
  const attempts = student.terms.flatMap((t) => t.courses.map((c) => ({ ...c, term: t.name })));
  const passed = attempts.filter((c) => c.status === 'passed');
  const passedIds = new Set(passed.map((c) => c.id));

  // Courses with only failed attempts are still owed.
  const owed = [];
  for (const c of attempts) {
    if (c.status === 'failed' && !passedIds.has(c.id) && !owed.some((o) => o.id === c.id)) {
      const tries = attempts.filter((a) => a.id === c.id);
      const course = catalog.byId.get(c.id);
      owed.push({ id: c.id, name: c.name, nameEl: course?.nameEl ?? c.nameEl ?? c.name, attempts: tries.length, lastGrade: tries.at(-1).grade, level: course?.level ?? null, term: course ? termOf(course) : null });
    }
  }

  // The guide's GPA is the plain average of passed courses' grades (not weighted by ECTS).
  // Per regular term; resit passes count toward the term they were sat in.
  const termGpas = student.terms
    .map((t) => ({ term: t.name, resit: Boolean(t.resit), gpa: mean(t.courses.filter((c) => c.status === 'passed').map((c) => c.grade)) }))
    .filter((t) => !t.resit && t.gpa !== null)
    .map((t) => ({ term: t.term, gpa: round2(t.gpa) }));

  // "Last year" = the two most recent terms with passed courses vs everything before.
  const recentTerms = new Set(student.terms.filter((t) => !t.resit).slice(-2).map((t) => t.name));
  const recent = passed.filter((c) => recentTerms.has(c.term)).map((c) => c.grade);
  const earlier = passed.filter((c) => !recentTerms.has(c.term)).map((c) => c.grade);

  const degree = degreeProgress(catalog, {
    passedCourses: passed.map(({ id, ects }) => ({ id, ects })),
    enrolled: student.enrolled,
    owedIds: new Set(owed.map((o) => o.id)),
    language: student.languageRequirement
  });

  return {
    id: student.id,
    name: student.name,
    firstName: student.firstName,
    initials: student.initials,
    nameEl: student.nameEl ?? student.name,
    firstNameEl: student.firstNameEl ?? student.firstName,
    // Greek greets people in the vocative: "Καλημέρα, Πέτρο".
    vocativeEl: student.vocativeEl ?? student.firstNameEl ?? student.firstName,
    initialsEl: student.initialsEl ?? student.initials,
    department: student.department,
    year: student.year,
    yearOfStudy: student.yearOfStudy,
    about: student.about,
    aboutEl: student.aboutEl ?? student.about,
    source: student.source,
    syncedAt: student.syncedAt,
    currentTerm: student.currentTerm,
    planningTerm: student.planningTerm,
    planningSeason: seasonOf(student.planningTerm),
    // When next term's lectures start (from the calendar in courses.json), or null.
    planningStarts: /^\d{4}-\d{2}-\d{2}$/.test(catalog.calendar?.[student.planningTerm] ?? '') ? catalog.calendar[student.planningTerm] : null,
    gpa: round2(mean(passed.map((c) => c.grade))),
    // Sum of passed grades: lets the planner work out a what-if GPA.
    gradeSum: round2(passed.reduce((s, c) => s + c.grade, 0)),
    gpaChange: recent.length && earlier.length ? round2(mean(recent) - mean(earlier)) : null,
    passedCourses: passed.length,
    passedEcts: degree.totalEcts.value,
    requiredEcts: degree.rules.totalEcts,
    progress: Math.min(100, Math.round((degree.totalEcts.value / degree.rules.totalEcts) * 100)),
    degree,
    termGpas,
    owed,
    // Courses the student has said they won't take (again): never suggested.
    notRetaking: (student.notRetaking ?? []).filter((id) => typeof id === 'string' && catalog.byId.has(id)),
    // Greek names come from the catalogue; a course from another department carries its own.
    enrolled: student.enrolled.map((e) => ({ ...e, nameEl: catalog.byId.get(e.id)?.nameEl ?? e.nameEl ?? e.name })),
    strongest: [...passed].sort((a, b) => b.grade - a.grade).slice(0, 3)
      .map(({ id, name, grade }) => ({ id, name, nameEl: catalog.byId.get(id)?.nameEl ?? name, grade }))
  };
}

/** Map courseId -> { name, grade } using the best passing grade. */
function passedGrades(student) {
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

function loadStudent(student, catalog) {
  const grades = passedGrades(student);
  const profile = computeProfile(student, catalog);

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
  const catalog = prepareCatalog(read('courses.json'));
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
    students: new Map(students.map((s) => [s.id, loadStudent(s, catalog)])),
    defaultStudentId: students[0].id
  };
}
