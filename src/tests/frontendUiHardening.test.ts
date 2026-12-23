import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { clampPageIndex, paginateRows } from '../shared/tables/pagination';
import {
  hasCompanyRegistryErrors,
  validateCompanyRegistryForm,
} from '../features/bangladesh/companyRegistryValidation';

const ROOT = process.cwd();

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('pagination helpers clamp out-of-range pages and slice deterministically', () => {
  assert.equal(clampPageIndex(3, 0, 10), 0);
  assert.equal(clampPageIndex(-2, 25, 10), 0);
  assert.equal(clampPageIndex(Number.NaN, 25, 10), 0);
  assert.equal(clampPageIndex(5, 25, 10), 2);
  assert.equal(clampPageIndex(1, 25, 10), 1);

  const items = Array.from({ length: 23 }, (_, i) => `row-${i + 1}`);
  const pageZero = paginateRows(items, 0, 10);
  assert.equal(pageZero.safePage, 0);
  assert.equal(pageZero.items.length, 10);
  assert.equal(pageZero.items[0], 'row-1');

  const pageClamped = paginateRows(items, 9, 10);
  assert.equal(pageClamped.safePage, 2);
  assert.deepEqual(pageClamped.items, ['row-21', 'row-22', 'row-23']);

  const afterFilter = paginateRows(items.slice(0, 5), 2, 10);
  assert.equal(afterFilter.safePage, 0);
  assert.equal(afterFilter.items.length, 5);
});

test('companyRegistryValidation enforces required fields, valid email, and phone digits', () => {
  const emptyErrors = validateCompanyRegistryForm({
    legalName: '  ',
    registrationCode: '',
    tradeLicenseNumber: '',
    recruitingLicenseNumber: '',
    contactPerson: '',
    contactEmail: 'invalid-email',
    contactPhone: '123',
    address: '',
    district: ' ',
  });
  assert.equal(hasCompanyRegistryErrors(emptyErrors), true);
  assert.equal(emptyErrors.legalName, 'required');
  assert.equal(emptyErrors.registrationCode, 'required');
  assert.equal(emptyErrors.tradeLicenseNumber, 'required');
  assert.equal(emptyErrors.recruitingLicenseNumber, 'required');
  assert.equal(emptyErrors.contactPerson, 'required');
  assert.equal(emptyErrors.contactEmail, 'emailInvalid');
  assert.equal(emptyErrors.contactPhone, 'phoneInvalid');
  assert.equal(emptyErrors.address, 'required');
  assert.equal(emptyErrors.district, 'required');

  const validErrors = validateCompanyRegistryForm({
    legalName: 'Padma Overseas Recruiting Ltd.',
    registrationCode: 'COMP-BD-001',
    tradeLicenseNumber: 'TRAD/DNCC/2026/001',
    recruitingLicenseNumber: 'RL-1044',
    contactPerson: 'Kamrul Hasan',
    contactEmail: 'ops@padma.example.org',
    contactPhone: '+8801711000000',
    address: '14 Gulshan Avenue, Dhaka',
    district: 'Dhaka',
  });
  assert.equal(hasCompanyRegistryErrors(validErrors), false);
});

test('all multi-row Administration and Serbia tables wire live pagination without no-op handlers', () => {
  const paginatedFiles = [
    'src/features/administration/SuperAdminDashboardPage.tsx',
    'src/features/administration/StaffAccessPage.tsx',
    'src/features/administration/CorrectionsPage.tsx',
    'src/features/administration/PoliciesCalendarPage.tsx',
    'src/features/administration/ActivityAuditPage.tsx',
    'src/features/serbia/SerbiaEscalationsPage.tsx',
  ];

  for (const file of paginatedFiles) {
    const src = readSrc(file);
    assert.match(src, /paginateRows\(/, `${file} must paginate and clamp rows`);
    assert.doesNotMatch(
      src,
      /onPageChange=\{\(\)\s*=>\s*undefined\}/,
      `${file} must not contain no-op pagination handlers`,
    );
  }

  const employersSrc = readSrc('src/features/serbia/SerbiaEmployersPage.tsx');
  assert.match(employersSrc, /rows=\{filtered\.slice\(page \* 10, page \* 10 \+ 10\)\}/);
  assert.match(employersSrc, /setPage\(0\)/);
});

test('OW14 detail pages expose loading Skeleton, OwEmptyState not-found fallback, retry, breadcrumbs, and draft-save guidance', () => {
  for (const file of [
    'src/features/bangladesh/TranslationDetailPage.tsx',
    'src/features/bangladesh/GovernmentDecisionPage.tsx',
    'src/features/serbia/LegalAssessmentPage.tsx',
  ]) {
    const src = readSrc(file);
    assert.match(src, /Skeleton/, `${file} missing loading Skeleton`);
    assert.match(src, /OwEmptyState/, `${file} missing OwEmptyState not-found fallback`);
    assert.match(src, /ow14RecordNotFoundDesc/, `${file} missing not-found description`);
    assert.match(src, /refetch\(\)/, `${file} missing error retry refetch`);
    assert.match(src, /breadcrumbs=\{/, `${file} missing breadcrumbs`);
    assert.match(src, /onBack=\{/, `${file} missing back navigation`);
  }

  assert.match(readSrc('src/features/bangladesh/TranslationDetailPage.tsx'), /ow14SaveDraftFirstHint/);
  assert.match(readSrc('src/features/serbia/LegalAssessmentPage.tsx'), /ow14SaveDraftFirstHint/);
});

test('acceptanceMatrix contains zero stale ComponentCataloguePage references', () => {
  const matrixSrc = readSrc('src/api/contracts/acceptanceMatrix.ts');
  assert.doesNotMatch(matrixSrc, /ComponentCataloguePage/);
});
