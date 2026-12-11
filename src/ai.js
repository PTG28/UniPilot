// Claude-written guidance: advisor explanations and exam study plans.
//
// The numbers (fit scores, readiness, predicted grade) come from the models in
// recommender.js and predictor.js. Claude only turns those facts into a few
// sentences for the student, returned as JSON that matches a schema.
// Results are cached in memory and a daily cap limits spending.

import Anthropic from '@anthropic-ai/sdk';
import { HttpError } from './http.js';

// Models that accept server-side refusal fallbacks (see the Claude API docs).
const FALLBACK_MODELS = new Set(['claude-fable-5-2', 'claude-fable-5-1', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5']);

const SYSTEM_PROMPT = `You are Emile, the friendly study companion inside UniPilot, an extension of the Uni Students app.
You write short, warm, specific guidance in plain language for one university student, speaking to them directly ("you").
Use only the facts in the data you are given: grades, courses, scores, dates and topics. Never invent grades, statistics, course content, deadlines or quotes.
Mention real numbers from the data when they help the student understand why.
Write plain sentences: no markdown, no lists inside strings, no emojis, no headings.
Recommendations are suggestions; the student makes the decision.`;

/** What to tell Claude about the language of every string it writes. */
function languageNote(lang) {
  return lang === 'el'
    ? 'Write every string in natural Modern Greek, the way a Greek university student talks, addressing the student informally (εσύ). Keep course codes, technical terms such as TCP or DFA, and book titles as they appear in the data. Avoid wording that assumes the student\'s gender.'
    : 'Write every string in English.';
}

const clean = (s, max) => String(s).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export function createAi({ apiKey, model = 'claude-opus-5-5', dailyLimit = 200, cacheSize = 300, catalogIds = [] } = {}) {
  const configured = Boolean(apiKey);
  const client = configured ? new Anthropic({ apiKey, timeout: 60_000, maxRetries: 1 }) : null;
  const cache = new Map();
  const inflight = new Map();
  let day = new Date().toISOString().slice(0, 10);
  let used = 0;

  function remember(key, value) {
    cache.delete(key);
    cache.set(key, value);
    if (cache.size > cacheSize) cache.delete(cache.keys().next().value);
  }

  async function callClaude(prompt, schema) {
    const today = new Date().toISOString().slice(0, 10);
    if (today !== day) {
      day = today;
      used = 0;
    }
    if (used >= dailyLimit) throw new HttpError(429, 'The AI has reached today’s limit. The scores still work; try the AI text tomorrow.', { code: 'ai_daily_limit' });
    used += 1;

    const params = {
      model,
      max_tokens: 16000,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: prompt }],
      output_config: { effort: 'low', format: { type: 'json_schema', schema } }
    };
    if (FALLBACK_MODELS.has(model)) {
      params.betas = ['server-side-fallback-2026-07-01'];
      params.fallbacks = 'default';
    }

    let response;
    try {
      response = await client.beta.messages.create(params);
    } catch (err) {
      const status = err?.status ?? '';
      console.error(`[ai] request failed ${status} ${err?.name ?? ''}`.trim());
      if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
        throw new HttpError(503, 'The AI service is not set up correctly on the server.', { code: 'ai_auth' });
      }
      if (err instanceof Anthropic.RateLimitError) throw new HttpError(429, 'The AI is busy right now. Try again in a minute.', { code: 'ai_busy' });
      if (err instanceof Anthropic.APIConnectionError) throw new HttpError(502, 'Could not reach the AI service.', { code: 'ai_unreachable' });
      if (err instanceof Anthropic.APIError) throw new HttpError(502, 'The AI service returned an error.', { code: 'ai_error' });
      throw err;
    }

    if (response.stop_reason === 'refusal') throw new HttpError(502, 'The AI declined this request.', { code: 'ai_refused' });
    if (response.stop_reason === 'max_tokens') throw new HttpError(502, 'The AI answer was cut short.', { code: 'ai_bad_output' });
    const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    try {
      return JSON.parse(text);
    } catch {
      throw new HttpError(502, 'The AI answer could not be read.', { code: 'ai_bad_output' });
    }
  }

  /** Run `produce` once per cache key, sharing in-flight calls. */
  async function cached(key, produce) {
    if (cache.has(key)) {
      const value = cache.get(key);
      remember(key, value);
      return { ...value, cached: true };
    }
    if (!configured) throw new HttpError(503, 'AI text is turned off on this server (no API key).', { code: 'ai_unconfigured' });
    if (inflight.has(key)) return inflight.get(key);
    const promise = produce()
      .then((value) => {
        remember(key, value);
        return { ...value, cached: false };
      })
      .finally(() => inflight.delete(key));
    inflight.set(key, promise);
    return promise;
  }

  const advisorSchema = {
    type: 'object',
    properties: {
      summary: { type: 'string' },
      courses: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            courseId: { type: 'string', enum: catalogIds },
            text: { type: 'string' }
          },
          required: ['courseId', 'text'],
          additionalProperties: false
        }
      }
    },
    required: ['summary', 'courses'],
    additionalProperties: false
  };

  const studyPlanSchema = {
    type: 'object',
    properties: {
      summary: { type: 'string' },
      steps: {
        type: 'array',
        items: {
          type: 'object',
          properties: { when: { type: 'string' }, task: { type: 'string' } },
          required: ['when', 'task'],
          additionalProperties: false
        }
      },
      encouragement: { type: 'string' }
    },
    required: ['summary', 'steps', 'encouragement'],
    additionalProperties: false
  };

  return {
    configured,
    model,
    isCached: (key) => cache.has(key),

    /**
     * @param facts { student, preferences, matches } (built by the server, never from the browser)
     * @param lang  'en' or 'el': the language to write in
     */
    explainMatches(cacheKey, facts, lang = 'en') {
      return cached(cacheKey, async () => {
        const prompt = `Here is the student's data and the courses the UniPilot recommender ranked highest for them, as JSON:

${JSON.stringify(facts, null, 2)}

Write:
- "summary": one or two sentences (at most 45 words) on why the chosen pathway suits the student right now.
- "courses": one entry per match, in the same order. Each "text" is two sentences (at most 50 words) explaining why the course fits: cite the student's actual grades in the related courses and the interests it matches. If a course needs a course they have not finished, or a related grade is weak, say so plainly. When "degree" shows they still need restricted electives and the match is one, say that it counts toward them.
${languageNote(lang)}`;
        const out = await callClaude(prompt, advisorSchema);
        const allowed = new Set(facts.matches.map((m) => m.courseId));
        const courses = Array.isArray(out.courses)
          ? out.courses.filter((c) => allowed.has(c.courseId) && typeof c.text === 'string').map((c) => ({ courseId: c.courseId, text: clean(c.text, 600) }))
          : [];
        if (typeof out.summary !== 'string' || courses.length === 0) throw new HttpError(502, 'The AI answer could not be read.', { code: 'ai_bad_output' });
        return { summary: clean(out.summary, 600), courses };
      });
    },

    /**
     * @param facts { student, exam, checkin } (built by the server from the graded answers)
     * @param lang  'en' or 'el': the language to write in
     */
    writeStudyPlan(cacheKey, facts, lang = 'en') {
      return cached(cacheKey, async () => {
        const prompt = `The student just took a short readiness check-in for an upcoming exam. Here are the results from the UniPilot exam model, as JSON:

${JSON.stringify(facts, null, 2)}

Write a study plan for the time left before the exam:
- "summary": one or two sentences (at most 45 words) on where the student stands, using the readiness, predicted grade and chance to pass.
- "steps": 3 to 5 steps in time order. "when" is a short label that fits inside the days left (for example ${lang === 'el' ? '"Ημέρες 1–3" or "Τελευταία εβδομάδα"' : '"Days 1–3" or "Final week"'}). "task" (at most 30 words) names specific topics: weak topics that appear most often in past papers come first, each with its textbookSection, and the last step before the exam is one full past paper under timed conditions.
- "encouragement": one short sentence.
If exam.resit is set, the student has failed this course before: be encouraging and focus on what changes this time.
If daysLeft is 0 or less, the exam date has passed: plan for the next exam session instead and use labels like ${lang === 'el' ? '"Εβδομάδα 1"' : '"Week 1"'}.
checkin.level is one of ready, almost-ready or not-ready-yet.
${languageNote(lang)}`;
        const out = await callClaude(prompt, studyPlanSchema);
        const steps = Array.isArray(out.steps)
          ? out.steps.filter((s) => typeof s?.when === 'string' && typeof s?.task === 'string').slice(0, 6).map((s) => ({ when: clean(s.when, 40), task: clean(s.task, 300) }))
          : [];
        if (typeof out.summary !== 'string' || steps.length === 0) throw new HttpError(502, 'The AI answer could not be read.', { code: 'ai_bad_output' });
        return { summary: clean(out.summary, 600), steps, encouragement: clean(out.encouragement ?? '', 200) };
      });
    }
  };
}
