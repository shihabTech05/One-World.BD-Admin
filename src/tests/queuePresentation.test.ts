import test from 'node:test';
import assert from 'node:assert/strict';
import { groupCompanyQueue } from '../features/bangladesh/companyQueueGrouping';
import { queueApplicantName, reviewStatusTone } from '../features/bangladesh/queuePresentation';
import type { BangladeshIntakeRow } from '../api/office/office-client.mjs';

const row = (caseId: string, applicantName: string): BangladeshIntakeRow => ({
  caseId, applicantName, submissionId: 'a', reference: 'OW-' + caseId,
  companyId: 'company', companyName: 'Example', status: 'DRAFT', revision: 1,
  recordedAt: '2026-12-30T00:00:00Z', paid: false,
});

test('show a named applicant from the same submission even when the anchor is unnamed', () => {
  const [group] = groupCompanyQueue([row('a', '  '), row('b', ' Nasrin '), row('c', 'Awlad')]);
  assert.equal(group.caseId, 'a');
  assert.equal(queueApplicantName(group), 'Nasrin');
  assert.equal(group.applicants.length - 1, 2);
  assert.equal(queueApplicantName(groupCompanyQueue([row('a', '')])[0]), '');
});

test('review tones reflect the current status, including mixed and unknown states', () => {
  for (const status of ['PAID', 'IN_TRANSFER', 'TRANSFERRED', 'READY_FOR_TRANSFER']) assert.equal(reviewStatusTone(status), 'success');
  for (const status of ['SUBMITTED', 'BD_REVIEW', 'IN_REVIEW']) assert.equal(reviewStatusTone(status), 'orange');
  for (const status of ['AWAITING_PAYMENT', 'EVIDENCE_REQUESTED', 'MIXED']) assert.equal(reviewStatusTone(status), 'warning');
  assert.equal(reviewStatusTone('CANCELLED_DRAFT'), 'danger');
  assert.equal(reviewStatusTone('DRAFT'), 'neutral');
  assert.equal(reviewStatusTone('UNKNOWN'), 'neutral');
});
