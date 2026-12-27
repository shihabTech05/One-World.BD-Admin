import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it } from 'node:test';
import {
  ADMIN_OPERATIONS_REGISTRY,
  OW14_OPERATIONS_REGISTRY,
} from '../api/contracts/operationsRegistry';
import {
  FM05_DOCUMENT_SLOTS,
  OW14_FIVE_DESTINATIONS,
  OW14_FM05_DOCUMENT_SLOTS,
} from '../api/client/fixtures';
import { adminApi } from '../api/endpoints/adminApi';
import { OwbdApiError } from '../api/client/apiClient';
import type { StaffSession, UploadedFileSlotRecord } from '../api/contracts/types';
import { canPerformAction } from '../features/authentication/permissions';
import {
  validateFinalCheckerDecision,
  validateGovernmentDecisionSubmission,
  validateLegalAssessmentSubmission,
  validateOw14Fm05Documents,
  validateReferralSubmission,
  validateTranslationSubmission,
} from '../utilities/validation';

const superAdminSession: StaffSession = {
  staffId: 'stf-sa-01',
  email: 'super@owbd.test',
  fullName: 'Super Admin',
  authorizedRoles: ['SUPER_ADMIN'],
  activeRole: 'SUPER_ADMIN',
  authorizedWorkspaces: ['administration'],
  office: 'GLOBAL',
  status: 'ACTIVE',
  sessionId: 'sess-sa-test',
  expiresAt: '2026-12-20T08:00:00.000Z',
};

const rsLegalSession: StaffSession = {
  staffId: 'stf-rs-legal-06',
  email: 'legal@owbd.test',
  fullName: 'Serbia Legal Reviewer',
  authorizedRoles: ['RS_LEGAL'],
  activeRole: 'RS_LEGAL',
  authorizedWorkspaces: ['serbia'],
  office: 'RS',
  status: 'ACTIVE',
  sessionId: 'sess-rs-legal-test',
  expiresAt: '2026-12-20T08:00:00.000Z',
};

const rsFinalSession: StaffSession = {
  staffId: 'stf-rs-final-07',
  email: 'final@owbd.test',
  fullName: 'Serbia Final Checker',
  authorizedRoles: ['RS_FINAL'],
  activeRole: 'RS_FINAL',
  authorizedWorkspaces: ['serbia'],
  office: 'RS',
  status: 'ACTIVE',
  sessionId: 'sess-rs-final-test',
  expiresAt: '2026-12-20T08:00:00.000Z',
};

const rsDeciderSession: StaffSession = {
  staffId: 'stf-rs-decider-test',
  email: 'decider@owbd.test',
  fullName: 'Serbia Evidence Requester',
  authorizedRoles: ['RS_DECIDER'],
  activeRole: 'RS_DECIDER',
  authorizedWorkspaces: ['serbia'],
  office: 'RS',
  status: 'ACTIVE',
  sessionId: 'sess-rs-decider-test',
  expiresAt: '2026-12-20T08:00:00.000Z',
};

const bdTransSession: StaffSession = {
  staffId: 'stf-bd-trans-08',
  email: 'trans@owbd.test',
  fullName: 'BD Translator',
  authorizedRoles: ['BD_TRANSLATOR'],
  activeRole: 'BD_TRANSLATOR',
  authorizedWorkspaces: ['bangladesh'],
  office: 'BD',
  status: 'ACTIVE',
  sessionId: 'sess-bd-trans-test',
  expiresAt: '2026-12-20T08:00:00.000Z',
};

const bdGovSession: StaffSession = {
  staffId: 'stf-bd-gov-09',
  email: 'gov@owbd.test',
  fullName: 'BD Gov Recorder',
  authorizedRoles: ['BD_GOV_RECORDER'],
  activeRole: 'BD_GOV_RECORDER',
  authorizedWorkspaces: ['bangladesh'],
  office: 'BD',
  status: 'ACTIVE',
  sessionId: 'sess-bd-gov-test',
  expiresAt: '2026-12-20T08:00:00.000Z',
};

const bdLeadSession: StaffSession = {
  staffId: 'stf-bd-lead-10',
  email: 'lead@owbd.test',
  fullName: 'BD Lead',
  authorizedRoles: ['BD_LEAD'],
  activeRole: 'BD_LEAD',
  authorizedWorkspaces: ['bangladesh'],
  office: 'BD',
  status: 'ACTIVE',
  sessionId: 'sess-bd-lead-test',
  expiresAt: '2026-12-20T08:00:00.000Z',
};

function makeSlotFile(fieldId: string): UploadedFileSlotRecord {
  return {
    fileId: `file-${fieldId}`,
    linkId: `lnk-${fieldId}`,
    fieldId,
    labelEn: fieldId,
    labelBn: fieldId,
    fileName: `${fieldId}.pdf`,
    mimeType: 'application/pdf',
    sizeBytes: 1024,
    sha256: `sha256:${fieldId}-digest`,
    uploadedAt: '2026-12-20T00:00:00.000Z',
    uploadedBy: 'Test Operator',
    status: 'ATTACHED',
  };
}

describe('OW14 Admin Frontend Closure & Safety Invariants', () => {
  it('enforces exact 8 named FM05 document slots (6 required, 2 optional)', () => {
    assert.equal(OW14_FM05_DOCUMENT_SLOTS.length, 8);
    assert.equal(FM05_DOCUMENT_SLOTS.length, 8);
    const required = OW14_FM05_DOCUMENT_SLOTS.filter((s) => s.required).map((s) => s.fieldId);
    const optional = OW14_FM05_DOCUMENT_SLOTS.filter((s) => !s.required).map((s) => s.fieldId);
    assert.deepEqual(required, [
      'F-0260',
      'F-0261',
      'F-0262',
      'F-0263',
      'F-0264',
      'OW14-F02',
    ]);
    assert.deepEqual(optional, ['OW14-F01', 'OW14-F03']);

    const missingCheck = validateOw14Fm05Documents(required.slice(0, 5).map(makeSlotFile));
    assert.equal(missingCheck.valid, false);
    assert.ok(missingCheck.errors['OW14-F02']);

    const reqOnlyCheck = validateOw14Fm05Documents(required.map(makeSlotFile));
    assert.equal(reqOnlyCheck.valid, true);
  });

  it('tracks the 68 R3 and 9 integrated OW14 contracts separately', () => {
    assert.equal(ADMIN_OPERATIONS_REGISTRY.length, 68);
    assert.equal(OW14_OPERATIONS_REGISTRY.length, 9);
    assert.deepEqual(
      OW14_OPERATIONS_REGISTRY.map((o) => o.operationId),
      ['N01', 'N02', 'N03', 'N04', 'N05', 'N06', 'N07', 'N08', 'N09'],
    );
    for (const op of OW14_OPERATIONS_REGISTRY) {
      assert.equal(op.status, 'API_INTEGRATED');
      assert.equal(op.gatewayRouteConfirmed, true);
      assert.ok(op.sqlDependency?.startsWith('owbd_office_'));
    }
  });

  it('enforces separation of duties: SUPER_ADMIN denied operational OW14 actions', () => {
    for (const action of [
      'RS_LEGAL_EDIT',
      'RS_FINAL_DECIDE',
      'RS_REFER_TO_GOV',
      'BD_TRANSLATION_EDIT',
      'BD_RECORD_GOV_DECISION',
    ] as const) {
      assert.equal(
        canPerformAction({ session: superAdminSession, action }),
        false,
        `SUPER_ADMIN must be denied ${action}`,
      );
    }
    assert.equal(
      canPerformAction({ session: rsLegalSession, action: 'RS_LEGAL_EDIT', requiredOffice: 'RS' }),
      true,
    );
    assert.equal(
      canPerformAction({ session: rsFinalSession, action: 'RS_FINAL_DECIDE', requiredOffice: 'RS' }),
      true,
    );
    assert.equal(
      canPerformAction({ session: rsFinalSession, action: 'RS_REFER_TO_GOV', requiredOffice: 'RS' }),
      true,
    );
    assert.equal(canPerformAction({ session: rsDeciderSession, action: 'RS_FINAL_DECIDE', requiredOffice: 'RS' }), false);
    assert.equal(canPerformAction({ session: rsDeciderSession, action: 'RS_REFER_TO_GOV', requiredOffice: 'RS' }), false);
    assert.equal(canPerformAction({ session: rsDeciderSession, action: 'BD_ISSUE_EVIDENCE_REQUEST', requiredOffice: 'RS' }), true);
    assert.equal(canPerformAction({ session: rsDeciderSession, action: 'RS_RESOLVE_REQUEST', requiredOffice: 'RS' }), true);

    const dashboard = readFileSync(resolve(process.cwd(), 'src/features/serbia/SerbiaDashboardPage.tsx'), 'utf8');
    const caseDetail = readFileSync(resolve(process.cwd(), 'src/features/serbia/SerbiaCaseDetailPage.tsx'), 'utf8');
    const finalReview = readFileSync(resolve(process.cwd(), 'src/features/serbia/OfficeFinalReview.tsx'), 'utf8');
    const pendingNotices = readFileSync(resolve(process.cwd(), 'src/features/serbia/OfficePendingNotices.tsx'), 'utf8');
    assert.match(dashboard, /session\?\.activeRole === 'RS_DECIDER' \|\| session\?\.activeRole === 'RS_FINAL'/);
    assert.match(caseDetail, /session\?\.activeRole === 'RS_DECIDER' \|\| session\?\.activeRole === 'RS_FINAL'/);
    assert.match(finalReview, /role === 'RS_FINAL' && view\.allowedActions\.includes\('A42'\)/);
    assert.match(finalReview, /role === 'RS_FINAL' && view\.allowedActions\.includes\('N04'\)/);
    assert.match(pendingNotices, /session\?\.activeRole === 'RS_FINAL'/);
    assert.equal(
      canPerformAction({ session: bdTransSession, action: 'BD_TRANSLATION_EDIT', requiredOffice: 'BD' }),
      true,
    );
    assert.equal(
      canPerformAction({ session: bdGovSession, action: 'BD_RECORD_GOV_DECISION', requiredOffice: 'BD' }),
      true,
    );
    assert.equal(
      canPerformAction({ session: bdLeadSession, action: 'BD_RECORD_GOV_DECISION', requiredOffice: 'BD' }),
      false,
      'BD_LEAD approves evidence corrections through the lead queue; only the assigned recorder records a government decision',
    );
  });

  it('validates atomic EN+SR legal report submission, Final Checker decisions, Referral, Translation, and Gov Decision', () => {
    // Legal missing SR
    const legalFail = validateLegalAssessmentSubmission({
      pinnedPhysicalReportRef: 'file-f0279',
      englishReportPresent: true,
      serbianReportPresent: false,
      englishDigest: 'sha256:en',
      serbianDigest: null,
    });
    assert.equal(legalFail.valid, false);
    assert.ok(legalFail.errors.serbianReport);

    // Final Checker Reject with whitespace comment fails
    const rejectFail = validateFinalCheckerDecision({
      action: 'REJECT',
      legalSubmitted: true,
      comment: '    ',
      activeDurationOptionIds: [],
    });
    assert.equal(rejectFail.valid, false);
    assert.ok(rejectFail.errors.comment);

    // Final Checker Pending disabled safely when zero active policies published
    const pendingFail = validateFinalCheckerDecision({
      action: 'PENDING',
      legalSubmitted: true,
      comment: '',
      pendingDurationOptionId: null,
      activeDurationOptionIds: [],
    });
    assert.equal(pendingFail.valid, false);
    assert.ok(pendingFail.errors.pendingDurationOptionId);

    // Referral requires nonblank reason
    assert.equal(validateReferralSubmission('   ').valid, false);
    assert.equal(validateReferralSubmission('Complex diplomatic verification required').valid, true);

    // Translation stale EN/SR digest mismatch fails
    const staleTr = validateTranslationSubmission({
      banglaReportPresent: true,
      pinnedEnDigest: 'sha256:old-en',
      currentEnDigest: 'sha256:new-en',
      pinnedSrDigest: 'sha256:sr',
      currentSrDigest: 'sha256:sr',
    });
    assert.equal(staleTr.valid, false);
    assert.ok(staleTr.errors.sourceStale);

    // Government decision requires valid outcome + provenance
    assert.equal(
      validateGovernmentDecisionSubmission({ outcome: '', provenanceReference: 'MOFA-2026-01' }).valid,
      false,
    );
    assert.equal(
      validateGovernmentDecisionSubmission({ outcome: 'APPROVE', provenanceReference: 'MOFA-2026-01' }).valid,
      true,
    );
  });

  it('enforces exact 5-destination distribution order, stale translation denial, duplicate referral denial, and single-winner gov decision', async () => {
    assert.deepEqual(OW14_FIVE_DESTINATIONS, [
      'OWBD',
      'BD_MINISTRY',
      'BMET',
      'RS_OFFICE',
      'ARCHIVE',
    ]);

    // Stale translation digest rejected on case-rs-2007
    const tr = await adminApi.getTranslation('case-rs-2007');
    assert.ok(tr.data);
    await adminApi.saveTranslationDraft({
      caseId: 'case-rs-2007',
      expectedRevision: tr.data.revision,
      banglaText: 'অনূদিত আইনি প্রতিবেদন সারসংক্ষেপ',
      banglaFileName: 'legal-bn-v1.pdf',
      actor: bdTransSession,
    });
    const trAfterSave = await adminApi.getTranslation('case-rs-2007');
    await assert.rejects(
      () =>
        adminApi.submitTranslation({
          caseId: 'case-rs-2007',
          expectedRevision: trAfterSave.data!.revision,
          expectedSourceEnDigest: 'sha256:stale-en-digest',
          expectedSourceSrDigest: trAfterSave.data!.sourceLegalSrDigest,
          actor: bdTransSession,
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'STALE_SOURCE',
    );

    // Referral: Super Admin denied, duplicate referral denied on case-rs-2008
    const govCase = await adminApi.getSerbiaCase('case-rs-2008');
    await assert.rejects(
      () =>
        adminApi.submitCaseReferral({
          caseId: 'case-rs-2008',
          expectedRevision: govCase.data!.revision,
          reason: 'Escalating for Ministry review.',
          actor: superAdminSession,
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'FORBIDDEN',
    );
    await assert.rejects(
      () =>
        adminApi.submitCaseReferral({
          caseId: 'case-rs-2008',
          expectedRevision: govCase.data!.revision,
          reason: 'Duplicate referral attempt.',
          actor: rsFinalSession,
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'DUPLICATE_REFERRAL',
    );

    // Single-winner simulated Ministry decision on case-rs-2008
    const recorded = await adminApi.recordGovernmentDecision({
      caseId: 'case-rs-2008',
      expectedRevision: govCase.data!.revision,
      outcome: 'GOV_APPROVED',
      provenanceReference: 'MOFA-SIM-2026-900',
      evidenceNote: 'Simulated Ministry verification approval recorded with reference letter.',
      actor: bdGovSession,
    });
    assert.ok(recorded.data && 'simulated' in recorded.data);
    assert.equal(recorded.data.simulated, true);
    assert.equal(recorded.data.outcome, 'GOV_APPROVED');
    await assert.rejects(
      () =>
        adminApi.recordGovernmentDecision({
          caseId: 'case-rs-2008',
          expectedRevision: govCase.data!.revision + 1,
          outcome: 'GOV_REJECTED',
          provenanceReference: 'MOFA-SIM-2026-901',
          evidenceNote: 'Conflicting second outcome attempt.',
          actor: bdGovSession,
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'ALREADY_RECORDED',
    );
  });

  it('registers SC54–SC59 routes and aliases and excludes SC37/FM24 from active controls', () => {
    const routerSrc = readFileSync(resolve('src/app/router/AppRouter.tsx'), 'utf8');
    for (const route of [
      '/serbia/legal',
      '/serbia/cases/:caseId/legal',
      '/bangladesh/translation',
      '/bangladesh/cases/:caseId/translation',
      '/bangladesh/referrals',
      '/bangladesh/cases/:caseId/government-decision',
      '/rs/legal',
      '/rs/cases/:caseId/legal',
      '/bd/translation',
      '/bd/cases/:caseId/translation',
      '/bd/referrals',
      '/bd/cases/:caseId/government-decision',
    ]) {
      assert.ok(routerSrc.includes(route), `AppRouter must register ${route}`);
    }

    const rsDetailSrc = readFileSync(resolve('src/features/serbia/SerbiaCaseDetailPage.tsx'), 'utf8');
    assert.ok(!rsDetailSrc.includes('vetoAutoApproval'), 'Active SC37 vetoAutoApproval must be removed from SerbiaCaseDetailPage');
    assert.ok(!rsDetailSrc.includes('RS_VETO_AUTO_APPROVAL'), 'RS_VETO_AUTO_APPROVAL must be removed from SerbiaCaseDetailPage');
    assert.ok(!rsDetailSrc.includes('vetoOpen'), 'vetoOpen dialog must be removed from SerbiaCaseDetailPage');

    const policiesSrc = readFileSync(resolve('src/features/administration/PoliciesCalendarPage.tsx'), 'utf8');
    assert.ok(
      policiesSrc.includes('ow14ExcludedFm24Notice') && policiesSrc.includes('ow14PendingPoliciesTitle'),
      'PoliciesCalendarPage must show OW14 excluded FM24 notice and Pending duration policies section',
    );
  });
});
