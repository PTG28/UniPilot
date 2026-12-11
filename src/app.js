// UniPilot request handler: JSON API + static front end.
//
// Every student-specific route takes the sample student's id (?student= or
// "student" in the body); without one it uses the first sample student.
//
// GET  /api/health                 server and AI status
// GET  /api/students               the sample students to choose from
// GET  /api/profile                student dashboard data from their Uni Students record
// GET  /api/recommendations        ranked courses (?pathway=&interests=&grades=)
// POST /api/ai/advisor             Claude explanations for the top matches
// GET  /api/exams/:id              check-in questions (answers stay on the server)
// POST /api/exams/:id/check        grade the check-in and predict the exam
// POST /api/ai/study-plan/:id      Claude study plan from the graded check-in

import { HttpError, SECURITY_HEADERS, sendJson, readJsonBody, clientIp, createRateLimiter } from './http.js';
import { parsePrefsBody, parsePrefsQuery, parseAnswersBody, parseStudent, parseStudentQuery } from './validate.js';
import { rankCourses, pathwayFits } from './recommender.js';
import { buildExamModel, evaluateCheckin } from './predictor.js';
import { attendPriority } from './planner.js';

const DAY_MS = 86_400_000;

/** Whole days from today (in Athens) until an ISO date. */
export function daysUntil(isoDate, now = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Athens' }).format(now);
  return Math.round((Date.parse(isoDate) - Date.parse(today)) / DAY_MS);
}

export function createApp({ data, ai, staticFiles, trustProxy = false, siteOrigins = [], limits = {} }) {
  const { catalog, examsById, students, defaultStudentId } = data;
  const meta = { pathways: catalog.pathways, interests: catalog.interests };
  const apiLimiter = createRateLimiter({ windowMs: 60_000, max: limits.apiPerMinute ?? 120 });
  const aiLimiter = createRateLimiter({ windowMs: 10 * 60_000, max: limits.aiPer10Min ?? 8 });
  const examModels = new Map([...data.historyByCourse].map(([id, records]) => [id, buildExamModel(records)]));

  // Course names for prerequisites the student hasn't taken: from any transcript or exam.
  const knownNames = new Map();
  for (const s of students.values()) for (const t of s.student.terms) for (const c of t.courses) knownNames.set(c.id, c.name);
  for (const e of examsById.values()) knownNames.set(e.courseId, e.name);

  const studentById = (id) => students.get(id);

  // ---------- helpers that build responses ----------

  function requirementStatus(s, course) {
    return (course.requires ?? []).map((id) => ({
      id,
      name: s.grades.get(id)?.name ?? knownNames.get(id) ?? id,
      status: s.grades.has(id) ? 'passed' : s.profile.enrolled.some((e) => e.id === id) ? 'in progress' : 'not passed yet'
    }));
  }

  function publicCourse(s, course, score, prefs) {
    const interestLabels = score.matchedInterests.map((i) => catalog.interests[i]);
    const reasons = [];
    if (prefs.useGrades) score.evidence.slice(0, 2).forEach((e) => reasons.push(`${e.name} ${e.grade.toFixed(1)}`));
    if (score.breakdown.pathway >= 90) reasons.push(`Core ${catalog.pathways[prefs.pathway]} course`);
    interestLabels.slice(0, 2).forEach((l) => reasons.push(l));
    return {
      id: course.id,
      code: course.code,
      name: course.name,
      ects: course.ects,
      level: course.level,
      path: course.path,
      icon: course.icon,
      tone: course.tone,
      description: course.description,
      skills: course.skills,
      schedule: course.schedule,
      requires: requirementStatus(s, course),
      eligible: score.unmet.length === 0,
      attendance: course.attendance ? { ...course.attendance, priority: attendPriority(course.attendance) } : null,
      fit: score.fit,
      breakdown: score.breakdown,
      evidence: prefs.useGrades ? score.evidence : [],
      matchedInterests: interestLabels,
      reasons
    };
  }

  /** Catalogue courses the student hasn't passed, isn't taking now and doesn't owe. */
  function openCourses(s) {
    const taken = new Set([...s.grades.keys(), ...s.profile.enrolled.map((e) => e.id), ...s.profile.owed.map((o) => o.id)]);
    return catalog.courses.filter((c) => !taken.has(c.id));
  }

  function recommendations(s, prefs) {
    const courses = openCourses(s);
    const ranked = rankCourses(courses, prefs, s.grades);
    return {
      prefs,
      pathways: pathwayFits(courses, prefs, s.grades, Object.keys(catalog.pathways))
        .map((p) => ({ ...p, label: catalog.pathways[p.pathway] })),
      courses: ranked.map(({ course, score }) => publicCourse(s, course, score, prefs))
    };
  }

  function examSummary(exam, reason = null) {
    return {
      courseId: exam.courseId,
      code: exam.code,
      name: exam.name,
      icon: exam.icon,
      tone: exam.tone,
      ects: exam.ects,
      examDate: exam.examDate,
      daysLeft: daysUntil(exam.examDate),
      lecturer: exam.lecturer,
      pastPapers: exam.pastPapers,
      reason
    };
  }

  /** Exams with a check-in for the courses this student is taking or still owes, soonest first. */
  function examsFor(s) {
    return [...examsById.values()]
      .filter((e) => examModels.has(e.courseId))
      .map((e) => {
        const reason = s.profile.enrolled.some((c) => c.id === e.courseId) ? 'enrolled'
          : s.profile.owed.some((o) => o.id === e.courseId) ? 'resit' : null;
        return reason ? examSummary(e, reason) : null;
      })
      .filter(Boolean)
      .sort((a, b) => a.examDate.localeCompare(b.examDate));
  }

  function getExam(id) {
    const exam = examsById.get(id);
    if (!exam || !examModels.has(id)) throw new HttpError(404, 'No check-in for that course.');
    return exam;
  }

  function gradeCheckin(s, exam, answers) {
    const model = examModels.get(exam.courseId);
    const result = evaluateCheckin(exam, answers, s.featuresFor(exam), model);
    return {
      ...result,
      exam: examSummary(exam),
      tips: exam.tips,
      model: {
        records: model.n,
        r2: Math.round(model.r2 * 100) / 100,
        sigma: Math.round(model.sigma * 100) / 100,
        coefficients: Object.fromEntries(Object.entries(model.coefficients).map(([k, v]) => [k, Math.round(v * 100) / 100]))
      }
    };
  }

  function takeAiQuota(req, cacheKey) {
    if (!ai.configured || ai.isCached(cacheKey)) return; // ai answers these itself without calling Claude
    const limit = aiLimiter.take(clientIp(req, trustProxy));
    if (!limit.ok) {
      throw new HttpError(429, 'You have asked the AI a lot in a short time. Try again in a few minutes.', {
        code: 'ai_rate_limited',
        headers: { 'Retry-After': String(limit.retryAfter) }
      });
    }
  }

  // ---------- routes ----------

  async function handleApi(req, res, url) {
    const limit = apiLimiter.take(clientIp(req, trustProxy));
    if (!limit.ok) throw new HttpError(429, 'Too many requests. Slow down a little.', { headers: { 'Retry-After': String(limit.retryAfter) } });

    if (req.method === 'POST' && siteOrigins.length) {
      const origin = req.headers.origin;
      if (origin && !siteOrigins.includes(origin)) throw new HttpError(403, 'Requests from other sites are not allowed.');
    }

    const path = url.pathname;
    const route = `${req.method} ${path}`;

    if (route === 'GET /api/health') {
      return sendJson(res, 200, { ok: true, ai: ai.configured });
    }

    if (route === 'GET /api/students') {
      return sendJson(res, 200, {
        defaultStudent: defaultStudentId,
        students: [...students.values()].map(({ profile: p }) => ({
          id: p.id, name: p.name, initials: p.initials, department: p.department, year: p.year, about: p.about
        }))
      });
    }

    if (route === 'GET /api/profile') {
      const s = studentById(parseStudentQuery(url.searchParams, students, defaultStudentId));
      return sendJson(res, 200, {
        profile: s.profile,
        exams: examsFor(s),
        meta,
        ai: { configured: ai.configured }
      });
    }

    if (route === 'GET /api/recommendations') {
      const prefs = parsePrefsQuery(url.searchParams, meta);
      const s = studentById(parseStudent(url.searchParams.get('student') ?? undefined, students, defaultStudentId));
      return sendJson(res, 200, recommendations(s, prefs));
    }

    if (route === 'POST /api/ai/advisor') {
      const body = await readJsonBody(req);
      const prefs = parsePrefsBody(body, meta);
      const s = studentById(parseStudent(body.student, students, defaultStudentId));
      const cacheKey = `advisor:${s.profile.id}:${prefs.pathway}:${prefs.interests.join(',')}:${prefs.useGrades ? 1 : 0}`;
      takeAiQuota(req, cacheKey);
      const top = recommendations(s, prefs).courses.slice(0, 3);
      const facts = {
        student: {
          firstName: s.profile.firstName,
          department: s.profile.department,
          year: s.profile.year,
          gpa: s.profile.gpa,
          coursesStillOwed: s.profile.owed.map((o) => o.name)
        },
        preferences: {
          pathway: catalog.pathways[prefs.pathway],
          interests: prefs.interests.map((i) => catalog.interests[i]),
          gradesUsed: prefs.useGrades
        },
        matches: top.map((c) => ({
          courseId: c.id,
          name: c.name,
          level: c.level,
          fitPercent: c.fit,
          scoreParts: c.breakdown,
          relatedGrades: c.evidence.map((e) => ({ course: e.name, grade: e.grade })),
          matchedInterests: c.matchedInterests,
          requires: c.requires
        }))
      };
      const result = await ai.explainMatches(cacheKey, facts);
      return sendJson(res, 200, result);
    }

    let match = path.match(/^\/api\/exams\/([a-z0-9-]{1,40})$/);
    if (match && req.method === 'GET') {
      const exam = getExam(match[1]);
      const topicById = new Map(exam.topics.map((t) => [t.id, t]));
      return sendJson(res, 200, {
        ...examSummary(exam),
        topics: exam.topics,
        questions: exam.questions.map((q) => ({
          topic: topicById.get(q.topic).name,
          freq: topicById.get(q.topic).freq,
          difficulty: q.difficulty ?? 'medium',
          prompt: q.prompt,
          options: q.options
        }))
      });
    }

    match = path.match(/^\/api\/exams\/([a-z0-9-]{1,40})\/check$/);
    if (match && req.method === 'POST') {
      const exam = getExam(match[1]);
      const body = await readJsonBody(req);
      const answers = parseAnswersBody(body, exam);
      const s = studentById(parseStudent(body.student, students, defaultStudentId));
      return sendJson(res, 200, gradeCheckin(s, exam, answers));
    }

    match = path.match(/^\/api\/ai\/study-plan\/([a-z0-9-]{1,40})$/);
    if (match && req.method === 'POST') {
      const exam = getExam(match[1]);
      const body = await readJsonBody(req);
      const answers = parseAnswersBody(body, exam);
      const s = studentById(parseStudent(body.student, students, defaultStudentId));
      const result = gradeCheckin(s, exam, answers);
      const pattern = result.questions.map((q) => (q.correct ? 1 : 0)).join('');
      const cacheKey = `plan:${s.profile.id}:${exam.courseId}:${pattern}:${result.exam.daysLeft}`;
      takeAiQuota(req, cacheKey);
      const owed = s.profile.owed.find((o) => o.id === exam.courseId);
      const facts = {
        student: { firstName: s.profile.firstName, gpa: s.profile.gpa },
        exam: {
          course: exam.name,
          date: exam.examDate,
          daysLeft: result.exam.daysLeft,
          pastPapersAnalysed: exam.pastPapers,
          resit: owed ? { previousAttempts: owed.attempts, lastGrade: owed.lastGrade } : null
        },
        checkin: {
          readinessPercent: result.readiness,
          level: result.level,
          predictedGrade: result.predictedGrade,
          chanceToPassPercent: result.passChance,
          topics: result.topics.map((t) => ({
            topic: t.name,
            inPastPapers: `${t.freq}/${exam.pastPapers}`,
            questionsRight: `${t.correct}/${t.total}`,
            textbookSection: t.read
          })),
          byDifficulty: result.byDifficulty,
          biggestGains: result.whatIf.slice(0, 3).map((w) => ({ topic: w.topic, predictedGradeIfMastered: w.predictedGrade }))
        }
      };
      const plan = await ai.writeStudyPlan(cacheKey, facts);
      return sendJson(res, 200, plan);
    }

    const known = ['/api/health', '/api/students', '/api/profile', '/api/recommendations', '/api/ai/advisor'];
    if (known.includes(path) || /^\/api\/(exams|ai\/study-plan)\//.test(path)) throw new HttpError(405, 'Method not allowed.');
    throw new HttpError(404, 'Not found.');
  }

  return async function handle(req, res) {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
    try {
      let url;
      try {
        url = new URL(req.url, 'http://localhost');
      } catch {
        throw new HttpError(400, 'Bad request.');
      }

      if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);

      if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed.', { headers: { Allow: 'GET, HEAD' } });
      const file = staticFiles.get(url.pathname);
      if (!file) throw new HttpError(404, 'Not found.');
      res.writeHead(200, { 'Content-Type': file.type, 'Content-Length': file.body.length, 'Cache-Control': file.cache });
      res.end(req.method === 'HEAD' ? undefined : file.body);
    } catch (err) {
      if (res.headersSent) return res.destroy();
      if (err instanceof HttpError) {
        return sendJson(res, err.status, { error: err.message, ...(err.code && { code: err.code }) }, err.headers);
      }
      console.error('[server] unexpected error:', err?.stack ?? err);
      return sendJson(res, 500, { error: 'Something went wrong.' });
    }
  };
}
