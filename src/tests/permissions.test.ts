import test from 'node:test';
import assert from 'node:assert/strict';
import type { StaffSession } from '../api/contracts/types';
import {
  canAccessWorkspace,
  canPerformAction,
  getDefaultWorkspaceRoute,
  isSelfEscalationAttempt,
} from '../features/authentication/permissions';

const bdReviewerSession: StaffSession = {
  sessionId: 's1',
  staffId: 'stf-bd-rev-1',
  fullName: 'Test Reviewer',
  email: 'rev@oneworldbd.test',
  activeRole: 'BD_REVIEWER',
  authorizedRoles: ['BD_REVIEWER'],
  office: 'BD',
  authorizedWorkspaces: ['bangladesh'],
  expiresAt: '2026-12-31T00:00:00Z',
  status: 'ACTIVE',
};

const superAdminSession: StaffSession = {
  sessionId: 's2',
  staffId: 'stf-admin-1',
  fullName: 'Test Admin',
  email: 'admin@oneworldbd.test',
  activeRole: 'SUPER_ADMIN',
  authorizedRoles: ['SUPER_ADMIN'],
  office: 'GLOBAL',
  authorizedWorkspaces: ['administration'],
  expiresAt: '2026-12-31T00:00:00Z',
  status: 'ACTIVE',
};

test('workspace guard denies unauthorized direct URL workspaces and revoked staff', () => {
  assert.equal(canAccessWorkspace(bdReviewerSession, 'bangladesh'), true);
  assert.equal(canAccessWorkspace(bdReviewerSession, 'serbia'), false);
  assert.equal(canAccessWorkspace(bdReviewerSession, 'administration'), false);
  assert.equal(
    canAccessWorkspace({ ...bdReviewerSession, status: 'REVOKED' }, 'bangladesh'),
    false,
  );
  assert.equal(getDefaultWorkspaceRoute(bdReviewerSession), '/bangladesh');
});

test('SUPER_ADMIN does not automatically inherit office-level transfer or inspection mutations', () => {
  assert.equal(
    canPerformAction({
      session: superAdminSession,
      action: 'BD_TRANSFER_TO_SERBIA',
      requiredOffice: 'BD',
    }),
    false,
  );
  assert.equal(
    canPerformAction({
      session: superAdminSession,
      action: 'RS_EDIT_INSPECTION',
      requiredOffice: 'RS',
    }),
    false,
  );
  assert.equal(
    canPerformAction({
      session: superAdminSession,
      action: 'ADMIN_MANAGE_STAFF',
      requiredOffice: 'GLOBAL',
    }),
    true,
  );
});

test('permission intersection enforces assignment and server allowedActions', () => {
  assert.equal(
    canPerformAction({
      session: bdReviewerSession,
      action: 'BD_SAVE_REVIEW',
      requiredOffice: 'BD',
      assignedStaffId: 'stf-bd-rev-1',
      requireAssignmentMatch: true,
      recordAllowedActions: ['CASE_VIEW', 'BD_SAVE_REVIEW'],
    }),
    true,
  );

  // Wrong assignee blocked for non-lead reviewer
  assert.equal(
    canPerformAction({
      session: bdReviewerSession,
      action: 'BD_SAVE_REVIEW',
      requiredOffice: 'BD',
      assignedStaffId: 'stf-other-reviewer',
      requireAssignmentMatch: true,
      recordAllowedActions: ['CASE_VIEW', 'BD_SAVE_REVIEW'],
    }),
    false,
  );

  // Missing server allowedAction blocks control even if role normally permits it
  assert.equal(
    canPerformAction({
      session: bdReviewerSession,
      action: 'BD_SAVE_REVIEW',
      requiredOffice: 'BD',
      assignedStaffId: 'stf-bd-rev-1',
      requireAssignmentMatch: true,
      recordAllowedActions: ['CASE_VIEW'],
    }),
    false,
  );
});

test('self-escalation guard blocks modifying own staff account', () => {
  assert.equal(isSelfEscalationAttempt('stf-admin-1', 'stf-admin-1'), true);
  assert.equal(isSelfEscalationAttempt('stf-admin-1', 'stf-bd-rev-1'), false);
});

test('all newly added BD, RS, and Escalation ServerActionCodes work within their office and respect allowedActions', () => {
  assert.equal(
    canPerformAction({
      session: bdReviewerSession,
      action: 'BD_COMPLETE_REVIEW',
      requiredOffice: 'BD',
      assignedStaffId: 'stf-bd-rev-1',
      requireAssignmentMatch: true,
      recordAllowedActions: ['CASE_VIEW', 'BD_COMPLETE_REVIEW'],
    }),
    true,
  );
  assert.equal(
    canPerformAction({
      session: bdReviewerSession,
      action: 'BD_REOPEN_REVIEW',
      requiredOffice: 'BD',
      recordAllowedActions: ['CASE_VIEW', 'BD_REOPEN_REVIEW'],
    }),
    true,
  );
  assert.equal(
    canPerformAction({
      session: bdReviewerSession,
      action: 'BD_RESOLVE_REQUEST',
      requiredOffice: 'BD',
      recordAllowedActions: ['CASE_VIEW', 'BD_RESOLVE_REQUEST'],
    }),
    true,
  );

  const rsMultiRoleInspector: StaffSession = {
    sessionId: 's3',
    staffId: 'stf-rs-insp-03',
    fullName: 'Marko Petrovic',
    email: 'marko.inspector@oneworldbd.test',
    activeRole: 'RS_INSPECTOR',
    authorizedRoles: ['RS_INSPECTOR', 'RS_INTAKE', 'RS_LEAD', 'RS_DECIDER', 'RS_RELEASER'],
    office: 'RS',
    authorizedWorkspaces: ['serbia'],
    expiresAt: '2026-12-31T00:00:00Z',
    status: 'ACTIVE',
  };

  assert.equal(
    canPerformAction({
      session: rsMultiRoleInspector,
      action: 'RS_RECEIVE_TRANSFER',
      requiredOffice: 'RS',
      recordAllowedActions: ['CASE_VIEW', 'RS_RECEIVE_TRANSFER'],
    }),
    true,
  );
  assert.equal(
    canPerformAction({
      session: rsMultiRoleInspector,
      action: 'RS_REVISE_SITE',
      requiredOffice: 'RS',
      recordAllowedActions: ['CASE_VIEW', 'RS_REVISE_SITE'],
    }),
    true,
  );
  assert.equal(
    canPerformAction({
      session: rsMultiRoleInspector,
      action: 'RS_RESOLVE_REQUEST',
      requiredOffice: 'RS',
      recordAllowedActions: ['CASE_VIEW', 'RS_RESOLVE_REQUEST'],
    }),
    true,
  );
  assert.equal(
    canPerformAction({
      session: rsMultiRoleInspector,
      action: 'RS_ACK_ESCALATION',
      requiredOffice: 'RS',
    }),
    true,
  );
  assert.equal(
    canPerformAction({
      session: superAdminSession,
      action: 'RS_ACK_ESCALATION',
      requiredOffice: 'GLOBAL',
    }),
    true,
  );
  // Multi-office session active in BD cannot invoke RS or ADMIN actions until workspace switch
  const bdActiveMultiOffice: StaffSession = {
    ...bdReviewerSession,
    activeRole: 'BD_LEAD',
    authorizedRoles: ['BD_LEAD', 'RS_LEAD', 'SUPER_ADMIN'],
  };
  assert.equal(
    canPerformAction({
      session: bdActiveMultiOffice,
      action: 'RS_REVISE_SITE',
      requiredOffice: 'RS',
    }),
    false,
  );
  assert.equal(
    canPerformAction({
      session: bdActiveMultiOffice,
      action: 'ADMIN_MANAGE_STAFF',
      requiredOffice: 'GLOBAL',
    }),
    false,
  );
});

test('BD_LEAD permits BD_ASSISTED_CREATE while BD_REVIEWER does not, and SUPER_ADMIN permits RS_RETRY_DISTRIBUTION globally', () => {
  const bdLeadSession: StaffSession = {
    ...bdReviewerSession,
    staffId: 'stf-bd-lead-1',
    activeRole: 'BD_LEAD',
    authorizedRoles: ['BD_LEAD', 'BD_REVIEWER', 'BD_INTAKE'],
  };

  assert.equal(
    canPerformAction({
      session: bdLeadSession,
      action: 'BD_ASSISTED_CREATE',
      requiredOffice: 'BD',
    }),
    true,
  );
  assert.equal(
    canPerformAction({
      session: bdReviewerSession,
      action: 'BD_ASSISTED_CREATE',
      requiredOffice: 'BD',
    }),
    false,
  );
  assert.equal(
    canPerformAction({
      session: superAdminSession,
      action: 'RS_RETRY_DISTRIBUTION',
      requiredOffice: 'GLOBAL',
    }),
    true,
  );
});

test('final decision and referral belong to RS_FINAL; RS_DECIDER keeps evidence-request duties and RS_RELEASER stays release-only', () => {
  const finalSession: StaffSession = {
    ...bdReviewerSession,
    sessionId: 's-rs-final',
    staffId: 'stf-rs-final',
    fullName: 'Serbia Final Checker',
    activeRole: 'RS_FINAL',
    authorizedRoles: ['RS_FINAL'],
    office: 'RS',
    authorizedWorkspaces: ['serbia'],
  };
  const deciderSession: StaffSession = {
    ...finalSession,
    sessionId: 's-rs-decider',
    staffId: 'stf-rs-decider',
    fullName: 'Serbia Evidence Decider',
    activeRole: 'RS_DECIDER',
    authorizedRoles: ['RS_DECIDER'],
  };
  const releaserSession: StaffSession = {
    ...finalSession,
    sessionId: 's-rs-releaser',
    staffId: 'stf-rs-releaser',
    fullName: 'Serbia Report Releaser',
    activeRole: 'RS_RELEASER',
    authorizedRoles: ['RS_RELEASER'],
  };
  const leadSession: StaffSession = {
    ...finalSession,
    sessionId: 's-rs-lead',
    staffId: 'stf-rs-lead',
    fullName: 'Serbia Office Lead',
    activeRole: 'RS_LEAD',
    authorizedRoles: ['RS_LEAD'],
  };

  for (const action of ['RS_FINAL_DECIDE', 'RS_REFER_TO_GOV', 'RS_SUBMIT_DECISION'] as const) {
    assert.equal(canPerformAction({ session: finalSession, action, requiredOffice: 'RS' }), true);
    assert.equal(canPerformAction({ session: deciderSession, action, requiredOffice: 'RS' }), false);
    assert.equal(canPerformAction({ session: leadSession, action, requiredOffice: 'RS' }), false);
    assert.equal(canPerformAction({ session: releaserSession, action, requiredOffice: 'RS' }), false);
  }

  assert.equal(canPerformAction({ session: deciderSession, action: 'BD_ISSUE_EVIDENCE_REQUEST', requiredOffice: 'RS' }), true);
  assert.equal(canPerformAction({ session: deciderSession, action: 'RS_RESOLVE_REQUEST', requiredOffice: 'RS' }), true);
  assert.equal(canPerformAction({ session: leadSession, action: 'RS_ASSIGN_OFFICER', requiredOffice: 'RS' }), true);
  assert.equal(canPerformAction({ session: releaserSession, action: 'RS_RELEASE_REPORT', requiredOffice: 'RS' }), true);
});

