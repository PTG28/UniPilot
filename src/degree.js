// Degree rules of the AUEB Computer Science programme (Undergraduate Studies
// Guide 2026–27, pages 24, 31 and 33) and the rule-aware plan for next term.
//
// Degree requirements (catalog.programme.rules):
//   - all 22 compulsory courses (level "core", blue in the guide)
//   - at least 4 restricted electives (level "restricted", orange)
//   - at least 64 ECTS from restricted electives and electives (orange + green)
//   - at least 240 ECTS in total; free electives from other departments count up to 24
//   - a C2 language certificate or "English IV"
// Prerequisites: a student must have passed ONE of the listed courses in an
// earlier semester. Registration: at most 38/46/54/60 ECTS a term in years
// 1/2/3/4+, and the department advises at most 6 courses a term.

/** "Spring 2027" -> "spring", "Winter 2026–27" -> "winter". */
export function seasonOf(termName) {
  return /spring/i.test(termName) ? 'spring' : 'winter';
}

/** Courses of odd semesters are taught in winter, even ones in spring; [7, 8] in both. */
export function termOf(course) {
  if (Array.isArray(course.semester)) return 'both';
  return course.semester % 2 === 1 ? 'winter' : 'spring';
}

export const offeredIn = (course, season) => termOf(course) === 'both' || termOf(course) === season;

/**
 * Prerequisite check: met when there are none or ONE of them is passed.
 * "pending" = not met yet, but one of them is being taken this term, so it
 * will be met if the student passes it.
 */
export function prerequisiteStatus(course, passed, inProgress = new Set()) {
  const requires = course.requires ?? [];
  const items = requires.map((id) => ({ id, status: passed.has(id) ? 'passed' : inProgress.has(id) ? 'in progress' : 'not passed yet' }));
  const met = requires.length === 0 || items.some((i) => i.status === 'passed');
  return { met, pending: !met && items.some((i) => i.status === 'in progress'), items };
}

/** How the ECTS of a set of courses count toward the degree. */
function tally(catalog, courses) {
  const byId = catalog.byId;
  const t = { core: new Set(), restricted: 0, electiveEcts: 0, freeEcts: 0, programmeEcts: 0, modules: {} };
  for (const c of courses) {
    const course = byId.get(c.id);
    if (!course) {
      t.freeEcts += c.ects; // a course from another department: free elective
      continue;
    }
    t.programmeEcts += c.ects;
    if (course.level === 'core') t.core.add(c.id);
    else {
      t.electiveEcts += c.ects;
      if (course.level === 'restricted') t.restricted += 1;
    }
    for (const m of course.modules) t.modules[m] = (t.modules[m] ?? 0) + 1;
  }
  return t;
}

const countedEcts = (t, rules) => t.programmeEcts + Math.min(t.freeEcts, rules.maxFreeElectiveEcts);

/**
 * Where the student stands on each degree requirement, now and once the
 * courses they are taking this term are passed.
 *
 * @param passedCourses  [{ id, ects }] passed courses, each once
 * @param enrolled       [{ id, ects }] courses taken this term
 * @param owedIds        Set of course ids failed and not passed yet
 */
export function degreeProgress(catalog, { passedCourses, enrolled = [], owedIds = new Set(), language = null }) {
  const rules = catalog.programme.rules;
  const now = tally(catalog, passedCourses);
  const enrolledNew = enrolled.filter((e) => !passedCourses.some((p) => p.id === e.id));
  const after = tally(catalog, [...passedCourses, ...enrolledNew]);
  const enrolledIds = new Set(enrolledNew.map((e) => e.id));

  const coreMissing = catalog.courses
    .filter((c) => c.level === 'core' && !now.core.has(c.id))
    .map((c) => ({
      id: c.id,
      name: c.name,
      nameEl: c.nameEl ?? c.name,
      ects: c.ects,
      term: termOf(c),
      status: enrolledIds.has(c.id) ? (owedIds.has(c.id) ? 'retaking' : 'in progress') : owedIds.has(c.id) ? 'owed' : 'not taken'
    }));

  const modules = Object.entries(catalog.modules)
    .map(([id, name]) => ({ id: Number(id), name, nameEl: catalog.el?.modules?.[id] ?? name, passed: now.modules[id] ?? 0, afterTerm: after.modules[id] ?? 0, needed: rules.moduleCourses }))
    .filter((m) => m.afterTerm > 0)
    .sort((a, b) => b.afterTerm - a.afterTerm || b.passed - a.passed || a.id - b.id);

  const req = (value, valueAfter, required) => ({ value, afterTerm: valueAfter, required, met: value >= required });
  const progress = {
    rules,
    core: { ...req(now.core.size, after.core.size, rules.coreCourses), missing: coreMissing },
    restricted: req(now.restricted, after.restricted, rules.minRestricted),
    electiveEcts: req(now.electiveEcts, after.electiveEcts, rules.minElectiveEcts),
    totalEcts: req(countedEcts(now, rules), countedEcts(after, rules), rules.totalEcts),
    freeEcts: { value: now.freeEcts, counted: Math.min(now.freeEcts, rules.maxFreeElectiveEcts), cap: rules.maxFreeElectiveEcts },
    language: { met: Boolean(language?.met), how: language?.how ?? null, howEl: language?.howEl ?? language?.how ?? null },
    modules
  };
  progress.complete = progress.core.met && progress.restricted.met && progress.electiveEcts.met && progress.totalEcts.met && progress.language.met;
  return progress;
}

/** What is still needed once this term's courses are passed. */
export function stillNeeded(progress) {
  const r = progress.rules;
  return {
    core: progress.core.missing.filter((m) => m.status === 'owed' || m.status === 'not taken'),
    restricted: Math.max(0, r.minRestricted - progress.restricted.afterTerm),
    electiveEcts: Math.max(0, r.minElectiveEcts - progress.electiveEcts.afterTerm),
    totalEcts: Math.max(0, r.totalEcts - progress.totalEcts.afterTerm)
  };
}

const clash = (a, b) => Boolean(a.schedule && b.schedule && a.schedule.day === b.schedule.day
  && a.schedule.start < b.schedule.end && b.schedule.start < a.schedule.end);

export const STANDARD_LOAD = 30;

/**
 * A plan for next term that follows the degree rules:
 *   1. compulsory courses the student owes, then compulsory courses not taken yet
 *   2. restricted electives while fewer than 4 are passed or being taken
 *   3. the best-fitting electives (restricted or not) until the target load
 * Only courses taught next term whose prerequisites are met, no timetable
 * clashes, no more than the advised number of courses or the yearly ECTS cap.
 * The target load is 30 ECTS, or what is left to graduate when that fits in
 * one term within the limits.
 *
 * @param ranked  [{ course, fit, met, owed }] next term's courses, best fit first
 */
export function suggestPlan(progress, ranked, { yearOfStudy, term }) {
  const r = progress.rules;
  const need = stillNeeded(progress);
  const maxEcts = r.maxEctsByYear[Math.min(4, Math.max(1, yearOfStudy))];
  const finishable = need.totalEcts > STANDARD_LOAD && need.totalEcts <= maxEcts && need.totalEcts / 6 <= r.advisedMaxCourses + 0.5;
  const target = need.totalEcts === 0 ? 0 : finishable ? need.totalEcts : Math.min(STANDARD_LOAD, need.totalEcts);

  const picked = [];
  let ects = 0;
  let restrictedLeft = need.restricted;
  let electiveLeft = need.electiveEcts;
  const fits = (c) => picked.length < r.advisedMaxCourses && ects + c.ects <= maxEcts && !picked.some((p) => clash(p.course, c));
  const take = (entry, reason) => {
    picked.push({ course: entry.course, reason, fit: entry.fit });
    ects += entry.course.ects;
    if (entry.course.level !== 'core') electiveLeft = Math.max(0, electiveLeft - entry.course.ects);
    if (entry.course.level === 'restricted') restrictedLeft = Math.max(0, restrictedLeft - 1);
  };

  const eligible = ranked.filter((x) => x.met && !x.course.noLectures);
  // 1. Compulsory courses: always first, owed ones before new ones.
  for (const reason of ['owed', 'core']) {
    for (const x of eligible) {
      if (x.course.level === 'core' && Boolean(x.owed) === (reason === 'owed') && fits(x.course)) take(x, reason);
    }
  }
  // 2. Restricted electives while the minimum isn't reached.
  for (const x of eligible) {
    if (restrictedLeft === 0 || ects >= target) break;
    if (x.course.level === 'restricted' && !picked.some((p) => p.course.id === x.course.id) && fits(x.course)) take(x, 'restricted');
  }
  // 3. Best-fitting electives up to the target load.
  for (const x of eligible) {
    if (ects >= target) break;
    if (x.course.level !== 'core' && !picked.some((p) => p.course.id === x.course.id) && fits(x.course)) take(x, 'elective');
  }

  return {
    term,
    targetEcts: target,
    maxEcts,
    advisedMaxCourses: r.advisedMaxCourses,
    ects,
    courses: picked.map((p) => ({ id: p.course.id, reason: p.reason })),
    afterPlan: {
      restrictedStillNeeded: restrictedLeft,
      electiveEctsStillNeeded: electiveLeft,
      ectsStillNeeded: Math.max(0, need.totalEcts - ects),
      coreStillNeeded: need.core.filter((m) => !picked.some((p) => p.course.id === m.id)).map((m) => ({ id: m.id, name: m.name, nameEl: m.nameEl, term: m.term }))
    }
  };
}
