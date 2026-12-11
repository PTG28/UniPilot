// Content-based course recommender.
//
// fit = weighted sum of three scores, each between 0 and 1:
//   pathway   - how central the course is to the career path the student picked
//   grades    - the student's grades in the completed courses this one builds on
//               (weighted average, mapped so 5/10 -> 0 and 10/10 -> 1)
//   interests - share of the student's chosen interests the course matches
// When the student turns grades off, the grade weight is moved to the others.
// Prerequisites follow the AUEB rule: passing ONE of the listed courses is
// enough. Courses the student can take now come first, then courses that open
// up if they pass a course they are taking this term, then the rest (their fit
// is still shown).

import { prerequisiteStatus } from './degree.js';

export const WEIGHTS = {
  withGrades: { pathway: 0.45, grades: 0.35, interests: 0.2 },
  withoutGrades: { pathway: 0.6, grades: 0, interests: 0.4 }
};

const pct = (x) => Math.round(x * 100);

export function gradeToScore(grade) {
  return Math.min(1, Math.max(0, (grade - 5) / 5));
}

/**
 * @param course      catalog entry
 * @param prefs       { pathway, interests: string[], useGrades: boolean }
 * @param grades      Map courseId -> { name, grade } of passed courses
 * @param inProgress  Set of course ids the student is taking this term
 */
export function scoreCourse(course, prefs, grades, inProgress = new Set()) {
  const pathwayScore = course.pathways[prefs.pathway] ?? 0;

  const matchedInterests = course.interests.filter((i) => prefs.interests.includes(i));
  const interestScore = prefs.interests.length === 0
    ? 0.5
    : course.interests.length === 0 ? 0 : matchedInterests.length / Math.min(prefs.interests.length, course.interests.length);

  const evidence = course.basedOn
    .filter((b) => grades.has(b.id))
    .map((b) => ({ id: b.id, name: grades.get(b.id).name, grade: grades.get(b.id).grade, weight: b.weight }));
  const totalWeight = evidence.reduce((sum, e) => sum + e.weight, 0);
  const gradeScore = totalWeight
    ? evidence.reduce((sum, e) => sum + e.weight * gradeToScore(e.grade), 0) / totalWeight
    : 0.5;

  const w = prefs.useGrades ? WEIGHTS.withGrades : WEIGHTS.withoutGrades;
  const raw = w.pathway * pathwayScore + w.grades * gradeScore + w.interests * interestScore;

  const prereq = prerequisiteStatus(course, grades, inProgress);
  return {
    fit: pct(raw),
    met: prereq.met,
    pending: prereq.pending,
    unmet: prereq.met ? [] : course.requires,
    breakdown: {
      pathway: pct(pathwayScore),
      grades: prefs.useGrades ? pct(gradeScore) : null,
      interests: pct(interestScore)
    },
    evidence: evidence
      .sort((a, b) => b.weight * b.grade - a.weight * a.grade)
      .map(({ id, name, grade }) => ({ id, name, grade })),
    matchedInterests
  };
}

const group = (score) => (score.met ? 0 : score.pending ? 1 : 2);

export function rankCourses(catalog, prefs, grades, inProgress = new Set()) {
  return catalog
    .map((course) => ({ course, score: scoreCourse(course, prefs, grades, inProgress) }))
    .sort((a, b) => group(a.score) - group(b.score) || b.score.fit - a.score.fit || a.course.name.localeCompare(b.course.name));
}

/**
 * Average fit of the top three courses for each pathway, best first, with the
 * student's best grades among the courses those three build on. Courses the
 * student can't take yet only count when a pathway has fewer than three others.
 */
export function pathwayFits(catalog, prefs, grades, pathwayIds, inProgress = new Set()) {
  return pathwayIds
    .map((pathway) => {
      const top = rankCourses(catalog, { ...prefs, pathway }, grades, inProgress).slice(0, 3);
      const fit = Math.round(top.reduce((sum, r) => sum + r.score.fit, 0) / top.length);
      const evidence = new Map();
      for (const r of top) for (const e of r.score.evidence) evidence.set(e.id, e);
      return {
        pathway,
        fit,
        topCourse: top[0]?.course.id ?? null,
        evidence: [...evidence.values()].sort((a, b) => b.grade - a.grade).slice(0, 2)
      };
    })
    .sort((a, b) => b.fit - a.fit);
}
