import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attendPriority, RECORDED_PENALTY } from '../src/planner.js';

test('recorded lectures count less when two courses clash', () => {
  const live = { lecturesEssential: 60, recorded: false };
  const recorded = { lecturesEssential: 70, recorded: true };
  assert.equal(attendPriority(live), 60);
  assert.equal(attendPriority(recorded), 70 - RECORDED_PENALTY);
  assert.ok(attendPriority(live) > attendPriority(recorded));
  assert.equal(attendPriority(undefined), 0);
});
