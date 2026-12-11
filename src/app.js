// UniPilot request handler: JSON API + static front end.
//
// GET  /api/health                 server and AI status
// GET  /api/profile                student dashboard data from the Uni Students record
// GET  /api/recommendations        ranked courses (?pathway=&interests=&grades=)
// POST /api/ai/advisor             Claude explanations for the top matches
// GET  /api/exams/:id              check-in questions (answers stay on the server)
// POST /api/exams/:id/check        grade the check-in and predict the exam
// POST /api/ai/study-plan/:id      Claude study plan from the graded check-in

import { HttpError, SECURITY_HEADERS, sendJson, readJsonBody, clientIp, createRateLimiter } from './http.js';
import { parsePrefsBody, parsePrefsQuery, parseAnswersBody } from './validate.js';
import { rankCourses, pathwayFits } from './recommender.js';
import { buildExamModel, evaluateCheckin } from './predictor.js';

const DAY_MS = 86_400_000;

/** Whole days from today (in Athens) until an ISO date. */
export function daysUntil(isoDate, now = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Athens' }).format(now);
  return Math.round((Date.parse(isoDate) - Date.parse(today)) / DAY_MS);
}

export function createApp({ data, ai, staticFiles, trustProxy = false, siteOrigins = [], limits = {} }) {
  const { catalog, profile, grades, examsById } = data;
  const meta = { pathways: catalog.pathways, interests: catalog.interests };
  const apiLimiter = createRateLimiter({ windowMs: 60_000, max: limits.apiPerMinute ?? 120 });
  const aiLimiter = createRateLimiter({ windowMs: 10 * 60_000, max: limits.aiPer10Min ?? 8 });
  const examModels = new Map([...data.historyByCourse].map(([id, records]) => [id, buildExamModel(records)]));
  const courseName = (id) => grades.get(id)?.name ?? profile.enrolled.find((e) => e.id === id)?.name ?? id;

  // ---------- helpers that build responses ----------

  function requirementStatus(course) {
    return (course.requires ?? []).map((id) => ({
      id,
      name: courseName(id),
      status: grades.has(id) ? 'passed' : profile.enrolled.some((e) => e.id === id) ? 'in progress' : 'not taken'
    }));
  }

  function publicCourse(course, score, prefs) {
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
      requires: requirementStatus(course),
      fit: score.fit,
      breakdown: score.breakdown,
      evidence: prefs.useGrades ? score.evidence : [],
      matchedInterests: interestLabels,
      reasons
    };
  }

  function recommendations(prefs) {
    const ranked = rankCourses(catalog.courses, prefs, grades);
    return {
      prefs,
      pathways: pathwayFits(catalog.courses, prefs, grades, Object.keys(catalog.pathways))
        .map((p) => ({ ...p, label: catalog.pathways[p.pathway] })),
      courses: ranked.map(({ course, score }) => publicCourse(course, score, prefs))
    };
  }

  function examSummary(exam) {
    return {
      courseId: exam.courseId,
      code: exam.code,
      name: exam.name,
      ects: exam.ects,
      examDate: exam.examDate,
      daysLeft: daysUntil(exam.examDate),
      lecturer: exam.lecturer,
      pastPapers: exam.pastPapers
    };
  }

  function getExam(id) {
    const exam = examsById.get(id);
    if (!exam || !examModels.has(id)) throw new HttpError(404, 'No check-in for that course.');
    return exam;
  }

  function gradeCheckin(exam, answers) {
    const model = examModels.get(exam.courseId);
    const result = evaluateCheckin(exam, answers, data.studentFeaturesFor(exam), model);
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

    if (route === 'GET /api/profile') {
      return sendJson(res, 200, {
        profile,
        exams: [...examsById.values()].map(examSummary),
        meta,
        ai: { configured: ai.configured }
      });
    }

    if (route === 'GET /api/recommendations') {
      const prefs = parsePrefsQuery(url.searchParams, meta);
      return sendJson(res, 200, recommendations(prefs));
    }

    if (route === 'POST /api/ai/advisor') {
      const prefs = parsePrefsBody(await readJsonBody(req), meta);
      const cacheKey = `advisor:${prefs.pathway}:${prefs.interests.join(',')}:${prefs.useGrades ? 1 : 0}`;
      takeAiQuota(req, cacheKey);
      const top = recommendations(prefs).courses.slice(0, 3);
      const facts = {
        student: {
          firstName: profile.firstName,
          department: profile.department,
          gpa: profile.gpa,
          coursesStillOwed: profile.owed.map((o) => o.name)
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
          prompt: q.prompt,
          options: q.options
        }))
      });
    }

    match = path.match(/^\/api\/exams\/([a-z0-9-]{1,40})\/check$/);
    if (match && req.method === 'POST') {
      const exam = getExam(match[1]);
      const answers = parseAnswersBody(await readJsonBody(req), exam);
      return sendJson(res, 200, gradeCheckin(exam, answers));
    }

    match = path.match(/^\/api\/ai\/study-plan\/([a-z0-9-]{1,40})$/);
    if (match && req.method === 'POST') {
      const exam = getExam(match[1]);
      const answers = parseAnswersBody(await readJsonBody(req), exam);
      const result = gradeCheckin(exam, answers);
      const missed = result.questions.filter((q) => !q.correct).map((q) => q.topicId).join(',');
      const cacheKey = `plan:${exam.courseId}:${missed}:${result.exam.daysLeft}`;
      takeAiQuota(req, cacheKey);
      const facts = {
        student: { firstName: profile.firstName, gpa: profile.gpa },
        exam: { course: exam.name, date: exam.examDate, daysLeft: result.exam.daysLeft, pastPapersAnalysed: exam.pastPapers },
        checkin: {
          readinessPercent: result.readiness,
          level: result.level,
          predictedGrade: result.predictedGrade,
          chanceToPassPercent: result.passChance,
          topics: result.questions.map((q) => ({ topic: q.topic, inPastPapers: `${q.freq}/${exam.pastPapers}`, answeredCorrectly: q.correct })),
          biggestGains: result.whatIf.slice(0, 3).map((w) => ({ topic: w.topic, predictedGradeIfMastered: w.predictedGrade }))
        }
      };
      const plan = await ai.writeStudyPlan(cacheKey, facts);
      return sendJson(res, 200, plan);
    }

    const known = ['/api/health', '/api/profile', '/api/recommendations', '/api/ai/advisor'];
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
