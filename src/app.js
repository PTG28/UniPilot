// UniPilot request handler: JSON API + static front end.
//
// Every student-specific route takes the sample student's id (?student= or
// "student" in the body); without one it uses the first sample student.
// Responses carry both English and Greek text (fields ending in "El"), so the
// page can switch language without asking again; the AI routes take "lang".
//
// GET  /api/health                 server and AI status
// GET  /api/students               the sample students to choose from
// GET  /api/profile                student dashboard data from their Uni Students record
// GET  /api/recommendations        next term's courses ranked for the student, and a plan
//                                  that follows the degree rules (?pathway=&interests=&grades=)
// POST /api/ai/advisor             Claude explanations for the top matches
// GET  /api/exams/:id              check-in questions (answers stay on the server)
// POST /api/exams/:id/check        grade the check-in and predict the exam
// POST /api/ai/study-plan/:id      Claude study plan from the graded check-in

import { HttpError, SECURITY_HEADERS, sendJson, readJsonBody, clientIp, createRateLimiter } from './http.js';
import { parsePrefsBody, parsePrefsQuery, parseAnswersBody, parseStudent, parseStudentQuery, parseLang } from './validate.js';
import { rankCourses, pathwayFits } from './recommender.js';
import { offeredIn, prerequisiteStatus, suggestPlan } from './degree.js';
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
  const meta = {
    pathways: catalog.pathways,
    interests: catalog.interests,
    levels: catalog.levels,
    modules: catalog.modules,
    rules: catalog.programme.rules,
    programme: { university: catalog.programme.university, department: catalog.programme.department },
    el: catalog.el
  };
  const apiLimiter = createRateLimiter({ windowMs: 60_000, max: limits.apiPerMinute ?? 120 });
  const aiLimiter = createRateLimiter({ windowMs: 10 * 60_000, max: limits.aiPer10Min ?? 8 });
  const examModels = new Map([...data.historyByCourse].map(([id, records]) => [id, buildExamModel(records)]));

  const studentById = (id) => students.get(id);
  const enrolledIds = (s) => new Set(s.profile.enrolled.map((e) => e.id));
  const owedIds = (s) => new Set(s.profile.owed.map((o) => o.id));
  const nameElOf = (id, fallback) => catalog.byId.get(id)?.nameEl ?? fallback;
  // For the AI: a field in the language it writes in.
  const loc = (obj, lang, field = 'name') => (lang === 'el' ? obj?.[`${field}El`] ?? obj?.[field] : obj?.[field]);
  const label = (group, key, lang) => (lang === 'el' ? catalog.el?.[group]?.[key] : null) ?? catalog[group][key];

  // ---------- helpers that build responses ----------

  /** Prerequisites with the student's status; passing ONE of them is enough. */
  function requirementStatus(s, course) {
    return prerequisiteStatus(course, s.grades, enrolledIds(s)).items.map((i) => ({
      ...i,
      name: catalog.byId.get(i.id)?.name ?? i.id,
      nameEl: nameElOf(i.id, i.id),
      abbr: catalog.byId.get(i.id)?.abbr ?? null
    }));
  }

  function publicCourse(s, course, score, prefs) {
    return {
      id: course.id,
      code: course.code,
      name: course.name,
      nameEl: course.nameEl,
      ects: course.ects,
      level: course.level,
      semester: course.semester,
      term: course.term,
      modules: course.modules.map((m) => ({ id: m, name: catalog.modules[m], nameEl: label('modules', m, 'el') })),
      owed: owedIds(s).has(course.id),
      taughtInEnglish: Boolean(course.taughtInEnglish),
      noLectures: course.noLectures,
      icon: course.icon,
      iconEl: course.iconEl,
      tone: course.tone,
      description: course.description,
      descriptionEl: course.descriptionEl,
      skills: course.skills,
      skillsEl: course.skillsEl,
      schedule: course.schedule ?? null,
      requires: requirementStatus(s, course),
      eligible: score.met,
      pending: score.pending,
      attendance: course.attendance ? { ...course.attendance, priority: attendPriority(course.attendance) } : null,
      fit: score.fit,
      breakdown: score.breakdown,
      evidence: prefs.useGrades ? score.evidence.map((e) => ({ ...e, nameEl: nameElOf(e.id, e.name) })) : [],
      // Interest ids: the page shows them in the chosen language.
      matchedInterests: score.matchedInterests,
      keyCourse: score.breakdown.pathway >= 90
    };
  }

  /**
   * Courses taught in the student's planning term that they haven't passed and
   * aren't taking now. Compulsory courses they owe are included (and marked);
   * electives the student said they won't take (again) are left out.
   */
  function nextTermCourses(s) {
    const notWanted = s.profile.notRetaking.filter((id) => catalog.byId.get(id)?.level !== 'core');
    const taken = new Set([...s.grades.keys(), ...enrolledIds(s), ...notWanted]);
    return catalog.courses.filter((c) => !taken.has(c.id) && offeredIn(c, s.profile.planningSeason));
  }

  function recommendations(s, prefs) {
    const courses = nextTermCourses(s);
    const inProgress = enrolledIds(s);
    const owed = owedIds(s);
    const ranked = rankCourses(courses, prefs, s.grades, inProgress);
    const plan = suggestPlan(
      s.profile.degree,
      ranked.map(({ course, score }) => ({ course, fit: score.fit, met: score.met, owed: owed.has(course.id) })),
      { yearOfStudy: s.profile.yearOfStudy, term: s.profile.planningTerm }
    );
    // Career paths are about the courses a student chooses, so compulsory ones don't count.
    const choices = courses.filter((c) => c.level !== 'core');
    return {
      prefs,
      pathways: pathwayFits(choices, prefs, s.grades, Object.keys(catalog.pathways), inProgress)
        .map((p) => ({
          ...p,
          label: catalog.pathways[p.pathway],
          labelEl: label('pathways', p.pathway, 'el'),
          evidence: p.evidence.map((e) => ({ ...e, nameEl: nameElOf(e.id, e.name) }))
        })),
      courses: ranked.map(({ course, score }) => publicCourse(s, course, score, prefs)),
      plan
    };
  }

  function examSummary(exam, reason = null) {
    return {
      courseId: exam.courseId,
      code: exam.code,
      name: exam.name,
      nameEl: nameElOf(exam.courseId, exam.name),
      icon: exam.icon,
      iconEl: catalog.byId.get(exam.courseId)?.iconEl ?? exam.icon,
      tone: exam.tone,
      ects: exam.ects,
      examDate: exam.examDate,
      daysLeft: daysUntil(exam.examDate),
      pastPapers: exam.pastPapers,
      reason
    };
  }

  /**
   * Exams with a check-in for the courses this student is taking, still owes,
   * or must take next term (a compulsory course not passed yet, taught next term), soonest first.
   */
  function examsFor(s) {
    const mustTakeNext = (id) => {
      const course = catalog.byId.get(id);
      return Boolean(course) && course.level === 'core' && !s.grades.has(id) && offeredIn(course, s.profile.planningSeason);
    };
    return [...examsById.values()]
      .filter((e) => examModels.has(e.courseId))
      .map((e) => {
        const reason = s.profile.owed.some((o) => o.id === e.courseId) ? 'resit'
          : s.profile.enrolled.some((c) => c.id === e.courseId) ? 'enrolled'
          : mustTakeNext(e.courseId) ? 'compulsory' : null;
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
    const topicById = new Map(exam.topics.map((t) => [t.id, t]));
    const topicEl = (id, fallback) => topicById.get(id)?.nameEl ?? fallback;
    return {
      ...result,
      questions: result.questions.map((q, i) => ({
        ...q,
        topicEl: topicEl(q.topicId, q.topic),
        promptEl: exam.questions[i].promptEl ?? q.prompt,
        explainEl: exam.questions[i].explainEl ?? q.explain
      })),
      topics: result.topics.map((t) => ({ ...t, nameEl: topicEl(t.id, t.name), readEl: topicById.get(t.id)?.readEl ?? t.read })),
      whatIf: result.whatIf.map((w) => ({ ...w, topicEl: topicEl(w.topicId, w.topic) })),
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
    if (!limit.ok) throw new HttpError(429, 'Too many requests. Slow down a little.', { code: 'rate_limited', headers: { 'Retry-After': String(limit.retryAfter) } });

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
          id: p.id, name: p.name, nameEl: p.nameEl, initials: p.initials, initialsEl: p.initialsEl,
          department: p.department, year: p.year, yearOfStudy: p.yearOfStudy, about: p.about, aboutEl: p.aboutEl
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
      const lang = parseLang(body.lang);
      const s = studentById(parseStudent(body.student, students, defaultStudentId));
      const cacheKey = `advisor:${s.profile.id}:${prefs.pathway}:${prefs.interests.join(',')}:${prefs.useGrades ? 1 : 0}:${lang}`;
      takeAiQuota(req, cacheKey);
      // Matches are the courses the student chooses: electives they can take next term.
      const top = recommendations(s, prefs).courses.filter((c) => c.level !== 'core' && c.eligible).slice(0, 3);
      const d = s.profile.degree;
      const facts = {
        student: {
          firstName: loc(s.profile, lang, 'firstName'),
          department: lang === 'el' ? catalog.el?.department ?? s.profile.department : s.profile.department,
          yearOfStudy: s.profile.yearOfStudy,
          gpa: s.profile.gpa,
          coursesStillOwed: s.profile.owed.map((o) => loc(o, lang))
        },
        degree: {
          restrictedElectivesPassed: d.restricted.value,
          restrictedElectivesNeeded: d.rules.minRestricted,
          ectsEarned: d.totalEcts.value,
          ectsNeeded: d.rules.totalEcts
        },
        preferences: {
          pathway: label('pathways', prefs.pathway, lang),
          interests: prefs.interests.map((i) => label('interests', i, lang)),
          gradesUsed: prefs.useGrades
        },
        matches: top.map((c) => ({
          courseId: c.id,
          name: loc(c, lang),
          type: label('levels', c.level, lang),
          modules: c.modules.map((m) => loc(m, lang)),
          fitPercent: c.fit,
          scoreParts: c.breakdown,
          relatedGrades: c.evidence.map((e) => ({ course: loc(e, lang), grade: e.grade })),
          matchedInterests: c.matchedInterests.map((i) => label('interests', i, lang)),
          requires: c.requires.map((r) => ({ course: loc(r, lang), status: r.status }))
        }))
      };
      const result = await ai.explainMatches(cacheKey, facts, lang);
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
          topicEl: topicById.get(q.topic).nameEl ?? topicById.get(q.topic).name,
          freq: topicById.get(q.topic).freq,
          difficulty: q.difficulty ?? 'medium',
          prompt: q.prompt,
          promptEl: q.promptEl ?? q.prompt,
          options: q.options,
          optionsEl: q.optionsEl ?? q.options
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
      const lang = parseLang(body.lang);
      const s = studentById(parseStudent(body.student, students, defaultStudentId));
      const result = gradeCheckin(s, exam, answers);
      const pattern = result.questions.map((q) => (q.correct ? 1 : 0)).join('');
      const cacheKey = `plan:${s.profile.id}:${exam.courseId}:${pattern}:${result.exam.daysLeft}:${lang}`;
      takeAiQuota(req, cacheKey);
      const owed = s.profile.owed.find((o) => o.id === exam.courseId);
      const facts = {
        student: { firstName: loc(s.profile, lang, 'firstName'), gpa: s.profile.gpa },
        exam: {
          course: loc(result.exam, lang),
          date: exam.examDate,
          daysLeft: result.exam.daysLeft,
          pastPapersAnalysed: exam.pastPapers,
          resit: owed ? { previousAttempts: owed.attempts, lastGrade: owed.lastGrade } : null
        },
        checkin: {
          readinessPercent: result.readiness,
          level: result.levelKey,
          predictedGrade: result.predictedGrade,
          chanceToPassPercent: result.passChance,
          topics: result.topics.map((t) => ({
            topic: loc(t, lang),
            inPastPapers: `${t.freq}/${exam.pastPapers}`,
            questionsRight: `${t.correct}/${t.total}`,
            textbookSection: loc(t, lang, 'read')
          })),
          byDifficulty: result.byDifficulty,
          biggestGains: result.whatIf.slice(0, 3).map((w) => ({ topic: loc(w, lang, 'topic'), predictedGradeIfMastered: w.predictedGrade }))
        }
      };
      const plan = await ai.writeStudyPlan(cacheKey, facts, lang);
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
