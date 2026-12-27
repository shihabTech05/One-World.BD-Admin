import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import type {
  ApplicationIntakeSnapshot,
  BangladeshApplicationRecord,
  UploadedFileSlotRecord,
} from '../api/contracts/types';
import {
  COMPACT_SWITCHER_THRESHOLD,
  DEFAULT_PER_APPLICANT_FEE_BDT,
  ROSTER_PAGE_SIZE,
  createEmptyApplicantSlot,
  filterAndPaginateApplicantSlots,
  getAdjacentSlotId,
  removeApplicantSlot,
  summarizeApplicantSlot,
  summarizeCompanyBatch,
} from '../features/bangladesh/companyBatchState';
import { OW14_REQUIRED_FM05_FIELD_IDS } from '../utilities/validation';

const ROOT = path.resolve(import.meta.dirname, '../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function makeSnapshot(overrides: Partial<ApplicationIntakeSnapshot> = {}): ApplicationIntakeSnapshot {
  return {
    destinationCountry: 'Serbia',
    verificationService: 'Serbia Employment Verification',
    employmentBasis: 'Direct Employer Contract',
    givenNames: '',
    surname: '',
    dateOfBirth: '',
    placeOfBirth: '',
    countryOfBirth: 'Bangladesh',
    currentNationality: 'Bangladesh',
    sex: 'Male',
    maritalStatus: 'Single',
    passportNumber: '',
    passportIssueDate: '',
    passportExpiryDate: '',
    mobileNumber: '',
    emailAddress: '',
    addressLine1: '',
    division: '',
    district: '',
    employerLegalName: '',
    employerRegistrationNumber: '',
    employerAddress: '',
    employerCity: '',
    employerPhone: '',
    employerEmail: '',
    jobTitle: '',
    workLocation: '',
    ...overrides,
  } as ApplicationIntakeSnapshot;
}

function makeRequiredDocs(count: number = OW14_REQUIRED_FM05_FIELD_IDS.length): UploadedFileSlotRecord[] {
  return OW14_REQUIRED_FM05_FIELD_IDS.slice(0, count).map((fieldId, idx) => ({
    fileId: `file-${idx + 1}`,
    linkId: `lnk-${idx + 1}`,
    fieldId,
    labelEn: fieldId,
    labelBn: fieldId,
    fileName: `${fieldId}.pdf`,
    mimeType: 'application/pdf',
    sizeBytes: 12000,
    sha256: `sha256:${String(idx + 1).repeat(64)}`,
    uploadedAt: '2026-12-22T06:00:00.000Z',
    uploadedBy: 'Farhana Rahman',
    status: 'ATTACHED',
  }));
}

function makeDraftRecord(overrides: Partial<BangladeshApplicationRecord> = {}): BangladeshApplicationRecord {
  return {
    caseId: 'case-1',
    reference: 'OWBD-2026-01901',
    applicantName: 'Tanvir Ahmed',
    passportNumber: 'A12345678',
    employerDeclaredName: 'Danube Logistics d.o.o.',
    reviewStatus: 'DRAFT',
    paidStatus: 'UNPAID',
    locked: false,
    revision: 1,
    amountBdt: DEFAULT_PER_APPLICANT_FEE_BDT,
    documents: [],
    paymentHistory: [],
    ...overrides,
  } as BangladeshApplicationRecord;
}

test('createEmptyApplicantSlot clones snapshot and documents with safe defaults', () => {
  const inputSnapshot = makeSnapshot({ givenNames: 'Tanvir' });
  const inputDocs = makeRequiredDocs(1);

  const slot = createEmptyApplicantSlot({
    slotId: 'slot-1',
    snapshot: inputSnapshot,
    documents: inputDocs,
    recruitingAgencyName: 'Padma Overseas Recruiting Ltd.',
    recruitingAgencyLicenseNumber: 'RL-1441',
  });

  inputSnapshot.givenNames = 'Mutated';
  inputDocs.pop();

  assert.equal(slot.slotId, 'slot-1');
  assert.equal(slot.activeStep, 1);
  assert.equal(slot.consentAccepted, false);
  assert.equal(slot.snapshot.givenNames, 'Tanvir');
  assert.equal(slot.documents.length, 1);
  assert.equal(slot.recruitingAgencyName, 'Padma Overseas Recruiting Ltd.');
  assert.equal(slot.recruitingAgencyLicenseNumber, 'RL-1441');
});

test('summarizeApplicantSlot progresses cleanly across all 5 readiness states', () => {
  const emptySlot = createEmptyApplicantSlot({
    slotId: 's-1',
    snapshot: makeSnapshot(),
  });
  const emptySummary = summarizeApplicantSlot(emptySlot, 0, 2);
  assert.equal(emptySummary.statusKind, 'NEEDS_DETAILS');
  assert.equal(emptySummary.canRemove, true);

  const identityOnly = createEmptyApplicantSlot({
    slotId: 's-1',
    snapshot: makeSnapshot({
      givenNames: 'Tanvir',
      surname: 'Ahmed',
      passportNumber: 'A12345678',
      employerLegalName: 'Danube Logistics d.o.o.',
    }),
    documents: makeRequiredDocs(2),
  });
  const needsDocs = summarizeApplicantSlot(identityOnly, 0, 2);
  assert.equal(needsDocs.statusKind, 'NEEDS_DOCS');
  assert.equal(needsDocs.displayName, 'Tanvir Ahmed');
  assert.equal(needsDocs.identifierText, 'A12345678');
  assert.equal(needsDocs.missingRequiredDocs, OW14_REQUIRED_FM05_FIELD_IDS.length - 2);

  const readySlot = createEmptyApplicantSlot({
    slotId: 's-1',
    snapshot: identityOnly.snapshot,
    documents: makeRequiredDocs(),
  });
  const ready = summarizeApplicantSlot(readySlot, 0, 1);
  assert.equal(ready.statusKind, 'READY_TO_FINALIZE');
  assert.equal(ready.canRemove, false, 'single remaining slot must not be removable');

  const lockedSlot = createEmptyApplicantSlot({
    slotId: 's-1',
    snapshot: identityOnly.snapshot,
    documents: makeRequiredDocs(),
    draftRecord: makeDraftRecord({ locked: true, paidStatus: 'UNPAID', reviewStatus: 'AWAITING_PAYMENT' }),
  });
  assert.equal(summarizeApplicantSlot(lockedSlot, 0, 2).statusKind, 'AWAITING_PAYMENT');
  assert.equal(summarizeApplicantSlot(lockedSlot, 0, 2).canRemove, false);

  const paidSlot = createEmptyApplicantSlot({
    slotId: 's-1',
    snapshot: identityOnly.snapshot,
    documents: makeRequiredDocs(),
    draftRecord: makeDraftRecord({ locked: true, paidStatus: 'PAID', amountBdt: 6000 }),
  });
  assert.equal(summarizeApplicantSlot(paidSlot, 0, 2).statusKind, 'PAID');
  assert.equal(summarizeApplicantSlot(paidSlot, 0, 2).canRemove, false);
});

test('summarizeCompanyBatch aggregates counts including incomplete and paid totals', () => {
  const core = makeSnapshot({
    givenNames: 'Karim',
    surname: 'Hossain',
    passportNumber: 'B99887766',
    employerLegalName: 'Balkan Build d.o.o.',
  });

  const slots = [
    createEmptyApplicantSlot({
      slotId: 's-1',
      snapshot: core,
      documents: makeRequiredDocs(),
      draftRecord: makeDraftRecord({ locked: true, paidStatus: 'PAID', amountBdt: 5500 }),
    }),
    createEmptyApplicantSlot({
      slotId: 's-2',
      snapshot: core,
      documents: makeRequiredDocs(),
      draftRecord: makeDraftRecord({ locked: true, paidStatus: 'UNPAID', amountBdt: 5500 }),
    }),
    createEmptyApplicantSlot({ slotId: 's-3', snapshot: core, documents: makeRequiredDocs() }),
    createEmptyApplicantSlot({ slotId: 's-4', snapshot: makeSnapshot() }),
  ];

  const batch = summarizeCompanyBatch(slots);
  assert.equal(batch.count, 4);
  assert.equal(batch.totalBdt, 22000);
  assert.equal(batch.paidCount, 1);
  assert.equal(batch.awaitingPaymentCount, 1);
  assert.equal(batch.readyCount, 1);
  assert.equal(batch.incompleteCount, 1);
  assert.equal(batch.draftCount, 2);
  assert.equal(batch.allPaid, false);
});

test('filterAndPaginateApplicantSlots handles 200 applicants with accurate filtering, search, and pagination', () => {
  assert.equal(COMPACT_SWITCHER_THRESHOLD, 6);
  assert.equal(ROSTER_PAGE_SIZE, 25);

  const slots = Array.from({ length: 200 }, (_, idx) => {
    const num = idx + 1;
    const isPaid = num <= 10;
    const isAwaiting = num > 10 && num <= 25;
    const isReady = num > 25 && num <= 50;
    const snap = makeSnapshot({
      givenNames: `Worker${num}`,
      surname: num === 142 ? 'Rahman' : 'Ahmed',
      passportNumber: `P${String(num).padStart(7, '0')}`,
      employerLegalName: num % 2 === 0 ? 'Danube Metalworks d.o.o.' : 'Balkan Build d.o.o.',
    });
    return createEmptyApplicantSlot({
      slotId: `slot-${num}`,
      snapshot: isPaid || isAwaiting || isReady ? snap : { ...snap, employerLegalName: '' },
      documents: isPaid || isAwaiting || isReady ? makeRequiredDocs() : makeRequiredDocs(1),
      draftRecord: isPaid
        ? makeDraftRecord({ caseId: `c-${num}`, reference: `OWBD-2026-${num}`, locked: true, paidStatus: 'PAID' })
        : isAwaiting
          ? makeDraftRecord({ caseId: `c-${num}`, reference: `OWBD-2026-${num}`, locked: true, paidStatus: 'UNPAID' })
          : null,
    });
  });

  const summaries = slots.map((slot, idx) => summarizeApplicantSlot(slot, idx, slots.length));

  const page0 = filterAndPaginateApplicantSlots(summaries, { page: 0 });
  assert.equal(page0.filteredTotal, 200);
  assert.equal(page0.totalPages, 8);
  assert.equal(page0.startIndex, 1);
  assert.equal(page0.endIndex, 25);
  assert.equal(page0.items.length, 25);
  assert.deepEqual(page0.counts, {
    ALL: 200,
    INCOMPLETE: 150,
    READY: 25,
    AWAITING_PAYMENT: 15,
    PAID: 10,
  });

  // Out-of-bounds page clamps cleanly to last page
  const lastPage = filterAndPaginateApplicantSlots(summaries, { page: 99 });
  assert.equal(lastPage.page, 7);
  assert.equal(lastPage.startIndex, 176);
  assert.equal(lastPage.endIndex, 200);
  assert.equal(lastPage.items[lastPage.items.length - 1].slotId, 'slot-200');

  // Filter by status
  const readyOnly = filterAndPaginateApplicantSlots(summaries, { filter: 'READY', page: 0 });
  assert.equal(readyOnly.filteredTotal, 25);
  assert.equal(readyOnly.totalPages, 1);
  assert.equal(readyOnly.items[0].slotId, 'slot-26');

  // Search by name, passport, and #index
  const byName = filterAndPaginateApplicantSlots(summaries, { search: 'rahman' });
  assert.equal(byName.filteredTotal, 1);
  assert.equal(byName.items[0].slotId, 'slot-142');

  const byPassport = filterAndPaginateApplicantSlots(summaries, { search: 'P0000188' });
  assert.equal(byPassport.filteredTotal, 1);
  assert.equal(byPassport.items[0].slotId, 'slot-188');

  const byHash = filterAndPaginateApplicantSlots(summaries, { search: '#142' });
  assert.equal(byHash.filteredTotal, 1);
  assert.equal(byHash.items[0].slotId, 'slot-142');

  const empty = filterAndPaginateApplicantSlots(summaries, { search: 'no-such-applicant' });
  assert.equal(empty.filteredTotal, 0);
  assert.equal(empty.startIndex, 0);
  assert.equal(empty.endIndex, 0);
  assert.equal(empty.totalPages, 1);
});

test('getAdjacentSlotId navigates prev/next cleanly and stops at edges', () => {
  const slots = ['slot-1', 'slot-2', 'slot-3'].map((slotId) =>
    createEmptyApplicantSlot({ slotId, snapshot: makeSnapshot() }),
  );
  assert.equal(getAdjacentSlotId(slots, 'slot-1', 'prev'), null);
  assert.equal(getAdjacentSlotId(slots, 'slot-1', 'next'), 'slot-2');
  assert.equal(getAdjacentSlotId(slots, 'slot-2', 'prev'), 'slot-1');
  assert.equal(getAdjacentSlotId(slots, 'slot-2', 'next'), 'slot-3');
  assert.equal(getAdjacentSlotId(slots, 'slot-3', 'next'), null);
  assert.equal(getAdjacentSlotId(slots, 'missing', 'next'), null);
});

test('removeApplicantSlot enforces single-slot and locked/paid guards and preserves active selection', () => {
  const s1 = createEmptyApplicantSlot({ slotId: 'slot-1', snapshot: makeSnapshot() });
  const s2 = createEmptyApplicantSlot({
    slotId: 'slot-2',
    snapshot: makeSnapshot(),
    draftRecord: makeDraftRecord({ locked: true, paidStatus: 'UNPAID' }),
  });
  const s3 = createEmptyApplicantSlot({
    slotId: 'slot-3',
    snapshot: makeSnapshot(),
    draftRecord: makeDraftRecord({ locked: false, paidStatus: 'PAID' }),
  });
  const s4 = createEmptyApplicantSlot({ slotId: 'slot-4', snapshot: makeSnapshot() });

  assert.equal(removeApplicantSlot([s1], 'slot-1', 'slot-1').slots.length, 1);
  assert.equal(removeApplicantSlot([s1, s4], 'slot-999', 'slot-1').slots.length, 2);
  assert.equal(removeApplicantSlot([s1, s2], 'slot-2', 'slot-2').slots.length, 2);
  assert.equal(removeApplicantSlot([s1, s3], 'slot-3', 'slot-3').slots.length, 2);

  const removeLast = removeApplicantSlot([s1, s2, s4], 'slot-4', 'slot-4');
  assert.deepEqual(removeLast.slots.map((s) => s.slotId), ['slot-1', 'slot-2']);
  assert.equal(removeLast.nextActiveSlotId, 'slot-2');

  const removeFirst = removeApplicantSlot([s1, s4], 'slot-1', 'slot-1');
  assert.equal(removeFirst.nextActiveSlotId, 'slot-4');

  const removeInactive = removeApplicantSlot([s1, s4], 'slot-4', 'slot-1');
  assert.equal(removeInactive.nextActiveSlotId, 'slot-1');
});

test('CompanyApplicantBar pins Add applicant first, removes summary sidebar, and stays off Step 0', () => {
  const panelSrc = readRepoFile('src/features/bangladesh/CompanyBatchPanel.tsx');
  const intakeSrc = readRepoFile('src/features/bangladesh/AssistedIntakePage.tsx');

  // No Batch fee summary sidebar anywhere
  assert.doesNotMatch(panelSrc, /CompanyBatchSummaryPanel|batchSummaryTitle|batchTotalLabel/);
  assert.doesNotMatch(intakeSrc, /CompanyBatchSummaryPanel/);

  // Full-screen studio workspace with separated Apply as (Step 0) and Applicant management (Steps 1–5)
  assert.match(intakeSrc, /data-testid="assisted-intake-fullscreen"/);
  assert.match(intakeSrc, /data-testid="apply-as-readonly-summary"/);
  assert.match(intakeSrc, /data-testid="apply-as-edit-mode-btn"/);
  assert.match(intakeSrc, /data-testid=\{isTwoColumnActive \? 'intake-two-column-layout' : 'intake-single-column-layout'\}/);
  assert.match(intakeSrc, /const isTwoColumnActive = showCompanyBatchWorkspace && activeStep >= 1;/);
  assert.match(
    intakeSrc,
    /isTwoColumnActive && \(\s*<Box[\s\S]*?<CompanyApplicantBar/,
  );
  assert.match(
    intakeSrc,
    /isTwoColumnActive && !rosterCollapsed && \(\s*<Box[\s\S]*?<CompanyApplicantRosterPanel/,
  );
  assert.match(panelSrc, /data-testid="company-roster-panel"/);
  assert.match(panelSrc, /data-testid="roster-collapse-toggle"/);

  // "+ Add applicant" must appear BEFORE the tablist / pager in JSX order
  const addIdx = panelSrc.indexOf('data-testid="company-add-applicant-tab"');
  const tablistIdx = panelSrc.indexOf('role="tablist"');
  const pagerIdx = panelSrc.indexOf('data-testid="company-applicant-pager"');
  assert.ok(addIdx > 0 && tablistIdx > addIdx, 'Add applicant button must be rendered before inline tabs');
  assert.ok(pagerIdx > addIdx, 'Add applicant button must be rendered before compact pager');
});

test('OwDocumentUploader hides redundant ready chip on empty optional slots', () => {
  const src = readRepoFile('src/shared/documents/OwDocumentUploader.tsx');
  assert.match(src, /\{\(hasFiles \|\| required\) && \(\s*<OwStatusChip/);
  const chipBlockMatch = src.match(/<OwStatusChip[\s\S]*?\/>/);
  assert.ok(chipBlockMatch, 'OwStatusChip block should exist');
  assert.doesNotMatch(chipBlockMatch[0], /t\('docUploadReady'\)/);
});

test('Company batch and studio localization keys exist in EN, BN, and SR locales', () => {
  const requiredKeys = [
    'batchSwitchHeading',
    'batchApplicantLabel',
    'batchAddApplicant',
    'batchAddShort',
    'batchRosterTitle',
    'batchViewAllCount',
    'batchPrevApplicant',
    'batchNextApplicant',
    'batchSearchPlaceholder',
    'batchClearSearch',
    'batchFilterAll',
    'batchFilterIncomplete',
    'batchFilterReady',
    'batchFilterUnpaid',
    'batchFilterPaid',
    'batchNoMatchingApplicants',
    'batchShowingRange',
    'batchPrevPage',
    'batchNextPage',
    'batchApplicantsCount',
    'batchApplicantOne',
    'batchPaidCount',
    'batchNotSavedYet',
    'batchPaidStatus',
    'batchAwaitingPayment',
    'batchReadyToFinalize',
    'batchNeedsDetails',
    'batchNeedsDocs',
    'batchRemoveApplicant',
    'batchIndependentNote',
    'intakeReturnToQueue',
    'intakeStepOfTotal',
    'intakeNextStepNamed',
    'intakeChangeCompanyMode',
    'intakeModeIndividualMeta',
    'intakeModeCompanyMeta',
    'intakeSelectedPathLabel',
    'intakeEditPathAction',
    'intakeEditingApplicantLabel',
    'intakeCollapseRoster',
    'intakeExpandRoster',
    'intakeCompanySummaryTitle',
    'intakeCompanyRegLabel',
    'intakeCompanyContactLabel',
    'intakeCollapseSection',
    'intakeExpandSection',
  ];

  for (const localeFile of [
    'src/localization/locales/en.ts',
    'src/localization/locales/bn-BD.ts',
    'src/localization/locales/sr-Cyrl-RS.ts',
  ]) {
    const src = readRepoFile(localeFile);
    for (const key of requiredKeys) {
      assert.match(src, new RegExp(`\\b${key}:`), `${localeFile} is missing key ${key}`);
    }
  }
});

test('Bangladesh queue removes redundant process banner/company strip and AdminShell promotes Assisted intake CTA', () => {
  const bdDashSrc = readRepoFile('src/features/bangladesh/BangladeshDashboardPage.tsx');
  const shellSrc = readRepoFile('src/app/layouts/AdminShell.tsx');
  const intakeSrc = readRepoFile('src/features/bangladesh/AssistedIntakePage.tsx');

  // Workflow journey banner and duplicate separate company card removed from queue
  assert.doesNotMatch(bdDashSrc, /OwWorkflowJourneyBar/);
  assert.doesNotMatch(bdDashSrc, /Submitting Company quick-access strip/);
  // Company filter remains inside OwDataTable filters with counts
  assert.match(bdDashSrc, /id:\s*'bd-filter-company'/);

  // Assisted intake moved out of plain nav list into floating action dropdown menu
  assert.doesNotMatch(shellSrc, /id:\s*'bd-assisted'/);
  assert.match(shellSrc, /data-testid="sidebar-assisted-intake-btn"/);
  assert.match(shellSrc, /data-testid="sidebar-intake-individual"/);
  assert.match(shellSrc, /data-testid="sidebar-intake-company"/);

  // AssistedIntakePage respects ?mode=company / ?mode=individual launch param
  assert.match(intakeSrc, /searchParams\.get\('mode'\)/);
});

test('Individual and Company assisted intake use separate routes and matching Full-Screen Studio UI in fixtures and connected modes', () => {
  const routerSrc = readRepoFile('src/app/router/AppRouter.tsx');
  const shellSrc = readRepoFile('src/app/layouts/AdminShell.tsx');
  const legacySrc = readRepoFile('src/features/bangladesh/AssistedIntakePage.tsx');
  const connectedSrc = readRepoFile('src/features/bangladesh/ConnectedAssistedIntakePage.tsx');

  for (const routePath of [
    'assisted-intake/individual',
    'assisted-intake/individual/:caseId',
    'assisted-intake/company',
    'assisted-intake/company/:caseId',
  ]) {
    assert.ok(routerSrc.includes(`path="${routePath}"`), `Missing intake subpath ${routePath}`);
  }

  assert.match(shellSrc, /navigate\(`\/bangladesh\/assisted-intake\/\$\{mode\}`\)/);

  for (const src of [legacySrc, connectedSrc]) {
    assert.match(src, /\/assisted-intake\/company/);
    assert.match(src, /\/assisted-intake\/individual/);
    assert.match(src, /data-testid="assisted-intake-fullscreen"/);
    assert.match(src, /data-testid="apply-as-readonly-summary"/);
    assert.match(src, /data-testid="apply-as-edit-mode-btn"/);
    assert.match(src, /data-testid=\{isTwoColumnActive \? 'intake-two-column-layout' : 'intake-single-column-layout'\}/);
  }

  assert.match(connectedSrc, /Create individual draft/);
  assert.match(connectedSrc, /Create company applicant draft/);
  assert.match(connectedSrc, /data-testid="company-roster-panel"/);
});

test('Company Registry lives under a dedicated sidebar route with reusable table, creation/edit drawers, and honest role scope', () => {
  const routerSrc = readRepoFile('src/app/router/AppRouter.tsx');
  const shellSrc = readRepoFile('src/app/layouts/AdminShell.tsx');
  const companiesSrc = readRepoFile('src/features/bangladesh/BangladeshCompaniesPage.tsx');
  const drawerSrc = readRepoFile('src/features/bangladesh/CompanyRegistryDrawer.tsx');
  const legacyDashSrc = readRepoFile('src/features/bangladesh/BangladeshDashboardPage.tsx');
  const connectedDashSrc = readRepoFile('src/features/bangladesh/ConnectedBangladeshQueue.tsx');

  assert.match(routerSrc, /<Route path="companies" element=\{<BangladeshCompaniesPage \/>\} \/>/);
  assert.match(shellSrc, /id:\s*'bd-companies'/);
  assert.match(shellSrc, /to:\s*'\/bangladesh\/companies'/);

  // Reusable UI components in dedicated registry page & drawer
  assert.match(companiesSrc, /data-testid="bd-company-registry-table"/);
  assert.match(companiesSrc, /<OwDataTable/);
  assert.match(companiesSrc, /<OwMetricCard/);
  assert.match(companiesSrc, /<CompanyRegistryDrawer/);
  assert.match(companiesSrc, /<CompanyRosterPanel/);
  assert.match(companiesSrc, /companyConnectedRoleScopeNotice/);
  assert.match(drawerSrc, /<OwDrawer/);
  assert.match(drawerSrc, /<OwTextField/);
  assert.match(drawerSrc, /<OwSelectField/);
  assert.match(drawerSrc, /<OwCheckboxField/);

  // Inline popups cleanly removed from dashboard queue pages
  assert.doesNotMatch(legacyDashSrc, /registryOpen/);
  assert.doesNotMatch(connectedDashSrc, /setRegistry\(/);
});


