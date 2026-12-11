// Exam readiness predictor.
//
// A linear regression is trained on past students' results when the server
// starts (data/exam-history.json):
//   grade = b0 + b1 * checkin + b2 * gpa + b3 * relatedAvg + error
// checkin is the share of exam content the student answered correctly in the
// check-in, weighted by how often each topic appeared in past papers.
// The chance to pass is P(grade >= 5), assuming normally distributed errors
// with the standard deviation the regression left over (sigma).

export const PASS_GRADE = 5;

/** Solve A x = b by Gaussian elimination with partial pivoting. */
export function solveLinearSystem(A, b) {
  const n = A.length;
  const m = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r;
    if (Math.abs(m[pivot][col]) < 1e-12) throw new Error('Singular matrix: features are linearly dependent.');
    [m[col], m[pivot]] = [m[pivot], m[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = m[r][col] / m[col][col];
      for (let c = col; c <= n; c++) m[r][c] -= factor * m[col][c];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}

/** Ordinary least squares. X rows must already include a leading 1. */
export function fitLinearRegression(X, y) {
  const n = X.length;
  const p = X[0].length;
  if (n <= p) throw new Error('Need more records than features to fit the model.');
  const XtX = Array.from({ length: p }, (_, i) =>
    Array.from({ length: p }, (_, j) => X.reduce((s, row) => s + row[i] * row[j], 0)));
  const Xty = Array.from({ length: p }, (_, i) => X.reduce((s, row, k) => s + row[i] * y[k], 0));
  const beta = solveLinearSystem(XtX, Xty);

  const mean = y.reduce((s, v) => s + v, 0) / n;
  let sse = 0;
  let sst = 0;
  X.forEach((row, k) => {
    const fitted = row.reduce((s, v, i) => s + v * beta[i], 0);
    sse += (y[k] - fitted) ** 2;
    sst += (y[k] - mean) ** 2;
  });
  return { beta, r2: 1 - sse / sst, sigma: Math.sqrt(sse / (n - p)), n };
}

/** Standard normal CDF (Abramowitz & Stegun 7.1.26, error < 1.5e-7). */
export function normalCdf(z) {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}

export const FEATURES = ['checkin', 'gpa', 'relatedAvg'];

export function buildExamModel(records) {
  const X = records.map((r) => [1, ...FEATURES.map((f) => r[f])]);
  const y = records.map((r) => r.grade);
  const { beta, r2, sigma, n } = fitLinearRegression(X, y);
  const coefficients = { intercept: beta[0] };
  FEATURES.forEach((f, i) => { coefficients[f] = beta[i + 1]; });

  return {
    coefficients,
    r2,
    sigma,
    n,
    /** Raw (unclamped) predicted grade. */
    predict(features) {
      return beta[0] + FEATURES.reduce((s, f, i) => s + beta[i + 1] * features[f], 0);
    },
    passProbability(predicted) {
      // +0.25: grades are recorded to the nearest 0.5, so a raw 4.75 already counts as a pass.
      return normalCdf((predicted - PASS_GRADE + 0.25) / sigma);
    }
  };
}

const round1 = (x) => Math.round(x * 10) / 10;
const clampGrade = (g) => Math.min(10, Math.max(0, g));

/** The readiness band: a key the front end translates, and its English label. */
function readinessLevel(readiness) {
  if (readiness >= 75) return { key: 'ready', label: 'Ready for the exam' };
  if (readiness >= 50) return { key: 'almost-ready', label: 'Almost ready' };
  return { key: 'not-ready-yet', label: 'Not ready yet' };
}

/**
 * Grade a check-in and predict the exam outcome.
 * @param exam      exam entry from data/exams.json
 * @param answers   chosen option index per question
 * @param student   { gpa, relatedAvg }
 * @param model     result of buildExamModel
 */
export function evaluateCheckin(exam, answers, student, model) {
  const topicById = new Map(exam.topics.map((t) => [t.id, t]));
  const questions = exam.questions.map((q, i) => {
    const topic = topicById.get(q.topic);
    return {
      topicId: q.topic,
      topic: topic.name,
      freq: topic.freq,
      difficulty: q.difficulty ?? 'medium',
      prompt: q.prompt,
      chosen: answers[i],
      correctAnswer: q.correct,
      correct: answers[i] === q.correct,
      explain: q.explain
    };
  });

  // Each question counts as much as its topic's frequency in past papers.
  const totalFreq = questions.reduce((s, q) => s + q.freq, 0);
  const coveredFreq = questions.filter((q) => q.correct).reduce((s, q) => s + q.freq, 0);
  const checkin = coveredFreq / totalFreq;

  const features = { checkin, gpa: student.gpa, relatedAvg: student.relatedAvg };
  const predicted = model.predict(features);

  // Per topic: how many of its questions were right, and what to revise.
  const topics = exam.topics
    .map((t) => {
      const qs = questions.filter((q) => q.topicId === t.id);
      return { id: t.id, name: t.name, freq: t.freq, read: t.read ?? null, correct: qs.filter((q) => q.correct).length, total: qs.length };
    })
    .filter((t) => t.total > 0);

  // What-if: the predicted grade if every missed question in a topic were right.
  const whatIf = topics
    .filter((t) => t.correct < t.total)
    .map((t) => {
      const missedFreq = questions.filter((q) => q.topicId === t.id && !q.correct).reduce((s, q) => s + q.freq, 0);
      const improved = model.predict({ ...features, checkin: checkin + missedFreq / totalFreq });
      return {
        topicId: t.id,
        topic: t.name,
        predictedGrade: round1(clampGrade(improved)),
        gain: round1(clampGrade(improved) - clampGrade(predicted))
      };
    })
    .sort((a, b) => b.gain - a.gain);

  const byDifficulty = {};
  for (const level of ['easy', 'medium', 'hard']) {
    const qs = questions.filter((q) => q.difficulty === level);
    if (qs.length) byDifficulty[level] = { correct: qs.filter((q) => q.correct).length, total: qs.length };
  }

  const readiness = Math.round(checkin * 100);
  return {
    correctCount: questions.filter((q) => q.correct).length,
    total: questions.length,
    readiness,
    level: readinessLevel(readiness).label,
    levelKey: readinessLevel(readiness).key,
    predictedGrade: round1(clampGrade(predicted)),
    passChance: Math.min(99, Math.max(1, Math.round(model.passProbability(predicted) * 100))),
    questions,
    topics,
    byDifficulty,
    whatIf,
    features: {
      checkin: Math.round(checkin * 100) / 100,
      gpa: round1(student.gpa),
      relatedAvg: round1(student.relatedAvg)
    }
  };
}
