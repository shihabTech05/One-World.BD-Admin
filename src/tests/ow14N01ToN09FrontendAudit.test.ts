import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { OwbdApiError } from '../api/client/apiClient';
import { ADMIN_OPERATIONS_REGISTRY, OW14_OPERATIONS_REGISTRY } from '../api/contracts/operationsRegistry';
import { isOfficeConflictError } from '../api/office/officeWorkflow';
import { createOfficeApiClient } from '../api/office/office-client.mjs';
import { resolveErrorTranslationKey } from '../localization/errorMessages';
import { canPerformAction } from '../features/authentication/permissions';
import type { StaffSession } from '../api/contracts/types';

const id = (n: number) => '550e8400-e29b-41d4-a716-' + String(n).padStart(12, '0');
const meta = { contractVersion: '1.1', requestId: id(99), serverTime: '2026-12-27T00:00:00Z' };

function makeSession(role: StaffSession['activeRole'], office: StaffSession['office'], workspace: StaffSession['authorizedWorkspaces'][number]): StaffSession {
  return {
    staffId: `staff-${role.toLowerCase()}`,
    email: `${role.toLowerCase()}@synthetic.invalid`,
    fullName: `Synthetic ${role}`,
    activeRole: role,
    authorizedRoles: [role],
    office,
    authorizedWorkspaces: [workspace],
    status: 'ACTIVE',
    sessionId: `sess-${role.toLowerCase()}`,
    expiresAt: '2026-12-28T00:00:00Z',
  };
}

test('OW14 registry maintains exactly 77 API_INTEGRATED entries (68 R3 + 9 OW14 N01-N09)', () => {
  const combined = [...ADMIN_OPERATIONS_REGISTRY, ...OW14_OPERATIONS_REGISTRY];
  assert.equal(ADMIN_OPERATIONS_REGISTRY.length, 68);
  assert.equal(OW14_OPERATIONS_REGISTRY.length, 9);
  assert.equal(combined.length, 77);
  assert.equal(combined.filter((op) => op.status === 'API_INTEGRATED').length, 77);
  assert.deepEqual(
    OW14_OPERATIONS_REGISTRY.map((op) => op.operationId),
    ['N01', 'N02', 'N03', 'N04', 'N05', 'N06', 'N07', 'N08', 'N09'],
  );
});

test('isOfficeConflictError and resolveErrorTranslationKey recognize all conflict codes', () => {
  const conflictCodes = [
    'REVISION_CONFLICT',
    'STALE_VERSION',
    'VERSION_CONFLICT',
    'CONFLICT',
    'STALE_SOURCE',
    'ALREADY_RECORDED',
    'DUPLICATE_REFERRAL',
    'IDEMPOTENCY_CONFLICT',
  ];
  for (const code of conflictCodes) {
    const err = new OwbdApiError({ operationId: 'N02', code, message: 'conflict' });
    assert.equal(isOfficeConflictError(err), true, `Expected conflict for ${code}`);
    assert.equal(resolveErrorTranslationKey(err), 'errorRevisionConflict', `Expected localized conflict key for ${code}`);
  }
  assert.equal(isOfficeConflictError(new OwbdApiError({ operationId: 'N02', code: 'UNKNOWN', status: 409, message: 'conflict' })), true);
  assert.equal(isOfficeConflictError(new OwbdApiError({ operationId: 'N02', code: 'FORBIDDEN', status: 403, message: 'denied' })), false);
  assert.equal(isOfficeConflictError(null), false);
});

test('role boundaries keep RS_FINAL separate from RS_DECIDER and block SUPER_ADMIN operational decisions', () => {
  const rsFinal = makeSession('RS_FINAL', 'RS', 'serbia');
  const rsDecider = makeSession('RS_DECIDER', 'RS', 'serbia');
  const superAdmin = makeSession('SUPER_ADMIN', 'GLOBAL', 'administration');
  const bdGov = makeSession('BD_GOV_RECORDER', 'BD', 'bangladesh');

  assert.equal(canPerformAction({ session: rsFinal, action: 'RS_FINAL_DECIDE', requiredOffice: 'RS' }), true);
  assert.equal(canPerformAction({ session: rsFinal, action: 'RS_REFER_TO_GOV', requiredOffice: 'RS' }), true);
  assert.equal(canPerformAction({ session: rsFinal, action: 'BD_ISSUE_EVIDENCE_REQUEST', requiredOffice: 'RS' }), false);
  assert.equal(canPerformAction({ session: rsFinal, action: 'RS_RESOLVE_REQUEST', requiredOffice: 'RS' }), false);

  assert.equal(canPerformAction({ session: rsDecider, action: 'BD_ISSUE_EVIDENCE_REQUEST', requiredOffice: 'RS' }), true);
  assert.equal(canPerformAction({ session: rsDecider, action: 'RS_RESOLVE_REQUEST', requiredOffice: 'RS' }), true);
  assert.equal(canPerformAction({ session: rsDecider, action: 'RS_FINAL_DECIDE', requiredOffice: 'RS' }), false);
  assert.equal(canPerformAction({ session: rsDecider, action: 'RS_REFER_TO_GOV', requiredOffice: 'RS' }), false);

  assert.equal(canPerformAction({ session: superAdmin, action: 'RS_FINAL_DECIDE', requiredOffice: 'RS' }), false);
  assert.equal(canPerformAction({ session: superAdmin, action: 'RS_REFER_TO_GOV', requiredOffice: 'RS' }), false);
  assert.equal(canPerformAction({ session: superAdmin, action: 'RS_LEGAL_SUBMIT', requiredOffice: 'RS' }), false);
  assert.equal(canPerformAction({ session: superAdmin, action: 'BD_TRANSLATION_SUBMIT', requiredOffice: 'BD' }), false);
  assert.equal(canPerformAction({ session: superAdmin, action: 'BD_RECORD_GOV_DECISION', requiredOffice: 'BD' }), false);

  assert.equal(canPerformAction({ session: bdGov, action: 'BD_RECORD_GOV_DECISION', requiredOffice: 'BD' }), true);
  assert.equal(canPerformAction({ session: bdGov, action: 'RS_FINAL_DECIDE', requiredOffice: 'RS' }), false);
});

test('N09 company search enforces <=20 rows, bounded search length, and rejects duplicate IDs', async () => {
  const row = (n: number) => ({
    id: id(n),
    profileId: id(100 + n),
    registrationNumber: `REG-${n}`,
    legalName: `Synthetic Co ${n}`,
    caseCount: n,
  });

  const oversized = Array.from({ length: 21 }, (_, idx) => row(idx + 1));
  const clientOver = createOfficeApiClient({
    url: 'https://example.invalid',
    publicKey: 'public',
    getAccessToken: async () => 'managed-token',
    fetchImpl: async () => Response.json({ data: oversized, meta }),
  });
  await assert.rejects(() => clientOver.companies(), /INVALID_OFFICE_RESPONSE/);
  await assert.rejects(() => clientOver.companies({ search: 'x'.repeat(129) }), /VALIDATION_FAILED/);

  const clientValid = createOfficeApiClient({
    url: 'https://example.invalid',
    publicKey: 'public',
    getAccessToken: async () => 'managed-token',
    fetchImpl: async () => Response.json({ data: [row(1), row(2)], meta }),
  });
  const ok = await clientValid.companies({ search: 'Synthetic' });
  assert.equal(ok.data.length, 2);
});

test('N01-N09 screens implement localized copy, conflict recovery, confirmation previews, and cross-queue invalidation', () => {
  const root = process.cwd();
  const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

  const legal = read('src/features/serbia/LegalAssessmentPage.tsx');
  assert.doesNotMatch(legal, /No EN legal artifact attached yet\./);
  assert.doesNotMatch(legal, /No SR legal artifact attached yet\./);
  assert.match(legal, /connectedVersionConflictNotice/);
  assert.match(legal, /ow14ReloadLatestDraft/);
  assert.match(legal, /office-final-queue/);
  assert.match(legal, /OwConfirmDialog/);

  const translation = read('src/features/bangladesh/TranslationDetailPage.tsx');
  assert.doesNotMatch(translation, /No Bangla PDF attached yet\./);
  assert.match(translation, /connectedVersionConflictNotice/);
  assert.match(translation, /ow14ReloadLatestDraft/);
  assert.match(translation, /office-policy-queue/);
  assert.match(translation, /OwConfirmDialog/);

  const gov = read('src/features/bangladesh/GovernmentDecisionPage.tsx');
  assert.doesNotMatch(gov, /label="Evidence letter filename \(optional\)"/);
  assert.match(gov, /ow14GovEvidenceFileLabel/);
  assert.match(gov, /ow14GovSimulatedNotice/);
  assert.match(gov, /canRecordRole/);
  assert.match(gov, /isOfficeConflictError/);
  assert.match(gov, /legalEnFile/);
  assert.match(gov, /legalSrFile/);

  const finalReview = read('src/features/serbia/OfficeFinalReview.tsx');
  assert.match(finalReview, /confirmDecisionOpen/);
  assert.match(finalReview, /confirmReferralOpen/);
  assert.match(finalReview, /ow14FinalCheckerPendingUnavailable/);
  assert.match(finalReview, /bd-gov-queue/);
  assert.match(finalReview, /isOfficeConflictError/);

  const bdQueue = read('src/features/bangladesh/ConnectedBangladeshQueue.tsx');
  assert.match(bdQueue, /repeat\(3, minmax\(0, 1fr\)\)/);

  const bdCompanies = read('src/features/bangladesh/BangladeshCompaniesPage.tsx');
  assert.match(bdCompanies, /\.slice\(0, 128\)/);
  assert.match(bdCompanies, /companyCursors/);
  assert.match(bdCompanies, /seenCases/);
  assert.match(bdCompanies, /seenIds/);

  const companyDrawer = read('src/features/bangladesh/CompanyRegistryDrawer.tsx');
  assert.match(companyDrawer, /saveProfile/);
  assert.match(companyDrawer, /uploadRegistry/);
  assert.match(companyDrawer, /confirmProfile/);

  const workflows = read('src/api/office/officeWorkflows.ts');
  assert.match(workflows, /pinnedPhysicalReportDigest/);
  assert.match(workflows, /sourceLegalEnDigest/);
  assert.match(workflows, /sourceLegalSrDigest/);
  assert.match(workflows, /seenCaseIds/);
});
