// Strict validation for everything the browser sends. Unknown fields,
// wrong types and unknown values are rejected with 400.

import { HttpError } from './http.js';

const bad = (message) => new HttpError(400, message);

function onlyKeys(body, allowed) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) throw bad('Expected a JSON object.');
  for (const key of Object.keys(body)) if (!allowed.includes(key)) throw bad(`Unknown field: ${key.slice(0, 40)}`);
}

function onlyParams(params, allowed) {
  for (const key of params.keys()) if (!allowed.includes(key)) throw bad(`Unknown parameter: ${key.slice(0, 40)}`);
}

/**
 * Which sample student a request is about. Missing means the default student;
 * anything else must be the id of a sample student.
 */
export function parseStudent(value, students, defaultId) {
  if (value === undefined || value === null) return defaultId;
  if (typeof value !== 'string' || !students.has(value)) throw bad('Unknown student.');
  return value;
}

/** Language of the text the AI writes: English unless 'el' (Greek) is asked for. */
export function parseLang(value) {
  if (value === undefined || value === null) return 'en';
  if (value !== 'en' && value !== 'el') throw bad('lang must be en or el.');
  return value;
}

/** ?student=petros (the only parameter allowed). */
export function parseStudentQuery(params, students, defaultId) {
  onlyParams(params, ['student']);
  return parseStudent(params.get('student'), students, defaultId);
}

/** Preferences from a JSON body: { student?, lang?, pathway, interests, useGrades }. */
export function parsePrefsBody(body, { pathways, interests }) {
  onlyKeys(body, ['student', 'lang', 'pathway', 'interests', 'useGrades']);
  return checkPrefs(body.pathway, body.interests, body.useGrades, { pathways, interests });
}

/** Preferences from a query string: ?student=petros&pathway=security&interests=puzzles,systems&grades=1 */
export function parsePrefsQuery(params, { pathways, interests }) {
  onlyParams(params, ['student', 'pathway', 'interests', 'grades']);
  const raw = params.get('interests');
  const list = raw ? raw.split(',') : [];
  const grades = params.get('grades');
  if (grades !== null && grades !== '0' && grades !== '1') throw bad('grades must be 0 or 1.');
  return checkPrefs(params.get('pathway'), list, grades !== '0', { pathways, interests });
}

function checkPrefs(pathway, list, useGrades, { pathways, interests }) {
  if (typeof pathway !== 'string' || !Object.hasOwn(pathways, pathway)) throw bad('Unknown pathway.');
  if (!Array.isArray(list) || list.length > Object.keys(interests).length) throw bad('Invalid interests.');
  for (const i of list) if (typeof i !== 'string' || !Object.hasOwn(interests, i)) throw bad('Unknown interest.');
  if (typeof useGrades !== 'boolean') throw bad('useGrades must be true or false.');
  return { pathway, interests: [...new Set(list)].sort(), useGrades };
}

/** { student?, lang?, answers: [0..3, ...] } with exactly one answer per question. */
export function parseAnswersBody(body, exam) {
  onlyKeys(body, ['student', 'lang', 'answers']);
  const { answers } = body;
  if (!Array.isArray(answers) || answers.length !== exam.questions.length) throw bad('Answer every question.');
  answers.forEach((a, i) => {
    if (!Number.isInteger(a) || a < 0 || a >= exam.questions[i].options.length) throw bad('Invalid answer.');
  });
  return answers;
}
