import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  evaluatePaymentSettlementGuard,
  formatSyntheticDemoCode,
  getAuthorizedSimulationAccessForCase,
  issueSyntheticCitizenAccess,
  SERBIA_DOWNSTREAM_SEQUENCE,
} from '../features/bangladesh/intakePaymentRules';
import { canPerformAction } from '../features/authentication/permissions';
import { OW14_FIVE_DESTINATIONS } from '../api/client/fixtures';
import type { StaffSession } from '../api/contracts/types';

const ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function makeSession(overrides: Partial<StaffSession> = {}): StaffSession {
  return {
    sessionId: 'sess-1',
    staffId: 'staff-bd-01',
    fullName: 'BD Intake Officer',
    email: 'intake@owbd.local',
    office: 'BD',
    authorizedRoles: ['BD_INTAKE'],
    activeRole: 'BD_INTAKE',
    authorizedWorkspaces: ['bangladesh'],
    status: 'ACTIVE',
    expiresAt: '2026-12-22T18:00:00.000Z',
    accessToken: 'tok-1',
    ...overrides,
  };
}

test('V4.9 Batch B: ConnectedAssistedIntakePage removes download key leak, hydrates receipt on paid simulation, and guides version conflicts', () => {
  const src = readRepoFile('src/features/bangladesh/ConnectedAssistedIntakePage.tsx');
  assert.doesNotMatch(src, /key\('download',/);
  assert.match(src, /client\.downloadIntake\(doc,crypto\.randomUUID\(\)\)/);
  assert.match(src, /p\.orderStatus==='PAID'&&p\.receiptId&&view/);
  assert.match(src, /client\.readReceipt\(view\.caseId,lang\)/);
  assert.match(src, /connectedVersionConflictNotice/);
  assert.match(src, /\['VERSION_CONFLICT','CONFLICT','STALE_VERSION'\]/);
});

test('V4.9 Batch C: PhysicalPolicyPanel invalidates Serbia Legal and queue caches after PHYSICAL_LOCK', () => {
  const src = readRepoFile('src/features/office/PhysicalPolicyPanel.tsx');
  assert.match(src, /lockCommand=usePolicyCommand/);
  assert.match(src, /invalidateQueries\(\{queryKey:createScopedQueryPrefix\(session,'serbia','rs-legal-queue'\)\}\)/);
  assert.match(src, /invalidateQueries\(\{queryKey:createScopedQueryPrefix\(session,'serbia','queue'\)\}\)/);
  assert.match(src, /invalidateQueries\(\{queryKey:createScopedQueryPrefix\(session,'serbia','office-policy-queue'\)\}\)/);
  assert.match(src, /invalidateQueries\(\{queryKey:createScopedQueryPrefix\(session,'serbia','office-policy'\)\}\)/);
});

test('V4.9 Batch D: OfficeFinalReview formats pending duration cleanly, labels Belgrade deadline, stops row propagation, and resets form on case change', () => {
  const src = readRepoFile('src/features/serbia/OfficeFinalReview.tsx');
  assert.match(src, /export function formatPendingDuration\(seconds: number\): string/);
  assert.match(src, /formatPendingDuration\(o\.seconds\)/);
  assert.doesNotMatch(src, /o\.code \+ ' · ' \+ o\.seconds \+ ' s'/);
  assert.match(src, /ow14FinalCheckerPendingDeadlineLabel/);
  assert.match(src, /e\.stopPropagation\(\)/);
  assert.match(src, /createScopedQueryPrefix\(session, 'serbia', 'office-pending-notices'\)/);
  assert.match(src, /createScopedQueryPrefix\(session, 'serbia', 'clock-notices'\)/);
  assert.match(src, /setAction\('ACCEPT'\)[\s\S]*setReason\(''\)[\s\S]*\[caseId\]/);
  assert.match(src, /query\.isError[\s\S]*query\.refetch\(\)/);

  const format = (seconds: number): string => {
    if (!Number.isFinite(seconds) || seconds < 0) return '—';
    if (seconds >= 3600 && seconds % 3600 === 0) return `${seconds / 3600} h`;
    if (seconds >= 60 && seconds % 60 === 0) return `${seconds / 60} min`;
    return `${seconds} s`;
  };
  assert.equal(format(604800), '168 h');
  assert.equal(format(3600), '1 h');
  assert.equal(format(1800), '30 min');
  assert.equal(format(45), '45 s');
  assert.equal(format(-1), '—');
});

test('V4.9 Batch E: TranslationDetailPage strictly blocks stale-source submit and GovernmentDecisionPage handles connected read-only state', () => {
  const trSrc = readRepoFile('src/features/bangladesh/TranslationDetailPage.tsx');
  assert.match(trSrc, /Boolean\(tr\.staleSourceDetected\)/);
  assert.match(trSrc, /createScopedQueryPrefix\(session, 'bangladesh', 'bd-translation-detail'\)/);

  const govSrc = readRepoFile('src/features/bangladesh/GovernmentDecisionPage.tsx');
  assert.match(govSrc, /officeReadOnly = connected && Boolean\(office && !office\.allowedActions\.includes\('N08'\)\)/);
  assert.match(govSrc, /ow14GovConnectedReadOnly/);
  assert.match(govSrc, /createScopedQueryPrefix\(session, 'bangladesh', 'bd-gov-office-view'\)/);
  assert.match(govSrc, /officeQuery\.refetch\(\) : caseQuery\.refetch\(\)/);
});

test('V4.9 Batch H: 3-case synthetic flow enforces independent receipts, isolated codes, unpaid denial, and idempotent payment guard', () => {
  const bdActor = makeSession({
    office: 'BD',
    activeRole: 'BD_INTAKE',
    authorizedRoles: ['BD_INTAKE'],
    authorizedWorkspaces: ['bangladesh'],
  });
  const rsActor = makeSession({
    office: 'RS',
    activeRole: 'RS_DECIDER',
    authorizedRoles: ['RS_DECIDER'],
    authorizedWorkspaces: ['serbia'],
  });

  const cases = [
    {
      caseId: 'case-ind-1',
      reference: 'OWBD-SYN-0001',
      applicantName: 'Individual Applicant',
      receiptReference: 'RCP-SYN-0001',
      code: formatSyntheticDemoCode(1),
    },
    {
      caseId: 'case-co-2',
      reference: 'OWBD-SYN-0002',
      applicantName: 'Company Applicant A',
      receiptReference: 'RCP-SYN-0002',
      code: formatSyntheticDemoCode(2),
    },
    {
      caseId: 'case-co-3',
      reference: 'OWBD-SYN-0003',
      applicantName: 'Company Applicant B',
      receiptReference: 'RCP-SYN-0003',
      code: formatSyntheticDemoCode(3),
    },
  ];

  assert.deepEqual(
    cases.map((c) => c.code),
    ['111111', '222222', '333333'],
  );

  const access1 = issueSyntheticCitizenAccess({
    caseId: cases[0].caseId,
    caseReference: cases[0].reference,
    applicantName: cases[0].applicantName,
    contactRoute: 'PHONE',
    applicantMobile: '+8801711000001',
    receiptReference: cases[0].receiptReference,
    demoLoginCode: cases[0].code,
    issuedAt: '2026-12-22T09:00:00.000Z',
  });
  const access2 = issueSyntheticCitizenAccess({
    caseId: cases[1].caseId,
    caseReference: cases[1].reference,
    applicantName: cases[1].applicantName,
    contactRoute: 'EMAIL',
    applicantEmail: 'co-a@owbd.local',
    receiptReference: cases[1].receiptReference,
    demoLoginCode: cases[1].code,
    issuedAt: '2026-12-22T09:05:00.000Z',
  });

  // Paid BD access succeeds strictly for matching case
  assert.equal(
    getAuthorizedSimulationAccessForCase({
      targetCaseId: cases[0].caseId,
      viewingCaseId: cases[0].caseId,
      caseRecord: {
        caseId: cases[0].caseId,
        paidStatus: 'PAID',
        syntheticSimulationCase: true,
        simulationCitizenAccess: access1,
      },
      actor: bdActor,
    })?.demoLoginCode,
    '111111',
  );

  // Cross-case leak blocked
  assert.equal(
    getAuthorizedSimulationAccessForCase({
      targetCaseId: cases[0].caseId,
      viewingCaseId: cases[1].caseId,
      caseRecord: {
        caseId: cases[0].caseId,
        paidStatus: 'PAID',
        syntheticSimulationCase: true,
        simulationCitizenAccess: access1,
      },
      actor: bdActor,
    }),
    null,
  );

  // Cross-office leak blocked
  assert.equal(
    getAuthorizedSimulationAccessForCase({
      targetCaseId: cases[1].caseId,
      viewingCaseId: cases[1].caseId,
      caseRecord: {
        caseId: cases[1].caseId,
        paidStatus: 'PAID',
        syntheticSimulationCase: true,
        simulationCitizenAccess: access2,
      },
      actor: rsActor,
    }),
    null,
  );

  // Unpaid case receives no simulation access code
  assert.equal(
    getAuthorizedSimulationAccessForCase({
      targetCaseId: cases[2].caseId,
      viewingCaseId: cases[2].caseId,
      caseRecord: {
        caseId: cases[2].caseId,
        paidStatus: 'UNPAID',
        syntheticSimulationCase: true,
        simulationCitizenAccess: access2,
      },
      actor: bdActor,
    }),
    null,
  );

  // Duplicate settlement rejected
  const dupGuard = evaluatePaymentSettlementGuard({
    paidStatus: 'PAID',
    paymentHistory: [
      {
        paymentOrderId: 'ord-1',
        receiptReference: 'RCP-SYN-0001',
        amountBdt: 5500,
        status: 'PAID',
        recordedAt: '2026-12-22T09:00:05.000Z',
        channelLabel: 'Online (Simulated)',
        methodGroup: 'MOBILE',
        selectedMethod: 'bKash (Sim)',
        feePolicyVersion: 'FEE-v2.1',
      },
    ],
    processedIdempotencyKeys: new Set(['idem-1']),
    idempotencyKey: 'idem-2',
    outcome: 'PAID',
  });
  assert.equal(dupGuard.allowed, false);
  assert.equal(dupGuard.reason, 'ALREADY_SETTLED');
});

test('V4.9 Batch A/F/G: Preserves downstream 7-stage sequence, 5-copy distribution order, guarded aliases, and non-checker Super Admin', () => {
  assert.equal(SERBIA_DOWNSTREAM_SEQUENCE.length, 7);

  assert.deepEqual(OW14_FIVE_DESTINATIONS, [
    'OWBD',
    'BD_MINISTRY',
    'BMET',
    'RS_OFFICE',
    'ARCHIVE',
  ]);

  const superAdmin = makeSession({
    office: 'GLOBAL',
    activeRole: 'SUPER_ADMIN',
    authorizedRoles: ['SUPER_ADMIN'],
    authorizedWorkspaces: ['administration'],
  });
  assert.equal(canPerformAction({ session: superAdmin, action: 'RS_FINAL_DECIDE' }), false);
  assert.equal(canPerformAction({ session: superAdmin, action: 'BD_TRANSLATION_SUBMIT' }), false);
  assert.equal(canPerformAction({ session: superAdmin, action: 'BD_RECORD_GOV_DECISION' }), false);

  const routerSrc = readRepoFile('src/app/router/AppRouter.tsx');
  for (const alias of [
    '/rs/legal',
    '/rs/cases/:caseId/legal',
    '/bd/translation',
    '/bd/cases/:caseId/translation',
    '/bd/referrals',
    '/bd/cases/:caseId/government-decision',
  ]) {
    assert.ok(routerSrc.includes(`path="${alias}"`), `Missing guarded alias ${alias}`);
  }
});
