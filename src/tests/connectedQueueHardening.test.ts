import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { readBangladeshIntakeQueue } from '../api/office/bangladesh-intake-queue';
import type { BangladeshIntakePage } from '../api/office/office-client.mjs';
import {
  canRunSimulatedPayment,
  clampTablePage,
  extractValidReceipt,
  mergeConnectedRosterItems,
} from '../features/bangladesh/connectedQueueMappers';
import { validateConnectedIntake } from '../features/bangladesh/connectedIntakeValidation';
import { filterAndPaginateRoster } from '../features/bangladesh/intakePaymentRules';
import { intakeText } from '../localization/connectedIntake';
import { formatStatusLabel } from '../utilities/formatters';
import type { ApplicationIntakeSnapshot } from '../api/contracts/types';

const ROOT = process.cwd();
const readRepoFile = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

const uuidFor = (n: number) => `550e8400-e29b-41d4-a716-${String(n).padStart(12, '0')}`;
const makeRow = (n: number, overrides: Partial<BangladeshIntakePage['items'][number]> = {}) => ({
  caseId: uuidFor(n),
  reference: `OWBD-SYN-${String(n).padStart(4, '0')}`,
  companyId: null,
  companyName: null,
  applicantName: `Applicant ${n}`,
  status: 'DRAFT',
  revision: n,
  recordedAt: '2026-12-22T09:00:00.000Z',
  paid: false,
  ...overrides,
});
const makeEnvelope = (data: BangladeshIntakePage) => ({
  data,
  meta: {
    contractVersion: '1.1' as const,
    requestId: uuidFor(999),
    serverTime: '2026-12-22T09:00:00.000Z',
  },
});

test('readBangladeshIntakeQueue rejects duplicate caseIds across pages, negative revisions, and bad company fields', async () => {
  const duplicateAcrossPages = {
    bdIntakeQueue: async (_role: 'BD_INTAKE', query?: { after?: string }) =>
      makeEnvelope(
        query?.after
          ? { items: [makeRow(1)], nextCursor: null }
          : { items: [makeRow(1)], nextCursor: uuidFor(1) },
      ),
  };
  await assert.rejects(() => readBangladeshIntakeQueue(duplicateAcrossPages, 'BD_INTAKE', ''), /INVALID_RESPONSE/);

  const negativeRev = {
    bdIntakeQueue: async () => makeEnvelope({ items: [makeRow(1, { revision: -1 })], nextCursor: null }),
  };
  await assert.rejects(() => readBangladeshIntakeQueue(negativeRev, 'BD_INTAKE', ''), /INVALID_RESPONSE/);

  const badCompany = {
    bdIntakeQueue: async () =>
      makeEnvelope({
        items: [makeRow(2, { companyName: 123 as unknown as string })],
        nextCursor: null,
      }),
  };
  await assert.rejects(() => readBangladeshIntakeQueue(badCompany, 'BD_INTAKE', ''), /INVALID_RESPONSE/);
});

test('readBangladeshIntakeQueue sorts newest first with deterministic tie-breaking', async () => {
  const client = {
    bdIntakeQueue: async () =>
      makeEnvelope({
        items: [
          makeRow(1, { recordedAt: '2026-12-22T10:00:00.000Z' }),
          makeRow(3, { recordedAt: '2026-12-22T10:00:00.000Z' }),
          makeRow(2, { recordedAt: '2026-12-22T11:00:00.000Z', paid: true, status: 'IN_TRANSFER' }),
        ],
        nextCursor: null,
      }),
  };
  const sorted = await readBangladeshIntakeQueue(client, 'BD_REVIEWER', '');
  assert.deepEqual(sorted.map((r) => r.caseId), [uuidFor(2), uuidFor(1), uuidFor(3)]);
});

test('mergeConnectedRosterItems preserves two company applicants distinct statuses and avoids lying UNPAID when unmatched', () => {
  const companyId = uuidFor(50);
  const queueRows = [
    makeRow(10, {
      companyId,
      companyName: 'Padma Recruiting',
      reference: 'OWBD-CO-0010',
      applicantName: 'First Applicant',
      status: 'IN_TRANSFER',
      paid: true,
      recordedAt: '2026-12-22T10:10:00.000Z',
    }),
    makeRow(11, {
      companyId,
      companyName: 'Padma Recruiting',
      reference: 'OWBD-CO-0011',
      applicantName: 'Second Applicant',
      status: 'DRAFT',
      paid: false,
      recordedAt: '2026-12-22T10:05:00.000Z',
    }),
  ];
  const rosterRows = [
    { caseId: uuidFor(10), status: 'IN_TRANSFER', revision: 4 },
    { caseId: uuidFor(11), status: 'DRAFT', revision: 1 },
    { caseId: uuidFor(12), status: 'AWAITING_PAYMENT', revision: 3 },
  ];
  const merged = mergeConnectedRosterItems({
    rosterRows,
    queueRows,
    fallbackApplicantLabel: 'Company applicant',
    draftActionLabel: 'Resume draft',
    viewActionLabel: 'View details',
    formatStatus: (status) => status,
  });

  assert.equal(merged[0].caseId, uuidFor(10));
  assert.equal(merged[0].reference, 'OWBD-CO-0010');
  assert.equal(merged[0].applicantName, 'First Applicant');
  assert.equal(merged[0].paidStatus, 'PAID');
  assert.equal(merged[0].paymentUnknown, false);
  assert.equal(merged[0].submittedAt, '2026-12-22T10:10:00.000Z');
  assert.equal(merged[0].submittedAtUnknown, false);

  assert.equal(merged[1].caseId, uuidFor(11));
  assert.equal(merged[1].paidStatus, 'UNPAID');
  assert.equal(merged[1].paymentUnknown, false);
  assert.equal(merged[1].nextAction, 'Resume draft');

  assert.equal(merged[2].caseId, uuidFor(12));
  assert.equal(merged[2].paymentUnknown, true);
  assert.equal(merged[2].submittedAtUnknown, true);

  const unpaidFiltered = filterAndPaginateRoster(merged, {
    paymentFilter: 'UNPAID',
    page: 0,
    pageSize: 10,
  });
  assert.deepEqual(unpaidFiltered.items.map((i) => i.caseId), [uuidFor(11)]);
});

test('extractValidReceipt, canRunSimulatedPayment, and clampTablePage enforce safe payment & table states', () => {
  assert.deepEqual(
    extractValidReceipt({ receiptRef: ' RCP-100 ', total: '1100', currency: 'BDT' }),
    { receiptRef: 'RCP-100', total: '1100', currency: 'BDT' },
  );
  assert.deepEqual(
    extractValidReceipt({ receiptRef: 'RCP-101', total: 1100, currency: 'BDT' }),
    { receiptRef: 'RCP-101', total: '1100', currency: 'BDT' },
  );
  assert.equal(extractValidReceipt({ receiptRef: '', total: '1100', currency: 'BDT' }), null);
  assert.equal(extractValidReceipt({ receiptRef: 'RCP-1', total: '1100' }), null);

  assert.equal(canRunSimulatedPayment({ orderStatus: 'OPEN', allowedActions: ['A10'] }, 'BKASH_SIM'), true);
  assert.equal(canRunSimulatedPayment({ orderStatus: 'FAILED', allowedActions: ['A10'] }, 'BKASH_SIM'), true);
  assert.equal(canRunSimulatedPayment({ orderStatus: 'PENDING', allowedActions: ['A10'] }, 'BKASH_SIM'), false);
  assert.equal(canRunSimulatedPayment({ orderStatus: 'PAID', allowedActions: ['A10'] }, 'BKASH_SIM'), false);
  assert.equal(canRunSimulatedPayment({ orderStatus: 'OPEN', allowedActions: [] }, 'BKASH_SIM'), false);
  assert.equal(canRunSimulatedPayment({ orderStatus: 'OPEN', allowedActions: ['A10'] }, '  '), false);

  assert.equal(clampTablePage(3, 15, 10), 1);
  assert.equal(clampTablePage(2, 0, 10), 0);
  assert.equal(clampTablePage(-1, 25, 10), 0);
});

test('queue and connected intake labels render cleanly in EN, BN, and SR Cyrillic', () => {
  for (const status of ['PAID', 'UNPAID', 'DRAFT', 'SUBMITTED', 'IN_TRANSFER', 'BD_REVIEW', 'RS_PENDING', 'RS_PROCESSING', 'RELEASED']) {
    for (const locale of ['en', 'bn-BD', 'sr-Cyrl-RS'] as const) {
      const label = formatStatusLabel(status, locale);
      assert.ok(label.trim().length > 0 && label !== status, `${status} in ${locale}`);
    }
  }
  assert.equal(intakeText('sr-Cyrl-RS', 'Add next applicant', 'পরবর্তী আবেদনকারী যোগ করুন'), 'Додај следећег подносиоца');
  assert.equal(intakeText('sr-Cyrl-RS', 'Applications', 'আবেদন'), 'Пријаве');
  assert.equal(intakeText('sr-Cyrl-RS', 'Record reference', 'রেফারেন্স সংরক্ষণ'), 'Упиши референцу');
});

test('validateConnectedIntake accepts physical simulated references and applies conditional individual rules', () => {
  const base: ApplicationIntakeSnapshot = {
    destinationCountry: 'RS',
    serviceType: 'RS_EMPLOYMENT',
    employmentBasis: 'EMPLOYMENT_CONTRACT',
    givenNames: 'Rashed',
    surname: 'Karim',
    surnameAtBirth: '',
    nameInBangla: '',
    dateOfBirth: '1993-03-10',
    placeOfBirth: 'Dhaka',
    countryOfBirth: 'BD',
    currentNationalities: 'BD',
    nationalityAtBirth: 'BD',
    passportType: 'ORDINARY',
    otherPassportType: '',
    passportNumber: 'SYN0009',
    passportIssuingCountry: 'BD',
    passportIssuingAuthority: 'DIP',
    placeOfPassportIssue: 'Dhaka',
    passportIssueDate: '2022-01-01',
    passportExpiryDate: '2032-01-01',
    contactRoute: 'PHONE',
    applicantMobile: '+8801700000001',
    applicantEmail: '',
    addressType: 'CONTACT',
    addressCountry: 'BD',
    division: 'PBD-D03',
    district: 'PBD-D03-01',
    postalCode: '1212',
    addressLine: 'Road 1, Dhaka',
    employerLegalName: 'Serbia Plant d.o.o.',
    employerRegistrationNumber: 'APR-9991',
    employerTaxIdentifier: '',
    employerRegisteredAddress: 'Belgrade',
    employerContactPerson: '',
    employerContactPhone: '',
    employerContactEmail: '',
    jobTitle: 'Technician',
    monthlySalary: '700',
    salaryCurrency: 'EUR',
    representativeActing: false,
    applicationComments: '',
  };

  assert.deepEqual(
    validateConnectedIntake(base, 'PHONE', [], false, {
      isIndividual: true,
      acceptedSimRefFields: ['F-0260', 'F-0261', 'F-0262', 'F-0263'],
    }),
    [],
  );

  assert.deepEqual(
    validateConnectedIntake({ ...base, representativeActing: true }, 'PHONE', [], true, {
      isIndividual: false,
      acceptedSimRefFields: ['F-0260', 'F-0261', 'F-0262', 'F-0263', 'F-0264'],
    }),
    [],
  );
});

test('ConnectedAssistedIntakePage and ConnectedBangladeshQueue uphold state reset, consent invalidation, payment guards, and roster fidelity', () => {
  const intakeSrc = readRepoFile('src/features/bangladesh/ConnectedAssistedIntakePage.tsx');
  assert.match(intakeSrc, /if \(!caseId\) \{[\s\S]*setStep\(0\)/);
  assert.match(intakeSrc, /resolveIntakeCompany\(\s*view\.submittingCompanyId/);
  assert.match(intakeSrc, /key\('add-company-applicant', \[company\.id, current\.caseId\]\)/);
  assert.match(intakeSrc, /navigate\('\/bangladesh\/assisted-intake\/company\/' \+ next\.caseId/);
  assert.match(intakeSrc, /canRunSimulatedPayment\(payment,paymentMethod\)/);
  assert.match(intakeSrc, /extractValidReceipt/);
  assert.match(intakeSrc, /async function requestSimulatedAccess\(replace=false\)\s*\{\s*if\(!view\) throw Error\('INVALID_STATE'\)/);
  assert.match(intakeSrc, /client\.issueManualAccess\(view\.caseId/);
  assert.match(intakeSrc, /const isLinkedCaseCopy=choice\.licenseId[\s\S]*?if\(!isLinkedCaseCopy\)[\s\S]*?client\.removeIntakeFile\(attached\.linkId,current\.revision,[\s\S]*?client\.linkAgencyLicense/);
  assert.match(intakeSrc, /data-testid="connected-simulated-access-handoff"/);
  assert.match(intakeSrc, /data-testid="connected-simulated-login-code"/);
  assert.doesNotMatch(intakeSrc, /connectedSimulationCodeBackendNotice/);
  assert.doesNotMatch(intakeSrc, /Warning: truncated output/);
  assert.match(intakeSrc, /const latestRef=simRefs\.filter\(r=>r\.fieldId===id\)\.at\(-1\)/);
  assert.ok((intakeSrc.match(/setConsent\(false\)/g) ?? []).length >= 9);

  const companiesSrc = readRepoFile('src/features/bangladesh/BangladeshCompaniesPage.tsx');
  assert.match(companiesSrc, /mergeConnectedRosterItems/);

  const queueSrc = readRepoFile('src/features/bangladesh/ConnectedBangladeshQueue.tsx');
  assert.match(queueSrc, /formatStatusLabel\(r\.paid\?'PAID':'UNPAID',locale\)/);
  assert.doesNotMatch(queueSrc, /paidStatus:'UNPAID'/);
});
