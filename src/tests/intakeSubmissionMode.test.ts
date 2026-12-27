import test from 'node:test';
import assert from 'node:assert/strict';
import { getInitialIntakeSelection } from '../features/bangladesh/intakeSubmissionMode';

test('explicit intake links show the selected path', () => {
  assert.deepEqual(getInitialIntakeSelection('?mode=company', false), {
    mode: 'COMPANY_REPRESENTATIVE', showChoices: false,
  });
  assert.deepEqual(getInitialIntakeSelection('?mode=individual', false), {
    mode: 'INDIVIDUAL_WALK_IN', showChoices: false,
  });
});

test('a validated selected company opens its summary and an unrecognized mode does not skip selection', () => {
  assert.deepEqual(getInitialIntakeSelection('', true), {
    mode: 'COMPANY_REPRESENTATIVE', showChoices: false,
  });
  assert.equal(getInitialIntakeSelection('?mode=unknown', false).showChoices, true);
  assert.equal(getInitialIntakeSelection('?mode=individual', true).mode, 'INDIVIDUAL_WALK_IN');
});
